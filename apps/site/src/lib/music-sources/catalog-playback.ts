import { kugouPlayback } from '../../components/public/kugou-playback';
import { PublishedPlaybackError } from '../../components/public/published-netease';
import { firstPlayback } from '../../components/public/first-playback';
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
    const { standard, durationMs } = recording;
    const backup = async () => {
      const address = await publicKugouRecording(
        { id: standard.hash, name: track.title, artist: track.artist, durationMs }, fetch, standard,
      ).catch(() => undefined);
      if (!address) throw new PublishedPlaybackError('暂时无法核验这首歌的完整 128 kbps 版本，请重试或换一首。', 422);
      return { address, provider: 'kugou' as const };
    };
    const pair = matchedNeteaseId(standard, durationMs);
    if (!pair || useBackup) return backup();

    // The hosted NetEase player endpoint returns no URL for this recording.
    // Check the public inventory, then verify the actual CDN file supplied by Xinghai.
    const preferred = async () => {
      const tier = await verifiedLowerTier(
        { platform: 'wy', musicInfo: { songmid: pair }, checkStandard: true }, durationMs,
      );
      if (tier?.bitrate !== 192) throw Error('unverified tier');
      const address = await xinghaiPlayback({
        id: pair, platform: 'wy', title: track.title, artist: track.artist, durationMs, tier,
      }, refresh);
      return { address: { ...address, fallback: 'kugou' as const }, provider: 'xinghai' as const };
    };
    type Result = Awaited<ReturnType<typeof preferred | typeof backup>>;
    return firstPlayback<Result>(preferred(), backup, 1450, 350);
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
