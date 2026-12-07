import { kugouPlayback } from '../../components/public/kugou-playback';
import { xinghaiPlayback } from '../../components/public/xinghai-playback';
import { prisma } from '../prisma';
import { recordingFor, type TrackSource } from './recording';
import type { CatalogSource, CatalogTrack } from './catalog';

export function catalogRecording(source: CatalogSource, song: CatalogTrack) {
  const { title, artist, album, coverUrl, ...recording } = song;
  const channel = song.native ? source : 'kugou';
  return {
    title,
    artist,
    album,
    coverUrl,
    sourcePlatform: channel,
    sourceId: song.id,
    catalogRecording: JSON.stringify({ ...recording, channel, provider: source }),
  };
}

export async function selectedPlayback(
  source: CatalogSource,
  track: TrackSource & { title: string; artist: string; album: string },
  refresh = false,
) {
  const recording = recordingFor(track);
  if (!recording || !recording.durationMs) throw Error('duration');
  if (source.startsWith('file:')) {
    const file = await prisma.musicSourceFile.findUnique({ where: { id: source.slice(5) } });
    if (!file) throw Error('removed');
    const { filePlayback } = await import('./file-playback');
    return { address: await filePlayback(file, track, refresh), provider: 'file' as const };
  }
  if (!recording.kugou) throw Error('channel');
  if (source === 'xinghai') {
    const address = await xinghaiPlayback(
      {
        id: track.sourceId!,
        title: track.title,
        artist: track.artist,
        durationMs: recording.durationMs,
        kugou: recording.kugou,
      },
      refresh,
    );
    return { address, provider: 'xinghai' as const };
  }
  const address = await kugouPlayback(track.sourceId!, refresh, recording.kugou);
  if (!address) throw Error('account');
  return { address, provider: 'kugou' as const };
}
