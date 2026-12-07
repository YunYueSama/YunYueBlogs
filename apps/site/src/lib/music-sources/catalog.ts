import { createRequire } from 'node:module';
import { unstable_cache } from 'next/cache';
import { z } from 'zod';

export type CatalogChannel = 'netease' | 'kugou';
export type CatalogTrack = {
  id: string;
  title: string;
  artist: string;
  album: string;
  coverUrl: string;
  durationMs: number;
  highHash?: string;
  albumId?: string;
  albumAudioId?: string;
};

const requireSdk = createRequire(import.meta.url);
const netease = z.object({
  code: z.literal(200),
  result: z.object({
    songs: z
      .array(
        z.object({
          id: z.number(),
          name: z.string(),
          dt: z.number(),
          ar: z.array(z.object({ name: z.string() })),
          al: z.object({ name: z.string(), picUrl: z.string().optional() }),
        }),
      )
      .optional(),
  }),
});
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
export async function readCatalog(channel: CatalogChannel, query: string): Promise<CatalogTrack[]> {
  if (!query.trim() || query.length > 100) throw Error('query');
  if (channel === 'netease') {
    const url = new URL('https://music.163.com/api/cloudsearch/pc');
    url.search = new URLSearchParams({ s: query, type: '1', limit: '15' }).toString();
    const response = await fetch(url, { signal: AbortSignal.timeout(6000), cache: 'no-store' });
    if (!response.ok) throw Error('catalog');
    return (netease.parse(await response.json()).result.songs || [])
      .filter((song) => song.dt > 0)
      .map((song) => ({
        id: String(song.id),
        title: song.name,
        artist: song.ar.map((a) => a.name).join('、'),
        album: song.al.name,
        coverUrl: cover(song.al.picUrl, '.music.126.net'),
        durationMs: song.dt,
      }));
  }
  if (channel !== 'kugou') throw Error('channel');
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
export const searchCatalog = unstable_cache(readCatalog, ['admin-catalog-search-v1'], {
  revalidate: 300,
});
