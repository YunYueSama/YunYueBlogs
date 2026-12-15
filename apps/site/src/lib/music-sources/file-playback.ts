import { verifyFullMp3 } from '../../components/public/verify-mp3';
import { matchedNeteaseId, recordingFor, type TrackSource } from './recording';
import { runLx } from './runtime';
import { sourceHosts, sourceRequest } from './network';
import { libraryMediaHost } from './libraries';
import { verifiedLowerTier } from './public-catalog';

type FileSource = { id: string; code: string; hosts: string; platforms: string };
type Track = TrackSource & { title: string; artist: string; album: string };
type Address = { url: string; quality: string; expiresAt: number };
const recent = new Map<string, Address>();
const inFlight = new Map<string, Promise<Address>>();

async function resolve(file: FileSource, track: Track): Promise<Address> {
  const recording = recordingFor(track);
  if (!recording?.durationMs) throw Error('recording');
  const platforms = file.platforms.split(',');
  // A file trial must use the script itself, including for the confirmed
  // cross-library recording that has no Kugou HQ hash.
  const paired = matchedNeteaseId(recording.standard, recording.durationMs);
  const native = paired
    ? { platform: 'wy', musicInfo: { id: paired, songmid: paired } as Record<string, string>, checkStandard: true }
    : recording.native;
  const source = native?.platform || (track.sourcePlatform==='netease' && platforms.includes('wy') ? 'wy' : 'kg');
  const kg = recording.kugou;
  if (!platforms.includes(source) || (source==='kg' && !kg && !native)) throw Error('channel');
  const musicInfo = {
    source,
    id: track.sourceId,
    songmid: track.sourceId,
    name: track.title,
    singer: track.artist,
    albumName: track.album,
    interval: Math.round(recording.durationMs / 1000),
    ...native?.musicInfo,
    ...(native?.musicInfo.highHash && {_types:{'320k':{hash:native.musicInfo.highHash}}}),
    ...(source === 'kg' && kg && {
      hash: kg.hash,
      songmid: kg.hash,
      albumId: kg.albumId,
      _types: { '320k': { hash: kg.highHash } },
    }),
  };
  const hosts = sourceHosts(file.hosts);
  const tier = await verifiedLowerTier(native, recording.durationMs);
  const input = { action: 'musicUrl', source, info: { type: tier?.bitrate === 128 ? '128k' : '320k', musicInfo } };
  const out = await runLx(file.code, { input, hosts });
  const url = new URL(out.url);
  const knownCdn = libraryMediaHost(source, url.hostname);
  if (!knownCdn && !hosts.includes(url.hostname)) throw Error('media host');
  if (knownCdn && url.protocol === 'http:') url.protocol = 'https:';
  const signal = AbortSignal.timeout(3000);
  const sample: typeof fetch = (target, init) =>
    sourceRequest(
      new URL(String(target)),
      { headers: Object.fromEntries(new Headers(init?.headers)) },
      signal,
      4096,
    );
  await verifyFullMp3(url, recording.durationMs, sample, signal, tier);
  return { url: url.href, quality: (tier?.bitrate ?? 320) + ' kbps', expiresAt: Date.now() + 60000 };
}

export async function filePlayback(file: FileSource, track: Track, refresh = false) {
  const key = file.id + '|' + file.hosts + '|' + track.sourcePlatform + ':' + track.sourceId;
  const pending = inFlight.get(key);
  if (pending) return pending;
  const entry = recent.get(key);
  if (!refresh && entry && entry.expiresAt > Date.now() + 10000) return entry;
  // Rapid selections and concurrent refreshes share work without opening an
  // unbounded number of guest heaps or sets of upstream requests per instance.
  if (inFlight.size >= 4) throw Error('source busy');
  recent.delete(key);
  const value = resolve(file, track);
  inFlight.set(key, value);
  try {
    const address = await value;
    if (recent.size >= 32) recent.delete(recent.keys().next().value!);
    recent.set(key, address);
    return address;
  } finally {
    inFlight.delete(key);
  }
}
