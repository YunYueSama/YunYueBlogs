import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { encryptToken, uploadImagebed } from '../src/lib/imagebed';

// Blob and R2 tests have deterministic paths and remote cleanup. This service
// allocates its own URL and has no remote deletion API.
test('图床只向固定上传地址发送凭据，登记真实公开 URL，拒绝跳转、错误地址和错误密钥', async () => {
  process.env.SESSION_SECRET = randomBytes(40).toString('hex');
  const token = randomBytes(24).toString('hex');
  const encrypted = encryptToken(token);
  assert.notEqual(encrypted, encryptToken(token));
  assert.throws(() => encryptToken('abc\ndef'));
  let stored = '';
  let calls = 0;
  const file = Buffer.from('webp fixture');
  const register = async (url: string) => {
    stored = url;
  };
  const post = (result: Response) =>
    uploadImagebed(encrypted, file, 'test.webp', register, async (url, init) => {
      calls++;
      assert.equal(url, 'https://tu.yunyuesama.cn/upload?uploadNameType=origin');
      assert.equal(init?.redirect, 'manual');
      assert.equal(new Headers(init.headers).get('authorization'), 'Bearer ' + token);
      const body = (init.body as FormData).get('file') as File;
      assert.equal(body.name, 'test.webp');
      assert.equal(body.type, 'image/webp');
      assert.deepEqual(Buffer.from(await body.arrayBuffer()), file);
      return result;
    });
  await assert.rejects(post(Response.redirect('https://example.org')), /未确认/);
  await assert.rejects(post(new Response(null, { status: 403 })), /拒绝/);
  for (const src of [
    '//example.org/file',
    'https://name@tu.yunyuesama.cn/file',
    '/',
    'http://tu.yunyuesama.cn/file',
    '/file?token=test',
  ])
    await assert.rejects(post(Response.json({ src })), /有效/);
  assert.equal(stored, '');
  const url = await post(Response.json([{ src: '/file/sample.webp' }]));
  assert.equal(url, 'https://tu.yunyuesama.cn/file/sample.webp');
  assert.equal(stored, url);
  await assert.rejects(
    uploadImagebed(
      encrypted,
      file,
      'test.webp',
      async () => {
        throw Error();
      },
      async () => Response.json({ publicUrl: url }),
    ),
    /已接收/,
  );
  const sent = calls;
  process.env.SESSION_SECRET = randomBytes(40).toString('hex');
  await assert.rejects(post(Response.json({ url })), /重新填写/);
  assert.equal(calls, sent);
});
