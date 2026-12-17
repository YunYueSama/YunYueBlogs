import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

// The browser suite supplies mock addresses. Exercise the public route with a
// pinned search result and the same inherited site policy as older tracks.
test('指定星海的录音沿用部署备用策略，已关闭或没有匹配极高版时不请求账号', async t => {
  const env = { ...process.env };
  t.after(() => { process.env = env; });
  process.env.MUSIC_PLAYBACK_PROVIDER = 'xinghai';
  process.env.KUGOU_MUSIC_COOKIE_JSON = JSON.stringify({ userid: 'fixture' });
  const require = createRequire(import.meta.url);
  t.mock.method(require('next/cache'), 'unstable_cache', (read: () => unknown) => read);
  t.mock.method(require('next/server'), 'after', (work: () => Promise<void>) => { void work(); });
  const settings = { musicProvider: 'deployment', musicAccountFallback: true };
  const recording = {
    channel: 'kugou', id: 'A'.repeat(32), highHash: 'B'.repeat(32), provider: 'xinghai',
    durationMs: 227000, albumId: '123', albumAudioId: '456',
  };
  const shared = globalThis as typeof globalThis & { yunyuePrisma?: unknown };
  const previous = shared.yunyuePrisma;
  t.after(() => { shared.yunyuePrisma = previous; });
  shared.yunyuePrisma = {
    siteSetting: { findUnique: async () => settings },
    musicSourceFile: { findUnique: async () => null },
    track: { findFirst: async () => ({
      title: '测试曲', artist: '歌手', album: '', sourcePlatform: recording.channel,
      sourceId: recording.id, catalogRecording: JSON.stringify(recording),
    }) },
  };
  const media = 'https://fsandroid.tx.kugou.com/test.mp3';
  const sdk = require.resolve('kugoumusicapi/module/song_url.js');
  require(sdk);
  const calls: string[] = [];
  t.mock.method(require.cache[sdk]!, 'exports', async ({hash}: {hash:string}) => {
    calls.push(hash);
    return { body: { url: [media], bitRate: 320000, extName: 'mp3', timeLength: 227, fileSize: 9080000 } };
  });
  t.mock.method(globalThis, 'fetch', async (url: RequestInfo | URL, init?: RequestInit) => {
    if (String(url) === media && init?.method === 'HEAD') return new Response(null, {
      status: 206, headers: { 'content-range': 'bytes 0-0/9080000', 'content-type': 'audio/mpeg' },
    });
    return Response.json({ code: 503 }, {status: 503});
  });
  const { GET } = await import('../src/app/api/music/[id]/route');
  const play = (extra = '') => GET(
    new Request('https://example.org/api/music/track?quality=high&renewal=1796000000000' + extra),
    { params: Promise.resolve({id:'track'}) },
  );
  const recovered = await play();
  assert.equal(recovered.status, 200);
  assert.equal(recovered.headers.get('X-Music-Source'), 'kugou');
  const data = await recovered.json();
  assert.equal(data.url, media);
  assert.equal(data.quality, '320 kbps');
  assert.equal(data.fallback, undefined);
  assert.deepEqual(calls, [recording.highHash]);
  // Saving the deployment preset clears the hidden manual checkbox.
  settings.musicAccountFallback = false;
  assert.equal((await play('&provider=account')).status, 200);
  assert.equal(calls.length, 2);

  settings.musicProvider = 'xinghai';
  assert.equal((await play()).status, 502);
  assert.equal((await play('&provider=account')).status, 409);
  settings.musicAccountFallback = true;
  recording.provider = 'file:' + 'c'.repeat(64);
  assert.equal((await play()).status, 410);
  recording.provider = 'xinghai';
  recording.highHash = 'invalid';
  assert.equal((await play()).status, 502);
  assert.equal((await play('&provider=account')).status, 409);
  recording.highHash = 'B'.repeat(32);
  delete process.env.KUGOU_MUSIC_COOKIE_JSON;
  assert.equal((await play('&provider=account')).status, 409);
  assert.equal(calls.length, 2);
});
