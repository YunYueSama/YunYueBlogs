import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mediaStore, storeAndRegister } from '../src/components/admin/media-storage';

test('Blob 登记可读的公开 URL，登记失败和写入后丢失响应都回收对应对象', async () => {
  const objects = new Map<string, Buffer>();
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://localhost');
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const bytes = Buffer.concat(chunks);
    if (req.method === 'GET') {
      const object = objects.get(url.pathname.slice(1));
      res.writeHead(object ? 200 : 404, { 'Content-Type': 'image/webp' }).end(object);
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'PUT') {
      const pathname = url.searchParams.get('pathname')!;
      assert.equal(req.headers['x-vercel-blob-access'], 'public');
      assert.equal(req.headers['x-content-type'], 'image/webp');
      assert.match(pathname, /^uploads\/[a-z-]+\.webp$/);
      objects.set(pathname, bytes);
      if (pathname === 'uploads/lost.webp') {
        res.destroy();
        return;
      }
      res.end(JSON.stringify({ url: base + '/' + pathname, pathname }));
      return;
    }
    assert.equal(req.method, 'POST');
    assert.equal(url.pathname, '/delete');
    const { urls } = JSON.parse(bytes.toString()) as { urls: string[] };
    for (const pathname of urls) objects.delete(pathname);
    res.end('{}');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const binding = server.address();
  assert.ok(binding && typeof binding === 'object');
  const base = 'http://127.0.0.1:' + binding.port;
  const settings = {
    R2_ACCOUNT_ID: '', R2_BUCKET_NAME: '', R2_ACCESS_KEY_ID: '', R2_SECRET_ACCESS_KEY: '',
    MEDIA_PUBLIC_BASE_URL: '', BLOB_STORE_ID: '', BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_fixture_local',
    VERCEL_BLOB_API_URL: base, VERCEL_BLOB_RETRIES: '0',
  };
  const previous = Object.fromEntries(Object.keys(settings).map((key) => [key, process.env[key]]));
  Object.assign(process.env, settings);
  try {
    const store = mediaStore();
    const bytes = Buffer.from('public picture');
    const registered: string[] = [];
    await storeAndRegister(store, 'cover.webp', bytes, async (url) => { registered.push(url); });
    assert.deepEqual(registered, [base + '/uploads/cover.webp']);
    assert.deepEqual(Buffer.from(await (await fetch(registered[0])).arrayBuffer()), bytes);
    await assert.rejects(
      storeAndRegister(store, 'rollback.webp', bytes, async () => { throw new Error('database unavailable'); }),
      /已回收/,
    );
    await assert.rejects(
      storeAndRegister(store, 'lost.webp', bytes, async () => { assert.fail('unconfirmed upload registered'); }),
      /未确认/,
    );
    assert.deepEqual([...objects.keys()], ['uploads/cover.webp']);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    server.close();
    await once(server, 'close');
  }
});
