import { test, expect } from './browser';
import { PrismaClient } from '@prisma/client';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

const db = new PrismaClient({
  datasourceUrl: 'file:' + join(process.env.YUNYUE_TEST_INSTALL!, 'test.db').replaceAll('\\', '/'),
});
test.afterAll(() => db.$disconnect());
test.beforeEach(async ({ page }) => {
  await page.goto('/admin/login');
  await page.getByLabel('站长账号').fill('test-editor');
  await page.getByLabel('密码', { exact: true }).fill(process.env.YUNYUE_TEST_PASSWORD!);
  await page.getByRole('button', { name: '登录创作间' }).click();
  await expect(page).toHaveURL(/\/admin$/);
});

// The original checks only visited the media list. A deleted row can still
// leak through the picker or be linked while confirmation is pending.
test('素材删除复核并发引用，回收站恢复后重新出现在选图列表', async ({ page }) => {
  await page.getByRole('link', { name: '素材库', exact: true }).first().click();
  await expect(page).toHaveURL(/\/admin\/media$/);
  await page.getByRole('button', { name: '上传图片' }).click();
  await page.locator('dialog[open] input[type=file]').setInputFiles('public/brand/favicon.png');
  await expect(page.getByText('已上传 1 张图片。')).toBeVisible();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  const card = page.locator('.studio-media').filter({ hasText: 'favicon.png' }).first();
  await expect(card).toBeVisible();
  const item = await db.media.findFirstOrThrow({
    where: { filename: 'favicon.png' },
    orderBy: { createdAt: 'desc' },
  });
  const pickable = async () => {
    const response = await page.request.get('/api/admin/media?q=favicon.png');
    return (await response.json()).files.some((file: { id: string }) => file.id === item.id);
  };
  const remove = page.getByRole('button', { name: '移入回收站' });
  await card.getByRole('button', { name: '删除' }).click();
  await expect(remove).toBeEnabled();
  const link = await db.friendLink.create({
    data: { name: '临时引用', url: 'https://example.org', avatar: item.url },
  });
  try {
    await remove.click();
    await expect(page.getByRole('link', { name: '友链头像 · 临时引用' })).toBeVisible();
    expect(await pickable()).toBe(true);
    await page.getByRole('button', { name: '关闭', exact: true }).click();
  } finally {
    await db.friendLink.delete({ where: { id: link.id } });
  }
  await card.getByRole('button', { name: '删除' }).click();
  await remove.click();
  await expect(card).toHaveCount(0);
  expect(await pickable()).toBe(false);
  expect((await page.request.get(item.url)).status()).toBe(200);
  await page.getByRole('link', { name: '回收站' }).click();
  await card.getByRole('button', { name: '恢复' }).click();
  await expect(card).toHaveCount(0);
  expect(await pickable()).toBe(true);
});

test('图床启用必须有凭据，保存不回显，留空保留且旧窗口不能覆盖', async ({ page, context, request }) => {
  expect((await request.get('/admin/imagebed', { maxRedirects: 0 })).status()).toBe(307);
  await page.getByRole('link', { name: '图床', exact: true }).click();
  const toggle = page.getByLabel('使用图床上传新图片');
  await toggle.check();
  await page.getByRole('button', { name: '保存图床设置' }).click();
  await expect(page.getByText('启用图床前请填写上传 Token。')).toBeVisible();
  await toggle.uncheck();
  const other = await context.newPage();
  await other.goto('/admin/imagebed');
  const credential = randomBytes(18).toString('hex');
  await page.getByLabel('上传 Token').fill(credential);
  await page.keyboard.press('Control+s');
  await expect(page.getByText('已保存，新图片使用默认存储。')).toBeVisible();
  await expect(page.getByLabel('上传 Token')).toHaveValue('');
  const entry = await db.imagebedSetting.findUniqueOrThrow({ where: { id: 'default' } });
  expect(entry.encryptedToken).toBeTruthy();
  expect(entry.encryptedToken!.includes(credential)).toBe(false);
  const html = await (await page.request.get('/admin/imagebed')).text();
  expect(html.includes(credential) || html.includes(entry.encryptedToken!)).toBe(false);
  await other.getByLabel('图床名称').fill('旧窗口');
  await other.getByRole('button', { name: '保存图床设置' }).click();
  await expect(other.getByText(/设置已在其他窗口更新/)).toBeVisible();
  await other.close();
  await page.getByLabel('图床名称').fill('新图床');
  await page.keyboard.press('Control+s');
  await expect
    .poll(async () => (await db.imagebedSetting.findUniqueOrThrow({ where: { id: 'default' } })).name)
    .toBe('新图床');
  expect(
    (await db.imagebedSetting.findUniqueOrThrow({ where: { id: 'default' } })).encryptedToken ===
      entry.encryptedToken,
  ).toBe(true);
  await page.getByLabel('停用并保存时清除已存 Token').check();
  await page.keyboard.press('Control+s');
  await expect(page.getByLabel('停用并保存时清除已存 Token')).toHaveCount(0);
});

test('相册从侧栏打开，窄屏保存后可上传照片、移至另一本并在前台看到', async ({ page }) => {
  await page.getByRole('link', { name: '相册', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 760 });
  await page.getByRole('button', { name: '新建相册' }).click();
  const dialog = page.getByRole('dialog', { name: '新建相册' });
  await dialog.getByLabel('相册名').fill('影集验收');
  await dialog.getByLabel('相册简介').fill('本地测试');
  await expect(dialog.getByRole('button', { name: '添加', exact: true })).toBeInViewport();
  await page.keyboard.press('Control+s');
  await expect(dialog).toHaveCount(0);
  await page.locator('.album-tile').filter({ hasText: '影集验收' }).click();
  await page.locator('.studio-upload input[type=file]').setInputFiles('public/brand/studio-cover.webp');
  await expect(page.getByText('已上传 1 张图片。')).toBeVisible();
  await page.getByRole('button', { name: '编辑照片' }).click();
  const editor = page.getByRole('dialog', { name: '编辑照片' });
  await editor.getByLabel('照片标题').fill('照片移动验收');
  await editor.getByRole('combobox', { name: '所在相册' }).click();
  const target = page.getByRole('option').filter({ hasNotText: '影集验收' }).first();
  const title = (await target.innerText()).trim();
  await target.click();
  await editor.getByRole('button', { name: '保存修改' }).click();
  await expect(page.locator('.photo-collection article')).toHaveCount(0);
  await page.goto('/photowall');
  await expect(
    page.locator('.album-section').filter({ hasText: title }).getByRole('img', { name: '照片移动验收' }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
