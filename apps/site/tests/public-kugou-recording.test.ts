import assert from 'node:assert/strict';
import test from 'node:test';
import {publicKugouRecording} from '../src/components/public/recording-quality';

test('已核对的公开酷狗录音只使用同一免费完整版，不把别的专辑、片段或低码率标成极高', async () => {
  const track = {id: '3405072664', name: '玄翎谣', artist:'鸣潮先约电台、jkinss、薄荷Miint', durationMs:278181};
  const hash = 'D994E3BBBF10149D1EDA2A46124E8903';
  const source = {
    hash, albumid:198910330, status:1, errcode:0, pay_type:0, fail_process:0, timeLength:278,
    singerName:'鸣潮先约电台', songName:'玄翎谣', extName:'mp3', bitRate:128,
    url:'http://sharefs.kugou.com/test.mp3', backup_url:['https://sharefs.kugou.com/test.mp3'],
  };
  async function check(changes: Record<string, unknown>, bytes = 4452323) {
    const calls: string[] = [];
    const recording = await publicKugouRecording(track, async (input, options) => {
      const url = new URL(String(input));
      calls.push((options?.method || 'GET') + ' ' + url.hostname);
      if (url.hostname === 'm.kugou.com') {
        assert.equal(url.searchParams.get('hash'), hash);
        return Response.json({...source,...changes});
      }
      assert.equal(options?.method, 'HEAD');
      return new Response(null, {status:206, headers:{'Content-Type':'audio/mpeg','Content-Range':'bytes 0-0/'+bytes}});
    });
    return {calls,recording};
  }
  const direct = await check({});
  assert.equal(direct.recording?.quality,'128 kbps');
  assert.deepEqual(direct.calls,['GET m.kugou.com','HEAD sharefs.kugou.com']);
  for(const change of [{albumid:3},{free_part:true},{pay_type:1},{hash:'invalid'},{timeLength:30},{singerName:'其他歌手'}]){
    const invalid = await check(change);
    assert.equal(invalid.recording,undefined);
    assert.equal(invalid.calls.length,1);
  }
  assert.equal((await check({bitRate:320})).recording, undefined);
  assert.equal((await check({},480000)).recording, undefined);
});
