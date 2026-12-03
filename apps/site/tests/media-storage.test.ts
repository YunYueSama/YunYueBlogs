import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mediaStore, storeAndRegister } from '../src/components/admin/media-storage';

test('R2 signs writes and returns the media domain, then removes an object if registration fails', async () => {
  Object.assign(process.env, {
    R2_ACCOUNT_ID: 'a'.repeat(32),
    R2_BUCKET_NAME: 'demo-bucket',
    R2_ACCESS_KEY_ID: 'test-access',
    R2_SECRET_ACCESS_KEY: 'test-secret',
    MEDIA_PUBLIC_BASE_URL: 'https://media.example.test',
  });
  const objects = new Map<string, Buffer>(),
    calls: string[] = [];
  const server = createServer(async (request, response) => {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const body = Buffer.concat(chunks);
      assert.match(
        String(request.headers.authorization),
        /AWS4-HMAC-SHA256 Credential=test-access\/\d{8}\/auto\/s3\/aws4_request/,
      );
      assert.equal(
        request.headers['x-amz-content-sha256'],
        createHash('sha256').update(body).digest('hex'),
      );
      const key = request.url!;
      calls.push(request.method + ' ' + key);
      if (request.method === 'PUT') {
        assert.equal(request.headers['content-type'], 'image/webp');
        assert.match(request.headers['cache-control'] || '', /immutable/);
        objects.set(key, body);
      } else if (request.method === 'DELETE') {
        objects.delete(key);
      } else throw new Error('unexpected method');
      response.writeHead(200).end();
    } catch {
      response.writeHead(400).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const binding = server.address();
  assert.ok(binding && typeof binding === 'object');
  const local = 'http://127.0.0.1:' + binding.port;
  const transport: typeof fetch = async (input, init) => {
    assert.ok(input instanceof Request);
    const signed = new URL(input.url);
    assert.equal(signed.hostname, 'a'.repeat(32) + '.r2.cloudflarestorage.com');
    return fetch(local + signed.pathname, {
      method: input.method,
      headers: input.headers,
      body: input.method === 'PUT' ? await input.arrayBuffer() : undefined,
      signal: init?.signal,
    });
  };
  try {
    const store = mediaStore(transport),
      bytes = Buffer.from('public image');
    let recorded = '';
    const url = await storeAndRegister(store, 'one.webp', bytes, async (value) => {
      recorded = value;
    });
    assert.equal(url, 'https://media.example.test/uploads/one.webp');
    assert.equal(recorded, url);
    assert.deepEqual(objects.get('/demo-bucket/uploads/one.webp'), bytes);
    await assert.rejects(
      () =>
        storeAndRegister(store, 'two.webp', bytes, async () => {
          throw new Error('registration failed');
        }),
      /已回收/,
    );
    assert.equal(objects.has('/demo-bucket/uploads/two.webp'), false);
    assert.deepEqual(calls, [
      'PUT /demo-bucket/uploads/one.webp',
      'PUT /demo-bucket/uploads/two.webp',
      'DELETE /demo-bucket/uploads/two.webp',
    ]);
    const interrupted = mediaStore(async (input, init) => {
      const response = await transport(input, init);
      if (input instanceof Request && input.method === 'PUT')
        throw new Error('response lost after upstream write');
      return response;
    });
    let registered = false;
    await assert.rejects(
      () =>
        storeAndRegister(interrupted, 'three.webp', bytes, async () => {
          registered = true;
        }),
      /未确认/,
    );
    assert.equal(registered, false);
    assert.equal(objects.has('/demo-bucket/uploads/three.webp'), false);
  } finally {
    server.close();
    await once(server, 'close');
  }
});
