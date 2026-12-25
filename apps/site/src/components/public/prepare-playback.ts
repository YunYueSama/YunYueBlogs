import type { LyricSet, Quality } from './music-types';
import { mistLoadTimeout, mistScript, staticMusicMedia, mistStrokeUrl } from './music-appearance';
import { isOriginalAddress, originalPrepare, refreshedOriginal, verifiedDestination } from './original-playback';

export type Address = {
  url: string;
  quality?: string;
  durationMs?: number;
  original?: string;
  expiresAt?: number;
  fallback?: 'account' | 'kugou';
};
type Preparation = { path: string; started: number; result: Promise<Response | null>; controller?: AbortController };
const preparedTracks = new Map<string, Preparation>();
const inFlight = new Set<string>();
declare global {
  interface Window {
    yunyueTrackPreparation?: Preparation;
    yunyueMistLyrics?: { id: string; result: Promise<LyricSet | null> };
    yunyueMistStrokes?: Promise<ArrayBuffer | null>;
  }
}

// Install the same-origin metadata request from music-page HTML while the app scripts load.
// Data attributes keep editable track IDs out of executable source. A soft navigation uses
// preparePlayback below because the player and its audio element persist between routes.
export const prepareOnEntry = `(() => {
  let mist = false;
  try {
    mist = localStorage.getItem('yunyue:lyric-style') === 'nebbia';
    if (mist) document.documentElement.dataset.mistBoot = '';
  } catch {}
  if (document.visibilityState === 'hidden' || navigator.connection?.saveData || navigator.onLine === false) return;
  const script = document.currentScript;
  const tracks = JSON.parse(script.dataset.tracks);
  let selected;
  try {
    const state = JSON.parse(sessionStorage.getItem('yunyue:music-state:v2') || '{}');
    selected = tracks.find(row => row[0] === state.songId || row[1] === state.songId);
  } catch {}
  selected ||= tracks[0];
  if (mist && selected && !matchMedia('${staticMusicMedia}').matches) {
    const id = selected[0];
    window.yunyueMistLyrics = { id, result: fetch('/api/music/' + encodeURIComponent(id) + '?part=lyrics', {signal:AbortSignal.timeout?.(5000)})
      .then(r => r.ok ? r.json() : null).then(data => {
        const text = data?.original || data?.translation || '';
        if (${mistScript}.test(text) && !text.includes('纯音乐') && !window.yunyueMistStrokes)
          window.yunyueMistStrokes = fetch('${mistStrokeUrl}', {cache:'force-cache',priority:'low',signal:AbortSignal.timeout?.(${mistLoadTimeout})})
            .then(r => r.ok ? r.arrayBuffer() : null).catch(() => null);
        return data;
      }).catch(() => null) };
  }
  if (!selected?.[2]) return;
  const quality = script.dataset.quality;
  let path = '/api/music/' + encodeURIComponent(selected[0]) + '?quality=' + quality;
  const controller = new AbortController();
  window.yunyueTrackPreparation = { path, controller, started: Date.now(), result:
    fetch(path, {headers:{accept:'application/json'}, signal:AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])}).catch(() => null) };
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
  const controller = new AbortController();
  const entry = {
    path,
    controller,
    started: Date.now(),
    result: (isOriginalAddress(path)
      ? originalPrepare(path)
      : fetch(path, { headers: { accept: 'application/json' },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) })
    )
      .catch(() => null)
      .finally(() => inFlight.delete(path)),
  };
  if (preparedTracks.size >= 24) preparedTracks.delete(preparedTracks.keys().next().value!);
  preparedTracks.set(path, entry);
  return entry;
}

class PlaybackMessage extends Error {}

// WebKit can keep reporting HAVE_ENOUGH_DATA and never fire waiting while
// the audio clock is frozen. Track progress only while native audio is playing.
export function watchNativeBuffer(
  audio: HTMLAudioElement,
  signal: AbortSignal,
  recovering: boolean,
  address: (() => string) | undefined,
  resume: (replacement: Address) => void,
  timeout: () => void,
  startupDelay?: number,
) {
  const stallMs = 1800;
  const limitMs = 12000;
  let started = false;
  let position = 0;
  let pending: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    clearTimeout(timer);
    pending?.abort();
    pending = undefined;
  };
  const advancing = () => Math.abs(audio.currentTime - position) >= .05;
  const active = () => !signal.aborted && !audio.paused && !audio.ended;
  const watch = () => {
    cancel();
    if (!active()) return;
    position = audio.currentTime;
    timer = setTimeout(check, stallMs);
  };
  async function check() {
    if (!active()) return;
    // Background tabs may delay timeupdate even though playback continues.
    if (advancing()) return watch();
    timer = setTimeout(() => {
      if (!active()) return;
      if (advancing()) watch();
      else timeout();
    }, limitMs - (started ? stallMs : startupDelay ?? 0));
    if (!address || recovering || audio.seeking || (!started && audio.readyState > 0)) return;
    const attempt = new AbortController();
    pending = attempt;
    const replacement = await playbackAddress(address(),
      AbortSignal.any([attempt.signal, AbortSignal.timeout(5000)]),
    ).catch(() => undefined);
    // Keep the original connection alive until the replacement is usable.
    if (replacement && !attempt.signal.aborted && active() && !audio.seeking && !advancing() &&
        (started || audio.readyState === 0))
      resume(replacement);
  }
  signal.addEventListener('abort', cancel, { once: true });
  audio.addEventListener('playing', () => { started = true; watch(); }, { signal });
  audio.addEventListener('timeupdate', () => { if (started && advancing()) watch(); }, { signal });
  // An explicit buffer underrun is a stronger signal than a quiet media clock.
  // Ignore short decoding gaps and seeks, then prepare a replacement promptly.
  audio.addEventListener('waiting', () => {
    if (!started || !active() || audio.seeking || pending) return;
    clearTimeout(timer);
    position = audio.currentTime;
    timer = setTimeout(check, 350);
  }, { signal });
  // A replacement may never deliver metadata, or seek immediately on load
  // without a second waiting event. Bound that entire restart as well.
  audio.addEventListener('play', () => {
    if (started) return;
    // A direct source without an explicit backup can hang before metadata.
    // Renew just its address once. Keep the current stream alive during lookup.
    timer = address && startupDelay !== undefined
      ? setTimeout(check, startupDelay)
      : setTimeout(() => { if (active()) timeout(); }, limitMs);
  }, { once: true, signal });
  audio.addEventListener('seeking', () => { if (started) watch(); }, { signal });
  for (const name of ['pause', 'ended', 'error'])
    audio.addEventListener(name, cancel, { signal });
}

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
  const read = async (response: Response | null) => {
    if (!response) throw new Error();
    const data = response.headers.get('content-type')?.includes('application/json')
      ? await response.clone().json().catch(() => null)
      : null;
    if (!response.ok || typeof data?.url !== 'string' || !data.url.trim()) {
      if (typeof data?.error === 'string') throw new PlaybackMessage(data.error);
      if (response.status === 429)
        throw new PlaybackMessage('当前播放服务已达到用量限制，请稍后重试。');
      if ([401, 403, 451].includes(response.status))
        throw new PlaybackMessage('当前音源未授权播放这首歌，请选择其他歌曲。');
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
    // A ticket prepared before the click needs room for the CDN handshake and
    // the first decoded frames. A new lookup already has its own bounded retry.
    const usable = (data: Address, cached: boolean) =>
      data.expiresAt === undefined || data.expiresAt > Date.now() + (cached ? 5000 : 1000);
    // Claim an in-flight prefetch. A paused or superseded selection must not
    // leave its cancelled promise attached to the next click on the same song.
    if (fresh) {
      if (preparedTracks.get(path) === prepared) preparedTracks.delete(path);
      if (window.yunyueTrackPreparation === prepared) delete window.yunyueTrackPreparation;
    }
    const primary = (fresh && prepared.controller) || new AbortController();
    const secondary = new AbortController();
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
    const stop = () => { primary.abort(); secondary.abort(); };
    deadline.throwIfAborted();
    deadline.addEventListener('abort', stop, { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function attempt(controller: AbortController, cached?: Preparation) {
      let response: Response | null = null;
      try {
        response = cached ? await cached.result : await fetch(path, {
          signal: controller.signal, headers: { accept: 'application/json' },
          cache: controller === primary ? 'default' : 'no-store', priority: 'high',
        });
        const data = await read(response);
        if (!usable(data, !!cached)) throw new PlaybackMessage('播放地址已过期，请重试播放。');
        return { data, controller };
      } catch (error) {
        return { error, controller, denied: !!response && response.status >= 400 && response.status < 500 };
      }
    }
    try {
      // Only explicit playback can race a hung lookup. Give a slow valid
      // result a chance even if the other connection fails. No audio is raced.
      const first = attempt(primary, fresh ? prepared : undefined);
      const age = fresh ? Date.now() - prepared.started : 0;
      // A recovery lookup is already the spare path for a still-live stream.
      const recovery = /[?&](provider|renewal)=/.test(path);
      let result = recovery ? await first : await Promise.race([first, new Promise<undefined>(resolve => {
        // Chrome reads even a fully buffered Response.clone() asynchronously.
        // A zero-delay timer can race an older, already completed prefetch.
        timer = setTimeout(() => resolve(undefined), Math.max(120, 1350 - age));
      })]);
      deadline.throwIfAborted();
      if (!result || (!recovery && 'error' in result && !result.denied)) {
        const retry = attempt(secondary);
        if (result) result = await retry;
        else {
          const winner = await Promise.race([first, retry]);
          result = 'error' in winner && !winner.denied
            ? await (winner.controller === primary ? retry : first)
            : winner;
        }
      }
      deadline.throwIfAborted();
      if ('error' in result) throw result.error;
      (result.controller === primary ? secondary : primary).abort();
      // Renewals supersede the ordinary cache entry. Explicit account/other
      // provider lookups must stay separate from the preferred source.
      const key = path.replace(/&renewal=[^&]*/, '');
      if (preparedTracks.size >= 24 && !preparedTracks.has(key))
        preparedTracks.delete(preparedTracks.keys().next().value!);
      preparedTracks.set(key, { path: key, started: Date.now(), result: Promise.resolve(Response.json(result.data)) });
      return result.data;
    } catch (error) {
      stop();
      throw error;
    } finally {
      clearTimeout(timer);
      deadline.removeEventListener('abort', stop);
    }
  } catch (error) {
    if (error instanceof PlaybackMessage) throw error;
    throw new PlaybackMessage('音乐服务暂时没有返回播放地址，请重试或换一首。');
  }
}
