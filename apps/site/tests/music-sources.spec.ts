import { test, expect } from './browser';

test('站长导入私有音源、选择启用、核对公开取址、停用并移除', async ({ page }) => {
  expect([303, 307, 308]).toContain((await page.request.get('/admin/music', { maxRedirects: 0 })).status());
  await page.goto('/admin/login');
  await page.getByLabel('站长账号').fill('test-editor');
  await page.getByLabel('密码', { exact: true }).fill(process.env.YUNYUE_TEST_PASSWORD!);
  await page.getByRole('button', { name: '登录创作间' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto('/admin/music');
  await page.getByRole('link', { name: '音源管理与搜索' }).click();
  await expect(
    page.getByRole('group', { name: '音乐工作区' }).getByRole('link', { name: '音源管理与搜索' }),
  ).toHaveAttribute('aria-current', 'page');
  const membership = page.locator('.source-membership');
  await membership.locator('summary').click();
  await expect(membership).toContainText('未配置有效的酷狗账号');
  await expect(membership.getByRole('button', { name: '核实并续领' })).toHaveCount(0);
  const settings = page.locator('.source-policy'),
    upload = page.locator('.source-upload');
  // An unavailable source must stay private, expose a usable error and be removable.
  const code = `lx.on('request',({action,info})=>{
    if(action==='search')return {list:[{id:'native-id',name:info.text+'原生结果',singer:'验收歌手',duration:180}]};
    throw Error('fixture-private-content');
  }); lx.send('inited',{sources:{wy:{actions:['search','musicUrl'],qualitys:['320k']}}});`;
  await page.getByRole('button', { name: '导入音源文件' }).click();
  await upload
    .locator('input[type=file]')
    .setInputFiles({ name: '验收音源.js', mimeType: 'text/javascript', buffer: Buffer.from(code) });
  await upload.getByRole('button', { name: '导入文件' }).click();
  await expect(upload.getByRole('status')).toContainText('已导入');
  await page.getByRole('dialog', { name: '导入音源文件' }).getByRole('button', { name: '关闭' }).click();
  const record = page
    .locator('.source-file')
    .filter({ has: page.getByRole('heading', { name: '验收音源' }) });
  await record.getByRole('button', { name: '检查并试播' }).click();
  await expect(record.getByRole('status')).toContainText('试播取址失败');

  await expect(page.locator('.source-entry[aria-pressed=true]')).toContainText('未取到地址');
  await record.getByRole('combobox', { name: '试播曲目' }).click();
  await page.getByRole('option').nth(1).click();
  await expect(page.locator('.source-entry[aria-pressed=true]')).toContainText('未测试');
  await expect(record.getByRole('status')).toHaveCount(0);
  async function choose(name: string) {
    if (!(await settings.locator('form').isVisible())) await settings.locator('summary').click();
    await settings.getByRole('combobox', { name: '首选音源' }).click();
    await page.getByRole('option', { name, exact: true }).click();
    await settings.getByRole('button', { name: '保存', exact: true }).click();
    await expect(settings.locator(':scope > form').first().getByRole('status')).toContainText('已更新');
  }
  await choose('验收音源');
  await page.reload();
  await expect(settings.locator('summary')).toContainText('验收音源');
  const id = await page.locator('select[name=track] option').first().getAttribute('value');
  const response = await page.request.get('/api/music/' + id + '?quality=high');
  expect(response.status()).toBe(502);
  expect((await response.json()).error).toContain('文件音源');
  expect(await page.content()).not.toContain('fixture-private-content');
  await choose('跟随部署设置 · 酷狗账号优先');
  // The previous form could return identical platform results and discard the chosen file on add.
  await page.getByRole('combobox', { name: '搜索音源' }).click();
  await expect(page.getByRole('option', { name: '网易云音乐' })).toHaveCount(0);
  await page.getByRole('option', { name: '星海 · 内置' }).click();
  const catalog = page.getByRole('combobox', { name: '搜索曲库' });
  await catalog.click();
  await expect(page.getByRole('option')).toHaveText(['酷狗音乐','网易云音乐','QQ 音乐','酷我音乐','咪咕音乐']);
  await page.getByRole('option', { name: 'QQ 音乐' }).click();
  await expect(catalog).toContainText('QQ 音乐');
  await page.getByRole('combobox', { name: '搜索音源' }).click();
  await page.getByRole('option', { name: '验收音源', exact: true }).click();
  await expect(catalog).toContainText('网易云音乐');
  await catalog.click();
  await expect(page.getByRole('option')).toHaveText(['网易云音乐']);
  await catalog.press('Escape');
  await page.getByRole('searchbox').fill('月光');
  await page.getByRole('button', { name: '搜索', exact: true }).click();
  const row = page.locator('.catalog-results li').filter({ hasText: '月光原生结果' });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: '试听', exact: true }).click();
  await expect(row.getByRole('status')).toContainText('此音源暂时无法试听');
  await row.getByRole('button', { name: '加入歌单' }).click();
  await expect(row.getByText('已在歌单')).toBeVisible();
  const tracks = await (await page.request.get('/music')).text();
  expect(tracks).toContain('月光原生结果');
  const key = tracks.match(/lx:[a-f0-9]{64}/)?.[0];
  expect(key).toBeTruthy();
  const pinned = await page.request.get('/api/music/' + key);
  expect(pinned.status()).toBe(502);
  expect((await pinned.json()).error).toContain('所选音源');
  await page.goto('/admin/music');
  await page.getByRole('link', { name: '音源管理与搜索' }).click();
  const removable = record;
  page.once('dialog', (dialog) => dialog.accept());
  await removable.getByRole('button', { name: '移除文件' }).click();
  await expect(removable).toHaveCount(0);
  expect((await page.request.get('/api/music/' + key)).status()).toBe(410);
  await page.getByRole('link', { name: '曲库管理' }).click();
  const added = page.locator('.track-list a').filter({ hasText: '月光原生结果' });
  await added.click();
  await expect(page.locator('.track-detail h2')).toHaveText('月光原生结果');
  page.once('dialog', (dialog) => dialog.accept());
  await page.locator('.track-detail').getByText('删除曲目', { exact: true }).click();
  await page.locator('.track-detail').getByRole('button', { name: '删除此项' }).click();
  await expect(added).toHaveCount(0);
});
