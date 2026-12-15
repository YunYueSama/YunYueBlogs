import assert from 'node:assert/strict';
import test from 'node:test';
import { matchedLyrics } from '../src/lib/music-sources/matched-lyrics';
import { isKugouPlaceholder } from '../src/components/public/lyrics';

test('空歌词和唯一的错配广告可以补全，已有歌词和站长文字不被覆盖', () => {
  assert.ok(isKugouPlaceholder('[ar:示例]\n[10,5000]<0,200,0>酷狗音乐 <200,400,0>就是歌多'));
  assert.ok(!isKugouPlaceholder('编辑手记'));
  assert.ok(!isKugouPlaceholder('[00:00.00]酷狗音乐 就是歌多\n[00:03.00]正文'));
});

test('跨库歌词需匹配完整曲名、表演者、时长和唯一录音，人工翻译按时间轴配对', async () => {
  const track = {title:'夜空',artist:'小夏',album:'',durationMs:185000};
  const match = {id:42,name:'夜空',ar:[{name:'小夏'}],dt:185800};
  const text = {code:200,lyricUser:{userid:1},transUser:{userid:2},
    lrc:{lyric:'[00:01.00]night sky'},tlyric:{lyric:'[00:01.00]夜空'}};
  let rows = [match], response = text, lyricRequests = 0;
  const load: typeof fetch = async input => {
    const url = new URL(String(input));
    if (url.pathname === '/api/cloudsearch/pc') return Response.json({result:{songs:rows}});
    lyricRequests++;
    assert.equal(url.searchParams.get('id'),'42');
    return Response.json(response);
  };
  for (rows of [[{...match,dt:30000}],[{...match,name:'夜空 (Live)'}],
      [{...match,ar:[{name:'小春'}]}],[match,{...match,id:43}]])
    assert.equal(await matchedLyrics(track,load),undefined);
  assert.equal(lyricRequests,0);
  rows = [match];
  response = {...text,lyricUser:{userid:0}};
  assert.equal(await matchedLyrics(track,load),undefined);
  response = {...text,transUser:{userid:0}};
  assert.equal((await matchedLyrics(track,load))?.translation,'');
  response = {...text,lrc:{lyric:'[05:12.00]不同录音'}};
  assert.equal(await matchedLyrics(track,load),undefined);
  response = text;
  assert.deepEqual(await matchedLyrics(track,load),{original:text.lrc.lyric,translation:text.tlyric.lyric,romaji:''});
});
