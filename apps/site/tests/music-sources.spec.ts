import { test, expect } from './browser';

test('站长导入私有音源、选择启用、核对公开取址、停用并移除', async ({ page }) => {
  expect([303, 307, 308]).toContain(
    (await page.request.get('/admin/music', { maxRedirects: 0 })).status(),
  );
  await page.goto('/admin/login');
  await page.getByLabel('站长账号').fill('test-editor');
  await page.getByLabel('密码', { exact: true }).fill(process.env.YUNYUE_TEST_PASSWORD!);
  await page.getByRole('button', { name: '登录创作间' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto('/admin/music');
  const upload = page
    .locator('details')
    .filter({ has: page.getByText('导入音源文件', { exact: true }) });
  await upload.locator('summary').click();
  // An unavailable source must stay private, expose a usable error and be removable.
  const code =
    "lx.on('request',()=>{throw Error('fixture-private-content')}); lx.send('inited',{sources:{wy:{actions:['musicUrl'],qualitys:['320k']}}});";
  await upload
    .locator('input[type=file]')
    .setInputFiles({ name: '验收音源.js', mimeType: 'text/javascript', buffer: Buffer.from(code) });
  await upload.getByRole('button', { name: '导入文件' }).click();
  await expect(upload.getByRole('status')).toContainText('已导入');
  const record = page
    .locator('details')
    .filter({ has: page.getByText('验收音源', { exact: true }).first() })
    .last();
  await record.locator('summary').click();
  await record.getByRole('button', { name: '检查并试播' }).click();
  await expect(record.getByRole('status')).toContainText('试播取址失败');
  const settings = page.locator('details').filter({ has: page.getByText('音源管理', { exact: true }) });
  await settings.locator('summary').click();
  async function choose(name: string) {
    await settings.getByRole('combobox', { name: '首选音源' }).click();
    await page.getByRole('option', { name, exact: true }).click();
    await settings.getByRole('button', { name: '保存', exact: true }).click();
    await expect(settings.getByRole('status')).toContainText('已更新');
  }
  await choose('验收音源');
  await page.reload();
  await expect(settings.locator('summary')).toContainText('验收音源');
  const id = await page.locator('select[name=track] option').first().getAttribute('value');
  const response = await page.request.get('/api/music/' + id + '?quality=high');
  expect(response.status()).toBe(502);
  expect((await response.json()).error).toContain('文件音源');
  expect(await page.content()).not.toContain('fixture-private-content');
  await settings.locator('summary').click();
  await choose('跟随部署设置 · 酷狗账号优先');
  const removable = page
    .locator('details')
    .filter({ has: page.getByRole('button', { name: '移除文件', includeHidden: true }) });
  await removable.locator('summary').click();
  page.once('dialog', (dialog) => dialog.accept());
  await removable.getByRole('button', { name: '移除文件' }).click();
  await expect(removable).toHaveCount(0);
});
