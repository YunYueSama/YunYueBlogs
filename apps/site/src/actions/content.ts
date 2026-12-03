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
function refresh(kind: CollectionKind, visible: boolean, slugs: string[] = []) {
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
  if (['journal', 'projects', 'albums'].includes(kind)) revalidatePath('/api/public-data');
  if (['journal', 'projects', 'albums', 'photos'].includes(kind)) revalidatePath('/');
  if (kind === 'journal')
    for (const slug of new Set(slugs.filter(Boolean)))
      revalidatePath('/chatter/' + encodeURIComponent(slug));
  if (kind === 'music') {
    revalidatePath('/(public)', 'layout');
    revalidatePath('/api/public-data');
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
          slug: slugField(form, 'slug'),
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
        if (id) await prisma.track.update({ where: { id }, data });
        else await prisma.track.create({ data });
        break;
      }
      case 'albums': {
        const data = {
          title: required('title'),
          slug: slugField(form, 'slug'),
          description: value('description', 4000),
          coverUrl: url('coverUrl'),
          featured: checked('featured'),
          order: order(),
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
        if (id) await prisma.photo.update({ where: { id }, data });
        else await prisma.photo.create({ data });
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
    refresh(kind, was.visible || visible, [was.slug, value('slug')]);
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
