import { parseLyrics, alignTranslations, isInstrumentalLyrics } from '../../components/public/lyrics';
import type { LyricSet } from '../../components/public/music-types';
import { neteaseMetadata, neteaseSearch } from './public-catalog';

type Recording = { title: string; artist: string; album: string; durationMs: number };
type Match = { id: number; name: string; dt: number; ar: { name: string }[]; al?: {name?: string} };
const normalize = (text: string) => text.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const credits = (text: string) => text.split(/[,，、;/]/).map(normalize).filter(Boolean).sort().join('、');

export function sameRecording(track: Pick<Recording, 'title' | 'artist' | 'durationMs'>,
  title: string, artist: string, durationMs: number) {
  // Catalogues differ on spaces after abbreviations such as "Mr. Lawrence".
  const name = (value: string) => normalize(value).replace(/\.\s+(?=\p{L})/gu, '.');
  return typeof title === 'string' && !!title && typeof artist === 'string' && !!artist &&
    name(title) === name(track.title) &&
    credits(artist) === credits(track.artist) && Math.abs(durationMs - track.durationMs) <= 1500;
}

// Only an exact, unambiguous recording can borrow lyrics. An alternate title,
// live performance or another singer can have a very different timeline.
export async function matchedLyrics(track: Recording, load: typeof fetch = fetch): Promise<LyricSet | undefined> {
  if (!track.title || !track.artist || !(track.durationMs > 0)) return;
  const result = await neteaseSearch(track.title, load);
  if (!Array.isArray(result?.result?.songs)) return;
  const rows: Match[] = result.result.songs.filter((row: Match) =>
    Number.isSafeInteger(row?.id) && Array.isArray(row.ar) &&
    sameRecording(track, row.name, row.ar.map(a => a.name).join('、'), row.dt));
  const matches = rows.length > 1 && track.album
    ? rows.filter(row => normalize(row.al?.name || '') === normalize(track.album)) : rows;
  if (matches.length !== 1) return;
  return libraryLyrics(String(matches[0].id), track.durationMs, true, load);
}

export async function libraryLyrics(
  id: string, durationMs: number, requireContributors: boolean, load: typeof fetch = fetch,
): Promise<LyricSet | undefined> {
  if (!/^\d{1,20}$/.test(id)) return;
  const data = await neteaseMetadata('song/lyric?id=' + id + '&lv=-1&kv=-1&tv=-1&yv=-1', load);
  if (data?.code !== 200) throw Error('lyrics unavailable');
  const text = (value: unknown) => typeof value === 'string' && value.length <= 140000 ? value : '';
  for (const original of [text(data.yrc?.lyric), text(data.lrc?.lyric)]) {
    const lines = parseLyrics(original);
    if (!lines.length || lines.at(-1)!.time * 1000 > durationMs + 1500) continue;
    // A catalogue's explicit instrumental marker has no lyric contributor.
    // Missing lyrics and a composer credit alone are not an instrumental marker.
    if (data.pureMusic === true && isInstrumentalLyrics(lines))
      return { original: '[00:00.00]纯音乐', translation: '', romaji: '' };
    if (requireContributors && !data.lyricUser?.userid) continue;
    const translation = !requireContributors || data.transUser?.userid
      ? [text(data.ytlrc?.lyric), text(data.tlyric?.lyric)].find(value =>
          value && alignTranslations(lines, parseLyrics(value)).size > 0)
      : undefined;
    return { original, translation: translation ?? '', romaji: '' };
  }
}
