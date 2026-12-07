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
  const settings = page
    .locator('details')
    .filter({ has: page.locator('summary').getByText('音源管理', { exact: true }) });
  await settings.locator(':scope > summary').click();
  const upload = settings
    .locator('details')
    .filter({ has: page.getByText('导入音源文件', { exact: true }) });
  await upload.locator('summary').click();
  // An unavailable source must stay private, expose a usable error and be removable.
  const code = `lx.on('request',({action,info})=>{
    if(action==='search')return {list:[{id:'native-id',name:info.text+'原生结果',singer:'验收歌手',duration:180}]};
    throw Error('fixture-private-content');
  }); lx.send('inited',{sources:{wy:{actions:['search','musicUrl'],qualitys:['320k']}}});`;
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

  async function choose(name: string) {
    await settings.getByRole('combobox', { name: '首选音源' }).click();
    await page.getByRole('option', { name, exact: true }).click();
    await settings.getByRole('button', { name: '保存', exact: true }).click();
    await expect(settings.locator(':scope > div > form').first().getByRole('status')).toContainText(
      '已更新',
    );
  }
  await choose('验收音源');
  await page.reload();
  await expect(settings.locator(':scope > summary')).toContainText('验收音源');
  const id = await page.locator('select[name=track] option').first().getAttribute('value');
  const response = await page.request.get('/api/music/' + id + '?quality=high');
  expect(response.status()).toBe(502);
  expect((await response.json()).error).toContain('文件音源');
  expect(await page.content()).not.toContain('fixture-private-content');
  await settings.locator(':scope > summary').click();
  await choose('跟随部署设置 · 酷狗账号优先');
  // The previous form could return identical platform results and discard the chosen file on add.
  await page.getByRole('combobox', { name: '搜索音源' }).click();
  await expect(page.getByRole('option', { name: '网易云音乐' })).toHaveCount(0);
  await page.getByRole('option', { name: '验收音源', exact: true }).click();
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
  await settings.locator(':scope > summary').click();
  const removable = settings
    .locator('details')
    .filter({ has: page.getByRole('button', { name: '移除文件', includeHidden: true }) });
  await removable.locator(':scope > summary').click();
  page.once('dialog', (dialog) => dialog.accept());
  await removable.getByRole('button', { name: '移除文件' }).click();
  await expect(removable).toHaveCount(0);
  expect((await page.request.get('/api/music/' + key)).status()).toBe(410);
  const added = page
    .locator('details')
    .filter({ has: page.locator('summary').getByText('月光原生结果', { exact: true }) });
  await added.locator('summary').click();
  page.once('dialog', (dialog) => dialog.accept());
  await added.getByRole('button', { name: '删除此项' }).click();
  await expect(added).toHaveCount(0);
});
