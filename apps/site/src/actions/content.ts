'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  address,
  field,
  integer,
  knownError,
  FormError,
  slugField,
  type ActionState,
} from '@/components/admin/fields';

const sections = {
  journal: '/journal',
  projects: '/projects',
  music: '/music',
  albums: '/photowall',
  photos: '/photowall',
  friends: '/friends',
} as const;
export type CollectionKind = keyof typeof sections;
async function visibility(kind: CollectionKind, id: string) {
  if (!id) return { visible: false, slug: '' };
  if (kind === 'journal') {
    const item = await prisma.journalEntry.findUnique({
      where: { id },
      select: { published: true, slug: true },
    });
    return { visible: item?.published ?? false, slug: item?.slug || '' };
  }
  if (kind === 'music' || kind === 'friends') {
    const item =
      kind === 'music'
        ? await prisma.track.findUnique({ where: { id }, select: { active: true } })
        : await prisma.friendLink.findUnique({ where: { id }, select: { active: true } });
    return { visible: item?.active ?? false, slug: '' };
  }
  return { visible: true, slug: '' };
}
function refresh(kind: CollectionKind, visible: boolean, slugs: string[] = [], musicCatalogChanged = true) {
  revalidatePath('/admin');
  revalidatePath(
    kind === 'friends'
      ? '/admin/settings'
      : kind === 'albums' || kind === 'photos'
        ? '/admin/photowall'
        : '/admin/' + kind,
  );
  if (!visible) return;
  revalidatePath(sections[kind]);
  if (['journal', 'projects', 'albums', 'photos'].includes(kind)) revalidatePath('/api/public-data');
  if (['journal', 'projects', 'albums', 'photos'].includes(kind)) revalidatePath('/');
  if (kind === 'journal')
    for (const slug of new Set(slugs.filter(Boolean)))
      revalidatePath('/chatter/' + encodeURIComponent(slug));
  if (kind === 'music') {
    // Global players read the catalog, but lyric-only edits do not change their payload.
    if (musicCatalogChanged) {
      revalidatePath('/(public)', 'layout');
      revalidatePath('/api/public-data');
    }
  }
}
export async function saveItem(
  kind: CollectionKind,
  _prior: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const id = field(form, 'id'),
    value = (k: string, max = 500) => field(form, k, max),
    required = (k: string, max = 500) => field(form, k, max, true),
    url = (k: string) => address(value(k, 2000)),
    checked = (k: string) => form.get(k) === 'on',
    order = () => integer(form, 'order', 0, 999999);
  try {
    let musicCatalogChanged = true;
    const was = await visibility(kind, id);
    switch (kind) {
      case 'journal': {
        const type = value('type');
        if (type !== 'essay' && type !== 'moment') throw new FormError('请选择手记类型。');
        const title = value('title', 300);
        if (type === 'essay' && !title) throw new FormError('长随笔需要标题。');
        const images = value('images', 20000)
          .split(/\r?\n/)
          .map((x) => x.trim())
          .filter(Boolean)
          .map((x) => address(x));
        const data = {
          slug:
            !id && !value('slug') ? 'moment-' + crypto.randomUUID().slice(0, 12) : slugField(form, 'slug'),
          type,
          title: title || null,
          content: required('content', 180000),
          excerpt: value('excerpt', 2000),
          images: JSON.stringify(images),
          mood: value('mood') || null,
          published: checked('published'),
        };
        if (id) await prisma.journalEntry.update({ where: { id }, data });
        else await prisma.journalEntry.create({ data });
        break;
      }
      case 'projects': {
        const data = {
          name: required('name'),
          description: value('description', 10000),
          techStack: JSON.stringify(
            value('techStack', 1500)
              .split(/[,，、\n]/)
              .map((x) => x.trim())
              .filter(Boolean),
          ),
          repoUrl: url('repoUrl'),
          demoUrl: url('demoUrl'),
          featured: checked('featured'),
          order: order(),
        };
        if (id) await prisma.project.update({ where: { id }, data });
        else await prisma.project.create({ data });
        break;
      }
      case 'music': {
        const quality = value('quality');
        if (!['standard', 'high', 'lossless'].includes(quality)) throw new FormError('请选择播放音质。');
        const sourcePlatform = value('sourcePlatform') || null,
          sourceId = value('sourceId') || null,
          audioUrl = url('audioUrl');
        if (!!sourcePlatform !== !!sourceId) throw new FormError('平台与平台曲目编号需要同时填写。');
        if (checked('active') && !audioUrl && !sourceId)
          throw new FormError('上架前请填写音频地址或平台曲目编号。');
        const data = {
          title: required('title'),
          album: value('album'),
          artist: value('artist'),
          coverUrl: url('coverUrl'),
          audioUrl,
          sourcePlatform,
          sourceId,
          quality,
          lrcText: value('lrcText', 140000),
          translationText: value('translationText', 140000),
          romajiText: value('romajiText', 140000),
          order: order(),
          active: checked('active'),
        };
        if (id) {
          await prisma.$transaction(async tx => {
            const current = await tx.track.findUniqueOrThrow({where:{id}});
            let catalogRecording = current.catalogRecording;
            if (form.has('provider')) {
              const provider = value('provider');
              const { validCatalogSource } = await import('@/lib/music-sources/catalog');
              const { recordingFor } = await import('@/lib/music-sources/recording');
              if(provider && !validCatalogSource(provider)) throw new FormError('请选择现有音源。');
              if(provider.startsWith('file:') && !(await tx.musicSourceFile.count({where:{id:provider.slice(5)}}))) throw new FormError('音源已移除，请重新选择。');
              if((current.catalogRecording||'') !== field(form,'catalogVersion',20000)) throw new FormError('曲目音源已更新，请刷新后再保存。');
              const recording=recordingFor(current);
              if(current.audioUrl || !recording || (!recording.kugou && provider !== current.sourcePlatform)) throw new FormError('该曲目仅支持原始渠道。');
              catalogRecording=JSON.stringify({...JSON.parse(current.catalogRecording||'{}'),id:sourceId,channel:sourcePlatform,provider:provider||undefined});
            }
            musicCatalogChanged = (['title','album','artist','coverUrl','audioUrl','sourcePlatform','sourceId','quality','order','active'] as const).some(key=>current[key]!==data[key]) || catalogRecording!==current.catalogRecording;
            await tx.track.update({where:{id},data:{...data,catalogRecording}});
          });
          revalidatePath('/api/music/' + encodeURIComponent(id));
        } else await prisma.track.create({ data });
        break;
      }
      case 'albums': {
        const data = {
          title: required('title'),
          slug: value('slug') ? slugField(form, 'slug') : required('title').replace(/[^\p{L}\p{N}._~-]+/gu, '-').slice(0,200) || 'album-' + crypto.randomUUID().slice(0,8),
          description: value('description', 4000),
          coverUrl: url('coverUrl'),
          featured: checked('featured'),
          ...(id ? {} : {order:order()}),
        };
        if (id) await prisma.album.update({ where: { id }, data });
        else await prisma.album.create({ data });
        break;
      }
      case 'photos': {
        const imageUrl = url('imageUrl');
        if (!imageUrl) throw new FormError('请选取或填写照片地址。');
        const data = {
          title: value('title'),
          albumId: required('albumId'),
          imageUrl,
          caption: value('caption', 4000),
          order: order(),
        };
        await prisma.$transaction(async tx => {
          const current = id ? await tx.photo.findUniqueOrThrow({where:{id},select:{order:true, albumId:true}}) : null;
          if (current?.albumId === data.albumId) data.order = current.order;
          else {
            const last = await tx.photo.aggregate({where:{albumId:data.albumId},_max:{order:true}});
            data.order = (last._max.order ?? -1) + 1;
          }
          if (id) await tx.photo.update({where:{id},data});
          else await tx.photo.create({data});
        });
        break;
      }
      case 'friends': {
        const url = address(required('url', 2000), { external: true });
        const data = {
          name: required('name'),
          url,
          avatar: address(value('avatar', 2000)),
          description: value('description', 2000),
          active: checked('active'),
          order: order(),
        };
        if (id) await prisma.friendLink.update({ where: { id }, data });
        else await prisma.friendLink.create({ data });
        break;
      }
      default:
        throw new FormError('未知的内容类型。');
    }
    const visible =
      kind === 'journal'
        ? checked('published')
        : kind === 'music' || kind === 'friends'
          ? checked('active')
          : true;
    refresh(kind, was.visible || visible, [was.slug, value('slug')], musicCatalogChanged);
    return { ok: true, message: '已保存。' };
  } catch (error) {
    return { ok: false, message: knownError(error) };
  }
}
export async function removeItem(
  kind: CollectionKind,
  _prior: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const id = field(form, 'id', 150, true);
  try {
    const was = await visibility(kind, id);
    switch (kind) {
      case 'music':
        await prisma.track.delete({ where: { id } });
        break;
      case 'photos':
        await prisma.photo.delete({ where: { id } });
        break;
      case 'albums': {
        const deleted = await prisma.album.deleteMany({ where: { id, photos: { none: {} } } });
        if (!deleted.count) throw new FormError('请先将相片转移到其他相册，再删除空相册。');
        break;
      }
      case 'friends':
        await prisma.friendLink.delete({ where: { id } });
        break;
      case 'projects':
        await prisma.project.delete({ where: { id } });
        break;
      case 'journal':
        await prisma.journalEntry.delete({ where: { id } });
        break;
      default:
        throw new FormError('未知的内容类型。');
    }
    refresh(kind, was.visible, [was.slug]);
    return { ok: true, message: '已删除。' };
  } catch (error) {
    return { ok: false, message: knownError(error) };
  }
}

