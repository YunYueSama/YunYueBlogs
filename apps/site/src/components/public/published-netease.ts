import { isQuality, type Quality } from './music-types';
import { hasPublicKugouRecording, measuredQuality, previousRecording } from './recording-quality';
import { verifyFullMp3 } from './verify-mp3';

type Playback = { url: string; quality?: string; expiresAt: number; via: 'signer' | 'official' | 'catalog' };
type Fetcher = typeof fetch;

export class PublishedPlaybackError extends Error {
  constructor(
    message: string,
    readonly status = 502,
  ) {
    super(message);
  }
}

function mediaUrl(value: unknown) {
  if (typeof value !== 'string') return;
  try {
    const url = new URL(value);
    if (url.username || url.password || url.port || !['https:', 'http:'].includes(url.protocol)) return;
    if (!url.hostname.endsWith('.music.126.net')) return;
    url.protocol = 'https:';
    return url;
  } catch {
    return;
  }
}

export function publishedTicket(value: unknown) {
  if (typeof value !== 'string') return;
  try {
    const url = new URL(value);
    if (
      url.origin === 'https://admin.yunyuesama.cn' &&
      !url.username &&
      !url.password &&
      url.pathname === '/public/music/play' &&
      url.searchParams.has('ticket') &&
      url.searchParams.has('signature')
    )
      return url;
  } catch {
    return;
  }
}

export async function officialPlayback(
  id: string, quality: Quality | { matchedDurationMs: number }, load: Fetcher,
): Promise<Playback & { quality: string; via: 'official' }> {
  const matched = typeof quality === 'object';
  const bitrate = matched ? 192000 : quality === 'standard' ? 128000 : quality === 'high' ? 320000 : 999000;
  const api = new URL('https://music.163.com/api/song/enhance/player/url');
  api.searchParams.set('ids', '[' + id + ']');
  api.searchParams.set('br', matched ? '320000' : String(bitrate));
  const detail = new URL('https://music.163.com/api/song/detail/');
  detail.searchParams.set('ids', '[' + id + ']');
  detail.searchParams.set('id', id);
  const options = { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(matched ? 1800 : 5500) } as const;
  const [resourceResponse, detailResponse] = await Promise.all([load(api, options), load(detail, options)]);
  if (!resourceResponse.ok || !detailResponse.ok)
    throw new PublishedPlaybackError('音乐平台暂时无法连接，请稍后重试。');
  const [resources, details] = await Promise.all([resourceResponse.json(), detailResponse.json()]);
  const row = resources?.data?.find((r: { id: unknown }) => String(r?.id) === id);
  const song = details?.songs?.find((r: { id: unknown }) => String(r?.id) === id);
  const url = mediaUrl(row?.url);
  const duration = Number(song?.duration),
    size = Number(row?.size);
  if (
    !url ||
    row.code !== 200 ||
    row.freeTrialInfo ||
    !Number.isSafeInteger(size) ||
    size < 1 ||
    !(duration > 0) ||
    !Number.isFinite(row.time) ||
    Math.abs(row.time - duration) > Math.max(1500, duration * 0.02)
  ) {
    throw new PublishedPlaybackError('平台暂时没有提供这首歌曲的完整音源，请选择其他歌曲。');
  }
  const isLossless = quality === 'lossless';
  if (
    isLossless
      ? row.type !== 'flac' || !['lossless', 'hires'].includes(row.level)
      : row.type !== 'mp3' ||
        row.br !== bitrate ||
        Math.abs((size * 8) / bitrate - duration / 1000) > Math.max(3, (duration / 1000) * 0.06)
  ) {
    throw new PublishedPlaybackError('这首歌暂时没有所选音质的完整音源，请调整音质或换一首。');
  }
  if (matched) {
    if (song.hMusic !== null || song.fee !== 0 || song.mMusic?.bitrate !== bitrate || song.mMusic.size !== size ||
        Math.abs(duration - quality.matchedDurationMs) > 1500)
      throw new PublishedPlaybackError('未能核验这首歌的完整 192 kbps 版本。', 422);
    await verifyFullMp3(url, duration, load, options.signal, { bitrate: 192, size });
    return { url: url.href, quality: '192 kbps', via: 'official',
      expiresAt: Date.now() + Math.min(30, Math.max(0, Number(row.expi) - 30) || 0) * 1000 };
  }
  // Read only response headers. The browser owns the audio connection, byte ranges and playback.
  const probe = await load(url, { ...options, method: 'HEAD', headers: { Range: 'bytes=0-0' } });
  const mime = probe.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  const fullSize =
    (probe.status === 206 && probe.headers.get('content-range') === 'bytes 0-0/' + size) ||
    (probe.status === 200 && Number(probe.headers.get('content-length')) === size);
  if (
    !fullSize ||
    (isLossless ? !['audio/flac', 'audio/x-flac'].includes(mime || '') : mime !== 'audio/mpeg')
  )
    throw new PublishedPlaybackError('音频文件暂时不可用，请重试或换一首。');
  return {
    url: url.href,
    quality: isLossless ? 'FLAC 无损' : bitrate / 1000 + ' kbps',
    expiresAt: Date.now() + Math.min(30, Math.max(0, Number(row.expi) - 30) || 0) * 1000,
    via: 'official',
  };
}

