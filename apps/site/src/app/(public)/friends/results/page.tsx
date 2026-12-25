import Form from 'next/form';
import { FriendAvatar } from '@/components/content/FriendAvatar';
import { ArrowUpRight } from 'lucide-react';
import Link from '@/components/SiteLink';
import { imageVariant } from '@/lib/image-variants';
import { prisma } from '@/lib/prisma';
import { Empty, PageTitle } from '@/components/content/Common';
import { externalUrl, param, usableImage, type Query } from '@/components/content/data';
export const metadata = { title: '友链' };
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const q = param((await searchParams).q)
    .trim()
    .slice(0, 120);
  const friends = await prisma.friendLink.findMany({
    where: {
      active: true,
      ...(q ? { OR: [{ name: { contains: q } }, { description: { contains: q } }] } : {}),
    },
    orderBy: [{ order: 'asc' }, { id: 'asc' }],
  });
  return (
    <div className="content-wrap collection-page">
      <PageTitle room="salon" description="一些值得反复拜访的地方。">友链</PageTitle>
      <Form action="/friends" prefetch={false} className="collection-filters">
        <label>
          <span>站点名称或介绍</span>
          <input type="search" name="q" defaultValue={q} maxLength={120} />
        </label>
        <button className="accent-button">查找</button>
        {q && (
          <Link href="/friends" className="quiet-button">
            重置
          </Link>
        )}
      </Form>
      <div className="friend-list">
        {friends.map((row) => (
          <article key={row.id}>
            <FriendAvatar name={row.name} src={usableImage(row.avatar) ? imageVariant(row.avatar, 96) : ''} />
            <div>
              <h2>{row.name}</h2>
              <p>{row.description}</p>
            </div>
            {externalUrl(row.url) && (
              <a
                href={externalUrl(row.url)!}
                aria-label={'访问' + row.name}
                target="_blank"
                rel="noreferrer"
              >
                <ArrowUpRight />
              </a>
            )}
          </article>
        ))}
      </div>
      {!friends.length && <Empty>暂时没有匹配的公开友链。</Empty>}
    </div>
  );
}
