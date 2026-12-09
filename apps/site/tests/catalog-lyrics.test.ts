import { createRequire } from 'node:module';
import { test, mock } from 'node:test';
import { strict as assert } from 'node:assert';
import { catalogLyrics, type CatalogTrack } from '../src/lib/music-sources/catalog';
import { parseLyrics } from '../src/components/public/lyrics';

const requireSdk = createRequire(import.meta.url);
const request = requireSdk('kugoumusicapi/util/request.js');
const song: CatalogTrack = { id: 'A'.repeat(32), title: '测试曲目', artist: '测试歌手', album: '', coverUrl: '', durationMs: 120000 };
const karaoke = '[10000,2400]<0,600,0>星<600,1800,0>河';
const ordinary = '[00:10.00]星河';

// Parser tests already cover KRC; they missed the catalogue import choosing LRC and losing the timings.
for (const format of ['karaoke', 'missing', 'unavailable'] as const) {
  test(`曲库导入保留真实逐词，缺失或失败时保留逐行歌词：${format}`, async () => {
    const stub = mock.method(request, 'createRequest', async (options: { url: string; params: { fmt?: string } }) => {
      if (options.url === '/v1/search') return { body: { candidates: [{ id: 'fixture', accesskey: 'fixture' }] } };
      if (format === 'unavailable' && options.params.fmt === 'krc') throw new Error('upstream unavailable');
      const text = options.params.fmt === 'krc' && format === 'karaoke' ? karaoke : ordinary;
      return { body: { content: Buffer.from(text).toString('base64'), contenttype: 1 } };
    });
    try {
      const result = await catalogLyrics(song);
      assert.equal(result, format === 'karaoke' ? karaoke : ordinary);
      const [line] = parseLyrics(result);
      assert.equal(line.text, '星河');
      assert.deepEqual(line.words?.map(word => [word.time, word.duration]), format === 'karaoke' ? [[10, .6], [10.6, 1.8]] : undefined);
    } finally { stub.mock.restore(); }
  });
}
