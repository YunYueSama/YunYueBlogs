import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyFullMp3 } from '../src/components/public/verify-mp3';
import { mp3Sample } from './mp3-sample';

const url = new URL('https://example.org/recording.mp3');
const size = 6400000;
const verify = (load: typeof fetch) => verifyFullMp3(url, 160000, load, new AbortController().signal);

function response(bytes: Uint8Array<ArrayBuffer>, end = 4095, length = bytes.length) {
  return new Response(bytes, { status: 206, headers: {
    'Content-Range': 'bytes 0-' + end + '/' + size, 'Content-Length': String(length),
  } });
}

// A single plausible prefix used to pass even with a truncated body or an
// impossible sample rate. Source selection tests used only complete responses.
test('拒绝截断、长度冲突、采样率保留值和只有一个极高码率标记的分段', async () => {
  const sample = mp3Sample(320);
  const badRate = sample.slice();
  badRate[2] = 0xec;
  const impostor = sample.slice();
  impostor.fill(0, 4);
  const switched = sample.slice();
  switched[962] = 0x94;
  const badTag = sample.slice();
  badTag.set([73, 68, 51, 4, 0, 0, 128, 0, 0, 0]);
  for (const value of [
    response(sample.slice(0, 5), 4095, 4096), response(sample, 4000), response(sample, 4095, 16),
    response(badRate), response(impostor), response(switched), response(badTag),
  ]) await assert.rejects(verify(async () => value), /source_(quality|media)_unavailable/);
});

test('核验 ID3 后的第一对相邻帧，兼容 44.1 kHz 补位和大标签，最多读两段', async () => {
  for (const offset of [0, 35, 4010, 7000]) {
    const bytes = new Uint8Array(offset + 4096);
    if (offset) bytes.set([73, 68, 51, 4, 0, 0, 0, 0, (offset - 10) >> 7, (offset - 10) & 127]);
    bytes.set([255, 251, 226, 0], offset);
    bytes.set([255, 251, 224, 0], offset + 1045);
    const requests: string[] = [];
    await verify(async (_, init) => {
      const range = new Headers(init?.headers).get('range')!;
      requests.push(range);
      const first = Number(range.slice(6).split('-')[0]);
      return new Response(bytes.slice(first, first + 4096), { status: 206, headers: {
        'Content-Range': `bytes ${first}-${first + 4095}/${size + offset}`,
      } });
    });
    assert.deepEqual(requests, offset >= 4010
      ? ['bytes=0-4095', `bytes=${offset}-${offset + 4095}`] : ['bytes=0-4095']);
  }
});
