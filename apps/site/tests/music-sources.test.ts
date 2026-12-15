import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import https from 'node:https';
import { Resolver } from 'node:dns/promises';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { runLx } from '../src/lib/music-sources/runtime';
import { sourceHosts, sourceRequest } from '../src/lib/music-sources/network';

const init = "lx.send('inited',{sources:{wy:{actions:['musicUrl'],qualitys:['320k']}}});";

function mockMetadata(t: TestContext, reply: object = { url: 'https://media.example/full.mp3' }) {
  const sent: { path: string; headers: Record<string, string>; body: unknown }[] = [];
  t.mock.method(Resolver.prototype, 'resolve4', async () => ['1.1.1.1']);
  t.mock.method(https, 'request', (options: { path: string; headers: Record<string, string> }, callback: (response: unknown) => void) => {
    const request = Object.assign(new EventEmitter(), {
      end(body: unknown) {
        sent.push({ path: options.path, headers: options.headers, body });
        queueMicrotask(() => {
          const response = Object.assign(new PassThrough(), { statusCode: 200, headers: { 'content-type': 'application/json' } });
          callback(response);
          response.end(JSON.stringify(reply));
        });
      },
      destroy(this: EventEmitter, error: Error) { this.emit('error', error); },
    });
    return request;
  });
  return sent;
}

test('LX JSON object requests reach the metadata service without losing Chinese song names', async (t) => {
  const sent = mockMetadata(t);
  const code = init + `lx.on('request',()=>new Promise((resolve,reject)=>lx.request(
    'https://metadata.example/resolve',
    {method:'POST',headers:{'Content-Type':'application/json'},body:{title:'主角',quality:'320k'}},
    (error,response)=>error?reject(error):resolve(response.body.url))));`;
  const result = await runLx(code, { hosts: ['metadata.example'], input: {} });
  assert.equal(result.url, 'https://media.example/full.mp3');
  assert.deepEqual(JSON.parse(String(sent[0].body)), { title: '主角', quality: '320k' });
  assert.equal(sent[0].headers['content-type'], 'application/json');
  await assert.rejects(sourceRequest(new URL('https://metadata.example/resolve'), {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: { text: 'x'.repeat(16385) },
  }, AbortSignal.timeout(1000), 1024), /body/);
  assert.equal(sent.length, 1, 'oversized JSON must not be transmitted');
});

test('startup probes leave room for token and address requests while runaway request loops stay bounded', async (t) => {
  const sent = mockMetadata(t);
  const code = init + `
    const get=path=>new Promise((resolve,reject)=>lx.request('https://metadata.example/'+path,{},
      (error,response)=>error?reject(error):resolve(response.body.url)));
    const ready=Promise.all(['probe-a','probe-b','probe-c','probe-d','probe-e'].map(get));
    lx.on('request',async()=>{await ready;await get('token');await get('profile');await get('catalog');return get('url');});`;
  const result = await runLx(code, { hosts: ['metadata.example'], input: {} });
  assert.equal(result.url, 'https://media.example/full.mp3');
  assert.equal(sent.at(-1)?.path, '/url');
  sent.length = 0;
  const runaway = init + `lx.on('request',async()=>{
    while(true) await new Promise((resolve,reject)=>lx.request('https://metadata.example/again',{},error=>error?reject(error):resolve()));
  });`;
  await assert.rejects(runLx(runaway, { hosts: ['metadata.example'], input: {} }));
  assert.equal(sent.length, 16, 'one invocation remains limited to 16 metadata requests');
});
test('imports a source offline and passes the selected song to its musicUrl handler', async () => {
  const code = init + "lx.on('request',({info})=>'https://music.example/'+info.musicInfo.id);";
  assert.deepEqual((await runLx(code)).platforms, ['wy']);
  const out = await runLx(code, { hosts: [], input: { info: { musicInfo: { id: '42' } } } });
  assert.equal(out.url, 'https://music.example/42');
});
test('source initialization terminates runaway code and keeps Node capabilities outside the guest', async () => {
  await assert.rejects(runLx('while(true){}'));
  const code = init + "lx.on('request',()=>typeof process+'-'+typeof require+'-'+typeof fetch);";
  assert.equal((await runLx(code, { hosts: [], input: {} })).url, 'undefined-undefined-undefined');
});
test('LX exposes the original file and supports UTF-8 and base64 buffer conversions', async () => {
  const code =
    init +
    "lx.on('request',()=>{const b=lx.utils.buffer;return b.bufToString(b.from('5LqRICY=','base64'))+' '+lx.currentScriptInfo.rawScript.length});";
  assert.equal((await runLx(code, { hosts: [], input: {} })).url, '云 & ' + code.length);
});
test('an undeclared host and a loopback address cannot be used as metadata services', async () => {
  const code =
    init +
    "lx.on('request',()=>new Promise(resolve=>lx.request('https://undeclared.example/test',{},err=>resolve(err?'denied':'unexpected'))));";
  assert.equal((await runLx(code, { hosts: [], input: {} })).url, 'denied');
  assert.throws(() => sourceHosts('127.0.0.1'));
  await assert.rejects(sourceRequest(new URL('https://127.0.0.1/'), {}, AbortSignal.timeout(500), 1024));
});

