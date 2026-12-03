import { preparePublishedPlayback, publishedTicket, resolvePublishedNetease } from './published-netease';

type Reference = { source: string; id: string; name: string; artist: string; album: string };
type MusicRow = {
  id: string;
  url?: unknown;
  quality?: unknown;
  lrc?: unknown;
  translationLrc?: unknown;
  romanizedLrc?: unknown;
  lyricOffsetMs?: unknown;
  lyricSource?: unknown;
  delivery?: 'signer' | 'official' | 'catalog';
};
type Result = { row?: MusicRow; shareUntil: number; status: number };
const signed = new Map<string, Result>();
const pending = new Map<string, Promise<Result>>();
export const publishedMusicOrigin = 'https://yunyue-blog.vercel.app';

// These recordings have matching verses and timings in both published catalogues.
const karaokeRecordings: Record<string, string> = {
  '501886': '8578305421A1E4BFF2EC3B1EEBDCF9DB',
  '3346496288': 'B4964716291A62270B97036AD593C6E9',
  '3437047695': 'CF3056331EDFDF10D39CDA80B949B76B',
  '3437047696': '2155371FC8FE62B3AA3D3CD20D960ED4',
  '1809646618': 'D89573BA09B50EEE2D3C3DA4F8EA1395',
  '3361076230': '427E0623FF93E1E8AD95DE02D6AB0C27',
  '3405072664': 'D994E3BBBF10149D1EDA2A46124E8903',
};

function withRecordingCredits(karaoke: string, nativeLrc: string) {
  // The alternate recording can omit the publisher, vocalist or producer listed in the original.
  // Compare names as well as roles so a second credited person keeps their own timed line.
  function creditKey(raw: string) {
    const timed = /^\[(?:\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?|\d+,\d+)\]\s*(.*)$/.exec(raw);
    if (!timed) return '';
    const text = timed[1].replace(/<\d+,\d+(?:,\d+)?>/g, '');
    const parts = /^([^:：]{1,46})[:：]\s*(.+)$/.exec(text);
    if (!parts || !/^(?:词|曲|作词|作曲|编曲|制作|演唱|和声|混音|录音|母带|监制|出品|发行|弦乐|独奏|乐团|乐器|指挥|助理|谱务|歌手|绘|翻唱|guzheng|pipa|dizi|violin|cello|choir)/i.test(parts[1])) return '';
    const role = (parts[1].match(/^([\u3400-\u9fff、/]+)/)?.[1] || parts[1].trim()).toLowerCase();
    const normalized = role === '词' ? '作词' : role === '曲' ? '作曲' : role;
    return normalized + ':' + parts[2].toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  }
  const existing = new Set(karaoke.split(/\r?\n/).map(creditKey));
  const missing = nativeLrc.split(/\r?\n/).filter((line) => {
    const key = creditKey(line);
    if (!key || existing.has(key)) return false;
    existing.add(key);
    return true;
  });
  // parseLyrics orders both formats by their original timestamps.
  return missing.length ? karaoke + '\n' + missing.join('\n') : karaoke;
}

export function musicServiceUrl(base: string) {
  const target = new URL(base);
  if (!['https:', 'http:'].includes(target.protocol) || target.username || target.password)
    throw new Error('invalid music endpoint');
  // Existing imports point at the public domain which now serves the reader instead of the signer.
  if (
    target.origin === 'https://yunyuesama.cn' &&
    ['/', '/api/music'].includes(target.pathname) &&
    !target.search
  ) {
    return new URL('/api/music', publishedMusicOrigin);
  }
  return target;
}

