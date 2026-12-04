import { kugouRecordings } from '@/components/public/kugou-recordings';
import { kugouPlayback } from '@/components/public/kugou-playback';
import { xinghaiPlayback } from '@/components/public/xinghai-playback';
import { prisma } from '@/lib/prisma';
import { originalCatalog, originalPlayUrl, usesOriginalMusic } from '@/components/public/original-catalog';
import { compatibilityRequest, fetchPublishedMetadata } from '@/components/public/legacy-music';
import { PublishedPlaybackError } from '@/components/public/published-netease';
import { isQuality, type LyricSet } from '@/components/public/music-types';

const message = (error: string, status: number) => Response.json({ error }, { status });
function publicAudio(value: unknown) {
  if (typeof value !== 'string' || /[\\\s]/.test(value)) return '';
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}
function lyricResponse(lyrics: LyricSet) {
  return Response.json(lyrics, {
    headers: {
      'Cache-Control':
        lyrics.original || lyrics.translation || lyrics.romaji
          ? 'public, max-age=60, s-maxage=300'
          : 'public, max-age=15, s-maxage=30',
    },
  });
}
function asText(value: unknown) {
  return typeof value === 'string' ? value : '';
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const query = new URL(request.url).searchParams;
  const lyricsOnly = query.get('part') === 'lyrics';
  const renewal = query.get('renewal');
  const track = await prisma.track.findFirst({ where: { id, active: true } });
  if (!track) return message('这首歌已经从歌单移除。', 404);
  const lyrics: LyricSet = {
    original: track.lrcText || '',
    translation: track.translationText || '',
    romaji: track.romajiText || '',
  };
  const src = publicAudio(track.audioUrl);
  if (!lyricsOnly && src)
    return Response.json(
      { url: src, quality: track.quality },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  if (lyricsOnly && (lyrics.original || lyrics.translation || lyrics.romaji || !track.sourceId))
    return lyricResponse(lyrics);
  // These fixed catalogue recordings are instrumentals; custom lyrics above take precedence.
  if (lyricsOnly && track.sourcePlatform === 'netease' && kugouRecordings[track.sourceId || '']?.instrumental)
    return lyricResponse({ ...lyrics, original: '[00:00.00]纯音乐' });
  if (!lyricsOnly && track.sourcePlatform === 'netease') {
    const recording = kugouRecordings[track.sourceId || ''];
    if (process.env.MUSIC_PLAYBACK_PROVIDER === 'xinghai' && query.get('provider') !== 'account' && recording) {
      const started = performance.now();
      try {
        const playback = await xinghaiPlayback({ id: track.sourceId!, title: track.title,
          artist: track.artist, durationMs: recording.durationMs }, Boolean(renewal));
        return Response.json({ ...playback, fallback: 'account' }, { headers: {
          'Cache-Control': 'public, max-age=30, s-maxage=60', 'X-Music-Source': 'xinghai',
          'Server-Timing': `resolve;dur=${(performance.now() - started).toFixed(0)}`,
        } });
      } catch {
        // Independent account fallback retains the existing full-quality recording.
        // Never return provider errors: they can include signed URLs and tokens.
      }
    }
    try {
      const playback = await kugouPlayback(track.sourceId || '', Boolean(renewal));
      if (playback) return Response.json(playback, { headers: {
        'Cache-Control': 'public, max-age=15, s-maxage=30', 'X-Music-Source': 'kugou',
      } });
    } catch (error) {
      if (error instanceof PublishedPlaybackError) return message(error.message, error.status);
      return message('酷狗音源暂时无法连接，请重试。', 502);
    }
  }
  const settings = await prisma.siteSetting.findUnique({
    where: { id: 'default' },
    select: { musicSourceUrl: true, musicQuality: true },
  });
  if (!settings?.musicSourceUrl || !track.sourcePlatform || !track.sourceId)
    return lyricsOnly
      ? lyricResponse(lyrics)
      : message('这首歌还没有可用的播放来源，可以在歌单中换一首。', 503);
  const quality = query.get('quality') || settings.musicQuality || track.quality;
  if (!isQuality(quality)) return message('请选择歌单支持的音质。', 400);
  let endpoint: URL;
  try {
    endpoint = compatibilityRequest(
      settings.musicSourceUrl,
      {
        source: track.sourcePlatform,
        id: track.sourceId,
        name: track.title,
        artist: track.artist,
        album: track.album,
      },
      quality,
      lyricsOnly,
      renewal && /^\d{13}$/.test(renewal) ? renewal : undefined,
    );
  } catch {
    return message('音乐服务地址无效，请稍后再试。', 503);
  }
  try {
    const catalog = !lyricsOnly && usesOriginalMusic(settings.musicSourceUrl) ? await originalCatalog() : undefined;
    const key = track.sourcePlatform + ':' + track.sourceId;
    const original = catalog?.tracks.some(t=>t.key===key) ? new URL(originalPlayUrl(catalog,key)) : undefined;
    if (original && catalog?.quality === 'lossless' && quality !== 'lossless') original.searchParams.set('compat','mp3');
    const result = await fetchPublishedMetadata(
      endpoint,
      track.sourcePlatform + ':' + track.sourceId,
      () =>
        fetch(endpoint, {
          signal: lyricsOnly
            ? AbortSignal.any([request.signal, AbortSignal.timeout(35000)])
            : AbortSignal.timeout(35000),
          ...(lyricsOnly ? { next: { revalidate: 300 } } : { cache: 'no-store' as const }),
          redirect: 'error',
          headers: { accept: 'application/json' },
        }),
      Date.now,
      original?.href,
    );
    if (result.status !== 200 && result.status !== 404)
      return message('音乐服务暂时不可用，请重试或换一首。', 502);
    const row = result.row;
    if (!row) return message('音源没有找到这首歌。', 404);
    if (lyricsOnly)
      return lyricResponse({
        original: lyrics.original || asText(row.lrc),
        translation: lyrics.translation || asText(row.translationLrc),
        romaji: lyrics.romaji || asText(row.romanizedLrc),
        offsetMs: Number(row.lyricOffsetMs) || 0,
      } satisfies LyricSet);
    const audio = publicAudio(row.url);
    if (!audio) return message('这首歌暂时无法播放，请重试或换一首。', 502);
    // Older services return site-relative media entries and may not report the bitrate.
    const playback = audio.startsWith('/') ? new URL(audio, endpoint.origin).href : audio;
    const ttl = Math.floor((result.shareUntil - Date.now()) / 1000);
    const cacheControl =
      ttl > 0 ? 'public, max-age=' + Math.min(ttl, 15) + ', s-maxage=' + ttl : 'no-store';
    return Response.json(
      {
        url: playback, quality: asText(row.quality) || null,
        ...(result.shareUntil > 0 && { expiresAt: result.shareUntil }),
      },
      { headers: { 'Cache-Control': cacheControl, ...(row.delivery && { 'X-Music-Source': row.delivery }) } },
    );
  } catch (error) {
    if (error instanceof PublishedPlaybackError) return message(error.message, error.status);
    return message('获取音源超时或连接中断，请重试。', 502);
  }
}
