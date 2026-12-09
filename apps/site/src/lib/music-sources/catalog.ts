import { createRequire } from 'node:module';
import { unstable_cache } from 'next/cache';
import { z } from 'zod';
import { parseLyrics } from '@/components/public/lyrics';

export type CatalogSource = 'xinghai' | 'kugou' | `file:${string}`;
export function validCatalogSource(source: unknown): source is CatalogSource {
  return (
    source === 'xinghai' ||
    source === 'kugou' ||
    (typeof source === 'string' && /^file:[a-f0-9]{64}$/.test(source))
  );
}
export type CatalogTrack = {
  id: string;
  title: string;
  artist: string;
  album: string;
  coverUrl: string;
  durationMs: number;
  native?: { platform: string; musicInfo: Record<string, string> };
  highHash?: string;
  albumId?: string;
  albumAudioId?: string;
};

const requireSdk = createRequire(import.meta.url);
const kugou = z.object({
  status: z.literal(1),
  data: z.object({
    lists: z.array(
      z.object({
        FileHash: z.string(),
        OriSongName: z.string(),
        SingerName: z.string(),
        AlbumName: z.string(),
        Image: z.string().optional(),
        Duration: z.number(),
        HQFileHash: z.string(),
        AlbumID: z.coerce.string(),
        MixSongID: z.coerce.string(),
      }),
    ),
  }),
});
function cover(value: string | undefined, cdn: string) {
  if (!value || !URL.canParse(value)) return '';
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname.endsWith(cdn)) return '';
  return value.replace(/^http:/, 'https:').replace('{size}', '400');
}
async function readKugou(query: string): Promise<CatalogTrack[]> {
  requireSdk('axios').defaults.timeout ||= 6000;
  const search = requireSdk('kugoumusicapi/module/search.js');
  const { createRequest } = requireSdk('kugoumusicapi/util/request.js');
  const response = await search({ keywords: query, pagesize: 15 }, createRequest);
  const songs = kugou.parse(response.body).data.lists;
  return songs
    .filter((song) => song.Duration > 0 && /^[a-f0-9]{32}$/i.test(song.FileHash))
    .map((song) => ({
      id: song.FileHash.toUpperCase(),
      title: song.OriSongName,
      artist: song.SingerName,
      album: song.AlbumName,
      coverUrl: cover(song.Image, '.kugou.com'),
      durationMs: song.Duration * 1000,
      albumId: song.AlbumID,
      albumAudioId: song.MixSongID,
      highHash: song.HQFileHash.toUpperCase(),
    }));
}
const kugouCatalog = unstable_cache(readKugou, ['kugou-studio-catalog-v2'], { revalidate: 300 });
const nativeCatalog = unstable_cache(
  async (id: string, query: string) => {
    const { prisma } = await import('../prisma');
    const file = await prisma.musicSourceFile.findUnique({ where: { id } });
    if (!file) throw Error('removed');
    const { runLx } = await import('./runtime');
    const result = await runLx(file.code, {
      hosts: file.hosts.split(','),
      input: { action: 'search', info: { text: query, page: 1, limit: 15 } },
    });
    if (result.searchUnsupported) return null;
    const songs = new Map<string, CatalogTrack>();
    for (const item of result.list || []) {
      const id = item.songmid || item.id || item.hash;
      if (!id || !item.name || id.length > 150 || songs.has(id)) continue;
      const time = item.duration || item.interval || '';
      const seconds = /^\d+:\d{2}$/.test(time)
        ? time.split(':').reduce((n, v) => n * 60 + Number(v), 0)
        : Number(time);
      const durationMs = seconds > 86400 ? seconds : seconds * 1000;
      songs.set(id, {
        id,
        title: item.name,
        artist: item.singer || '',
        album: item.albumName || '',
        durationMs: Number.isFinite(durationMs) ? durationMs : 0,
        coverUrl: item.pic?.startsWith('https://') ? item.pic : '',
        native: { platform: result.platform!, musicInfo: item },
      });
    }
    return [...songs.values()];
  },
  ['lx-studio-catalog-v1'],
  { revalidate: 300, tags: ['music-source-policy'] },
);
export async function searchCatalog(source: CatalogSource, query: string, useKugouCatalog = false) {
  if (!validCatalogSource(source) || !query.trim() || query.length > 100) throw Error('query');
  let notice = '';
  if (source.startsWith('file:')) {
    const { prisma } = await import('../prisma');
    const id = source.slice(5);
    const file = await prisma.musicSourceFile.findUnique({ where: { id }, select: { platforms: true } });
    if (!file) throw Error('removed');
    if (!useKugouCatalog)
      try {
        const songs = await nativeCatalog(id, query);
        if (songs !== null) return { songs, notice: '来自所选音源的曲库' };
      } catch {
        notice = '所选音源暂时无法搜索，以下曲目来自酷狗曲库。试听使用所选音源。';
      }
    if (!file.platforms.split(',').includes('kg')) throw Error('channel');
  }
  return {
    songs: await kugouCatalog(query),
    notice: notice || (source === 'kugou' ? '来自酷狗曲库' : '来自酷狗曲库，试听使用所选音源。'),
  };
}

export async function catalogLyrics(song: CatalogTrack) {
  if (song.native) return '';
  const { createRequest } = requireSdk('kugoumusicapi/util/request.js');
  const lookup = requireSdk('kugoumusicapi/module/search_lyric.js');
  const fetchLyric = requireSdk('kugoumusicapi/module/lyric.js');
  const result = await lookup(
    { hash: song.id, duration: song.durationMs, album_audio_id: song.albumAudioId },
    createRequest,
  );
  const candidate = result.body?.candidates?.[0];
  if (!candidate?.id || !candidate.accesskey) return '';
  // LRC discards the word timing available in KRC. Keep the provider's true timing;
  // recordings without a usable karaoke file still get their ordinary synced lyrics.
  for (const fmt of ['krc', 'lrc']) {
    const response = await fetchLyric(
      { id: candidate.id, accesskey: candidate.accesskey, fmt, decode: true },
      createRequest,
    ).catch(() => null);
    const lyric = response?.body?.decodeContent;
    if (typeof lyric !== 'string' || lyric.length > 140000) continue;
    const lines = parseLyrics(lyric);
    if (fmt === 'krc' ? lines.some(line => line.words?.length) : lines.length) return lyric;
  }
  return '';
}
