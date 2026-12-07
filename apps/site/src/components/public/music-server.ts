import {recordingFor} from '@/lib/music-sources/recording';
import 'server-only';
import { prisma } from '@/lib/prisma';
import { isQuality, type PublicTrack } from './music-types';
import { getPublicSettings } from '@/lib/site-settings';
import { originalCatalog, originalPlayUrl } from './original-catalog';

export async function getPublicTracks(): Promise<PublicTrack[]> {
  const [rows, catalog] = await Promise.all([
    prisma.track.findMany({
      where: { active: true },
      orderBy: [{ order: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        title: true,
        artist: true,
        album: true,
        coverUrl: true,
        quality: true,
        audioUrl: true,
        sourcePlatform: true,
        sourceId: true,
        catalogRecording: true,
      },
    }),
    getPublicSettings().then((settings) =>
      settings?.usesOriginalMusic ? originalCatalog() : undefined,
    ),
  ]);
  return rows.map((row) => {
    const key =
      row.sourcePlatform && row.sourceId ? row.sourcePlatform + ':' + row.sourceId : undefined;
    const original = !recordingFor(row)?.provider && !row.audioUrl && catalog && catalog.tracks.find((t) => t.key === key);
    return {
      id: row.id,
      title: row.title,
      artist: row.artist,
      album: row.album || '',
      coverUrl: row.coverUrl || '',
      quality: isQuality(row.quality) ? row.quality : 'high',
      adjustable: !row.audioUrl && !!row.sourcePlatform && !!row.sourceId,
      legacyKey: row.sourcePlatform?.startsWith('file:') ? undefined : key,
      ...(original &&
        catalog && {
          originalPlayback: originalPlayUrl(catalog, original.key),
          originalQuality: catalog.quality,
          durationMs: original.durationMs,
        }),
    };
  });
}