export function compatibilityRequest(base: string, track: Reference, quality: string, lyricsOnly: boolean, renewal?: string) {
  const target = musicServiceUrl(base);
  if (target.pathname === '/') target.pathname = '/api/music';
  const karaoke = lyricsOnly && target.origin === publishedMusicOrigin &&
    target.pathname === '/api/music' && track.source === 'netease' && karaokeRecordings[track.id];
  const references = karaoke ? [track, { ...track, source: 'kugou', id: karaoke }] : [track];
  target.searchParams.set('tracks', JSON.stringify(references));
  if (lyricsOnly) target.searchParams.set('lyrics', 'true');
  else {
    target.searchParams.set('quality', quality);
    if (quality !== 'lossless') target.searchParams.set('compat', 'mp3');
    target.searchParams.set('catalog', 'true');
    if (renewal) {
      target.searchParams.set('refresh','true');
      target.searchParams.set('renewal',renewal);
    }
  }
  return target;
}
function signedUntil(row: MusicRow, headers: Headers, now: number) {
  const cacheControl = headers.get('cache-control') || '';
  if (
    !/\bpublic\b/i.test(cacheControl) ||
    /private|no-store/i.test(cacheControl) ||
    typeof row.url !== 'string'
  )
    return 0;
  try {
    const playback = new URL(row.url);
    const ticket = playback.searchParams.get('ticket');
    if (
      playback.protocol !== 'https:' ||
      playback.pathname !== '/public/music/play' ||
      !ticket ||
      !playback.searchParams.has('signature')
    )
      return 0;
    // The console verifies the signature. The embedded expiry only shortens our metadata cache.
    const exp = Number(JSON.parse(Buffer.from(ticket, 'base64url').toString('utf8')).exp);
    const allowed = Number(
      /\bs-maxage=(\d+)/i.exec(cacheControl)?.[1] || /\bmax-age=(\d+)/i.exec(cacheControl)?.[1] || 0,
    );
    if (!Number.isSafeInteger(exp) || !allowed) return 0;
    const age = Math.max(0, Number(headers.get('age')) || 0);
    return Math.min(now + Math.max(0, Math.min(30, allowed - age)) * 1000, exp * 1000 - 30_000);
  } catch {
    return 0;
  }
}
export async function fetchPublishedMetadata(
  target: URL,
  trackKey: string,
  load: () => Promise<Response>,
  now = Date.now,
  original?: string,
): Promise<Result> {
  const key = target.href + (original || '');
  const shared = signed.get(key);
  if (shared && shared.shareUntil > now()) return shared;
  signed.delete(key);
  // Only the existing public signer guarantees that simultaneous requests describe the same published song.
  const signer =
    target.origin === publishedMusicOrigin &&
    target.pathname === '/api/music' &&
    target.searchParams.get('catalog') === 'true';
  const read = async (): Promise<Result> => {
    const renewal = target.searchParams.get('renewal') || undefined;
    // The published manifest already supplies the Worker's address. Its authorization
    // check can run alongside signing. Only a matching signed song can consume its result.
    const lookup = signer && original && trackKey.startsWith('netease:') ? new AbortController() : undefined;
    const prepared = lookup ? preparePublishedPlayback(new URL(original!), renewal, fetch, lookup.signal) : undefined;
    try {
      return await readSigned(prepared, renewal);
    } finally {
      lookup?.abort();
    }
  };
  const readSigned = async (prepared: Promise<Response | undefined> | undefined, renewal: string | undefined): Promise<Result> => {
    const response = await load();
    if (!response.ok) return { status: response.status, shareUntil: 0 };
    const rows: unknown = await response.json();
    let row = Array.isArray(rows)
      ? (rows.find((item) => item?.id === trackKey) as MusicRow | undefined)
      : undefined;
    if (Array.isArray(rows) && row?.lyricSource === 'netease' && target.origin === publishedMusicOrigin &&
        target.pathname === '/api/music' && target.searchParams.get('lyrics') === 'true' &&
        trackKey.startsWith('netease:') && typeof row.lrc === 'string' &&
        !/^\[\d+,\d+\]|<\d{1,3}:\d{1,2}/m.test(row.lrc)) {
      const hash = karaokeRecordings[trackKey.slice(8)];
      const precise = hash && rows.find((item: MusicRow) => item.id === 'kugou:' + hash);
      if (precise?.lyricSource === 'kugou-krc' && typeof precise.lrc === 'string' &&
          /^\[\d+,\d+\]<\d+,\d+/m.test(precise.lrc)) {
        row = { ...row, lrc: withRecordingCredits(precise.lrc, row.lrc), lyricSource: 'kugou-krc',
          // Use translations from the same timing grid: the other master can be ~450ms earlier.
          translationLrc: precise.translationLrc || row.translationLrc,
          romanizedLrc: precise.romanizedLrc || row.romanizedLrc };
      }
    }
    const result = {
      row,
      status: row ? 200 : 404,
      shareUntil: signer && row ? signedUntil(row, response.headers, now()) : 0,
    };
    const ticket = signer && row && trackKey.startsWith('netease:') ? publishedTicket(row.url) : undefined;
    if (ticket && row) {
      const actual = await resolvePublishedNetease(
        ticket,
        trackKey.slice('netease:'.length),
        target.searchParams.get('quality') || 'high',
        fetch,
        original,
        renewal,
        prepared,
      );
      result.row = { ...row, url: actual.url, quality: actual.quality, delivery: actual.via };
      result.shareUntil = Math.min(result.shareUntil, actual.expiresAt);
    }
    if (result.shareUntil > now()) {
      if (signed.size >= 128) signed.delete(signed.keys().next().value!);
      signed.set(key, result);
    }
    return result;
  };
  if (!signer) return read();
  const existing = pending.get(key);
  if (existing) {
    const previous = await existing;
    return previous.shareUntil > now() || previous.status !== 200 ? previous : read();
  }
  const work = read();
  pending.set(key, work);
  try {
    return await work;
  } finally {
    pending.delete(key);
  }
}
