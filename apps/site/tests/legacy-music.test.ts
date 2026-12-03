import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  compatibilityRequest,
  fetchPublishedMetadata,
} from '../src/components/public/legacy-music';

const track = { source: 'netease', id: '3100001', name: '测试原曲', artist: '测试', album: '现场' };
const base = 'https://yunyuesama.cn/api/music';
test('其余四首已核验人声使用真实 KRC，并采用同时间轴译文', async () => {
  const recordings = {
    '501886': '8578305421A1E4BFF2EC3B1EEBDCF9DB',
    '3346496288': 'B4964716291A62270B97036AD593C6E9',
    '3437047695': 'CF3056331EDFDF10D39CDA80B949B76B',
    '3437047696': '2155371FC8FE62B3AA3D3CD20D960ED4',
  };
  for (const [id, hash] of Object.entries(recordings)) {
    const target = compatibilityRequest(base, { ...track, id }, 'high', true);
    assert.equal(JSON.parse(target.searchParams.get('tracks')!)[1]?.id, hash);
    const native = { id: 'netease:' + id, lyricSource: 'netease', lrc: '[00:08.37]夜空', translationLrc: '[00:08.37]Night sky' };
    const precise = { id: 'kugou:' + hash, lyricSource: 'kugou-krc', lrc: '[8820,1000]<0,500,0>夜<500,500,0>空', translationLrc: '[00:08.82]Night sky' };
    const result = await fetchPublishedMetadata(target, native.id, async () => Response.json([native, precise]));
    assert.equal(result.row?.lrc, precise.lrc);
    assert.equal(result.row?.translationLrc, precise.translationLrc);
    assert.equal(result.row?.lyricSource, 'kugou-krc');
    const fallback = await fetchPublishedMetadata(target, native.id, async () => Response.json([native]));
    assert.equal(fallback.row?.lrc, native.lrc);
  }
});
function ticket(id: string, exp: number) {
  const url = new URL('https://resolver.example/public/music/play');
  url.searchParams.set(
    'ticket',
    Buffer.from(JSON.stringify({ action: 'play', track: { id }, exp })).toString('base64url'),
  );
  url.searchParams.set('signature', 'isolated-fixture');
  return url.href;
}
test('原曲签发沿用 catalog，取歌词不会签发；并发、短缓存和过期票仅按契约复用', async () => {
  const from = compatibilityRequest(base, track, 'high', false);
  assert.equal(from.origin, 'https://yunyue-blog.vercel.app');
  assert.equal(
    compatibilityRequest('https://music.example/api/music', track, 'high', false).origin,
    'https://music.example',
  );
  assert.equal(from.searchParams.get('catalog'), 'true');
  assert.equal(from.searchParams.get('compat'), 'mp3');
  assert.deepEqual(JSON.parse(from.searchParams.get('tracks')!), [track]);
  const lyric = compatibilityRequest(base, track, 'high', true);
  assert.equal(lyric.searchParams.get('lyrics'), 'true');
  assert.equal(lyric.searchParams.has('catalog'), false);
  assert.equal(lyric.searchParams.has('quality'), false);
  let now = 1_800_000_000_000,
    calls = 0;
  const published = 'netease:' + track.id;
  const load = async () => {
    calls++;
    return Response.json([{ id: published, url: ticket(track.id, Math.floor(now / 1000) + 600) }], {
      headers: { 'Cache-Control': 'public, max-age=15, s-maxage=30' },
    });
  };
  const read = () => fetchPublishedMetadata(from, published, load, () => now);
  const [a, b] = await Promise.all([read(), read()]);
  assert.equal(calls, 1);
  assert.equal(a.row?.url, b.row?.url);
  assert.equal(a.shareUntil, now + 30_000);
  now += 29_000;
  await read();
  assert.equal(calls, 1);
  now += 2_000;
  await read();
  assert.equal(calls, 2);
  const shorter = { ...track, id: '3100002' },
    shortKey = 'netease:' + shorter.id;
  const short = await fetchPublishedMetadata(
    compatibilityRequest(base, shorter, 'lossless', false),
    shortKey,
    async () =>
      Response.json([{ id: shortKey, url: ticket(shorter.id, Math.floor(now / 1000) + 34) }], {
        headers: { 'Cache-Control': 'public, max-age=30' },
      }),
    () => now,
  );
  assert.equal(short.shareUntil, now + 4_000);
});
test('上游失败不在本地缓存，未公开授权的兼容地址不会共享', async () => {
  const item = { ...track, id: '3100003' },
    key = 'netease:' + item.id;
  const target = compatibilityRequest(base, item, 'high', false);
  let calls = 0;
  const load = async () => {
    calls++;
    return calls === 1
      ? new Response(null, { status: 503 })
      : Response.json([{ id: key, url: 'https://media.example/song.mp3' }], {
          headers: { 'Cache-Control': 'private, no-store' },
        });
  };
  assert.equal((await fetchPublishedMetadata(target, key, load)).status, 503);
  assert.equal((await fetchPublishedMetadata(target, key, load)).shareUntil, 0);
  assert.equal((await fetchPublishedMetadata(target, key, load)).shareUntil, 0);
  assert.equal(calls, 3);
});

