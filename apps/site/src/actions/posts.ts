'use server';
import { pinyin } from 'pinyin-pro';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { editorFields, type PostFields } from '@/components/admin/PostFields';
import {
  address,
  field,
  FormError,
  integer,
  knownError,
  rawText,
  slugField,
} from '@/components/admin/fields';

export async function savePost(id: string | null, version: string, payload: PostFields) {
  await requireAdmin();
  try {
    const form = new FormData();
    for (const [key, value] of Object.entries(payload)) if (typeof value === 'string') form.set(key, value);
    const title = field(form, 'title', 300, true),
      slug = field(form, 'slug')
        ? slugField(form, 'slug')
        : pinyin(title, { toneType: 'none', type: 'array', nonZh: 'consecutive' })
            .join('-')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '')
            .slice(0, 220) || 'post-' + crypto.randomUUID().slice(0, 8),
      content = rawText(form, 'content', 500000);
    if (payload.published && !content.trim()) throw new FormError('请先填写要公开的正文。');
    const category = field(form, 'category', 80),
      tagNames = [
        ...new Set(
          field(form, 'tags', 1200)
            .split(/[，,、\n]/)
            .map((t) => t.trim())
            .filter(Boolean),
        ),
      ];
    if (tagNames.length > 30 || tagNames.some((tag) => tag.length > 80))
      throw new FormError('最多设置 30 个标签，每个不超过 80 字。');
    const seriesOrder = field(form, 'seriesOrder') ? integer(form, 'seriesOrder', 0, 9999) : null;
    function taxonomy(name: string) {
      if (/[/?#\\\u0000-\u001f]/.test(name) || name === '.' || name === '..')
        throw new FormError('标签和分类名称不能包含路径分隔符。');
      return { name, slug: name };
    }
    const result = await prisma.$transaction(async (tx) => {
      const current = id
        ? await tx.post.findUnique({
            where: { id },
            select: {
              slug: true,
              published: true,
              publishedAt: true,
              updatedAt: true,
              tags: { select: { slug: true } },
            },
          })
        : null;
      if (id && (!current || current.updatedAt.toISOString() !== version))
        throw new FormError('版本冲突：服务器已更新，请打开服务器版本比对。本机编辑仍保留。');
      const categoryId = category
        ? (
            await tx.category.upsert({
              where: { name: category },
              create: taxonomy(category),
              update: {},
            })
          ).id
        : null;
      const tags = await Promise.all(
        tagNames.map((name) =>
          tx.tag.upsert({
            where: { name },
            create: taxonomy(name),
            update: {},
            select: { id: true, slug: true },
          }),
        ),
      );
      const data = {
        title,
        slug,
        content,
        excerpt:
          field(form, 'excerpt', 2000) ||
          content
            .replace(/[#*_>\x60]/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 120),
        coverImage: address(field(form, 'coverImage', 2000)),
        hideCoverInDetail: payload.hideCoverInDetail === true,
        seriesName: field(form, 'seriesName', 160) || null,
        seriesOrder,
        categoryId,
        featured: payload.featured === true,
        pinned: payload.pinned === true,
        published: payload.published === true,
        publishedAt: payload.published ? (current?.publishedAt ?? new Date()) : null,
        readingTime: Math.max(1, Math.ceil(content.replace(/\s/g, '').length / 500)),
      };
      let post;
      if (id && current) {
        const updatedAt = new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1));
        const changed = await tx.post.updateMany({
          where: { id, updatedAt: current.updatedAt },
          data: { ...data, updatedAt },
        });
        if (changed.count !== 1) throw new FormError('版本冲突：服务器已更新，本机编辑仍保留。');
        post = await tx.post.update({
          where: { id },
          data: { updatedAt, tags: { set: tags.map((t) => ({ id: t.id })) } },
          select: { id: true, updatedAt: true },
        });
      } else {
        post = await tx.post.create({
          data: { ...data, tags: { connect: tags.map((t) => ({ id: t.id })) } },
          select: { id: true, updatedAt: true },
        });
      }
      return {
        id: post.id,
        version: post.updatedAt.toISOString(),
        wasPublic: current?.published,
        previousSlug: current?.slug,
        tagSlugs: [...(current?.tags || []), ...tags].map((t) => t.slug),
      };
    });
    revalidatePath('/admin');
    revalidatePath('/admin/posts');
    if (result.wasPublic || payload.published) {
      const paths = new Set([
        '/',
        '/archive',
        '/explore',
        '/rss.xml',
        '/api/public-data',
        '/posts/' + encodeURIComponent(slug),
        ...result.tagSlugs.map((t) => '/tags/' + encodeURIComponent(t)),
      ]);
      if (result.previousSlug) paths.add('/posts/' + encodeURIComponent(result.previousSlug));
      for (const path of paths) revalidatePath(path);
    }
    return {
      ok: true as const,
      id: result.id,
      version: result.version,
      message: payload.published ? '已发布到公开站。' : '草稿已保存，仅站长可见。',
    };
  } catch (error) {
    return { ok: false as const, message: knownError(error) };
  }
}

export async function togglePublished(id: string, version: string, value: boolean) {
  await requireAdmin();
  const row = await prisma.post.findUniqueOrThrow({
    where: { id },
    include: { tags: true, category: true },
  });
  return savePost(id, version, { ...editorFields(row), published: value });
}
