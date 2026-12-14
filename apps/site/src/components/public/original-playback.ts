import type { PublicTrack, Quality } from './music-types';

export const originalWorker = 'https://admin.yunyuesama.cn/public/music/play';
// The production hostname has a narrow Cloudflare route to the very same Worker.
// Never turn third-party URLs or preview deployments into requests to the site.
export function mediaAddress(url: string, origin: string) {
  if (origin !== 'https://yunyuesama.cn' || !url.startsWith('https://audio.yunyuesama.cn/')) return url;
  const target = verifiedDestination(url);
  return target ? target.pathname + target.search : url;
}
export function originalAddress(track: PublicTrack, quality: Quality) {
  // The original Worker's CORS contract is restricted to the public reader domain.
  // Preview and self-hosted origins use their same-origin resolver.
  if (
    location.origin !== 'https://yunyuesama.cn' ||
    !track.originalPlayback ||
    quality === 'standard' ||
    (quality === 'lossless' && track.originalQuality !== 'lossless')
  )
    return;
  const url = new URL(track.originalPlayback);
  if (quality === 'high' && track.originalQuality === 'lossless')
    url.searchParams.set('compat', 'mp3');
  return url.href;
}
export const isOriginalAddress = (value: string) => value.startsWith(originalWorker + '?');
export function renewOriginal(address: string) {
  const url = new URL(address);
  url.searchParams.set('renewal', String(Date.now()));
  return url.href;
}
export async function refreshedOriginal(address: string, signal: AbortSignal) {
  const url = new URL(address);
  try {
    const response = await fetch('/music-catalog.json', {
      cache: 'no-store',
      signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
    });
    if (response.ok) {
      const catalog = await response.json();
      if (
        /^[a-f0-9]{64}$/.test(catalog.revision) &&
        Array.isArray(catalog.tracks) &&
        catalog.tracks.some((t: { key?: string }) => t.key === url.searchParams.get('track'))
      )
        url.searchParams.set('catalog', catalog.revision);
    }
  } catch {
    /* The Worker still verifies the last known published revision. */
  }
  return renewOriginal(url.href);
}
export function originalPrepare(address: string) {
  const prepare = new URL(address);
  prepare.searchParams.set('prepare', 'true');
  return fetch(prepare, {
    mode: 'cors',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(26000),
  });
}
export function verifiedDestination(value: unknown) {
  if (typeof value !== 'string') return;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return;
    if (url.hostname === 'audio.yunyuesama.cn')
      return url.pathname === '/public/music/stream' &&
        url.searchParams.has('ticket') &&
        url.searchParams.has('signature')
        ? url
        : undefined;
    if (
      ['.music.126.net', '.kugou.com', '.stream.qqmusic.qq.com', '.kuwo.cn', '.migu.cn'].some(
        (suffix) => url.hostname.endsWith(suffix),
      ) ||
      url.hostname === 'wx.music.tc.qq.com'
    )
      return url;
  } catch {
    /* Invalid destinations are discarded. */
  }
}
