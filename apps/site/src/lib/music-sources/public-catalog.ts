import { searchCatalog } from '@catalog/music-catalog.mjs';
import { libraryChannels, type Library } from './libraries';
import type { CatalogTrack } from './catalog';
import type { LowerTier } from '../../components/public/verify-mp3';

// These requests use the project's fixed public catalogue endpoints. LX scripts
// have their own per-file network permissions and never receive site credentials.
async function metadata(target: string, options: {method?: string; body?: object; headers?: Record<string,string>}) {
  const url = new URL(target);
  if (!['search.kuwo.cn','jadeite.migu.cn','u.y.qq.com'].includes(url.hostname)) throw Error('catalog');
  url.protocol = 'https:';
  const response = await fetch(url, {
    method: options.method || 'GET', headers: { ...(options.body && {'Content-Type':'application/json'}), ...options.headers },
    body: options.body && JSON.stringify(options.body),
    signal: AbortSignal.timeout(6000), redirect: 'error', cache: 'no-store',
  });
  if (!response.ok) throw Error('catalog');
  return { body: await response.json() };
}

export async function neteaseMetadata(path: string, load: typeof fetch = fetch) {
  const response = await load('https://music.163.com/api/' + path, {
    headers: { Referer: 'https://music.163.com/' }, redirect: 'error',
    signal: AbortSignal.timeout(4500), next: { revalidate: 3600 },
  });
  if (!response.ok) throw Error('catalog');
  return response.json();
}

export function neteaseSearch(query: string, load: typeof fetch = fetch) {
  return neteaseMetadata('cloudsearch/pc?' + new URLSearchParams({
    s: query, type: '1', offset: '0', limit: '15',
  }), load);
}

export async function publicCatalog(library: Exclude<Library, 'kg'>, query: string): Promise<CatalogTrack[]> {
  const channel = libraryChannels[library];
  const rows = await searchCatalog({ channel, query }, async (source, action, params) => {
    if (source !== 'netease' || action !== 'cloudsearch') throw Error('catalog');
    return { body: await neteaseSearch(params.keywords) };
  }, metadata);
  return rows.items.map(item => {
    const musicInfo: Record<string, string> = { id: item.id, source: library };
    for (const key of ['songmid','songId','albumId','albumMid','strMediaMid','copyrightId'] as const) {
      const value = item.lx[key];
      if (value && value !== 'undefined' && value !== 'null') musicInfo[key] = value;
    }
    musicInfo.songmid ||= item.id;
    return {
      channel, id: item.id, title: item.name, artist: item.artist, album: item.album,
      durationMs: item.durationMs, coverUrl: item.cover,
      native: { platform: library, musicInfo,
        ...(library === 'wy' && !item.lx._types['320k'] && { checkStandard: true }) },
    };
  });
}

// A missing search tier alone is insufficient. Only explicit absence in the
// recording details plus an exact MP3 size can opt a NetEase track into a lower tier.
export async function verifiedLowerTier(
  native: CatalogTrack['native'], durationMs: number, load: typeof fetch = fetch,
): Promise<LowerTier | undefined> {
  if (!native?.checkStandard || native.platform !== 'wy') return;
  const id = native.musicInfo.songmid;
  if (!/^\d{1,20}$/.test(id)) return;
  const detail = await neteaseMetadata('song/detail/?id=' + id + '&ids=%5B' + id + '%5D', load).catch(() => null);
  const song = detail?.songs?.[0];
  const mp3 = song?.mMusic?.bitrate === 192000 ? song.mMusic : song?.lMusic;
  if (detail?.code === 200 && String(song?.id) === id && song.hMusic === null && song.fee === 0 &&
      mp3?.extension === 'mp3' && [128000,192000].includes(mp3.bitrate) && Number.isSafeInteger(mp3.size) && mp3.size > 0 &&
      Math.abs(song.duration - durationMs) <= 1500 && Math.abs(mp3.playTime - durationMs) <= 1500)
    return { bitrate: mp3.bitrate === 192000 ? 192 : 128, size: mp3.size };
}
