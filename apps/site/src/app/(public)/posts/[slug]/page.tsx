import { notFound, permanentRedirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { Article } from '@/components/content/Article';
import { realCover, articleUrl, segmentCandidates } from '@/components/content/data';
import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { seriesTag } from '@/lib/series-cache';

function nextInSeries(seriesName: string, seriesOrder: number) {
  const tag = seriesTag(seriesName);
  return unstable_cache(
    () => prisma.post.findFirst({
      where: { published: true, seriesName, seriesOrder: { gt: seriesOrder } },
      select: { slug: true, title: true },
      orderBy: [{ seriesOrder: 'asc' }, { id: 'asc' }],
    }),
    ['series-next', tag, String(seriesOrder)],
    { tags: [tag], revalidate: 1800 },
  )();
}

const lookup = cache((slug: string) =>
  prisma.post.findFirst({
    where: { slug: { in: segmentCandidates(slug) }, published: true },
    include: { tags: { orderBy: { name: 'asc' } } },
  }),
);
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props) {
  const post = await lookup((await params).slug);
  return post ? { title: post.title, description: post.excerpt } : {};
}
export default async function Page({ params }: Props) {
  const slug = (await params).slug;
  const post = await lookup(slug);
  if (!post) {
    const alias = await prisma.postRedirect.findFirst({
      where: { slug: { in: segmentCandidates(slug) }, post: { published: true } },
      select: { post: { select: { slug: true } } },
    });
    if (alias) permanentRedirect(articleUrl(alias.post.slug));
    notFound();
  }
  const next = post.seriesName && post.seriesOrder != null
    ? await nextInSeries(post.seriesName, post.seriesOrder)
    : null;
  return (
    <Article
      next={next}
      kind="post"
      title={post.title}
      excerpt={post.excerpt}
      source={post.content}
      date={post.publishedAt || post.createdAt}
      updated={post.updatedAt}
      minutes={post.readingTime}
      url={articleUrl(post.slug)}
      slug={post.slug}
      cover={realCover(post)}
      series={post.seriesName}
      tags={post.tags}
    />
  );
}

export async function generateStaticParams() {
  return [];
}
