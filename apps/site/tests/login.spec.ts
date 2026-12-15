import { test, expect } from './browser';
import type { Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

async function openFromFooter(blog: Page) {
  const url = blog.url();
  const link = blog.getByRole('navigation', { name: '页脚导航' }).getByRole('link', { name: '站长登录' });
  const [tab] = await Promise.all([
    blog.context().waitForEvent('page', { timeout: 8000 }),
    link.click(),
  ]);
  await expect(blog).toHaveURL(url);
  return tab;
}

test('页脚站长登录在新标签页打开，原页面继续播放音乐', async ({ page, baseURL }) => {
  await page.route('**/api/music/*', route => route.fulfill({
    json: new URL(route.request().url()).searchParams.has('part') ? {} : { url: '/studio-audio/study-1.wav' },
  }));
  await page.goto('/');
  await page.locator('.home-radio .radio-play').click();
  const position = () => page.locator('audio').evaluate((audio: HTMLAudioElement) => audio.currentTime);
  await expect.poll(position).toBeGreaterThan(0);
  const login = await openFromFooter(page);
  await expect(login).toHaveURL(baseURL + '/admin/login');
  await expect(login.getByRole('button', { name: '登录创作间' })).toBeVisible();
  expect(await login.evaluate(() => window.opener === null)).toBe(true);
  const afterOpen = await position();
  await expect.poll(position).toBeGreaterThan(afterOpen);
});

test.describe('创作间原生表单', () => {
  test.use({ javaScriptEnabled: false });

  test('脚本未加载时可纠正密码并进入后台，地址中仅保留固定错误标记', async ({ page: blog, baseURL }) => {
    await blog.goto('/');
    const page = await openFromFooter(blog);
    await expect(page).toHaveURL(baseURL + '/admin/login');
    const submit = page.getByRole('button', { name: '登录创作间' });
    await expect(page.locator('form')).toHaveAttribute('method', 'post');
    await expect(page.locator('form')).toHaveAttribute('action', '/api/auth/login');
    await page.getByLabel('站长账号').fill('test-editor');
    await page.getByLabel('密码', { exact: true }).fill('invalid-test-password');
    await submit.click();
    await expect(page).toHaveURL(baseURL + '/admin/login?error=credentials');
    await expect(page.getByRole('alert')).toHaveText('账号或密码有误，请重新填写。');

    await page.getByLabel('站长账号').fill('test-editor');
    await page.getByLabel('密码', { exact: true }).fill(process.env.YUNYUE_TEST_PASSWORD!);
    const [result] = await Promise.all([
      page.waitForResponse((res) => res.url() === baseURL + '/api/auth/login'),
      submit.click(),
    ]);
    expect(result.request().method()).toBe('POST');
    expect(result.status()).toBe(303);
    await expect(page).toHaveURL(baseURL + '/admin');
    await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible();
    await page.close();
    const dashboard = await openFromFooter(blog);
    await expect(dashboard).toHaveURL(baseURL + '/admin');
  });
});

test('登录客户端仍收到 JSON 错误与成功结果', async ({ request, baseURL }) => {
  const headers = { Origin: baseURL!, Accept: 'application/json' };
  const login = (password: string) =>
    request.post('/api/auth/login', {
      form: { username: 'test-editor', password },
      headers,
      maxRedirects: 0,
    });
  const invalid = await login('invalid-test-password');
  expect(invalid.status()).toBe(401);
  expect(await invalid.json()).toEqual({ error: '账号或密码有误，请重新填写。' });
  const valid = await login(process.env.YUNYUE_TEST_PASSWORD!);
  expect(valid.status()).toBe(200);
  expect(await valid.json()).toEqual({ ok: true });
  expect((await request.get('/admin', { maxRedirects: 0 })).status()).toBe(200);
});

test('新安装必须先改密，随后可单独改账号并撤销旧会话', async ({ page, request, baseURL }) => {
  const headers = { Origin: baseURL!, Accept: 'application/json' };
  const login = (username: string, password: string) =>
    request.post('/api/auth/login', { headers, form: { username, password } });
  const changed = randomBytes(24).toString('base64url');
  expect(await (await login('yunyue', '123456')).json()).toMatchObject({ mustChangePassword: true });
  expect((await request.get('/api/admin/version')).status()).toBe(401);
  await page.goto('/admin/login');
  await page.getByLabel('站长账号').fill('yunyue');
  await page.getByLabel('密码', { exact: true }).fill('123456');
  await page.getByRole('button', { name: '登录创作间' }).click();
  await expect(page).toHaveURL(baseURL + '/admin/account');
  await page.goto('/admin/settings');
  await expect(page).toHaveURL(baseURL + '/admin/account');
  const dialog = page.getByRole('dialog', { name: '首次登录，请设置新密码' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('input')).toHaveCount(2);
  expect(existsSync(join(process.env.YUNYUE_TEST_INSTALL!, 'prisma/data/initial-login.txt'))).toBe(false);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  const fillFirst = async (confirm: string) => {
    await dialog.locator('[name="newPassword"]').fill(changed);
    await dialog.getByLabel('确认新密码').fill(confirm);
    await dialog.getByRole('button', { name: '保存并进入创作间' }).click();
  };
  await fillFirst(changed + 'x');
  await expect(dialog.getByRole('alert')).toContainText('两次输入的新密码不一致');
  await fillFirst(changed);
  await expect(page).toHaveURL(baseURL + '/admin');
  await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible();
  expect((await request.get('/admin/account', { maxRedirects: 0 })).status()).toBe(307);
  expect((await login('yunyue', '123456')).status()).toBe(401);
  expect((await login('yunyue', changed)).ok()).toBe(true);

  await page.goto('/admin/settings');
  await page.getByRole('link', { name: '账号与密码', exact: true }).click();
  await page.getByLabel('站长账号').fill('renamed-editor');
  await page.getByLabel('当前密码').fill(changed);
  await page.getByRole('button', { name: '保存并重新登录' }).click();
  await expect(page.getByRole('status')).toContainText('账密已更新');
  expect((await request.get('/api/admin/version')).status()).toBe(401);
  expect((await login('yunyue', changed)).status()).toBe(401);
  expect(await (await login('renamed-editor', changed)).json()).toEqual({ ok: true });
});
