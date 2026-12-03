import type { Prisma } from '@prisma/client';

export const postCardFields = {
  id: true,
  slug: true,
  title: true,
  excerpt: true,
  coverImage: true,
  hideCoverInDetail: true,
  seriesName: true,
  seriesOrder: true,
  publishedAt: true,
  createdAt: true,
  readingTime: true,
  views: true,
  tags: { select: { name: true, slug: true }, orderBy: { name: 'asc' } },
} satisfies Prisma.PostSelect;
export type PostCard = Prisma.PostGetPayload<{ select: typeof postCardFields }>;
export const newest = [
  { publishedAt: 'desc' },
  { createdAt: 'desc' },
  { id: 'desc' },
] satisfies Prisma.PostOrderByWithRelationInput[];
export const dateText = (date: Date) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
export const dateOfPost = (post: Pick<PostCard, 'publishedAt' | 'createdAt'>) =>
  post.publishedAt || post.createdAt;
export const articleUrl = (slug: string) => '/posts/' + encodeURIComponent(slug);
export const essayUrl = (slug: string) => '/chatter/' + encodeURIComponent(slug);
export function jsonList<T>(value: string | null | undefined): T[] {
  if (!value) return [];
  try {
    const rows: unknown = JSON.parse(value);
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}
export function usableImage(src?: string | null) {
  return src && (/^https?:\/\//i.test(src) || /^\/(?!\/)/.test(src)) ? src : '';
}
export function externalUrl(value?: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
export function realCover(post: Pick<PostCard, 'coverImage' | 'hideCoverInDetail'>) {
  if (post.hideCoverInDetail || !post.coverImage) return '';
  let normalized = post.coverImage;
  try {
    normalized = decodeURIComponent(normalized);
  } catch {
    /* Preserve malformed literal filenames for the check below. */
  }
  if (
    /封面logo|系列标签|article[-_]default|default[-_]?cover|(?:^|[\/_-])placeholder(?:[._/-]|$)/i.test(
      normalized,
    )
  )
    return '';
  return usableImage(post.coverImage);
}
export type Query = Record<string, string | string[] | undefined>;
export function param(value: Query[string]) {
  return Array.isArray(value) ? value[0] || '' : value || '';
}

export function segmentCandidates(segment: string) {
  // Next can hand ISR an encoded segment on a first production request. The live router can hand it decoded.
  // Keep the original for slugs containing an intentional literal percent sign.
  try {
    return [...new Set([decodeURIComponent(segment), segment])];
  } catch {
    return [segment];
  }
}
