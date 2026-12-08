import type { CatalogSource, CatalogTrack } from './catalog';
import { kugouRecordings } from '../../components/public/kugou-recordings';

export type TrackSource = {
  sourceId: string | null;
  sourcePlatform: string | null;
  catalogRecording?: string | null;
};
export function recordingFor(track: TrackSource):
  | {
      durationMs: number;
      kugou?: (typeof kugouRecordings)[string];
      provider?: CatalogSource;
      native?: CatalogTrack['native'];
    }
  | undefined {
  const key = track.sourceId || '';
  const mapped = track.sourcePlatform === 'netease' ? kugouRecordings[key] : undefined;
  if (mapped) {
    const data = track.catalogRecording ? JSON.parse(track.catalogRecording) : null;
    return {
      durationMs: mapped.durationMs,
      kugou: mapped,
      ...(data?.id === key && data.channel === track.sourcePlatform && { provider: data.provider }),
    };
  }
  if (!track.catalogRecording) return;
  const data = JSON.parse(track.catalogRecording);
  // Editing the platform or ID invalidates the old search result's duration and hashes.
  if (data.channel !== track.sourcePlatform || data.id !== key) return;
  const recording: (typeof kugouRecordings)[string] | undefined =
    data.channel === 'kugou' && /^[a-f0-9]{32}$/i.test(data.highHash)
      ? {
          hash: key,
          highHash: data.highHash,
          durationMs: data.durationMs,
          albumId: data.albumId,
          highAlbumId: data.albumId,
          albumAudioId: data.albumAudioId,
          highAlbumAudioId: data.albumAudioId,
        }
      : undefined;
  return {
    durationMs: Number(data.durationMs),
    kugou: recording,
    provider: data.provider,
    native: data.native,
  };
}