export function preparePublishedPlayback(
  address: URL, renewal: string | undefined, load: Fetcher, signal?: AbortSignal,
) {
  const prepare = new URL(address);
  prepare.searchParams.set('prepare', 'true');
  if (renewal) prepare.searchParams.set('renewal', renewal);
  const timeout = AbortSignal.timeout(26000);
  return load(prepare, {
    cache: 'no-store',
    redirect: 'manual',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  }).catch(() => undefined);
}

export async function resolvePublishedNetease(
  ticket: URL,
  id: string,
  quality: string,
  load: Fetcher = fetch,
  original?: string,
  renewal?: string,
  prepared?: Promise<Response | undefined>,
): Promise<Playback> {
  if (!/^\d{1,16}$/.test(id) || !isQuality(quality)) throw Error('unknown recording');
  const subject = JSON.parse(Buffer.from(ticket.searchParams.get('ticket') || '', 'base64url').toString());
  if (subject.action !== 'play' || subject.track?.source !== 'netease' || subject.track?.id !== id)
    throw new PublishedPlaybackError('播放凭证与当前歌曲不匹配，请重新选择歌曲。', 403);
  const response = await (prepared || preparePublishedPlayback(new URL(original || ticket.href), renewal, load));
  let signed: Playback | undefined;
  const requested = quality === 'standard' ? '128 kbps' : quality === 'high' ? '320 kbps' : 'FLAC 无损';
  if (response) {
    if (response.status === 409 && original) {
      // A cached page can still reference the previous revision. This ticket was issued
      // by the live Astro catalogue for the same published recording; the Worker verifies it.
      return resolvePublishedNetease(ticket, id, quality, load, undefined, renewal);
    }
    if (response.ok) {
      const value = await response.json();
      const url = mediaUrl(value?.url);
      const edge = typeof value?.url === 'string' ? new URL(value.url) : undefined;
      if (url && url.href === value.url) {
        const actual = await measuredQuality(url, Number(subject.track.durationMs), load).catch(() => undefined);
        signed = { url: url.href, quality: actual, expiresAt: Number(value.expiresAt) || 0, via: 'signer' };
      } else if (
        edge?.origin === 'https://audio.yunyuesama.cn' &&
        !edge.username &&
        !edge.password &&
        edge.pathname === '/public/music/stream' &&
        edge.searchParams.has('signature') &&
        edge.searchParams.has('ticket')
      ) {
        // The trusted worker puts its inspected bitrate in the edge ticket. Inspecting it here
        // avoids making a HEAD request against the metered relay.
        const info = JSON.parse(Buffer.from(edge.searchParams.get('ticket')!, 'base64url').toString('utf8'));
        const actual = ['128 kbps','320 kbps','FLAC 无损'].includes(info.quality) ? info.quality : undefined;
        signed = { url: edge.href, quality: actual, expiresAt: Number(value.expiresAt) || 0, via: 'signer' };
      } else throw new PublishedPlaybackError('播放服务没有返回可用地址，请重试。');
      if (signed.quality === requested || (quality === 'high' && !signed.quality)) return signed;
    } else if (response.status === 429)
      throw new PublishedPlaybackError('当前播放服务已达到用量限制，请稍后重试。', 429);
    else if ([401, 403, 451].includes(response.status))
      throw new PublishedPlaybackError('当前音源未授权播放这首歌，请选择其他歌曲。', 403);
    else if (![502, 503, 504].includes(response.status))
      throw new PublishedPlaybackError('当前音源不可用，请重新选择歌曲。');
    else {
      const failure = await response.json().catch(() => null);
      if (failure?.code !== 'music_upstream' && failure?.code !== 'music_preparing')
        throw new PublishedPlaybackError('播放来源暂时不可用，请稍后重试。');
    }
  }
  // Only verified equivalents have an independent public lookup. Start it after
  // the Worker permits fallback; a matching higher-quality NetEase result still wins.
  const matchedFallback = !signed && hasPublicKugouRecording(id)
    ? previousRecording(subject.track, load).catch(() => undefined)
    : undefined;
  try {
    return await officialPlayback(id, quality, load);
  } catch (error) {
    if (signed && quality !== 'standard') return signed;
    const alternative = await (matchedFallback || previousRecording(subject.track, load).catch(() => undefined));
    if (alternative && 'platformReason' in alternative)
      throw new PublishedPlaybackError(alternative.platformReason, 422);
    if (alternative && (quality !== 'standard' || alternative.quality === requested)) return alternative;
    throw error;
  }
}
