import assert from 'node:assert/strict';
import test from 'node:test';
import { runLx } from '../src/lib/music-sources/runtime';
import { sourceHosts, sourceRequest } from '../src/lib/music-sources/network';

const init = "lx.send('inited',{sources:{wy:{actions:['musicUrl'],qualitys:['320k']}}});";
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
