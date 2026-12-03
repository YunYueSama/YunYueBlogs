import 'server-only';
import { cache } from 'react';
import { musicServiceUrl, publishedMusicOrigin } from './legacy-music';

type OriginalTrack = {
  key: string;
  id: string;
  source: string;
  name: string;
  artist: string;
  album: string;
  durationMs: number;
};
type OriginalCatalog = {
  version: 1;
  revision: string;
  quality: '320k' | 'lossless';
  tracks: OriginalTrack[];
};

export function usesOriginalMusic(base: string | null | undefined) {
  if (!base) return false;
  try {
    return musicServiceUrl(base).href === publishedMusicOrigin + '/api/music';
  } catch {
    return false;
  }
}

// The original deployment owns this revision and the associated LX track metadata. The
// Worker independently reads and validates the same manifest before granting playback.
export const originalCatalog = cache(async (): Promise<OriginalCatalog | undefined> => {
  try {
    const response = await fetch(publishedMusicOrigin + '/music-catalog.json', {
      next: { revalidate: 1800 },
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return;
    const data = await response.json();
    if (
      data?.version === 1 &&
      /^[a-f0-9]{64}$/.test(data.revision) &&
      ['320k', 'lossless'].includes(data.quality) &&
      Array.isArray(data.tracks) &&
      data.tracks.length <= 100 &&
      data.tracks.every(
        (t: OriginalTrack) =>
          t &&
          typeof t.source === 'string' &&
          typeof t.id === 'string' &&
          t.key === t.source + ':' + t.id,
      )
    )
      return data;
  } catch {
    /* A self-hosted or offline site can still use its configured music endpoint. */
  }
});

export function originalPlayUrl(catalog: OriginalCatalog, key: string) {
  const url = new URL('https://admin.yunyuesama.cn/public/music/play');
  url.searchParams.set('catalog', catalog.revision);
  url.searchParams.set('track', key);
  return url.href;
}
