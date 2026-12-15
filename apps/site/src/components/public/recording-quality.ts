import type { StandardKugouEdition } from '../../lib/music-sources/recording';
import { verifyFullMp3 } from './verify-mp3';

type Loader = typeof fetch;
type PublishedRecording = {
  id: string;
  name?: string;
  artist?: string;
  album?: string;
  durationMs?: number;
};

// Compare the full file size against the published running time. A trial clip or an HTML
// error page cannot establish the quality of a track. HEAD never transfers the audio body.
export async function measuredQuality(url: URL, durationMs: number, load: Loader) {
  if (!(durationMs > 0)) return;
  const probe = await load(url, {
    method: 'HEAD',
    redirect: 'error',
    cache: 'no-store',
    headers: { Range: 'bytes=0-0' },
    signal: AbortSignal.timeout(3000),
  });
  const mime = (probe.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const bytes =
    probe.status === 206
      ? Number(/^bytes 0-0\/(\d+)$/.exec(probe.headers.get('content-range') || '')?.[1])
      : probe.status === 200
        ? Number(probe.headers.get('content-length'))
        : 0;
  if (!(bytes > 0)) return;
  if (mime === 'audio/flac' || mime === 'audio/x-flac') return 'FLAC 无损';
  if (mime !== 'audio/mpeg') return;
  const kbps = (bytes * 8) / durationMs;
  for (const rate of [320, 128]) if (Math.abs(kbps - rate) <= rate * 0.02) return rate + ' kbps';
}

type PreviousResult =
  | { url: string; quality: string; expiresAt: number; via: 'catalog' }
  | { platformReason: string };

// The two catalogues use different identifiers. These published pairs were matched
// by title, performing artist, album and duration, including the native album ID.
const publicKugouEditions: Record<string, [hash: string, albumId: number]> = {
  '3361076230': ['427E0623FF93E1E8AD95DE02D6AB0C27', 193060224],
  '3405072664': ['D994E3BBBF10149D1EDA2A46124E8903', 198910330],
  '3437047695': ['CF3056331EDFDF10D39CDA80B949B76B', 207813933],
  '3437047696': ['2155371FC8FE62B3AA3D3CD20D960ED4', 207813933],
};

export function hasPublicKugouRecording(id: string) {
  return Object.hasOwn(publicKugouEditions, id);
}

const normalize = (s: string) => s.normalize('NFKC').trim().toLocaleLowerCase();
const artists = (s: string) => s.split(/[,，、;/]/).map(normalize).filter(Boolean);

export async function publicKugouRecording(
  track: PublishedRecording, load: Loader, standard?: StandardKugouEdition,
): Promise<Extract<PreviousResult, {url:string}> | undefined> {
  const edition = standard ? [standard.hash, standard.albumId] as const : publicKugouEditions[track.id];
  if (!edition || !track.name || !track.artist || !track.durationMs) return;
  const [hash, albumId] = edition;
  const source = new URL('https://m.kugou.com/app/i/getSongInfo.php');
  source.searchParams.set('cmd', 'playInfo');
  source.searchParams.set('hash', hash);
  const response = await load(source, {
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(3500),
    headers: { Referer: 'https://www.kugou.com/' },
  });
  if (!response.ok) return;
  const data = await response.json();
  if (data?.status !== 1 || data.errcode !== 0 || data.pay_type !== 0 || data.fail_process !== 0 ||
      data.free_part || data.is_free_part || data.freeTrialInfo || data.hash_offset ||
      data.hash !== hash || Number(data.albumid) !== albumId ||
      typeof data.songName !== 'string' || normalize(data.songName) !== normalize(track.name) ||
      typeof data.singerName !== 'string' || !artists(track.artist).includes(normalize(data.singerName)) ||
      !(Math.abs(Number(data.timeLength) * 1000 - track.durationMs) <= 1500) ||
      data.extName !== 'mp3' || ![128, 320].includes(Number(data.bitRate))) return;
  if (standard) {
    // An older search result may predate a new 320 release. Require the live tier
    // inventory to agree before sampling the free recording.
    const extra = data.extra;
    if (extra?.['320hash'] !== '' || extra['320filesize'] !== 0 ||
        extra['128hash'] !== hash || String(data.album_audio_id) !== standard.albumAudioId ||
        Number(data.bitRate) !== 128 || !Number.isSafeInteger(data.fileSize) || data.fileSize <= 0 ||
        extra['128filesize'] !== data.fileSize ||
        !(Math.abs(extra['128timelength'] - track.durationMs) <= 1500)) return;
  }
  const destinations = [data.url, ...(Array.isArray(data.backup_url) ? data.backup_url : [])];
  for (const value of destinations) {
    if (typeof value !== 'string' || !URL.canParse(value)) continue;
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.username || url.password || !url.hostname.endsWith('.kugou.com')) continue;
    if (standard) {
      await verifyFullMp3(url, track.durationMs, load, AbortSignal.timeout(3000), { bitrate: 128, size: data.fileSize });
      return { url: url.href, quality: '128 kbps', expiresAt: Date.now() + 30000, via: 'catalog' };
    }
    const quality = await measuredQuality(url, track.durationMs, load);
    if (quality !== Number(data.bitRate) + ' kbps') return;
    return { url: url.href, quality, expiresAt: Date.now() + 30000, via: 'catalog' };
  }
}

