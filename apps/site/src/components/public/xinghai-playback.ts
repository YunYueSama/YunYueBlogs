import { verifyFullMp3 } from './verify-mp3';
// Narrow server adapter for the XingHai v3.2.22 LX protocol. No user scripts or
// platform cookies execute here; tokens stay inside this server instance.
type Track = { id: string; title: string; artist: string; durationMs: number; kugou?: {hash:string; highHash:string; albumId:string} };
type Playback = { url: string; quality: string; expiresAt: number };
const origin = 'https://yy1.zddyr.top';
const client = 'XingHaiMusicSource/v3.2.22 (unknown)';

export function createXinghaiPlayback(load: typeof fetch = fetch, now = Date.now) {
  let token: { value: string; until: number } | undefined;
  let tokenRequest: Promise<string> | undefined;
  const cache = new Map<string, { until: number; request: Promise<Playback> }>();
  const device = 'lx-online-' + crypto.randomUUID();
  async function getToken(signal: AbortSignal) {
    if (token && token.until > now()) return token.value;
    if (!tokenRequest) {
      tokenRequest = (async () => {
        const response = await load(origin + '/lx/api/token.php?device_id=' + device, {
          headers: { 'User-Agent': 'lx-music', 'X-Client': client },
          cache: 'no-store', redirect: 'error', signal,
        });
        if (!response.ok) throw Error('source_auth_unavailable');
        const body = await response.json();
        if (typeof body?.data?.token !== 'string' || !body.data.token) throw Error('source_auth_unavailable');
        // The provider's five-minute session uses a one-minute renewal margin.
        token = { value: body.data.token, until: now() + 4 * 60_000 };
        return token.value;
      })().finally(() => { tokenRequest = undefined; });
    }
    return tokenRequest;
  }
  async function resolve(track: Track): Promise<Playback> {
    const signal = AbortSignal.timeout(6500);
    const query = new URLSearchParams({ source: 'wy', songmid: track.id, quality: '320k',
      name: track.title, singer: track.artist });
    if (track.kugou) {
      query.set('source','kg');
      query.set('mainHash',track.kugou.hash);
      query.set('hash',track.kugou.highHash);
      query.set('albumId',track.kugou.albumId);
    }
    let data;
    for (let attempt = 0; attempt < 2; attempt++) {
      const value = await getToken(signal);
      const response = await load(origin + '/lx/api/?' + query, {
        headers: { 'User-Agent': 'lx-music', 'X-Client': client, 'X-Token': value },
        cache: 'no-store', redirect: 'error', signal,
      });
      data = await response.json();
      // A provider token can expire early or become invalid after an egress-IP change.
      // Refresh once, sharing the new handshake with other pending selections.
      if (attempt === 0 && (data?.auth?.tk_mismatch || data?.auth?.tk_error || data?.auth?.device_id === 'untrusted-token')) {
        if (token?.value === value) token = undefined;
        continue;
      }
      if (!response.ok || data?.code !== 200) throw Error('source_unavailable');
      break;
    }
    const url = new URL(data?.url);
    // Some recordings report the measured bps (e.g. 320002) instead of the tier.
    // The MP3 frame and recording duration below still determine eligibility.
    const reported = Number(data.br);
    const highTier = reported === 320 || Math.round(reported / 1000) === 320;
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname.endsWith(track.kugou ? '.kugou.com' : '.music.126.net') ||
      url.username || url.password || url.port || data.encrypted || !highTier)
      throw Error('source_quality_unavailable');
    url.protocol = 'https:';
    await verifyFullMp3(url, track.durationMs, load, signal);
    return { url: url.href, quality: '320 kbps', expiresAt: now() + 120_000 };
  }
  async function playback(track: Track, refresh = false) {
    const kept = cache.get(track.id);
    if (!refresh && kept && kept.until > now()) return kept.request;
    const request = resolve(track);
    const entry = { until: now() + 110_000, request };
    if (cache.size >= 64) cache.delete(cache.keys().next().value!);
    cache.set(track.id, entry);
    try { return await request; }
    catch (error) { if (cache.get(track.id) === entry) cache.delete(track.id); throw error; }
  }
  return Object.assign(playback, { hasFreshToken: () => !!token && token.until > now() });
}
export const xinghaiPlayback = createXinghaiPlayback();
