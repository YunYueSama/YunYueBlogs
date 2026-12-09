import { test, expect } from './browser';
import sharp from 'sharp';

test('站长上传经解码的图片，公开链接能读取输出格式', async ({ page, request }) => {
  await page.goto('/admin/login');
  await page.getByLabel('站长账号').fill('test-editor');
  await page.getByLabel('密码', { exact: true }).fill(process.env.YUNYUE_TEST_PASSWORD!);
  await page.getByRole('button', { name: '登录创作间' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  const headers = { origin: new URL(page.url()).origin };
  const invalid = await page.request.post('/api/upload', {
    headers,
    multipart: {
      file: { name: 'invalid.png', mimeType: 'image/png', buffer: Buffer.from('not an image') },
    },
  });
  expect(invalid.status()).toBe(400);
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#08767c' } })
    .png()
    .toBuffer();
  const result = await page.request.post('/api/upload', {
    headers,
    multipart: { file: { name: '测试图.png', mimeType: 'image/png', buffer: png } },
  });
  expect(result.status()).toBe(201);
  const { url } = await result.json();
  expect(url).toMatch(/^\/uploads\/[\da-f-]{36}\.v2\.webp$/);
  const output = await request.get(url);
  expect(output.status()).toBe(200);
  expect(output.headers()['content-type']).toContain('image/webp');
  const thumbnail=await request.get(url.replace('.webp','.thumb.webp'));
  expect(thumbnail.ok()).toBe(true);
  expect((await sharp(await thumbnail.body()).metadata()).width).toBeLessThanOrEqual(480);
  expect((await sharp(await output.body()).metadata()).format).toBe('webp');
  await page.goto('/admin/media');
  await expect(page.getByText('测试图.png', { exact: true }).first()).toBeVisible();
  await page.getByRole('button',{name:'放大测试图.png',exact:true}).click();
  const details=page.getByRole('dialog',{name:'测试图.png',exact:true});
  await expect(details).toContainText('8 × 8 · WebP');
  await expect(details).toContainText('未找到直接引用');
  await details.getByRole('button',{name:'关闭',exact:true}).click();
  await expect(page.getByRole('button',{name:'放大测试图.png',exact:true})).toBeFocused();
});
