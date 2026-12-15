import type { CatalogSource, CatalogTrack } from './catalog';
import { kugouRecordings } from '../../components/public/kugou-recordings';

export type StandardKugouEdition = { hash: string; albumId: number; albumAudioId: string };

// This particular pair was checked against the audio at the start, middle and
// end. Title matches alone must never authorize switching to a different audio file.
export function matchedNeteaseId(standard: StandardKugouEdition | undefined, durationMs: number) {
  if (standard?.hash === '21769259B9104ED71A1634938F6C6FE8' &&
      standard.albumAudioId === '65318104' && Math.abs(durationMs - 483000) <= 1500)
    return '33414791';
}

export type TrackSource = {
  sourceId: string | null;
  sourcePlatform: string | null;
  catalogRecording?: string | null;
};
export function recordingFor(track: TrackSource):
  | {
      durationMs: number;
      kugou?: (typeof kugouRecordings)[string];
      standard?: StandardKugouEdition;
      provider?: CatalogSource;
      native?: CatalogTrack['native'];
    }
  | undefined {
  const key = track.sourceId || '';
  const data = track.catalogRecording ? JSON.parse(track.catalogRecording) : null;
  // A new library selection can share a NetEase ID with a legacy Kugou mapping.
  // Preserve the explicit library instead of silently using the mapped recording.
  if (data?.native && data.id === key && data.channel === track.sourcePlatform)
    return { durationMs: Number(data.durationMs), native: data.native, provider: data.provider };
  const mapped = track.sourcePlatform === 'netease' ? kugouRecordings[key] : undefined;
  if (mapped) {
    return {
      durationMs: mapped.durationMs,
      kugou: mapped,
      ...(data?.id === key && data.channel === track.sourcePlatform && { provider: data.provider }),
    };
  }
  if (!data) return;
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
  // A blank HQFileHash is a catalogue answer. Missing fields and native script
  // results say nothing about the availability of a higher tier.
  const standard: StandardKugouEdition | undefined =
    data.channel === 'kugou' && !data.native && data.highHash === '' &&
    /^[a-f0-9]{32}$/i.test(key) && /^\d*$/.test(data.albumId) && /^\d+$/.test(data.albumAudioId)
      ? { hash: key.toUpperCase(), albumId: Number(data.albumId), albumAudioId: data.albumAudioId }
      : undefined;
  return {
    durationMs: Number(data.durationMs),
    kugou: recording,
    standard,
    provider: data.provider ?? (standard ? 'kugou' : undefined),
    native: data.native,
  };
}
