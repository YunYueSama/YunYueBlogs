'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { searchCatalog, type CatalogChannel } from '@/lib/music-sources/catalog';
import type { ActionState } from '@/components/admin/fields';

export async function addCatalogTrack(
  channel: CatalogChannel,
  query: string,
  id: string,
  _prior: ActionState,
) {
  await requireAdmin();
  if (!['netease', 'kugou'].includes(channel) || !query || query.length > 100)
    return { ok: false, message: '请重新选择渠道并搜索。' };
  const results = await searchCatalog(channel, query).catch(() => null);
  const song = results?.find((row) => row.id === id);
  if (!song) return { ok: false, message: '当前结果已变化，请重新搜索后再加入。' };
  const existing = await prisma.track.findFirst({
    where: { sourcePlatform: channel, sourceId: id },
    select: { id: true },
  });
  if (existing) return { ok: true, message: '这首歌已在歌单中。' };
  const { title, artist, album, coverUrl, ...recording } = song;
  // Concurrent submissions use the same primary key. A retry preserves later playlist edits.
  await prisma.track.upsert({
    where: { id: channel + ':' + id },
    update: {},
    create: {
      id: channel + ':' + id,
      title,
      artist,
      album,
      coverUrl,
      sourcePlatform: channel,
      sourceId: id,
      catalogRecording: JSON.stringify({ ...recording, channel }),
      quality: 'high',
    },
  });
  revalidatePath('/admin/music');
  revalidatePath('/(public)', 'layout');
  revalidatePath('/api/public-data');
  return { ok: true, message: '已加入歌单。' };
}
