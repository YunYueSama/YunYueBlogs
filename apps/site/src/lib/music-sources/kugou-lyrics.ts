import { createRequire } from 'node:module';
import { parseLyrics } from '../../components/public/lyrics';
import type { LyricSet } from '../../components/public/music-types';
import type { CatalogTrack } from './catalog';
import { sameRecording } from './matched-lyrics';

const requireSdk = createRequire(import.meta.url);
type Song = Pick<CatalogTrack, 'id' | 'albumAudioId' | 'title' | 'artist' | 'durationMs'>;
type Candidate = {
  id: string;
  accesskey: string;
  singer: string;
  song: string;
  duration: number;
  product_from?: string;
};
type Request = (options: { url: string; params: Record<string, string> }) => Promise<{ body: unknown }>;

// The language arrays use physical KRC row numbers, including empty rows.
// Sorting or dropping empty translations first would shift all following lines.
export function splitKrc(text: string): LyricSet {
  const result = { original: text, translation: '', romaji: '' };
  const tag = /^\[language:([A-Za-z0-9+/_=-]+)\]\r?$/m.exec(text);
  if (!tag) return result;
  const starts = [...text.matchAll(/^\[(\d+),\d+\]/gm)].map(match => Number(match[1]));
  if (!starts.length) return result;
  let sections;
  try {
    sections = JSON.parse(Buffer.from(tag[1], 'base64').toString('utf8'))?.content;
  } catch {
    return result;
  }
  if (!Array.isArray(sections)) return result;
  const offset = text.match(/^\[offset:[+-]?\d+\]/im)?.[0];
  for (const section of sections) {
    const kind = section?.type === 1 ? 'translation' : section?.type === 0 ? 'romaji' : undefined;
    const rows = section?.lyricContent;
    if (!kind || !Array.isArray(rows) || rows.length !== starts.length) continue;
    const lines: string[] = [];
    rows.forEach((row, index) => {
      if (!Array.isArray(row) || !row.every(part => typeof part === 'string')) return;
      const value = row.join('').replace(/[\r\n]+/g, ' ').trim();
      if (!value) return;
      const ms = starts[index];
      const minutes = String(Math.floor(ms / 60000)).padStart(2, '0');
      const seconds = String(Math.floor(ms / 1000) % 60).padStart(2, '0');
      lines.push('[' + minutes + ':' + seconds + '.' + String(ms % 1000).padStart(3, '0') + ']' + value);
    });
    if (lines.length) result[kind] = (offset ? offset + '\n' : '') + lines.join('\n');
  }
  // Do not transfer the same translation again inside the Base64 metadata.
  result.original = text.replace(tag[0], '');
  return result;
}

export async function kugouLyrics(song: Song, request?: Request): Promise<LyricSet | undefined> {
  if (!/^[a-f0-9]{32}$/i.test(song.id) || !(song.durationMs > 0)) return;
  if (!request) {
    requireSdk('axios').defaults.timeout ||= 3000;
    request = requireSdk('kugoumusicapi/util/request.js').createRequest;
  }
  const lookup = requireSdk('kugoumusicapi/module/search_lyric.js');
  const download = requireSdk('kugoumusicapi/module/lyric.js');
  const { body } = await lookup({
    hash: song.id, duration: song.durationMs, album_audio_id: song.albumAudioId,
  }, request);
  if (!Array.isArray(body?.candidates)) throw Error('lyrics unavailable');
  const candidate = body.candidates.find((row: Candidate) =>
    row?.id && row.accesskey && !/机器|智能|AI转写/i.test(row.product_from || '') &&
    sameRecording(song, row.song, row.singer, row.duration));
  if (!candidate) return;
  for (const fmt of ['krc', 'lrc']) {
    const response = await download({
      id: candidate.id, accesskey: candidate.accesskey, fmt, decode: true,
    }, request).catch(() => null);
    const text = response?.body?.decodeContent;
    if (typeof text !== 'string') {
      if (fmt === 'lrc') throw Error('lyrics unavailable');
      continue;
    }
    if (text.length > 140000) continue;
    const lines = parseLyrics(text);
    if (!lines.length || lines.at(-1)!.time * 1000 > song.durationMs + 1500) continue;
    if (fmt === 'lrc' || lines.some(line => line.words?.length)) return splitKrc(text);
  }
}