test('已匹配录音仅在原站普通歌词时采用真实逐词原文，并保留站长覆盖', async () => {
  const item = { ...track, id: '1809646618' };
  const key = 'netease:' + item.id;
  const target = compatibilityRequest(base, item, 'high', true);
  const [, match] = JSON.parse(target.searchParams.get('tracks')!);
  assert.equal(match.source, 'kugou');
  const timed = '[3000,2000]<0,100,0>微<100,1900,0>光';
  const read = async (lyricSource: string, lrc: string) =>
    (await fetchPublishedMetadata(target, key, async () => Response.json([
      { id: key, lrc, lyricSource, translationLrc: '[00:03]light' },
      { id: 'kugou:' + match.id, lyricSource: 'kugou-krc', lrc: timed },
    ]))).row;
  assert.equal((await read('netease', '[00:03]微光'))?.lrc, timed);
  assert.equal((await read('netease', '[00:00.42]制作人：录音室\n[00:03]微光'))?.lrc,
    timed + '\n[00:00.42]制作人：录音室');
  assert.equal((await read('netease', '[00:03]微光'))?.translationLrc, '[00:03]light');
  assert.equal((await read('local-override', '[00:03]手写'))?.lrc, '[00:03]手写');
  assert.equal((await read('netease', '[3100,100](3100,100,0)微'))?.lrc, '[3100,100](3100,100,0)微');
  const custom = compatibilityRequest('https://music.example/api/music', item, 'high', true);
  assert.deepEqual(JSON.parse(custom.searchParams.get('tracks')!), [item]);
});

test('原歌单的两次校验并发，签发缺少目标歌曲时不返回已准备的地址', async (t) => {
  const item = { ...track, id: '3100099' };
  const key = 'netease:' + item.id;
  const target = compatibilityRequest(base, item, 'high', false);
  const canonical = 'https://admin.yunyuesama.cn/public/music/play?catalog=published&track=' + key;
  let completeSigner!: (res: Response) => void;
  const signer = new Promise<Response>((resolve) => { completeSigner = resolve; });
  const requests: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: URL) => {
    const url = new URL(input);
    requests.push(url.searchParams.get('track') || '');
    return Response.json({ url: 'https://m1.music.126.net/test.mp3', expiresAt: Date.now() + 30000 });
  });
  const pending = fetchPublishedMetadata(target, key, () => signer, Date.now, canonical);
  assert.deepEqual(requests, [key]);
  completeSigner(Response.json([]));
  const result = await pending;
  assert.equal(result.status, 404);
  assert.equal(result.row, undefined);
  assert.equal(result.shareUntil, 0);
});
