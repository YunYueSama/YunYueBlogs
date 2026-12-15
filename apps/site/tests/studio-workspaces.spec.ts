import { test, expect } from './browser';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

test('工作区导航、发布设置取消和手记快发', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/admin/login');
  await page.getByLabel('站长账号').fill('test-editor');
  await page.getByLabel('密码', { exact: true }).fill(process.env.YUNYUE_TEST_PASSWORD!);
  await page.getByRole('button', { name: '登录创作间' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  const dir = process.env.STUDIO_CAPTURE_DIR;
  async function capture(name: string) {
    if (dir) {
      await mkdir(dir, { recursive: true });
      await page.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' });
    }
  }
  await capture('dashboard-desktop');
  // The server-rendered rail is usable before the Next bundles arrive on a cold visit.
  let release!: () => void;
  const chunks = new Promise<void>((resolve) => {
    release = resolve;
  });
  const origin = new URL(page.url()).origin;
  let blocked = 0;
  await page.route(origin + '/_next/static/**/*.js*', async (route) => {
    blocked++;
    await chunks;
    await route.continue();
  });
  try {
    await page.reload({ waitUntil: 'commit' });
    await expect(page.getByRole('button', { name: '搜索创作间' })).toBeVisible();
    await expect.poll(() => blocked).toBeGreaterThan(0);
    await page.keyboard.press('Control+k');
  } finally {
    release();
  }
  const palette = page.getByRole('dialog', { name: '搜索创作间' });
  await expect(palette).toBeVisible();
  await palette.getByRole('textbox').fill('写新文章');
  await palette.getByRole('link', { name: '写新文章' }).click();
  await page.getByRole('button', { name: '发布设置' }).click();
  await page.getByLabel('公开到博客').check();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await expect(page.getByRole('button', { name: '保存草稿', exact: true })).toBeVisible();
  await page.goto('/admin/journal');
  const text = '工作区快捷发布验收-' + test.info().repeatEachIndex;
  await page.getByRole('button', { name: '写手记', exact: true }).click();
  const journal = page.getByRole('dialog', { name: '写手记', exact: true });
  await journal.getByLabel('手记正文').fill(text);
  await journal.getByLabel('公开到生活页').check();
  await journal.getByRole('button', { name: '添加', exact: true }).click();
  await expect(page.locator('.studio-timeline p').filter({ hasText: text })).toBeVisible();
  await expect(
    page.locator('.studio-timeline article').filter({ hasText: text }).getByRole('switch'),
  ).toBeChecked();
  await page.goto('/admin/music');
  await expect(page.locator('.track-detail')).toHaveCount(0);
  await expect(
    page.getByRole('group', { name: '音乐工作区' }).getByRole('link', { name: '曲库管理' }),
  ).toHaveAttribute('aria-current', 'page');
  await page.locator('.track-list .order-card a').first().click();
  await expect(page.locator('.track-detail')).toBeVisible();
  await page.getByRole('button', { name: '歌词', exact: true }).click();
  await expect(page.getByLabel('译文 LRC')).toBeVisible();
  await expect(page.getByLabel('原文 LRC', { exact: true })).toBeVisible();
  const lyricsBox = await page.getByLabel('译文 LRC').boundingBox();
  const detailBox = await page.locator('.track-detail').boundingBox();
  expect(lyricsBox!.width / detailBox!.width).toBeGreaterThan(0.35);
  await capture('music-desktop');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/admin/posts/new');
  await page.getByRole('button', { name: '发布设置' }).click();
  const apply = page.getByRole('button', { name: '应用并保存' });
  await expect(apply).toBeInViewport();
  await capture('editor-mobile');
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await page.locator('.studio-mobile-menu').click();
  await page.getByRole('link', { name: '站点', exact: true }).click();
  await page.getByRole('link', { name: '作者与关于' }).click();
  await expect(page.getByLabel('站长昵称')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('项目编辑器在窄屏单独显示 GitHub 提示，导入不丢失手填资料', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const endpoint = '/api/admin/github';
  const invalidLink = { headers: { Origin: baseURL! }, data: { repoUrl: 'https://example.org/author/fish' } };
  expect((await page.request.post(endpoint, invalidLink)).status()).toBe(401);
  await page.goto('/admin/login');
  await page.getByLabel('站长账号').fill('test-editor');
  await page.getByLabel('密码', { exact: true }).fill(process.env.YUNYUE_TEST_PASSWORD!);
  await page.getByRole('button', { name: '登录创作间' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  expect((await page.request.post(endpoint, invalidLink)).status()).toBe(400);
  await page.goto('/admin/projects');
  await page.getByRole('button', { name: '添加项目' }).click();
  const editor = page.getByRole('dialog', { name: '添加项目' });
  const repo = editor.getByLabel('仓库链接');
  const read = editor.getByRole('button', { name: '从 GitHub 填写资料' });
  const status = editor.getByRole('status');
  await editor.getByLabel('项目名').fill('手写项目名');
  await editor.getByLabel('技术栈').fill('JS，CSS');
  await repo.fill('https://github.com/example/not-here');
  await page.route('**' + endpoint, route => route.fulfill({
    status: 404, json: { error: '未找到公开仓库，请检查链接和仓库可见性。' },
  }), { times: 1 });
  await read.click();
  await expect(status).not.toBeEmpty();
  const button = (await read.boundingBox())!;
  expect((await status.boundingBox())!.y).toBeGreaterThanOrEqual(button.y + button.height);
  await expect(status).toContainText('未找到公开仓库');
  await repo.fill('https://github.com/example/fish');
  await page.route('**' + endpoint, route => route.fulfill({
    json: { name: 'fish', description: '桌面伙伴', techStack: '', source: 'page' },
  }), { times: 1 });
  await read.click();
  await expect(editor.getByLabel('介绍')).toHaveValue('桌面伙伴');
  await expect(editor.getByLabel('项目名')).toHaveValue('手写项目名');
  await expect(editor.getByLabel('技术栈')).toHaveValue('JS，CSS');
  await expect(status).toContainText('仓库页面');
  expect(await editor.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
  const featured = (await editor.getByLabel('设为精选').boundingBox())!;
  const save = (await editor.locator('.editor-save-row').boundingBox())!;
  expect(featured.y + featured.height).toBeLessThanOrEqual(save.y);
  await editor.getByRole('button', { name: '用仓库资料替换项目名' }).click();
  await expect(editor.getByLabel('项目名')).toHaveValue('fish');
  await expect(editor.getByLabel('技术栈')).toHaveValue('JS，CSS');

  await editor.getByLabel('介绍').clear();
  await page.route('**' + endpoint, async route => {
    await repo.fill('https://github.com/example/other');
    await route.fulfill({ json: { name: 'fish', description: '旧仓库的介绍', techStack: 'CSS', source: 'api' } });
  });
  await read.click();
  await expect(repo).toHaveValue('https://github.com/example/other');
  await expect(read).toBeEnabled();
  await expect(editor.getByLabel('介绍')).toBeEmpty();
  await expect(status).toBeEmpty();
});

test('项目排序、相册封面、书架短评与设置在刷新后保留', async ({ page }) => {
  await page.goto('/admin/login');
  await page.getByLabel('站长账号').fill('test-editor');
  await page.getByLabel('密码', { exact: true }).fill(process.env.YUNYUE_TEST_PASSWORD!);
  await page.getByRole('button', { name: '登录创作间' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto('/admin/projects');
  const projects = page.locator('article[data-record]');
  const moved = await projects.nth(1).getAttribute('data-record');
  await projects.nth(1).locator('.order-grip').dragTo(projects.first());
  await expect(projects.first()).toHaveAttribute('data-record', moved!);
  await page.reload();
  await expect(projects.first()).toHaveAttribute('data-record', moved!);
  await page.goto('/admin/photowall');
  await page.locator('.album-tile').first().click();
  const photo = page.locator('article[data-record]').first();
  await photo.getByLabel('照片说明', { exact: true }).fill('验收照片说明');
  await photo.getByRole('button', { name: '保存说明' }).click();
  await expect(photo.locator('form').first().getByRole('status')).toContainText('已保存');
  await photo.getByRole('button', { name: '设为封面' }).click();
  await expect(photo.getByText('已设为封面', { exact: true })).toBeVisible();
  await page.reload();
  await expect(photo.getByLabel('照片说明', { exact: true })).toHaveValue('验收照片说明');
  await page.goto('/admin/bangumi');
  const book = page.locator('.studio-cards article').first();
  await book.getByLabel('短评').fill('验收本地短评');
  await book.getByLabel('短评').press('Enter');
  await expect(book.getByText('已保留本地评价。', { exact: true })).toBeVisible();
  await page.reload();
  await expect(book.getByLabel('短评')).toHaveValue('验收本地短评');
  await page.goto('/admin/settings');
  const siteName = await page.getByLabel('站点名', { exact: true }).inputValue();
  await page.getByRole('link', { name: '作者与关于' }).click();
  await page.getByLabel('作者简介').fill('验收作者简介');
  // A cancelled section change must leave the typed bio ready to save.
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('link', { name: '书房与外观' }).click();
  await expect(page.getByLabel('作者简介')).toHaveValue('验收作者简介');
  await page.getByRole('button', { name: '保存站点设置' }).click();
  await expect(page.getByText('已保存，公开站使用新的设置。')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('作者简介')).toHaveValue('验收作者简介');
  await page.getByRole('link', { name: '书房与外观' }).click();
  await expect(page.getByLabel('站点名', { exact: true })).toHaveValue(siteName);
});
