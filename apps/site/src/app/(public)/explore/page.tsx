import Link from '@/components/SiteLink';
import { ArrowUpRight } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { Empty, PageTitle } from '@/components/content/Common';
import { articleUrl, newest } from '@/components/content/data';
export const metadata = { title: '探索主题' };
export default async function Page() {
  const tags = await prisma.tag.findMany({
    where: { posts: { some: { published: true } } },
    include: {
      _count: { select: { posts: { where: { published: true } } } },
      posts: {
        where: { published: true },
        select: { title: true, slug: true },
        take: 3,
        orderBy: newest,
      },
    },
    orderBy: { name: 'asc' },
  });
  tags.sort((a, b) => b._count.posts - a._count.posts);
  return (
    <div className="content-wrap collection-page">
      <PageTitle description="从感兴趣的主题，找到几篇有联系的文字。">探索</PageTitle>
      <div className="topic-grid">
        {tags.map((t) => (
          <article key={t.slug}>
            <h2>
              <Link href={'/tags/' + encodeURIComponent(t.slug)}>
                {t.name}
                <ArrowUpRight size={17} />
              </Link>
            </h2>
            <span className="content-meta">{t._count.posts} 篇文章</span>
            <ul>
              {t.posts.map((p) => (
                <li key={p.slug}>
                  <Link href={articleUrl(p.slug)}>{p.title}</Link>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
      {!tags.length && <Empty>公开文章还没有设置标签。</Empty>}
    </div>
  );
}
