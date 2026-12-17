import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { createHmac } from 'node:crypto';
import { kugouPlayback } from '../src/components/public/kugou-playback';
const require = createRequire(import.meta.url);

test('默认酷狗极高只签发完整同录音，拒绝试听、低档、截断和外部地址，且共享并发取址', async t => {
  const env = { ...process.env };
  t.after(() => { process.env = env; });
  process.env.KUGOU_MUSIC_COOKIE_JSON = JSON.stringify({ token: 'isolated-test' });
  process.env.MUSIC_DELIVERY_KEY = 'ab'.repeat(32);
  process.env.MUSIC_STREAM_ORIGIN = 'https://audio.yunyuesama.cn';
  const songPath = require.resolve('kugoumusicapi/module/song_url.js');
  const catalogPath = require.resolve('kugoumusicapi/module/privilege_lite.js');
  require(songPath); require(catalogPath);
  let calls = 0;
  let body: Record<string, unknown>;
  let size = 6422480;
  t.mock.method(require.cache[catalogPath]!, 'exports', async () => ({ body: { data: [{ quality: '320', hash: 'a'.repeat(32) }] } }));
  t.mock.method(require.cache[songPath]!, 'exports', async (params: Record<string, unknown>) => {
    calls++; assert.equal(params.quality, '320'); assert.equal(params.free_part, false);
    return { body };
  });
  t.mock.method(globalThis, 'fetch', async (_url: Parameters<typeof fetch>[0], options?: RequestInit) => {
    assert.equal(options?.method, 'HEAD');
    return new Response(null, { status: 206, headers: { 'content-type': 'application/octet-stream', 'content-range': 'bytes 0-0/' + size } });
  });
  const good = { url: ['http://fs.youthandroid2.kugou.com/test.mp3'], extName: 'mp3', bitRate: 320000, fileSize: 6422480, timeLength: 160 };
  body = good;
  assert.equal(await kugouPlayback('unpublished'), undefined);
  assert.equal(calls, 0);
  const [first, second] = await Promise.all([kugouPlayback('1809646618'), kugouPlayback('1809646618')]);
  assert.equal(first?.durationMs, 160562);
  assert.deepEqual(first, second); assert.equal(calls, 1);
  const url = new URL(first!.url);
  assert.equal(url.origin, 'https://audio.yunyuesama.cn');
  const ticket = url.searchParams.get('ticket')!;
  assert.equal(url.searchParams.get('signature'), createHmac('sha256', Buffer.from(process.env.MUSIC_DELIVERY_KEY, 'hex')).update(ticket).digest('base64url'));
  const payload = JSON.parse(Buffer.from(ticket, 'base64url').toString());
  assert.equal(payload.id, 'D89573BA09B50EEE2D3C3DA4F8EA1395');
  assert.equal(payload.size, size); assert.equal(payload.quality, '320 kbps');
  assert.ok(!ticket.includes('isolated-test'));
  // A second reader can hit the server cache after the browser's one-second
  // validity margin has already elapsed, including on a reload.
  const clock = t.mock.method(Date, 'now', () => first!.expiresAt - 500);
  const renewed = await kugouPlayback('1809646618');
  assert.ok(renewed!.expiresAt > Date.now() + 1000);
  assert.equal(calls, 2);
  clock.mock.restore();
  for (const invalid of [{ free_part: true }, { is_free_part: true }, { bitRate: 128000 }, { bitRate: undefined }, { timeLength: 30 }, { url: ['http://example.com/private'] }, { extName: 'flac' }]) {
    body = { ...good, ...invalid };
    await assert.rejects(kugouPlayback('1809646618', true), /完整极高音质/);
  }
  body = { ...good, fileSize: 12453274, timeLength:303.88 };
  const main = await kugouPlayback('501638',true);
  assert.equal(JSON.parse(Buffer.from(new URL(main!.url).searchParams.get('ticket')!, 'base64url').toString()).offset,295888);
  body = { ...good, fileSize: 1200000 };
  await assert.rejects(kugouPlayback('1809646618', true), /完整极高音质/);
  // The previous fixture only returned one address. A failed TLS connection
  // to the preferred CDN used to discard a valid same-recording backup as well.
  body = { ...good, url: ['https://fsandroid.tx.kugou.com/test.mp3'], backupUrl: good.url };
  const head = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('network'); });
  assert.equal(new URL((await kugouPlayback('1809646618', true))!.url).origin, 'https://audio.yunyuesama.cn');
  head.mock.restore();
  t.mock.method(globalThis, 'fetch', async () => new Response(null, {status:403}));
  await assert.rejects(kugouPlayback('1809646618', true), /完整极高音质/);
});