export async function setVisibility(
  kind: 'projects' | 'music' | 'friends' | 'journal',
  id: string,
  value: boolean,
) {
  await requireAdmin();
  let slug = '';
  if (kind === 'projects') await prisma.project.update({ where: { id }, data: { featured: value } });
  else if (kind === 'friends') await prisma.friendLink.update({ where: { id }, data: { active: value } });
  else if (kind === 'music') {
    const result = await prisma.track.updateMany({
      where: { id, ...(value ? { OR: [{ sourceId: { not: null } }, { audioUrl: { not: '' } }] } : {}) },
      data: { active: value },
    });
    if (!result.count) return { ok: false, message: '请先设置可播放的音源。' };
  } else if (kind === 'journal')
    slug = (
      await prisma.journalEntry.update({
        where: { id },
        data: { published: value },
        select: { slug: true },
      })
    ).slug;
  else throw new Error('未知栏目');
  refresh(kind, true, [slug]);
  return { ok: true, message: '已保存。' };
}
export async function reorder(
  kind: 'projects' | 'music' | 'photos' | 'albums',
  from: string,
  to: string,
  albumId?: string,
  expected: {id:string;order:number}[] = [],
) {
  await requireAdmin();
  await prisma.$transaction(
    async (tx) => {
      const ordering = [{ order: 'asc' as const }, { id: 'asc' as const }];
      const args = { select: { id: true, order: true }, orderBy: ordering };
      const rows =
        kind === 'projects'
          ? await tx.project.findMany(args)
          : kind === 'music'
            ? await tx.track.findMany(args)
            : kind === 'albums' ? await tx.album.findMany(args)
            : kind === 'photos' && albumId
              ? await tx.photo.findMany({ ...args, where: { albumId } })
              : [];
      // A second window may have reordered these rows since the list was loaded.
      if(expected.some(entry=>!rows.some(row=>row.id===entry.id&&row.order===entry.order)))
        throw new Error('列表已变化，请刷新重试。');
      const ids = rows.map((r) => r.id),
        start = ids.indexOf(from),
        end = ids.indexOf(to);
      if (start < 0 || end < 0) throw new Error('列表已变化，请刷新重试。');
      ids.splice(start, 1);
      ids.splice(end, 0, from);
      const uniqueOrders = new Set(rows.map(row=>row.order)).size === rows.length;
      for (const [position, id] of ids.entries()) {
        if(uniqueOrders && (position < Math.min(start,end) || position > Math.max(start,end))) continue;
        // Imported lists can contain tied order values. Normalize those once to make dragging stable.
        const order = uniqueOrders ? rows[position].order : position;
        if(rows.find(row=>row.id===id)?.order === order) continue;
        const update = { where: { id }, data: { order } };
        if (kind === 'projects') await tx.project.update(update);
        else if (kind === 'music') await tx.track.update(update);
        else if (kind === 'albums') await tx.album.update(update);
        else await tx.photo.update({ ...update, where: { id, albumId } });
      }
    },
    { isolationLevel: 'Serializable' },
  );
  refresh(kind, true);
}
export async function usePhotoCover(albumId: string, id: string) {
  await requireAdmin();
  const photo = await prisma.photo.findFirstOrThrow({ where: { id, albumId }, select: { imageUrl: true } });
  await prisma.album.update({ where: { id: albumId }, data: { coverUrl: photo.imageUrl } });
  refresh('albums', true);
}

export async function editPhotoText(id: string, _prior: ActionState, form: FormData) {
  await requireAdmin();
  try {
    await prisma.photo.update({
      where: { id },
      data: { title: field(form, 'title', 500), caption: field(form, 'caption', 4000) },
    });
    refresh('photos', true);
    return { ok: true, message: '已保存。' };
  } catch (error) {
    return { ok: false, message: knownError(error) };
  }
}