export async function previousRecording(
  track: PublishedRecording,
  load: Loader,
): Promise<PreviousResult | undefined> {
  if (!track.name || !track.artist || !(Number(track.durationMs) > 0)) return;
  const direct = await publicKugouRecording(track, load).catch(() => undefined);
  if (direct) return direct;
  const target = new URL('https://yunyue-blog.vercel.app/api/music');
  target.searchParams.set(
    'tracks',
    JSON.stringify([
      {
        source: 'netease',
        id: track.id,
        name: track.name,
        artist: track.artist,
        album: track.album || '',
        durationMs: track.durationMs,
      },
    ]),
  );
  target.searchParams.set('compat', 'mp3');
  const response = await load(target, {
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) return;
  const rows = await response.json();
  const row = Array.isArray(rows) && rows.find((item) => item?.id === 'netease:' + track.id);
  const trackArtists = artists(track.artist);
  if (
    !row ||
    typeof row.artist !== 'string' ||
    typeof row.name !== 'string' ||
    normalize(row.name) !== normalize(track.name) ||
    !artists(row.artist).some(artist => trackArtists.includes(artist))
  )
    return;
  if (row.error === 'playback_unavailable') {
    // The original API uses the same code for missing, restricted and trial-only tracks.
    // Its explicit provider messages distinguish those outcomes on a matched recording.
    if (row.errorMessage === '该版本需要会员或购买权益，访客暂不能完整播放')
      return { platformReason: '这首歌需会员或购买才能完整收听，可在网易云音乐打开原曲。' };
    if (row.errorMessage === '该版本仅提供试听片段，请选择其他歌曲')
      return { platformReason: '平台仅提供这首歌的试听片段，可在网易云音乐查看原曲。' };
    if (row.errorMessage === '平台未提供匿名音源，可能受版权或地区限制')
      return { platformReason: '平台暂未提供这首歌的完整公开音源，可在网易云音乐查看原曲。' };
    return;
  }
  if (typeof row.url !== 'string' || !Number.isFinite(row.durationMs) ||
      Math.abs(row.durationMs - track.durationMs!) > 1500) return;
  const url = new URL(row.url);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !(url.hostname.endsWith('.kugou.com') || url.hostname.endsWith('.music.126.net'))
  )
    return;
  const quality = await measuredQuality(url, track.durationMs!, load);
  // The compatibility endpoint above explicitly requests MP3. Its average bitrate and
  // canonical duration must account for the complete file before offering it to visitors.
  if (quality !== '320 kbps' && quality !== '128 kbps') return;
  return { url: url.href, quality, expiresAt: Date.now() + 30000, via: 'catalog' as const };
}
