import type { Quality } from './music-types';
import { isOriginalAddress, originalPrepare, refreshedOriginal, verifiedDestination } from './original-playback';

export type Address = {
  url: string;
  quality?: string;
  original?: string;
  expiresAt?: number;
  fallback?: 'account';
};
type Preparation = { path: string; started: number; result: Promise<Response | null> };
const preparedTracks = new Map<string, Preparation>();
const inFlight = new Set<string>();
declare global {
  interface Window {
    yunyueTrackPreparation?: Preparation;
  }
}

// Install the same-origin metadata request from music-page HTML while the app scripts load.
// Data attributes keep editable track IDs out of executable source. A soft navigation uses
// preparePlayback below because the player and its audio element persist between routes.
export const prepareOnEntry = `(() => {
  if (document.visibilityState === 'hidden' || navigator.connection?.saveData || navigator.onLine === false) return;
  const script = document.currentScript;
  const tracks = JSON.parse(script.dataset.tracks);
  let selected;
  try {
    const state = JSON.parse(sessionStorage.getItem('yunyue:music-state:v2') || '{}');
    selected = tracks.find(row => row[0] === state.songId || row[1] === state.songId);
  } catch {}
  selected ||= tracks[0];
  if (!selected?.[2]) return;
  const quality = script.dataset.quality;
  let path = '/api/music/' + encodeURIComponent(selected[0]) + '?quality=' + quality;
  let target = path, options = {headers:{accept:'application/json'}};
  window.yunyueTrackPreparation = { path, started: Date.now(), result:
    fetch(target, options).catch(() => null) };
})();`;

export function addressPath(id: string, quality: Quality) {
  return '/api/music/' + encodeURIComponent(id) + '?quality=' + quality;
}

function withOriginalRenewal(fallback: string, original: string) {
  const renewal = new URL(original).searchParams.get('renewal');
  if (!renewal) return fallback;
  const url = new URL(fallback, 'https://yunyuesama.cn');
  url.searchParams.set('renewal', renewal);
  return url.pathname + url.search;
}

export function preparePlayback(path: string, explicit = false) {
  if (
    document.visibilityState === 'hidden' ||
    !navigator.onLine ||
    (!explicit &&
      (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData)
  )
    return;
  const previous = preparedTracks.get(path) || window.yunyueTrackPreparation;
  if (previous?.path === path && Date.now() - previous.started < 60000) return previous;
  if (!explicit && inFlight.size >= 2) return;
  inFlight.add(path);
  const entry = {
    path,
    started: Date.now(),
    result: (isOriginalAddress(path)
      ? originalPrepare(path)
      : fetch(path, { headers: { accept: 'application/json' } })
    )
      .then(response => {
        if (!response?.ok) preparedTracks.delete(path);
        return response;
      })
      .catch(() => null)
      .finally(() => inFlight.delete(path)),
  };
  if (preparedTracks.size >= 24) preparedTracks.delete(preparedTracks.keys().next().value!);
  preparedTracks.set(path, entry);
  return entry;
}

class PlaybackMessage extends Error {}
export async function playbackAddress(
  path: string,
  signal: AbortSignal,
  fallback?: string,
): Promise<Address> {
  const prepared = preparedTracks.get(path) || window.yunyueTrackPreparation;
  if (isOriginalAddress(path)) {
    preparedTracks.delete(path);
    if (window.yunyueTrackPreparation?.path === path) delete window.yunyueTrackPreparation;
  }
  const request = (cache: RequestCache) =>
    fetch(path, { signal, cache, headers: { accept: 'application/json' } });
  const read = async (response: Response | null) => {
    if (!response?.headers.get('content-type')?.includes('application/json')) throw new Error();
    const data = await response.clone().json();
    if (!response.ok || typeof data?.url !== 'string') {
      if (typeof data?.error === 'string') throw new PlaybackMessage(data.error);
      throw new Error();
    }
    return data;
  };
  try {
    const fresh = prepared?.path === path && Date.now() - prepared.started < 60000;
    if (isOriginalAddress(path)) {
      // A cold selection uses one server lookup, which checks the published Worker and
      // its compatible recordings together. An existing reader-side lookup is shared.
      const response = fresh ? await prepared.result : null;
      signal.throwIfAborted();
      if (response?.ok) {
        const data = await response.clone().json().catch(() => null);
        const dest = verifiedDestination(data?.url);
        if (dest && Number(data?.expiresAt) > Date.now() + 5000)
          return { url: dest.href, original: path };
      } else if (response?.status === 409) {
        const refreshed = await refreshedOriginal(path, signal);
        return fallback
          ? playbackAddress(withOriginalRenewal(fallback, refreshed), signal)
          : { url: refreshed, original: refreshed };
      } else if (response && [401, 403, 429, 451].includes(response.status)) {
        throw new PlaybackMessage(
          response.status === 429
            ? '当前播放服务已达到用量限制，请稍后重试。'
            : '当前音源未授权播放这首歌，请选择其他歌曲。',
        );
      } else if (response) {
        const problem = await response.json().catch(() => null);
        if (![502, 503, 504].includes(response.status) ||
            !['music_upstream', 'music_preparing'].includes(problem?.code))
          throw new PlaybackMessage('播放来源暂时不可用，请稍后重试。');
      }
      return fallback
        ? playbackAddress(withOriginalRenewal(fallback, path), signal)
        : { url: path, original: path };
    }
    if (fresh) {
      const response = await prepared.result;
      signal.throwIfAborted();
      if (!response?.ok) {
        preparedTracks.delete(path);
        if (window.yunyueTrackPreparation?.path === path) delete window.yunyueTrackPreparation;
        return await read(await request('reload'));
      }
      const data = await read(response);
      if (!Number.isFinite(data.expiresAt) || data.expiresAt > Date.now() + 1000) return data;
      return await read(await request('reload'));
    }
    const entry = { path, started: Date.now(), result: request('default') };
    if (preparedTracks.size >= 24) preparedTracks.delete(preparedTracks.keys().next().value!);
    preparedTracks.set(path, entry);
    try { return await read(await entry.result); }
    catch (error) { if (preparedTracks.get(path) === entry) preparedTracks.delete(path); throw error; }
  } catch (error) {
    if (error instanceof PlaybackMessage) throw error;
    throw new PlaybackMessage('音乐服务暂时没有返回播放地址，请重试或换一首。');
  }
}
