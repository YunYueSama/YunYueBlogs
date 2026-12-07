import { requireAdmin } from '@/lib/auth';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { VerifyPublication } from '@/components/admin/VerifyPublication';
export default async function Dashboard() {
  await requireAdmin();
  const [postGroups, tracks, albums, site, drafts, recent] = await Promise.all([
    prisma.post.groupBy({ by: ['published'], _count: { _all: true }, _sum: { views: true } }),
    prisma.track.count({ where: { active: true } }),
    prisma.album.count(),
    prisma.siteSetting.findUnique({ where: { id: 'default' }, select: { bangumiLastSyncedAt: true, bangumiSyncStatus: true } }),
    prisma.post.findMany({
      where: { published: false },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      take: 6,
      select: { id: true, title: true, updatedAt: true },
    }),
    prisma.post.findFirst({
      where: { published: true },
      orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }],
      select: { title: true, slug: true, publishedAt: true },
    }),
  ]);
  const posts = postGroups.reduce((sum, group) => sum + group._count._all, 0);
  const publicCount = postGroups.find(group => group.published)?._count._all ?? 0;
  const views = postGroups.reduce((sum, group) => sum + (group._sum.views ?? 0), 0);
  const metrics = [
    ['文稿', posts, '/admin/posts'],
    ['公开文章', publicCount, '/admin/posts?state=public'],
    ['文章浏览量', views, null],
    ['已上架曲目', tracks, '/admin/music'],
    ['相册', albums, '/admin/photowall'],
  ] as const;
  return (
    <>
      <header className="studio-heading">
        <div>
          <p className="studio-byline">云月创作间</p>
          <h1>概览工作台</h1>
        </div>
        <Link prefetch={false} className="studio-primary" href="/admin/posts/new">
          写文章
        </Link>
      </header>
      <div className="studio-metrics">
        {metrics.map(([label, n, href]) =>
          href ? (
            <Link prefetch={false} key={label} href={href}>
              <small>{label}</small>
              <strong>{n}</strong>
            </Link>
          ) : (
            <div key={label}>
              <small>{label}</small>
              <strong>{n}</strong>
            </div>
          ),
        )}
      </div>
      <div className="studio-dash-grid">
        <section className="studio-panel">
          <h2>最近草稿</h2>
          {drafts.length === 0 ? (
            <p>还没有草稿。新文章会从这里继续。</p>
          ) : (
            drafts.map((draft) => (
              <Link
                prefetch={false}
                key={draft.id}
                className="studio-row"
                href={'/admin/posts/' + draft.id}
              >
                <span>{draft.title}</span>
                <time>{draft.updatedAt.toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' })}</time>
              </Link>
            ))
          )}
        </section>
        <section className="studio-panel">
          <h2>公开状态</h2>
          <p>当前公开 {publicCount} 篇文章。保存为公开后即可访问。</p>
          {recent && (
            <p>
              最近发布{' '}
              <Link prefetch={false} href={'/posts/' + encodeURIComponent(recent.slug)}>
                {recent.title}
              </Link>
            </p>
          )}
          <VerifyPublication />
        </section>
      </div>
      <section className="studio-panel">
        <h2>ACG 书架快照</h2>
        <p>
          {site?.bangumiLastSyncedAt
            ? '上次同步于 ' +
              site.bangumiLastSyncedAt.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })
            : '尚未记录同步时间。'}{' '}
          {site?.bangumiSyncStatus.startsWith('error') ? '当前使用上次完整快照。' : ''}
        </p>
        <Link prefetch={false} href="/admin/bangumi">
          管理书架 →
        </Link>
      </section>
    </>
  );
}
