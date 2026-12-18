import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import {
  originalAddress,
  mediaAddress,
  originalWorker,
  verifiedDestination,
} from '../src/components/public/original-playback';
import { addressPath, playbackAddress, prepareOnEntry } from '../src/components/public/prepare-playback';
import { resolvePublishedNetease } from '../src/components/public/published-netease';

const id = '501638';
test('只在已绑定边缘路由的博客域名复用签名音频连接，直连和预览站不变', () => {
  const origin = 'https://yunyuesama.cn';
  const path = '/public/music/stream?ticket=a%2Bb&signature=abc';
  const remote = 'https://audio.yunyuesama.cn' + path;
  assert.equal(mediaAddress(remote, origin), path);
  assert.equal(mediaAddress(remote, 'https://preview.example'), remote);
  for (const url of ['https://audio.yunyuesama.cn/health', 'https://cdn.kugou.com' + path,
    'https://audio.yunyuesama.cn/public/music/stream?ticket=missing']) {
    assert.equal(mediaAddress(url, origin), url);
  }
});
const canonical = originalWorker + '?catalog=' + 'a'.repeat(64) + '&track=netease%3A' + id;
const track = {
  id: 'netease:' + id,
  legacyKey: 'netease:' + id,
  title: '测试录音',
  artist: '测试',
  album: '',
  quality: 'high' as const,
  coverUrl: '',
  adjustable: true,
  originalPlayback: canonical,
  originalQuality: '320k' as const,
};

test('原歌单复用正式域已有的准备结果，保留原播放入口并直接报告拒绝原因', async () => {
  const g = globalThis as unknown as {
    location: { origin: string };
    window: {
      yunyueTrackPreparation?: { path: string; started: number; result: Promise<Response | null> };
    };
  };
  g.location = { origin: 'https://yunyuesama.cn' };
  g.window = {};
  assert.equal(originalAddress(track, 'high'), canonical);
  assert.equal(originalAddress(track, 'standard'), undefined);
  assert.equal(originalAddress(track, 'lossless'), undefined);
  const song = 'https://m801.music.126.net/test.mp3';
  g.window.yunyueTrackPreparation = {
    path: canonical,
    started: Date.now(),
    result: Promise.resolve(Response.json({ url: song, expiresAt: Date.now() + 60000 })),
  };
  assert.equal((await playbackAddress(canonical, new AbortController().signal)).url, song);
  assert.equal((await playbackAddress(canonical, new AbortController().signal)).url, canonical);
  g.location.origin = 'https://preview.example';
  assert.equal(originalAddress(track, 'high'), undefined);
  assert.equal(verifiedDestination('https://unrelated.example/file'), undefined);
  for (const status of [403, 429]) {
    g.window.yunyueTrackPreparation = {
      path: canonical,
      started: Date.now(),
      result: Promise.resolve(Response.json({}, { status })),
    };
    await assert.rejects(
      playbackAddress(canonical, new AbortController().signal, '/api/music/test'),
      /限制|未授权/,
    );
  }
});

test('冷切歌只取一次完整地址，手动刷新传递同一标记，慢准备成功直接使用 CDN', async (t) => {
  (globalThis as unknown as { window: Partial<Window> }).window = {};
  const fallback = '/api/music/test?quality=high';
  const song = 'https://m801.music.126.net/test.mp3';
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    calls.push(String(input));
    return Response.json({ url: song, quality: '320 kbps' });
  });
  const signal = new AbortController().signal;
  assert.equal((await playbackAddress(canonical, signal, fallback)).url, song);
  assert.equal((await playbackAddress(canonical + '&renewal=1796000000000', signal, fallback)).url, song);
  assert.deepEqual(calls, [fallback, fallback + '&renewal=1796000000000']);
  window.yunyueTrackPreparation = {
    path: canonical,
    started: Date.now(),
    result: new Promise((resolve) => setTimeout(() =>
      resolve(Response.json({ url: song, expiresAt: Date.now() + 60000 })), 250)),
  };
  assert.deepEqual(await playbackAddress(canonical, signal, fallback), { url: song, original: canonical });
  assert.equal(calls.length, 2);
});

test('正式域初访预备默认曲，恢复上次的非默认曲会与点击共享同一次完整取址', async (t) => {
  const song = 'https://m801.music.126.net/test.mp3';
  const first = canonical + '1';
  const rows = [['first', 'netease:1', true, first, '320k'], ['saved', 'netease:' + id, true, canonical, '320k']];
  t.mock.method(globalThis, 'fetch', () => assert.fail('点击重复请求了已经预备的曲目'));
  for (const saved of [false, true]) {
    const calls: string[] = [];
    const browser = {};
    (globalThis as unknown as { window: Partial<Window> }).window = browser;
    runInNewContext(prepareOnEntry, {
      URL, AbortSignal, AbortController, window: browser, location: {origin:'https://yunyuesama.cn'},
      navigator: {onLine:true}, document: {currentScript: {dataset: {tracks: JSON.stringify(rows), quality: 'high'}}},
      sessionStorage: {getItem: () => saved ? JSON.stringify({songId:'netease:' + id, quality: 'standard'}) : null},
      fetch: async (raw: string) => {
        calls.push(String(raw));
        return Response.json({url:song, expiresAt: Date.now() + 60000});
      },
    });
    const api = addressPath(saved ? 'saved' : 'first', 'high');
    assert.deepEqual(calls, [api]);
    assert.equal((await playbackAddress(api, new AbortController().signal)).url, song);
  }
});

test('服务端沿用旧公开修订、已授权曲目与刷新标记，权限失败只查原 Worker 一次', async () => {
  const ticket = new URL(originalWorker);
  ticket.searchParams.set(
    'ticket',
    Buffer.from(JSON.stringify({ action: 'play', track: { id, source: 'netease' } })).toString(
      'base64url',
    ),
  );
  let calls = 0;
  await assert.rejects(
    resolvePublishedNetease(
      ticket,
      id,
      'high',
      async (raw) => {
        calls++;
        const url = new URL(String(raw));
        assert.equal(url.origin, 'https://admin.yunyuesama.cn');
        assert.equal(url.searchParams.get('catalog'), 'a'.repeat(64));
        assert.equal(url.searchParams.get('track'), 'netease:' + id);
        assert.equal(url.searchParams.get('renewal'), '1796000000000');
        assert.equal(url.searchParams.get('prepare'), 'true');
        assert.equal(url.searchParams.has('ticket'), false);
        return Response.json({ code: 'forbidden' }, { status: 403 });
      },
      canonical,
      '1796000000000',
    ),
    { status: 403 },
  );
  assert.equal(calls, 1);
});
