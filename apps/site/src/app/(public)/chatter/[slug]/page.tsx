import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { Article } from '@/components/content/Article';
import { essayUrl, jsonList } from '@/components/content/data';
import { segmentCandidates } from '@/components/content/data';
import { cache } from 'react';
const lookup = cache((slug: string) =>
  prisma.journalEntry.findFirst({
    where: { slug: { in: segmentCandidates(slug) }, type: 'essay', published: true },
  }),
);
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props) {
  const entry = await lookup((await params).slug);
  return entry ? { title: entry.title || '长随笔', description: entry.excerpt } : {};
}
export default async function Page({ params }: Props) {
  const row = await lookup((await params).slug);
  if (!row) notFound();
  return (
    <Article
      kind="essay"
      title={row.title || '长随笔'}
      excerpt={row.excerpt}
      source={row.content}
      date={row.createdAt}
      updated={row.updatedAt}
      minutes={Math.max(1, Math.ceil(row.content.length / 500))}
      url={essayUrl(row.slug)}
      cover={jsonList<string>(row.images)[0]}
    />
  );
}

export async function generateStaticParams() {
  return [];
}
