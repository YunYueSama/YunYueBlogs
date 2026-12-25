import { test } from 'node:test';
import { mp3Sample } from './mp3-sample';
import { strict as assert } from 'node:assert';
import { createXinghaiPlayback } from '../src/components/public/xinghai-playback';

const track = { id: '123', title: '测试曲', artist: '测试歌手', durationMs: 160000 };
function upstream(rate = 320, size = 6400000, reported = 320) {
  const calls = { token: 0, resolve: 0, media: 0 };
  const load: typeof fetch = async (input, options) => {
    const url = String(input);
    if (url.includes('token.php')) { calls.token++; return Response.json({ data: { token: 'fixture-token' } }); }
    if (url.includes('/lx/api/')) {
      calls.resolve++;
      assert.equal(new Headers(options?.headers).get('X-Token'), 'fixture-token');
      return Response.json({ code: 200, br: reported, url: 'http://m701.music.126.net/fixture.mp3' });
    }
    calls.media++;
    assert.equal(new URL(url).protocol, 'https:');
    const data = mp3Sample(rate === 320 ? 320 : 128);
    return new Response(data, { status: 206, headers: { 'content-range': `bytes 0-4095/${size}`, 'content-length': '4096' } });
  };
  return { calls, load };
}

test('concurrent selections share token and verified address, renewal keeps the token', async () => {
  const { calls, load } = upstream(); let now = 1000;
  const resolve = createXinghaiPlayback(load, () => now);
  assert.equal(resolve.hasFreshToken(), false);
  const [a,b] = await Promise.all([resolve(track), resolve(track)]);
  assert.equal(resolve.hasFreshToken(), true);
  assert.equal(a.url,b.url); assert.equal(a.quality,'320 kbps');
  assert.deepEqual(calls,{token:1,resolve:1,media:1});
  await resolve({...track,id:'456'});
  assert.equal(calls.token,1);
  now += 120000;
  await resolve(track);
  assert.deepEqual(calls,{token:1,resolve:3,media:3});
  now += 120000;
  assert.equal(resolve.hasFreshToken(), false);
  await resolve(track);
  assert.equal(calls.token, 2);
});

test('a measured 320002 bps recording uses direct playback only after frame and duration verification', async () => {
  const good = upstream(320,6400000,320002);
  assert.equal((await createXinghaiPlayback(good.load)(track)).quality, '320 kbps');
  for (const bad of [upstream(128,6400000,320002), upstream(320,1200000,320002)]) {
    await assert.rejects(createXinghaiPlayback(bad.load)(track), /source_quality_unavailable/);
    assert.equal(bad.calls.media, 1);
  }
});

test('actual downgraded MP3 and short preview cannot pass a claimed 320k response', async () => {
  for (const fixture of [upstream(128),upstream(320,1200000)]) {
    const resolve = createXinghaiPlayback(fixture.load);
    await assert.rejects(resolve(track), /source_quality_unavailable/);
    await assert.rejects(resolve(track), /source_quality_unavailable/);
    assert.equal(fixture.calls.resolve,2,'failed addresses must not stay cached');
  }
});

test('provider cannot redirect audio verification to an arbitrary host', async () => {
  let media = 0;
  const resolve = createXinghaiPlayback(async input => {
    if (String(input).includes('token.php')) return Response.json({data:{token:'fixture'}});
    if (String(input).includes('/lx/api/')) return Response.json({code:200,br:320,url:'https://localhost/private'});
    media++; return new Response();
  });
  await assert.rejects(resolve(track),/source_quality_unavailable/);
  assert.equal(media,0);
});

// The normal media fixture always supplies Content-Length; real chunked responses may not.
test('oversized chunked media verification is cancelled instead of buffering the song', async () => {
  const fixture = upstream();
  let cancelled = false;
  const resolve = createXinghaiPlayback(async (input, options) => {
    if (!String(input).includes('.music.126.net')) return fixture.load(input, options);
    return new Response(new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array(8192)); },
      cancel() { cancelled = true; },
    }), {status:206, headers:{'content-range':'bytes 0-8191/6400000'}});
  });
  await assert.rejects(resolve(track), /source_media_unavailable/);
  assert.equal(cancelled,true);
});
