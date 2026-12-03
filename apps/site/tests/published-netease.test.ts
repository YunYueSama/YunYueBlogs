import assert from 'node:assert/strict';
import test from 'node:test';
import { resolvePublishedNetease } from '../src/components/public/published-netease';

const id = '3200001';
const ticket = new URL('https://admin.yunyuesama.cn/public/music/play');
ticket.searchParams.set(
  'ticket',
  Buffer.from(JSON.stringify({ action: 'play', track: { source: 'netease', id } })).toString(
    'base64url',
  ),
);
ticket.searchParams.set('signature', 'isolated-test');
const cdn = 'https://m1.music.126.net/test-file.mp3';
const record = {
  id: Number(id),
  code: 200,
  url: cdn.replace('https:', 'http:'),
  time: 160000,
  size: 6400000,
  br: 320000,
  type: 'mp3',
  expi: 900,
};

function upstream(recording: Record<string, unknown>, log: string[]): typeof fetch {
  return async (input, options) => {
    const url = new URL(String(input));
    log.push((options?.method || 'GET') + ' ' + url.hostname);
    if (url.origin === ticket.origin)
      return Response.json({ code: 'music_upstream' }, { status: 502 });
    if (url.pathname.endsWith('/detail/'))
      return Response.json({ songs: [{ id: Number(id), duration: 160000 }] });
    if (url.hostname === 'music.163.com') return Response.json({ data: [recording] });
    assert.equal(url.href, cdn);
    assert.equal(options?.method, 'HEAD');
    assert.equal(new Headers(options?.headers).get('range'), 'bytes=0-0');
    return new Response(null, {
      status: 206,
      headers: { 'Content-Type': 'audio/mpeg', 'Content-Range': 'bytes 0-0/6400000' },
    });
  };
}

test('原票据正常时只查询一次；权限、预算和未启用来源不触发第二音源', async () => {
  let calls = 0;
  const ok = await resolvePublishedNetease(ticket, id, 'high', async () => {
    calls++;
    return Response.json({ url: cdn, expiresAt: Date.now() + 10000 });
  });
  assert.equal(ok.via, 'signer');
  assert.equal(calls, 1);
  for (const [status, code] of [
    [403, 'forbidden'],
    [429, 'budget_exceeded'],
    [503, 'music_unavailable'],
  ] as const) {
    calls = 0;
    await assert.rejects(
      resolvePublishedNetease(ticket, id, 'high', async () => {
        calls++;
        return Response.json({ code }, { status });
      }),
    );
    assert.equal(calls, 1);
  }
});

test('公开解析服务失败后核对录音与所选音质，仅用 HEAD 校验 CDN，拒绝试听、截断和其他曲目', async () => {
  const calls: string[] = [];
  const ok = await resolvePublishedNetease(ticket, id, 'high', upstream(record, calls));
  assert.deepEqual(
    { url: ok.url, quality: ok.quality, via: ok.via },
    { url: cdn, quality: '320 kbps', via: 'official' },
  );
  assert.deepEqual(calls, [
    'GET admin.yunyuesama.cn',
    'GET music.163.com',
    'GET music.163.com',
    'HEAD m1.music.126.net',
  ]);
  for (const changed of [
    { freeTrialInfo: { start: 0, end: 30 } },
    { time: 30000 },
    { size: 20000 },
    { id: 100 },
    { url: 'https://not-a-media-host.example/track' },
    { br: 128000 },
  ]) {
    const blocked: string[] = [];
    await assert.rejects(
      resolvePublishedNetease(ticket, id, 'high', upstream({ ...record, ...changed }, blocked)),
    );
    assert.equal(
      blocked.some((r) => r.startsWith('HEAD')),
      false,
    );
  }
  await assert.rejects(resolvePublishedNetease(ticket, id, 'lossless', upstream(record, [])));
});

