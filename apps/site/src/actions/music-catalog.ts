'use server';
import { createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  catalogLyrics,
  searchCatalog,
  validCatalogSource,
  type CatalogSource,
} from '@/lib/music-sources/catalog';
import { catalogRecording, selectedPlayback } from '@/lib/music-sources/catalog-playback';
import { PublishedPlaybackError } from '@/components/public/published-netease';
import type { ActionState } from '@/components/admin/fields';

async function findSong(source: CatalogSource, query: string, id: string, native: boolean) {
  if (!validCatalogSource(source) || !query || query.length > 100) return;
  const result = await searchCatalog(source, query, !native).catch(() => null);
  return result?.songs.find((row) => row.id === id && Boolean(row.native) === native);
}

export async function previewCatalogTrack(
  source: CatalogSource,
  query: string,
  id: string,
  native: boolean,
) {
  await requireAdmin();
  const song = await findSong(source, query, id, native);
  if (!song) return { message: '结果已变化，请重新搜索。', url: '' };
  try {
    const result = await selectedPlayback(source, catalogRecording(source, song));
    const message = result.address.quality === '128 kbps'
      ? '曲库暂无极高版，已核验完整的 128 kbps 版本，使用酷狗直连。'
      : '已取得完整极高音质版本。';
    return { message, url: result.address.url };
  } catch (error) {
    if (error instanceof PublishedPlaybackError) return { message: error.message, url: '' };
    return { message: '此音源暂时无法试听这首歌，可换一首或切换音源。', url: '' };
  }
}

export async function addCatalogTrack(
  source: CatalogSource,
  query: string,
  id: string,
  native: boolean,
  _prior: ActionState,
) {
  await requireAdmin();
  const song = await findSong(source, query, id, native);
  if (!song) return { ok: false, message: '当前结果已变化，请重新搜索后再加入。' };
  const data = catalogRecording(source, song);
  const existing = await prisma.track.findFirst({
    where: { sourcePlatform: data.sourcePlatform, sourceId: id },
    select: { id: true, audioUrl: true },
  });
  if (existing?.audioUrl) return { ok: false, message: '此曲目使用自有音频，可在歌单中编辑。' };
  const key =
    existing?.id ||
    (native
      ? 'lx:' +
        createHash('sha256')
          .update(source + '|' + id)
          .digest('hex')
      : 'kugou:' + id);
  // Retain the editor's title, lyrics, order and visibility when changing a recording's source.
  if (existing)
    await prisma.track.update({ where: { id: key }, data: { catalogRecording: data.catalogRecording } });
  else {
    const [lrcText, { _max }] = await Promise.all([
      catalogLyrics(song).catch(() => ''),
      prisma.track.aggregate({ _max: { order: true } }),
    ]);
    await prisma.track.upsert({
      where: { id: key },
      update: { catalogRecording: data.catalogRecording },
      create: {
        id: key,
        ...data,
        lrcText,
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
