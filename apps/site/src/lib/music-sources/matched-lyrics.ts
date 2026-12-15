import { parseLyrics, alignTranslations } from '../../components/public/lyrics';
import type { LyricSet } from '../../components/public/music-types';
import { neteaseMetadata, neteaseSearch } from './public-catalog';

type Recording = { title: string; artist: string; album: string; durationMs: number };
type Match = { id: number; name: string; dt: number; ar: { name: string }[]; al?: {name?: string} };
const normalize = (text: string) => text.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const credits = (text: string) => text.split(/[,，、;/]/).map(normalize).filter(Boolean).sort().join('、');

// Only an exact, unambiguous recording can borrow lyrics. An alternate title,
// live performance or another singer can have a very different timeline.
export async function matchedLyrics(track: Recording, load: typeof fetch = fetch): Promise<LyricSet | undefined> {
  if (!track.title || !track.artist || !(track.durationMs > 0)) return;
  const result = await neteaseSearch(track.title, load);
  if (!Array.isArray(result?.result?.songs)) return;
  const rows: Match[] = result.result.songs.filter((row: Match) =>
    Number.isSafeInteger(row?.id) && normalize(row.name || '') === normalize(track.title) &&
    Math.abs(row.dt - track.durationMs) <= 1500 && Array.isArray(row.ar) &&
    credits(row.ar.map(a => a.name).join('、')) === credits(track.artist));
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
  if (data?.code !== 200 || (requireContributors && !data.lyricUser?.userid)) return;
  const text = (value: unknown) => typeof value === 'string' && value.length <= 140000 ? value : '';
  const original = text(data.yrc?.lyric) || text(data.lrc?.lyric);
  const lines = parseLyrics(original);
  if (!lines.length || lines.at(-1)!.time * 1000 > durationMs + 1500) return;
  const translation = !requireContributors || data.transUser?.userid
    ? text(data.ytlrc?.lyric) || text(data.tlyric?.lyric) : '';
  const paired = translation && alignTranslations(lines, parseLyrics(translation)).size > 0;
  return { original, translation: paired ? translation : '', romaji: '' };
}
