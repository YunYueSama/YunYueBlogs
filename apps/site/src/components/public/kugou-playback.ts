import { createHmac } from 'node:crypto';
import { createRequire } from 'node:module';
import { kugouRecordings } from './kugou-recordings';
import { PublishedPlaybackError } from './published-netease';

const requireSdk = createRequire(import.meta.url);
type Playback = { url: string; quality: string; expiresAt: number; durationMs?: number };
const cache = new Map<string, { until: number; result: Promise<Playback> }>();
const allowedHosts = new Set(['fsandroid.tx.kugou.com', 'fs.youthandroid.kugou.com', 'fs.youthandroid2.kugou.com']);

// Called only after the route has checked the track is active. Browser input cannot supply hashes or URLs.
export async function kugouPlayback(id: string, refresh = false, track = kugouRecordings[id]): Promise<Playback | undefined> {
  const credential = process.env.KUGOU_MUSIC_COOKIE_JSON;
  if (!track || !credential) return;
  const key = id + credential;
  const existing = cache.get(key);
  if (!refresh && existing && existing.until > Date.now()) return existing.result;
  const result = resolve(track, credential);
  // The browser rejects addresses with <1 s left. Leave room for delivery
  // and clock skew so reloading cannot return the same unusable address.
  const entry = { until: Date.now() + 50000, result };
  cache.set(key, entry);
  try { return await result; }
  catch (error) {
    if (cache.get(key) === entry) cache.delete(key);
    // SDK exceptions contain signed requests and account cookies; never serialize them.
    if (error instanceof PublishedPlaybackError) throw error;
    throw new PublishedPlaybackError('酷狗账号服务暂时无法连接，请稍后重试。', 502);
  }
}

async function resolve(track: (typeof kugouRecordings)[string], credential: string): Promise<Playback> {
  const cookie = JSON.parse(credential);
  process.env.platform = 'lite';
  const song = requireSdk('kugoumusicapi/module/song_url.js');
  const { createRequest } = requireSdk('kugoumusicapi/util/request.js');
  requireSdk('axios').defaults.timeout = 2500;
  const request = (config: Record<string, unknown>) => createRequest({ ...config, cookie: { ...cookie, ...(config.cookie as object) } });
  // The published map already identifies the 320-tier resource. Account entitlement is
  // still checked by song_url on every fresh lookup; a catalogue read adds no authorization.
  const lookup = () => song({ hash: track.highHash, quality: '320', free_part: false,
    album_id: track.highAlbumId, album_audio_id: track.highAlbumAudioId, cookie }, request);
  let response = await lookup();
  let data = response.body?.data || response.body;
  const trial = (value: typeof data) => value && (value.free_part || value.is_free_part || value.freeTrialInfo || value.hash_offset);
  // A daily reward can be TVIP while the previous SVIP expires. Only this
  // observed entitlement failure adds maintenance work to the playback path.
  if (trial(data)) {
    const { ensureKugouMembership, hasSvip } = await import('@/lib/music-sources/kugou-membership');
    const state = await ensureKugouMembership();
    if (state.busy) throw new PublishedPlaybackError('正在恢复完整播放权益，请稍后重试。', 422);
    if (hasSvip(state)) {
      response = await lookup();
      data = response.body?.data || response.body;
    } else if (state.configured) {
      throw new PublishedPlaybackError('完整播放权益暂未生效，请稍后重试或换一首。站长可在音源管理中核实。', 422);
    }
  }
  const incomplete = () => new PublishedPlaybackError('酷狗暂未提供这首歌的完整极高音质，请重试或换一首。', 502);
  // Providers can return a trial or another tier despite the requested quality.
  if (!data || trial(data) ||
      String(data.extName).toLowerCase() !== 'mp3' || !Number.isFinite(Number(data.bitRate)) || Math.abs(Number(data.bitRate) - 320000) > 10000) throw incomplete();
  const urls = [data.url, data.play_url, data.backupUrl, data.backup_url].flat().filter((s): s is string => typeof s === 'string' && URL.canParse(s))
    .map(s => new URL(s)).filter(u => !u.username && !u.password && !u.port &&
      (u.protocol === 'https:' && u.hostname.endsWith('.kugou.com') || u.protocol === 'http:' && allowedHosts.has(u.hostname)));
  const direct = urls.find(u => u.protocol === 'https:');
  const relayed = urls.find(u => u.protocol === 'http:');
  if (!direct && !relayed) throw incomplete();
  const size = Number(data.fileSize);
  // The relay verifies this signed full size against the actual upstream response before
  // sending bytes. Avoid fetching the same CDN headers from Vercel first.
  if (!Number.isSafeInteger(size) || size < 1 || size > 32000000 ||
      !(Math.abs(Number(data.timeLength) * 1000 - track.durationMs) <= 1500) ||
      Math.abs(size * 8 / track.durationMs - 320) > 16) throw incomplete();
  const expiresAt = Date.now() + 60000;
  if (direct) {
    const head = await fetch(direct, { method: 'HEAD', headers: { Range: 'bytes=0-0' }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(2000) }).catch(() => null);
    const actual = head?.status === 206 ? Number(/^bytes 0-0\/(\d+)$/.exec(head.headers.get('content-range') || '')?.[1]) : head?.status === 200 ? Number(head.headers.get('content-length')) : 0;
    if (head && actual === size && ['audio/mpeg','application/octet-stream'].includes((head.headers.get('content-type') || '').split(';')[0]))
      return { url: direct.href, quality: '320 kbps', expiresAt };
    // Only a backup issued by this same account response can enter the size-checking relay.
    if (head && [401,403,429,451].includes(head.status)) throw incomplete();
  }
  if (!relayed) throw new PublishedPlaybackError('酷狗音频地址暂时无法连接，请重试。', 502);
  const secret = process.env.MUSIC_DELIVERY_KEY || '';
  if (!/^[a-f0-9]{64}$/i.test(secret) || process.env.MUSIC_STREAM_ORIGIN !== 'https://audio.yunyuesama.cn') throw Error('relay unavailable');
  // Verified ID3 boundaries are tied to the fixed resource hash and full file size.
  const offset = track.mediaHeader?.size === size ? track.mediaHeader.offset : undefined;
  const ticket = Buffer.from(JSON.stringify({ offset, source: 'kugou', id: track.hash, url: relayed.href, size, quality: '320 kbps', exp: Math.floor(Date.now()/1000) + 600 })).toString('base64url');
  const signature = createHmac('sha256', Buffer.from(secret, 'hex')).update(ticket).digest('base64url');
  const url = new URL('/public/music/stream', process.env.MUSIC_STREAM_ORIGIN);
  url.searchParams.set('ticket', ticket); url.searchParams.set('signature', signature);
  return { url: url.href, quality: '320 kbps', expiresAt, durationMs: track.durationMs };
}
