import Link from '@/components/SiteLink';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { PageTitle, PostRow } from '@/components/content/Common';
import { postCardFields, newest, segmentCandidates } from '@/components/content/data';
export default async function Page({ params }: { params: Promise<{ tag: string }> }) {
  const name = (await params).tag;
  const tag = await prisma.tag.findFirst({
    where: {
      OR: [{ slug: { in: segmentCandidates(name) } }, { name: { in: segmentCandidates(name) } }],
      posts: { some: { published: true } },
    },
    include: { posts: { where: { published: true }, select: postCardFields, orderBy: newest } },
  });
  if (!tag) notFound();
  return (
    <div className="content-wrap collection-page narrow-page">
      <PageTitle description={tag.posts.length + ' 篇相关记录'}>{tag.name}</PageTitle>
      <Link className="content-back" href="/explore">
        ← 探索其他主题
      </Link>
      {tag.posts.map((p) => (
        <PostRow key={p.id} post={p} />
      ))}
    </div>
  );
}

export async function generateStaticParams() {
  return [];
}
