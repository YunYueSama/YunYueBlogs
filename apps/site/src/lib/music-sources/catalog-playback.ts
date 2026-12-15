import { kugouPlayback } from '../../components/public/kugou-playback';
import { officialPlayback, PublishedPlaybackError } from '../../components/public/published-netease';
import { publicKugouRecording } from '../../components/public/recording-quality';
import { xinghaiPlayback } from '../../components/public/xinghai-playback';
import { prisma } from '../prisma';
import { matchedNeteaseId, recordingFor, type TrackSource } from './recording';
import { catalogChannel, type CatalogSource, type CatalogTrack } from './catalog';
import { isLibrary } from './libraries';
import { verifiedLowerTier } from './public-catalog';

export function catalogRecording(source: CatalogSource, song: CatalogTrack) {
  const { title, artist, album, coverUrl, channel: _channel, ...recording } = song;
  const channel = catalogChannel(source, song);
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
  useBackup = false,
) {
  const recording = recordingFor(track);
  if (!recording || !recording.durationMs) throw Error('duration');
  if (recording.standard) {
    const pair = matchedNeteaseId(recording.standard, recording.durationMs);
    if (pair && !useBackup) {
      const preferred = await officialPlayback(pair, { matchedDurationMs: recording.durationMs }, fetch).catch(() => undefined);
      if (preferred) return { address: { ...preferred, fallback: 'kugou' as const }, provider: 'netease' as const };
    }
    const address = await publicKugouRecording(
      { id: recording.standard.hash, name: track.title, artist: track.artist, durationMs: recording.durationMs },
      fetch,
      recording.standard,
    ).catch(() => undefined);
    if (!address) throw new PublishedPlaybackError('暂时无法核验这首歌的完整 128 kbps 版本，请重试或换一首。', 422);
    return { address, provider: 'kugou' as const };
  }
  if (source.startsWith('file:')) {
    const file = await prisma.musicSourceFile.findUnique({ where: { id: source.slice(5) } });
    if (!file) throw Error('removed');
    const { filePlayback } = await import('./file-playback');
    return { address: await filePlayback(file, track, refresh), provider: 'file' as const };
  }
  if (source === 'xinghai') {
    const native = recording.native;
    if (!recording.kugou && (!native || !isLibrary(native.platform) || native.platform === 'kg'))
      throw Error('channel');
    const address = await xinghaiPlayback(
      {
        id: native?.musicInfo.songmid || track.sourceId!,
        platform: native && isLibrary(native.platform) ? native.platform : undefined,
        tier: await verifiedLowerTier(native, recording.durationMs),
        title: track.title,
        artist: track.artist,
        album: track.album,
        durationMs: recording.durationMs,
        kugou: recording.kugou,
      },
      refresh,
    );
    return { address, provider: 'xinghai' as const };
  }
  if (!recording.kugou) throw Error('channel');
  const address = await kugouPlayback(track.sourceId!, refresh, recording.kugou);
  if (!address) throw Error('account');
  return { address, provider: 'kugou' as const };
}
