import { matchedNeteaseId, recordingFor } from '@/lib/music-sources/recording';
import { after } from 'next/server';
import { musicPolicy, playbackPolicy } from '@/lib/music-sources/policy';
import type { CatalogSource } from '@/lib/music-sources/catalog';
import { firstPlayback } from '@/components/public/first-playback';
import { kugouRecordings } from '@/components/public/kugou-recordings';
import { kugouPlayback } from '@/components/public/kugou-playback';
import { xinghaiPlayback } from '@/components/public/xinghai-playback';
import { prisma } from '@/lib/prisma';
import { compatibilityRequest, fetchPublishedMetadata } from '@/components/public/legacy-music';
import { PublishedPlaybackError } from '@/components/public/published-netease';
import { isQuality, type LyricSet } from '@/components/public/music-types';
import { isKugouPlaceholder } from '@/components/public/lyrics';

const message = (error: string, status: number) => Response.json({ error }, { status });
function addressResponse(
  data: { url: string; quality: string; expiresAt: number },
  source: 'xinghai' | 'kugou' | 'file',
  started: number,
  retryDirect = false,
  accountFallback = false,
) {
  const direct = source !== 'kugou' || ('via' in data && data.via === 'catalog');
  // After a race, cache the relay only while the bounded direct lookup can still be running.
  const remaining = Math.floor((data.expiresAt - Date.now()) / 1000) - 1;
  const ttl = Math.max(0, retryDirect ? Math.min(remaining, 7) : remaining);
  return Response.json(accountFallback ? { ...data, fallback: 'account' } : data, {
    headers: {
      'Cache-Control': ttl
        ? `public, max-age=${Math.min(ttl, direct ? 30 : 15)}, s-maxage=${Math.min(ttl, direct ? 60 : 30)}`
        : 'no-store',
      'X-Music-Source': source,
      'Server-Timing': `${direct ? 'resolve' : 'account'};dur=${Math.round(performance.now() - started)}`,
    },
  });
}
async function firstAddress(direct: Promise<Response>, account: () => Promise<Response>, source: 'xinghai' | 'file') {
  // A valid Xinghai session does not guarantee this recording is available.
  // Overlap the metadata lookups sooner, keeping the direct CDN's grace period.
  const delay = source === 'file' ? 850 : xinghaiPlayback.hasFreshToken() ? 350 : 0;
  // A cold direct lookup took ~1.2 s while account metadata took ~0.45 s
  // plus another 1–3 s for the relay. Allow the token handshake to finish.
  // A rejected direct lookup still releases the account result immediately.
  const selected = await firstPlayback(direct, account, delay, source === 'file' ? 250 : delay ? 650 : 1050);
  if (selected.headers.get('X-Music-Source') === 'kugou') {
    // Finish the bounded direct check for the next listener before serverless freeze.
    after(() => direct.then(() => undefined, () => undefined));
  }
  return selected;
}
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
        lyrics.original || lyrics.translation
          ? 'public, max-age=60, s-maxage=300'
          : 'no-store',
    },
  });
}
function asText(value: unknown) {
  return typeof value === 'string' ? value : '';
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const studio = new URL(request.url).searchParams.get('studio') === '1';
  if (studio && !(await (await import('@/lib/auth')).getSession())) return message('请重新登录。', 401);
  const response = await resolveTrack(request, id, studio);
  if (studio) response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
async function resolveTrack(request: Request, id: string, studio: boolean) {
  const query = new URL(request.url).searchParams;
  const lyricsOnly = query.get('part') === 'lyrics';
  const renewal = query.get('renewal');
  const [track, settings] = await Promise.all([
    prisma.track.findFirst({
      where: { id, ...(studio ? {} : { active: true }) },
      select: {
        sourcePlatform: true,
        sourceId: true,
        catalogRecording: true,
        audioUrl: true,
        quality: true,
        title: true,
        artist: true,
        album: true,
        lrcText: lyricsOnly,
        translationText: lyricsOnly,
        romajiText: lyricsOnly,
      },
    }),
    musicPolicy(),
  ]);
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
  const recording = recordingFor(track);
  const chosen = recording?.provider;
  if (lyricsOnly) {
    if (track.sourcePlatform === 'kugou' && isKugouPlaceholder(lyrics.original)) lyrics.original = '';
    if (lyrics.original.includes('[language:') && !lyrics.translation) {
      const { splitKrc } = await import('@/lib/music-sources/kugou-lyrics');
      const embedded = splitKrc(lyrics.original);
      return lyricResponse({ ...embedded, romaji: lyrics.romaji || embedded.romaji });
    }
    if (lyrics.original || lyrics.translation || lyrics.romaji || !track.sourceId) return lyricResponse(lyrics);
    if (recording?.durationMs && (track.sourcePlatform === 'kugou' || recording.native)) {
      const { libraryLyrics, matchedLyrics } = await import('@/lib/music-sources/matched-lyrics');
      const paired = matchedNeteaseId(recording.standard, recording.durationMs);
      try {
        if (paired || track.sourcePlatform === 'netease') {
          const native = await libraryLyrics(paired || track.sourceId, recording.durationMs, !!paired);
          return lyricResponse(native ?? lyrics);
        }
        // An import can succeed while its separate lyric request times out.
        // Retry the exact recording here without changing the editor's fields.
        let unavailable = false;
        if (track.sourcePlatform === 'kugou' && !recording.native) {
          const { kugouLyrics } = await import('@/lib/music-sources/kugou-lyrics');
          const local = await kugouLyrics({
            id: track.sourceId, title: track.title, artist: track.artist, durationMs: recording.durationMs,
            albumAudioId: recording.kugou?.albumAudioId ?? recording.standard?.albumAudioId,
          }).catch(() => { unavailable = true; });
          if (local) return lyricResponse(local);
        }
        const match = await matchedLyrics({ ...track, durationMs: recording.durationMs });
        if (!match && unavailable) return message('歌词服务暂时无法连接，请重试。', 503);
        return lyricResponse(match ?? lyrics);
      } catch {
        return message('歌词服务暂时无法连接，请重试。', 503);
      }
    }
  }
  const { configured, provider, fallback } = playbackPolicy(settings);
  const canFallback = fallback && Boolean(recording?.kugou);
  if (chosen && !lyricsOnly) {
    const started = performance.now();
    const { selectedPlayback } = await import('@/lib/music-sources/catalog-playback');
    const backup = chosen !== 'kugou' && canFallback;
    const requestedBackup = query.get('provider') === 'account';
    if (requestedBackup && recording.standard) return message('这首歌没有极高版可供账号备用，请使用普通播放。', 409);
    if (requestedBackup && !backup && chosen !== 'kugou') return message('当前音源已关闭账号备用。', 409);
    const resolve = async (source: CatalogSource, retryDirect = false) => {
      const result = await selectedPlayback(source, track, Boolean(renewal), query.get('provider') === 'kugou');
      return addressResponse(result.address, result.provider, started, retryDirect, backup && source !== 'kugou');
    };
    try {
      if (requestedBackup) return await resolve('kugou');
      const direct = resolve(chosen);
      if (!backup) return await direct;
      const account = () => resolve('kugou', true);
      if (chosen === 'xinghai') return await firstAddress(direct, account, chosen);
      // A deleted private file must still report 410, even when an account is available.
      return await direct.catch(error => {
        if (error instanceof Error && error.message === 'removed') throw error;
        return account();
      });
    } catch (error) {
      const removed = error instanceof Error && error.message === 'removed';
      if (error instanceof PublishedPlaybackError) return message(error.message, error.status);
      return message(
        removed
          ? '这首歌的音源已移除，请站长重新选择音源。'
          : '所选音源暂时无法播放这首歌的完整极高音质版本。',
        removed ? 410 : 502,
      );
    }
  }
  if (lyricsOnly && track.sourcePlatform?.startsWith('file:')) return lyricResponse(lyrics);
  // These fixed catalogue recordings are instrumentals; custom lyrics above take precedence.
  if (
    lyricsOnly &&
    track.sourcePlatform === 'netease' &&
    kugouRecordings[track.sourceId || '']?.instrumental
  )
    return lyricResponse({ ...lyrics, original: '[00:00.00]纯音乐' });
  if (
    !lyricsOnly &&
    (track.sourcePlatform === 'netease' || track.sourcePlatform === 'kugou') &&
    provider !== 'compat'
  ) {
    const started = performance.now();
    const refresh = Boolean(renewal);
    const account = async (retryDirect = false) => {
      if (!recording?.kugou) return;
      const playback = await kugouPlayback(track.sourceId || '', refresh, recording.kugou);
      if (!playback) return;
      return addressResponse(playback, 'kugou', started, retryDirect);
    };
    try {
      const requestedAccount = query.get('provider') === 'account';
      if (requestedAccount && provider !== 'account' && !fallback)
        return message('当前音源已关闭账号备用。', 409);
      if (
        (provider === 'xinghai' || provider === 'file') &&
        !requestedAccount &&
        recording &&
        (provider === 'file' || track.sourcePlatform === 'netease' || recording.kugou)
      ) {
        const direct = (async () => {
          if (provider === 'file') {
            const [file, { filePlayback }] = await Promise.all([
              prisma.musicSourceFile.findUniqueOrThrow({ where: { id: settings!.musicScriptId! } }),
              import('@/lib/music-sources/file-playback'),
            ]);
            return addressResponse(
              await filePlayback(file, track, refresh),
              'file',
              started,
              false,
              canFallback,
            );
          }
          const data = await xinghaiPlayback(
            {
              id: track.sourceId!,
              title: track.title,
              artist: track.artist,
              durationMs: recording.durationMs,
              kugou: track.sourcePlatform === 'kugou' ? recording.kugou : undefined,
            },
            refresh,
          );
          return addressResponse(data, 'xinghai', started, false, canFallback);
        })();
        if (canFallback) {
          return await firstAddress(direct, async () => {
            const result = await account(true);
            if (!result) throw new Error('Account unavailable');
            return result;
          }, provider);
        }
        const result = await direct.catch(() => undefined);
        if (result) return result;
        if (configured !== 'deployment')
          return message(
            (provider === 'file' ? '文件音源' : '星海') + '暂未返回完整极高音质，请刷新或换一首。',
            502,
          );
      } else if (provider === 'account' || canFallback || configured === 'deployment') {
        const result = await account();
        if (result) return result;
      }
    } catch (error) {
      if (error instanceof PublishedPlaybackError) return message(error.message, error.status);
      return message('酷狗音源暂时无法连接，请重试。', 502);
    }
  }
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
    const { originalCatalog, originalPlayUrl, usesOriginalMusic } = await import('@/components/public/original-catalog');
    const catalog =
      !lyricsOnly && usesOriginalMusic(settings.musicSourceUrl) ? await originalCatalog() : undefined;
    const key = track.sourcePlatform + ':' + track.sourceId;
    const original = catalog?.tracks.some((t) => t.key === key)
      ? new URL(originalPlayUrl(catalog, key))
      : undefined;
    if (original && catalog?.quality === 'lossless' && quality !== 'lossless')
      original.searchParams.set('compat', 'mp3');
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
        url: playback,
        quality: asText(row.quality) || null,
        ...(result.shareUntil > 0 && { expiresAt: result.shareUntil }),
      },
      {
        headers: { 'Cache-Control': cacheControl, ...(row.delivery && { 'X-Music-Source': row.delivery }) },
      },
    );
  } catch (error) {
    if (error instanceof PublishedPlaybackError) return message(error.message, error.status);
    return message('获取音源超时或连接中断，请重试。', 502);
  }
}
