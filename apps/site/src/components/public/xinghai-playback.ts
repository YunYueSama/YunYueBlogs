// Narrow server adapter for the XingHai v3.2.22 LX protocol. No user scripts or
// platform cookies execute here; tokens stay inside this server instance.
type Track = { id: string; title: string; artist: string; durationMs: number };
type Playback = { url: string; quality: string; expiresAt: number };
const origin = 'https://yy1.zddyr.top';
const client = 'XingHaiMusicSource/v3.2.22 (unknown)';

async function readSample(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw Error('source_media_unavailable');
  const sample = new Uint8Array(4096);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return sample.subarray(0, length);
      // A CDN can omit Content-Length or ignore the requested range size.
      if (length + value.length > sample.length) throw Error('source_media_unavailable');
      sample.set(value, length);
      length += value.length;
    }
  } finally { await reader.cancel(); }
}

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
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname.endsWith('.music.126.net') ||
      url.username || url.password || url.port || data.encrypted || ![320, 320000].includes(Number(data.br)))
      throw Error('source_quality_unavailable');
    url.protocol = 'https:';
    // One small range verifies the actual MP3 tier and full recording, rather than
    // trusting the provider's quality label. No audio body is relayed to readers.
    const response = await load(url, { headers: { Range: 'bytes=0-4095', 'Accept-Encoding': 'identity' },
      cache: 'no-store', redirect: 'error', signal });
    const size = Number(/^bytes 0-\d+\/(\d+)$/.exec(response.headers.get('content-range') || '')?.[1]);
    if (response.status !== 206 || !(size > 0) || Number(response.headers.get('content-length')) > 4096) {
      await response.body?.cancel(); throw Error('source_media_unavailable');
    }
    let bytes = await readSample(response);
    let offset = 0;
    if (bytes[0] === 73 && bytes[1] === 68 && bytes[2] === 51) {
      offset = 10 + ((bytes[6] & 127) << 21 | (bytes[7] & 127) << 14 | (bytes[8] & 127) << 7 | bytes[9] & 127);
      if (offset > 1_000_000 || offset >= size) throw Error('source_media_unavailable');
      if (offset >= bytes.length - 4) {
        const tail = await load(url, { headers: { Range: `bytes=${offset}-${offset + 4095}` }, cache: 'no-store', redirect: 'error', signal });
        if (tail.status !== 206 || Number(tail.headers.get('content-length')) > 4096) { await tail.body?.cancel(); throw Error('source_media_unavailable'); }
        bytes = await readSample(tail);
      } else bytes = bytes.subarray(offset);
    }
    const rates = [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320];
    let bitrate = 0;
    for (let i = 0; i < bytes.length - 4; i++) {
      if (bytes[i] === 255 && (bytes[i + 1] & 254) === 250) { bitrate = rates[bytes[i + 2] >> 4]; break; }
    }
    if (bitrate !== 320 || Math.abs((size - offset) / 40 - track.durationMs) > Math.max(2000, track.durationMs * .02))
      throw Error('source_quality_unavailable');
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
