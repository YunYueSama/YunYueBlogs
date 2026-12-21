import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import type { CatalogTrack } from '../src/lib/music-sources/catalog';
import { kugouLyrics, splitKrc } from '../src/lib/music-sources/kugou-lyrics';
import { alignTranslations, parseLyrics } from '../src/components/public/lyrics';

const song: CatalogTrack = { id: 'A'.repeat(32), title: '测试曲目', artist: '测试歌手', album: '', coverUrl: '', durationMs: 120000 };
const candidate = { id: 'fixture', accesskey: 'fixture', song: song.title, singer: song.artist, duration: song.durationMs };
const karaoke = '[10000,2400]<0,600,0>星<600,1800,0>河';
const ordinary = '[00:10.00]星河';

// Parser tests already cover KRC; they missed the catalogue import choosing LRC and losing the timings.
for (const format of ['karaoke', 'missing', 'unavailable'] as const) {
  test(`曲库导入保留真实逐词，缺失或失败时保留逐行歌词：${format}`, async () => {
    const result = await kugouLyrics(song, async options => {
      if (options.url === '/v1/search') return { body: { candidates: [candidate] } };
      if (format === 'unavailable' && options.params?.fmt === 'krc') throw new Error('upstream unavailable');
      const text = options.params?.fmt === 'krc' && format === 'karaoke' ? karaoke : ordinary;
      return { body: { content: Buffer.from(text).toString('base64'), contenttype: 1 } };
    });
    assert.equal(result?.original, format === 'karaoke' ? karaoke : ordinary);
    const [line] = parseLyrics(result.original);
    assert.equal(line.text, '星河');
    assert.deepEqual(line.words?.map(word => [word.time, word.duration]), format === 'karaoke' ? [[10, .6], [10.6, 1.8]] : undefined);
  });
}

const language = (content: unknown) => '[language:' + Buffer.from(JSON.stringify({ content })).toString('base64') + ']';

test('KRC 内嵌译文和音译按原始行号配对，保留空行和偏移量', () => {
  const tag = language([
    { type: 1, lyricContent: [['银河'], [''], ['拂晓']] },
    { type: 0, lyricContent: [[], [], ['chen ', 'guang']] },
  ]);
  const result = splitKrc([tag, '[offset:500]', karaoke, '[12000,1000]', '[62125,900]<0,900,0>晨光'].join('\r\n'));
  const lines = parseLyrics(result.original);
  assert.ok(!result.original.includes('[language:'));
  assert.deepEqual(lines.map(l => l.time), [9.5, 61.625]);
  const translations = alignTranslations(lines, parseLyrics(result.translation));
  assert.equal(translations.get(lines[0]), '银河');
  assert.equal(translations.get(lines[1]), '拂晓');
  assert.deepEqual(parseLyrics(result.romaji), [{ time: 61.625, text: 'chen guang' }]);
});

test('内嵌数据损坏或行数不符时不猜译文位置，逐词仍可用', () => {
  for (const tag of ['[language:broken]', language([{ type: 1, lyricContent: [['甲'], ['乙']] }])]) {
    const result = splitKrc(tag + '\n' + karaoke);
    assert.equal(result.translation, '');
    assert.equal(parseLyrics(result.original)[0].words?.length, 2);
  }
});

test('搜索返回其他演奏者、版本、时长或机器稿时不把它们当作本站歌词', async () => {
  const candidates = [{ ...candidate, singer: '无关演奏者' }, { ...candidate, song: '测试曲目 (Live)' },
    { ...candidate, duration: 320317 }, { ...candidate, product_from: '机器转写' }];
  const result = await kugouLyrics(song, async options => options.url === '/v1/search'
    ? { body: { candidates } }
    : { body: { content: Buffer.from(karaoke).toString('base64'), contenttype: 1 } });
  assert.equal(result, undefined);
});

// The lyric search for several OSTs returns a different pianist's recording.
// The album recording still has its own type even when no lyric can be borrowed.
const ost = { ...song, albumAudioId: '456' };
const instrumental = { album_audio_id: 456, language: '纯音乐', version: 9 };
const wrongTrack = { ...candidate, singer: '另一位演奏者', duration: 320317 };

test('无歌词或命中错曲时按专辑录音编号识别纯音乐', async () => {
  for (const candidates of [[], [wrongTrack]]) {
    const result = await kugouLyrics(ost, async options => {
      if (options.url === '/v1/search') return { body: { candidates } };
      if (options.url !== '/kmr/v2/audio') throw Error('unexpected download');
      return { body: { status: 1, data: [{ __status: 1, base: instrumental }] } };
    });
    assert.deepEqual(result, { original: '[00:00.00]纯音乐', translation: '', romaji: '' });
  }
});

test('仅语种写着纯音乐、录音编号不同或缺少类型时不能把缺词认作器乐', async () => {
  for (const base of [{ ...instrumental, version: 1 }, { ...instrumental, language: '日语' },
    { ...instrumental, album_audio_id: 457 }, { album_audio_id: 456 }]) {
    const result = await kugouLyrics(ost, async options => options.url === '/v1/search'
      ? { body: { candidates: [] } }
      : { body: { status: 1, data: [{ __status: 1, base }] } });
    assert.equal(result, undefined);
  }
});

test('可用的逐词原文优先于曲库的类型标记', async () => {
  const result = await kugouLyrics(ost, async options => {
    if (options.url === '/v1/search') return { body: { candidates: [candidate] } };
    if (options.url === '/kmr/v2/audio')
      return { body: { status: 1, data: [{ __status: 1, base: instrumental }] } };
    return { body: { content: Buffer.from(karaoke).toString('base64'), contenttype: 1 } };
  });
  assert.equal(result?.original, karaoke);
});

test('歌词查询超时后仍可核实器乐，其余录音保留重试状态', async () => {
  const lookup = (version: number) => kugouLyrics(ost, async options => {
    if (options.url === '/v1/search') throw Error('timeout');
    return { body: { status: 1, data: [{ __status: 1, base: { ...instrumental, version } }] } };
  });
  assert.equal((await lookup(9))?.original, '[00:00.00]纯音乐');
  await assert.rejects(lookup(1), /lyrics unavailable/);
});
