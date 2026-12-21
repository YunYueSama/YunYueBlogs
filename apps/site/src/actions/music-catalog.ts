'use server';
import { createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  catalogChannel,
  searchCatalog,
  validCatalogSource,
  type CatalogSource,
} from '@/lib/music-sources/catalog';
import { kugouLyrics } from '@/lib/music-sources/kugou-lyrics';
import { catalogRecording, selectedPlayback } from '@/lib/music-sources/catalog-playback';
import { PublishedPlaybackError } from '@/components/public/published-netease';
import { SourceVersionError, type Library } from '@/lib/music-sources/libraries';
import type { ActionState } from '@/components/admin/fields';

async function findSong(source: CatalogSource, query: string, id: string, library: Library, channel: string) {
  if (!validCatalogSource(source) || !query || query.length > 100) return;
  const result = await searchCatalog(source, query, library).catch(() => null);
  return result?.songs.find((row) => row.id === id && catalogChannel(source, row) === channel);
}

export async function previewCatalogTrack(
  source: CatalogSource,
  query: string,
  id: string,
  library: Library,
  channel: string,
) {
  await requireAdmin();
  const song = await findSong(source, query, id, library, channel);
  if (!song) return { message: '结果已变化，请重新搜索。', url: '' };
  try {
    const result = await selectedPlayback(source, catalogRecording(source, song));
    if (result.address.quality === '192 kbps') return {
      message: 'fallback' in result.address && result.address.fallback === 'kugou'
        ? '星海已核验同一录音的网易云 192 kbps 完整版。'
        : '已通过所选音源核验完整的 192 kbps 版本。',
      url: result.address.url,
    };
    const message = result.address.quality === '128 kbps'
      ? result.provider === 'kugou'
        ? '曲库暂无极高版，已核验完整的 128 kbps 版本，使用酷狗直连。'
        : '曲库暂无极高版，已通过所选音源核验完整的 128 kbps 版本。'
      : '已取得完整极高音质版本。';
    return { message, url: result.address.url };
  } catch (error) {
    if (error instanceof PublishedPlaybackError || error instanceof SourceVersionError)
      return { message: error.message, url: '' };
    return { message: '此音源暂时无法试听这首歌，可换一首或切换音源。', url: '' };
  }
}

export async function addCatalogTrack(
  source: CatalogSource,
  query: string,
  id: string,
  library: Library,
  channel: string,
  _prior: ActionState,
) {
  await requireAdmin();
  const song = await findSong(source, query, id, library, channel);
  if (!song) return { ok: false, message: '当前结果已变化，请重新搜索后再加入。' };
  const data = catalogRecording(source, song);
  const existing = await prisma.track.findFirst({
    where: { sourcePlatform: data.sourcePlatform, sourceId: id },
    select: { id: true, audioUrl: true },
  });
  if (existing?.audioUrl) return { ok: false, message: '此曲目使用自有音频，可在歌单中编辑。' };
  const key =
    existing?.id ||
    (channel.startsWith('file:')
      ? 'lx:' +
        createHash('sha256')
          .update(source + '|' + id)
          .digest('hex')
      : channel + ':' + id);
  // Retain the editor's title, lyrics, order and visibility when changing a recording's source.
  if (existing)
    await prisma.track.update({ where: { id: key }, data: { catalogRecording: data.catalogRecording } });
  else {
    const [lyrics, { _max }] = await Promise.all([
      song.native ? undefined : kugouLyrics(song).catch(() => undefined),
      prisma.track.aggregate({ _max: { order: true } }),
    ]);
    await prisma.track.upsert({
      where: { id: key },
      update: { catalogRecording: data.catalogRecording },
      create: {
        id: key,
        ...data,
        lrcText: lyrics?.original ?? '',
        translationText: lyrics?.translation ?? '',
        romajiText: lyrics?.romaji ?? '',
        quality: 'high',
        order: Math.min(999999, (_max.order ?? -1) + 1),
      },
    });
  }
  revalidatePath('/admin/music');
  revalidatePath('/(public)', 'layout');
  revalidatePath('/api/public-data');
  revalidatePath('/api/music/' + encodeURIComponent(key));
  return { ok: true, message: existing ? '已更新此曲目的播放音源。' : '已加入歌单。' };
}

export async function chooseTrackSource(id: string, _prior: ActionState, form: FormData) {
  await requireAdmin();
  const source = String(form.get('provider') || '');
  if (source && !validCatalogSource(source)) return { ok: false, message: '请选择现有音源。' };
  if (
    source.startsWith('file:') &&
    !(await prisma.musicSourceFile.count({ where: { id: source.slice(5) } }))
  )
    return { ok: false, message: '音源已移除。' };
  const track = await prisma.track.findUniqueOrThrow({
    where: { id },
    select: { sourceId: true, sourcePlatform: true, catalogRecording: true, audioUrl: true },
  });
  const { recordingFor } = await import('@/lib/music-sources/recording');
  const recording = recordingFor(track);
  if (track.audioUrl || !recording || (!recording.kugou && source !== track.sourcePlatform))
    return { ok: false, message: '该曲目仅支持原始渠道。' };
  const data = JSON.parse(track.catalogRecording || '{}');
  const result = await prisma.track.updateMany({
    where: { id, catalogRecording: track.catalogRecording },
    data: {
      catalogRecording: JSON.stringify({
        ...data,
        id: track.sourceId,
        channel: track.sourcePlatform,
        provider: source || undefined,
      }),
    },
  });
  if (!result.count) return { ok: false, message: '曲目已更新，请刷新再试。' };
  revalidatePath('/admin/music');
  revalidatePath('/api/music/' + encodeURIComponent(id));
  revalidatePath('/(public)', 'layout');
  return { ok: true, message: '已更新首选音源。' };
}
