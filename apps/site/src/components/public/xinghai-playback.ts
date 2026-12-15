import { verifyFullMp3, type LowerTier } from './verify-mp3';
import { libraryMediaHost, type Library } from '../../lib/music-sources/libraries';

type Track = {
  id: string; title: string; artist: string; album?: string; platform?: Library; durationMs: number;
  kugou?: {hash:string; highHash:string; albumId:string};
  tier?: LowerTier;
};
type Playback = { url: string; quality: string; expiresAt: number };
const primary = 'https://yy1.zddyr.top';
const alternate = 'https://zrcdy.dpdns.org';
const client = 'XingHaiMusicSource/v3.2.22 (unknown)';
class EndpointUnavailable extends Error {}

// Keep LX sessions separate from platform accounts and from each other. A token
// issued by one endpoint must never be sent to the other, even during failover.
function endpoint(origin: string, load: typeof fetch, now: () => number, device: string) {
  let token: { value: string; until: number } | undefined;
  let tokenRequest: Promise<string> | undefined;
  async function request(path: string, signal: AbortSignal, value?: string) {
    const response = await load(origin + '/lx/api/' + path, {
      headers: { 'User-Agent': 'lx-music', 'X-Client': client, ...(value && {'X-Token': value}) },
      cache: 'no-store', redirect: 'error', signal,
    }).catch(error => {
      if (error instanceof TypeError && !signal.aborted) throw new EndpointUnavailable();
      throw error;
    });
    if (response.status >= 500) {
      await response.body?.cancel();
      throw new EndpointUnavailable();
    }
    return response;
  }
  const fresh = () => !!token && token.until > now();
  async function getToken(signal: AbortSignal) {
    if (token && fresh()) return token.value;
    if (!tokenRequest) {
      tokenRequest = (async () => {
        const response = await request('token.php?device_id=' + device, signal);
        if (!response.ok) throw Error('source_auth_unavailable');
        const body = await response.json();
        if (typeof body?.data?.token !== 'string' || !body.data.token) throw Error('source_auth_unavailable');
        token = { value: body.data.token, until: now() + 4 * 60_000 };
        return token.value;
      })().finally(() => { tokenRequest = undefined; });
    }
    return tokenRequest;
  }
  async function lookup(query: URLSearchParams, signal: AbortSignal) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const value = await getToken(signal);
      const response = await request('?' + query, signal, value);
      const data = await response.json();
      if (attempt === 0 && (data?.auth?.tk_mismatch || data?.auth?.tk_error || data?.auth?.device_id === 'untrusted-token')) {
        if (token?.value === value) token = undefined;
        continue;
      }
      if (!response.ok || data?.code !== 200) throw Error('source_unavailable');
      return data;
    }
    throw Error('source_auth_unavailable');
  }
  return { lookup, fresh };
}

export function createXinghaiPlayback(load: typeof fetch = fetch, now = Date.now) {
  const cache = new Map<string, { until: number; request: Promise<Playback> }>();
  const device = 'lx-online-' + crypto.randomUUID();
  const main = endpoint(primary, load, now, device);
  const backup = endpoint(alternate, load, now, device);
  let retryMainAt = 0;
  async function resolve(track: Track): Promise<Playback> {
    const signal = AbortSignal.timeout(6500);
    const source = track.kugou ? 'kg' : track.platform || 'wy';
    const bitrate = track.tier?.bitrate ?? 320;
    // LX has no 192k selector. A 320k request may return the verified 192k master.
    const query = new URLSearchParams({ source, songmid: track.id, quality: bitrate === 128 ? '128k' : '320k',
      name: track.title, singer: track.artist, albumName: track.album || '', interval: String(Math.round(track.durationMs / 1000)) });
    if (track.kugou) {
      query.set('mainHash',track.kugou.hash);
      query.set('hash',track.kugou.highHash);
      query.set('albumId',track.kugou.albumId);
    }
    // A connection reset was observed before the primary could issue a session.
    // Both attempts share the same deadline. Never retry a denial or a bad recording.
    const current = now() < retryMainAt ? backup : main;
    const data = await current.lookup(query, signal).catch(error => {
      if (!(error instanceof EndpointUnavailable) || current === backup) throw error;
      retryMainAt = now() + 60_000;
      return backup.lookup(query, signal);
    });
    const url = new URL(data?.url);
    const reported = Number(data.br);
    const tierMatches = reported === bitrate || Math.round(reported / 1000) === bitrate;
    const kwStream = source === 'kw' && url.hostname === 'yy1.zddyr.top' && url.pathname === '/lx/api/kwplay.php';
    if (!['http:', 'https:'].includes(url.protocol) || (!libraryMediaHost(source, url.hostname) && !kwStream) ||
        url.username || url.password || url.port || data.encrypted || (!tierMatches && data.br !== ''))
      throw Error('source_quality_unavailable');
    url.protocol = 'https:';
    await verifyFullMp3(url, track.durationMs, load, signal, track.tier);
    return { url: url.href, quality: bitrate + ' kbps', expiresAt: now() + 120_000 };
  }
  async function playback(track: Track, refresh = false) {
    const key = track.kugou ? 'kg:' + track.kugou.highHash : [track.platform || 'wy', track.id, track.tier?.size].join(':');
    const kept = cache.get(key);
    if (!refresh && kept && kept.until > now()) return kept.request;
    const request = resolve(track);
    const entry = { until: now() + 110_000, request };
    if (cache.size >= 64) cache.delete(cache.keys().next().value!);
    cache.set(key, entry);
    try { return await request; }
    catch (error) { if (cache.get(key) === entry) cache.delete(key); throw error; }
  }
  return Object.assign(playback, { hasFreshToken: () => (now() < retryMainAt ? backup : main).fresh() });
}
// Use the current Next.js request's fetch, including its cache and cancellation context.
export const xinghaiPlayback = createXinghaiPlayback((input, init) => fetch(input, init));
