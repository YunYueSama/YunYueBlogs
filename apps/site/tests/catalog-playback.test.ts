import assert from 'node:assert/strict';
import test from 'node:test';
import type { CatalogTrack } from '../src/lib/music-sources/catalog';

const song: CatalogTrack = {
  id: 'A'.repeat(32), title: '测试曲', artist: '测试歌手', album: '', coverUrl: '',
  albumId: '', albumAudioId: '12345', durationMs: 160000, highHash: '',
};
const extra = {
  '320hash': '', '320filesize': 0, '128hash': song.id, '128filesize': 2560000, '128timelength': 160000,
};
const info = {
  hash: song.id, albumid: 0, album_audio_id: 12345, songName: song.title, singerName: song.artist,
  status: 1, errcode: 0, pay_type: 0, fail_process: 0, timeLength: 160,
  bitRate: 128, extName: 'mp3', fileSize: 2560000, extra, url: 'https://sharefs.kugou.com/song.mp3',
};

test('极高版取址超时、曲库信息缺失或录音已改动时，不尝试普通版', async (t) => {
  const hosts: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    hosts.push(new URL(String(input)).hostname);
    throw new DOMException('timeout', 'TimeoutError');
  });
  const { catalogRecording, selectedPlayback } = await import('../src/lib/music-sources/catalog-playback');
  const high = catalogRecording('xinghai', { ...song, highHash: 'B'.repeat(32) });
  await assert.rejects(selectedPlayback('xinghai', high), { name: 'TimeoutError' });
  assert.ok(hosts.length && !hosts.includes('m.kugou.com'));
  hosts.length = 0;
  for (const row of [
    catalogRecording('xinghai', { ...song, highHash: undefined }),
    catalogRecording('xinghai', { ...song, highHash: 'invalid' }),
    catalogRecording('xinghai', { ...song, native: { platform: 'kg', musicInfo: {} } }),
    { ...catalogRecording('xinghai', song), sourceId: 'C'.repeat(32) },
  ]) await assert.rejects(selectedPlayback('xinghai', row));
  assert.deepEqual(hosts, []);
});

test('酷狗曲库明确无极高版时，试听和歌单只返回经核验的完整 128 kbps 直连', async (t) => {
  const { catalogRecording, selectedPlayback } = await import('../src/lib/music-sources/catalog-playback');
  let changes: Record<string, unknown> = {};
  let frame = 0x90, size = info.fileSize;
  const ranges: (string | null)[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = new URL(String(input));
    if (url.hostname === 'm.kugou.com' && url.searchParams.get('hash') === song.id)
      return Response.json({ ...info, ...changes });
    ranges.push(new Headers(options?.headers).get('range'));
    const bytes = new Uint8Array(4096);
    bytes.set([0xff, 0xfb, frame, 0]);
    return new Response(bytes, { status: 206, headers: {
      'content-type': 'audio/mpeg', 'content-range': 'bytes 0-4095/' + size,
    } });
  });
  const track = catalogRecording('xinghai', song);
  const play = () => selectedPlayback('xinghai', track, true);
  const refused = { status: 422 };
  for (changes of [
    { extra: undefined }, { extra: { ...extra, '320hash': 'B'.repeat(32) } },
    { extra: { ...extra, '320filesize': 6400000 } }, { extra: { ...extra, '128hash': 'C'.repeat(32) } },
    { fileSize: 720000 }, { hash: 'D'.repeat(32) }, { albumid: 4 }, { album_audio_id: 987 },
    { singerName: '同名歌曲的其他歌手' }, { songName: '其他版本' }, { timeLength: 30 },
    { free_part: true }, { freeTrialInfo: {} }, { pay_type: 1 }, { bitRate: 96 },
    { url: 'https://example.org/song.mp3' }, { url: 'http://sharefs.kugou.com/song.mp3' },
  ]) await assert.rejects(play(), refused);
  assert.deepEqual(ranges, []);
  changes = {};
  frame = 0x70;
  await assert.rejects(play(), refused);
  frame = 0x90;
  size = info.fileSize - 1;
  await assert.rejects(play(), refused);
  size = 480000;
  changes = { fileSize: size, extra: { ...extra, '128filesize': size } };
  await assert.rejects(play(), refused);
  size = info.fileSize;
  changes = {};
  const result = await play();
  assert.equal(result.provider, 'kugou');
  assert.equal(result.address.quality, '128 kbps');
  assert.equal(result.address.url, info.url);
  assert.ok(ranges.length && ranges.every(value => value === 'bytes=0-4095'));
});

test('已比对的录音先核验 192 kbps，截短或客户端取址失败才回到原曲库的 128 kbps', async t => {
  const { catalogRecording, selectedPlayback } = await import('../src/lib/music-sources/catalog-playback');
  const id='33414791', hash='21769259B9104ED71A1634938F6C6FE8';
  const track=catalogRecording('xinghai',{...song,id:hash,albumAudioId:'65318104',durationMs:483000});
  const bytes192=11614710, bytes128=7743773;
  let short=false, hits=0;
  t.mock.method(globalThis,'fetch',async(input:RequestInfo|URL)=>{
    const url=new URL(String(input));
    if(url.hostname==='music.163.com'){
      hits++;
      if(url.pathname.includes('detail'))return Response.json({code:200,songs:[{id,duration:483000,hMusic:null,fee:0,
        mMusic:{size:bytes192,bitrate:192000,extension:'mp3',playTime:483000}}]});
      // The hosting region can read public song details but gets no direct URL.
      return Response.json({data:[{id,code:404,url:null}]});
    }
    if(url.pathname.endsWith('token.php'))return Response.json({data:{token:'fixture'}});
    if(url.pathname==='/lx/api/' && url.searchParams.get('source')==='wy' && url.searchParams.get('songmid')===id)
      return Response.json({code:200,br:192000,url:'https://m.music.126.net/complete.mp3'});
    if(url.hostname==='m.kugou.com')return Response.json({...info,hash,album_audio_id:65318104,timeLength:483,fileSize:bytes128,
      extra:{...extra,'128hash':hash,'128filesize':bytes128,'128timelength':483944}});
    const higher=url.hostname==='m.music.126.net';
    const bytes=new Uint8Array(4096);bytes.set([255,251,higher?176:144,0]);
    return new Response(bytes,{status:206,headers:{'content-type':'audio/mpeg','content-range':'bytes 0-4095/'+(higher?(short?720000:bytes192):bytes128)}});
  });
  const result=await selectedPlayback('xinghai',track);
  assert.equal(result.address.quality,'192 kbps');
  assert.equal(result.provider,'xinghai');
  assert.equal('fallback' in result.address && result.address.fallback,'kugou');
  short=true;
  assert.equal((await selectedPlayback('xinghai',track,true)).address.quality,'128 kbps');
  hits=0;
  assert.equal((await selectedPlayback('xinghai',track,false,true)).address.quality,'128 kbps');
  assert.equal(hits,0);
});
