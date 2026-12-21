import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { isInstrumentalLyrics, lineAt, parseLyrics, lyricCharacterProgress } from '../src/components/public/lyrics';

test('识别 QQ 曲库的完整纯音乐提示，混有正文的歌词仍显示原文', () => {
  const label = '[00:00.00]此歌曲为没有填词的纯音乐，请您欣赏';
  assert.equal(isInstrumentalLyrics(parseLyrics(label)), true);
  assert.equal(isInstrumentalLyrics(parseLyrics(label + '\n[00:08.00]还有人声')), false);
});

test('酷狗误配的单行宣传语不作为歌词，不影响单行正文或多行歌词', () => {
  const slogan = '[ar:示例]\n[0,3000]<0,1500,0>酷狗音乐 <1500,1500,0>就是歌多';
  assert.deepEqual(parseLyrics(slogan), []);
  assert.deepEqual(parseLyrics('[00:00.00]酷狗音乐 就是歌多'), []);
  assert.equal(parseLyrics('[00:00.00]一封信')[0].text, '一封信');
  assert.equal(parseLyrics(slogan + '\n[00:03.00]一封信').length, 2);
});

test('Repeated LRC stamps and offsets keep translated verses aligned', () => {
  const lines = parseLyrics('[offset:100]\n[00:01.20][00:04.00]月光\n[00:03:00]雨声', 100);
  assert.deepEqual(
    lines.map((l) => [Math.round(l.time * 1000), l.text]),
    [
      [1000, '月光'],
      [2800, '雨声'],
      [3800, '月光'],
    ],
  );
  assert.equal(lineAt(lines, 0.5), -1);
  assert.equal(lineAt(lines, 2.8), 1);
  assert.equal(lineAt(lines, 9), 2);
});
test('Absolute YRC and relative KRC keep the original word times and durations', () => {
  assert.deepEqual(
    parseLyrics('[800,1200](800,350,0)山(1150,850,0)风\n[2500,600]<0,200,0>星<200,400,0>光'),
    [
      { time: 0.8, duration: 1.2, text: '山风', words: [
        { time: 0.8, duration: 0.35, text: '山' }, { time: 1.15, duration: 0.85, text: '风' },
      ] },
      { time: 2.5, duration: 0.6, text: '星光', words: [
        { time: 2.5, duration: 0.2, text: '星' }, { time: 2.7, duration: 0.4, text: '光' },
      ] },
    ],
  );
});
test('Repeated enhanced LRC preserves spaces, offsets and a trailing end stamp', () => {
  const [first, repeat] = parseLyrics('[offset:100]\n[00:12.0][00:16.0]<00:12.20>soft <00:13.80>rain<00:14.00>');
  assert.equal(first.text, 'soft rain');
  assert.deepEqual(first.words?.map((w) => [w.text, Math.round(w.time * 1000), Math.round(w.duration! * 1000)]),
    [['soft ', 12100, 1600], ['rain', 13700, 200]]);
  assert.equal(Math.round(repeat.words![0].time * 1000), 16100);
});


test('Legacy karaoke fills characters within each timed word and holds through instrumental gaps', () => {
  const [line] = parseLyrics('[10000,6000]<0,2000,0>月光<4000,1000,0>风');
  assert.deepEqual(lyricCharacterProgress(line, 10.5, 16), [0.5, 0, 0]);
  assert.deepEqual(lyricCharacterProgress(line, 11.5, 16), [1, 0.5, 0]);
  assert.deepEqual(lyricCharacterProgress(line, 13, 16), [1, 1, 0]);
  assert.deepEqual(lyricCharacterProgress(line, 14.5, 16), [1, 1, 0.5]);
  assert.deepEqual(lyricCharacterProgress(line, 9, 16), [0, 0, 0]);
  const [unicode] = parseLyrics('[0,3000]<0,1000,0>🌙月<1000,1000,0>月');
  assert.deepEqual(lyricCharacterProgress(unicode, 1.5, 3), [1, 1, 0.5]);
});

test('短音保留毫秒边界，尾随的空格和标点不分走音节的时长', () => {
  const [line] = parseLyrics('[1000,2000]<0,40,0>风<40,160,0>吹， <600,800,0>sky <1400,600,0>蓝');
  const progress = (at: number) => lyricCharacterProgress(line, at, 3).map(p => Math.round(100 * p));
  assert.equal(progress(1.02)[0], 50);
  assert.equal(progress(1.04)[0], 100);
  assert.equal(progress(1.12)[1], 50);
  assert.equal(progress(1.48)[4], 0);
  assert.deepEqual(progress(2).slice(4,7), [100,50,0]);
  assert.equal(progress(2.7).at(-1), 50);
});

test('去掉行首空白后重复字仍按各自的时间唱，首字不会借用下一个字的时间', () => {
  const [line] = parseLyrics('[5000,3200](5000,400,0) 月(5800,400,0)月(7000,1200,0)光 ');
  assert.equal(line.text,'月月光');
  const at = (time: number) => lyricCharacterProgress(line,time,8.2).map(n=>Math.round(n * 100));
  assert.deepEqual(at(5.2),[50,0,0]);
  assert.deepEqual(at(6),[100,50,0]);
  assert.deepEqual(at(7.6),[100,100,50]);
});
