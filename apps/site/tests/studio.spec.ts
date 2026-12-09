import { test, expect } from './browser';

test('创作间保护文稿和素材写入，支持登录、发布、撤回和草稿恢复', async ({ page, request }) => {
  const denied = await request.get('/admin/posts', { maxRedirects: 0 });
  expect([303, 307, 308]).toContain(denied.status());
  expect((await request.post('/api/upload')).status()).toBe(401);
  await page.goto('/admin/login');
  await page.getByLabel('站长账号').fill('test-editor');
  await page.getByLabel('密码', { exact: true }).fill(process.env.YUNYUE_TEST_PASSWORD!);
  await page.getByRole('button', { name: '登录创作间' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  for (const url of [
    '/admin/journal',
    '/admin/projects',
    '/admin/music',
    '/admin/bangumi',
    '/admin/photowall',
    '/admin/media',
    '/admin/settings',
  ]) {
    expect((await page.request.get(url)).status(), url).toBe(200);
  }
  await page.goto('/admin/posts/new');
  const title = '本地验收的阅读笔记';
  await page.getByLabel('文章标题').fill(title);
  await page.getByLabel('Markdown 正文').fill('## 阅读片段\n\n这是一段仅用于本地验收的文字。');
  await expect(page.locator('.studio-preview')).toHaveCount(0);
  await page.getByRole('button',{name:'预览',exact:true}).click();
  await expect(page.getByRole('heading',{name:'阅读片段',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'写作',exact:true}).click();
  await expect(page.locator('.studio-editor-status')).toContainText(/本机|本地/, { timeout: 7000 });
  await page.reload();
  await page.getByRole('button', { name: '恢复编辑' }).click();
  await expect(page.getByLabel('文章标题')).toHaveValue(title);
  await page.getByRole('button', { name: '发布设置' }).click();
  await page.getByText('高级选项（地址 / 摘要）').click();
  await page.getByLabel('文章地址标识').fill('qa-reading-note');
  await page.getByRole('button', { name: '完成设置' }).click();
  await page.getByRole('button', { name: '保存草稿' }).click();
  await expect(page).toHaveURL(/\/admin\/posts\/(?!new)[^/]+$/);
  expect((await request.get('/posts/qa-reading-note')).status()).toBe(404);
  expect(
    (await (await request.get('/api/search?q=' + encodeURIComponent(title))).json()).results,
  ).toHaveLength(0);
  await page.getByRole('button', { name: '发布设置' }).click();
  await page.getByLabel('公开到博客').check();
  await page.getByRole('button', { name: '完成设置' }).click();
  await page.getByRole('button', { name: '保存并公开' }).click();
  await expect(page.locator('.studio-editor-status')).toContainText('已发布');
  expect((await request.get('/posts/qa-reading-note')).status()).toBe(200);
  await page.getByRole('button', { name: '发布设置' }).click();
  await page.getByLabel('公开到博客').uncheck();
  await page.getByRole('button', { name: '完成设置' }).click();
  await page.getByRole('button', { name: '撤回为草稿' }).click();
  await expect(page.locator('.studio-editor-status')).toContainText('草稿已保存');
  expect((await request.get('/posts/qa-reading-note')).status()).toBe(404);
});