test('签发方只提供 320 时标准档使用平台完整 128，不能把同一地址标为三种音质', async () => {
  const canonical = new URL(ticket);
  canonical.searchParams.set(
    'ticket',
    Buffer.from(
      JSON.stringify({
        action: 'play',
        track: { source: 'netease', id, durationMs: 160000 },
      }),
    ).toString('base64url'),
  );
  const load: typeof fetch = async (input, init) => {
    const u = new URL(String(input));
    if (u.origin === ticket.origin)
      return Response.json({ url: cdn, expiresAt: Date.now() + 30000 });
    if (u.href === cdn || u.pathname.endsWith('/std.mp3')) {
      assert.equal(init?.method, 'HEAD');
      return new Response(null, {
        status: 206,
        headers: {
          'content-type': 'audio/mpeg',
          'content-range': 'bytes 0-0/' + (u.href === cdn ? 6400000 : 2560000),
        },
      });
    }
    if (u.pathname.endsWith('/detail/'))
      return Response.json({ songs: [{ id: Number(id), duration: 160000 }] });
    assert.equal(u.searchParams.get('br'), '128000');
    return Response.json({
      data: [{ ...record, url: 'https://m1.music.126.net/std.mp3', br: 128000, size: 2560000 }],
    });
  };
  assert.equal((await resolvePublishedNetease(canonical, id, 'high', load)).quality, '320 kbps');
  const standard = await resolvePublishedNetease(canonical, id, 'standard', load);
  assert.equal(standard.quality, '128 kbps');
  assert.notEqual(standard.url, cdn);
});

test('原站提供同录音的完整标准音质时按实际回退，拒绝另一录音或短片', async () => {
  const canonical = new URL(ticket);
  const track = {
    source: 'netease',
    id,
    name: '云月',
    artist: '甲、乙',
    album: '原唱',
    durationMs: 160000,
  };
  canonical.searchParams.set(
    'ticket',
    Buffer.from(JSON.stringify({ action: 'play', track })).toString('base64url'),
  );
  const previous = {
    id: 'netease:' + id,
    name: '云月',
    artist: '甲',
    durationMs: 160000,
    url: 'https://sharefs.kugou.com/song.mp3',
  };
  const original = upstream({ ...record, freeTrialInfo: { start: 0, end: 30 } }, []);
  function load(row: Record<string, unknown>, size = 2560000): typeof fetch {
    return async (input, options) => {
      const u = new URL(String(input));
      if (u.hostname === 'yunyue-blog.vercel.app') return Response.json([row]);
      if (u.hostname === 'sharefs.kugou.com') {
        assert.equal(options?.method, 'HEAD');
        return new Response(null, {
          status: 206,
          headers: { 'content-range': 'bytes 0-0/' + size, 'content-type': 'audio/mpeg' },
        });
      }
      return original(input, options);
    };
  }
  const result = await resolvePublishedNetease(canonical, id, 'high', load(previous));
  assert.deepEqual([result.via, result.quality, result.url], ['catalog', '128 kbps', previous.url]);
  await assert.rejects(
    resolvePublishedNetease(canonical, id, 'high', load({ ...previous, artist: '其他歌手' })),
  );
  await assert.rejects(resolvePublishedNetease(canonical, id, 'high', load(previous, 480000)));
  const unavailable = {id:previous.id, name:previous.name, artist:previous.artist, error:'playback_unavailable'};
  await assert.rejects(resolvePublishedNetease(canonical,id,'high',load({
    ...unavailable,errorMessage:'该版本需要会员或购买权益，访客暂不能完整播放',
  })), {status:422, message:/需会员或购买/});
  await assert.rejects(resolvePublishedNetease(canonical,id,'high',load({
    ...unavailable,errorMessage:'平台未提供匿名音源，可能受版权或地区限制',
  })), {status:422, message:/暂未提供.*完整公开音源/});
  await assert.rejects(resolvePublishedNetease(canonical,id,'high',load({
    ...unavailable,errorMessage:'音乐平台暂时不可用，请稍后刷新',
  })), {status:502, message:/平台暂时没有提供/});
});