test('同曲同时刷新复用取址，快速选择多首时限制并发并释放运行槽', async () => {
  const { filePlayback } = await import('../src/lib/music-sources/file-playback');
  const track = { sourcePlatform:'netease', sourceId: '3346496288', title: '远航星的告别', artist: '', album: '' };
  const file = {
    id: 'one',
    hosts: '',
    platforms: 'wy',
    code:
      init +
      "lx.on('request',()=>new Promise(done=>setTimeout(()=>done('https://absent.invalid/audio.mp3'),150)));",
  };
  const start = (id: string) => filePlayback({ ...file, id }, track, true);
  const pending = Promise.allSettled(['one', 'two', 'three', 'four', 'one'].map(start));
  await assert.rejects(start('five'), /source busy/);
  for (const result of await pending) {
    assert.ok(result.status === 'rejected');
    assert.match(String(result.reason), /media host/);
  }
  await assert.rejects(start('five'), /media host/);
});

test('LX 脚本可读取自身版本并计算文本和字节摘要，国际化域名仍需完整匹配', async () => {
  const code = '/*\n * @version 8\n */\n'+init+
    "lx.on('request',()=>[lx.currentScriptInfo.version,lx.utils.crypto.md5('abc'),lx.utils.crypto.md5(lx.utils.buffer.from('616263','hex'))].join('/'));";
  const digest = '900150983cd24fb0d6963f7d28e17f72';
  assert.equal((await runLx(code,{hosts:[],input:{}})).url,'8/'+digest+'/'+digest);
  assert.deepEqual(sourceHosts('music.example.xn--fiqs8s'), ['music.example.xn--fiqs8s']);
  assert.throws(()=>sourceHosts('music.example.xn--'));
});

test('LX 文件完成异步初始化后才能试播，导入阶段仍保持离线', async (t) => {
  const sent = mockMetadata(t);
  const code = "lx.request('https://metadata.example/info',{},()=>{" + init +
    "lx.on('request',({source})=>'https://media.example/'+source)});";
  assert.deepEqual((await runLx(code)).platforms,['wy']);
  assert.equal(sent.length,0);
  const play=await runLx(code,{input:{action:'musicUrl',source:'wy'},hosts:['metadata.example']});
  assert.equal(play.url,'https://media.example/wy');
  assert.equal(sent.length,1);
});

test('独立试播同一录音时由文件取址，识别脚本版本拒绝且不透传上游消息', async t => {
  const { filePlayback } = await import('../src/lib/music-sources/file-playback');
  const sent = mockMetadata(t, { code: 6, msg: '当前源脚本版本过低，请下载最新版本。private-details' });
  const id = '21769259B9104ED71A1634938F6C6FE8';
  const track = {
    sourcePlatform: 'kugou', sourceId: id, title: '致有马公生的一封信', artist: '宫园薰', album: '',
    catalogRecording: JSON.stringify({ id, channel: 'kugou', durationMs: 483000,
      highHash: '', albumId: '1', albumAudioId: '65318104' }),
  };
  const file = { id: 'trial', hosts: 'metadata.example', platforms: 'kg,wy',
    code: init + `lx.on('request',({source,info})=>new Promise((_,reject)=>lx.request(
      'https://metadata.example/'+source+'/'+info.musicInfo.songmid,{},()=>reject(Error('unavailable')))));` };
  t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 200, songs: [] }));
  await assert.rejects(filePlayback(file, track, true), { name: 'SourceVersionError',
    message: '音源服务已停止支持此脚本版本，请导入新版文件后重试。' });
  assert.deepEqual(sent.map(row => row.path), ['/wy/33414791']);
});
