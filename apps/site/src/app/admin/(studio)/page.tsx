import { ArrowRight, NotebookPen, ImageUp, Plus } from 'lucide-react';
import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { OfflineList } from '@/components/admin/OfflineList';
import { VerifyPublication } from '@/components/admin/VerifyPublication';
export default async function Dashboard() {
  await requireAdmin();
  const [groups, tracks, albums, posts, latest, site] = await Promise.all([
    prisma.post.groupBy({ by: ['published'], _count: { _all: true } }),
    prisma.track.count({ where: { active: true } }),
    prisma.album.count(),
    prisma.post.findMany({
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      take: 8,
      select: { id: true, title: true, slug: true, published: true, updatedAt: true },
    }),
    // The newest draft may predate every public article in the activity list.
    prisma.post.findFirst({
      where: { published: false },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      select: { id: true, title: true, excerpt: true, updatedAt: true, seriesName: true },
    }),
    prisma.siteSetting.findUnique({ where: { id: 'default' }, select: { bangumiSyncStatus: true } }),
  ]);
  const metrics = [
    ['公开文章', groups.find((group) => group.published)?._count._all || 0, '/admin/posts?state=public'],
    ['草稿', groups.find((group) => !group.published)?._count._all || 0, '/admin/posts?state=draft'],
    ['上架曲目', tracks, '/admin/music'],
    ['相册', albums, '/admin/photowall'],
  ] as const;
  return (
    <div className="studio-dashboard">
      <header className="studio-heading">
        <h1>工作台</h1>
        <nav className="studio-quick-links">
          <Link href="/admin/journal">
            <NotebookPen size={16} />
            记手记
          </Link>
          <Link href="/admin/media">
            <ImageUp size={16} />
            上传图片
          </Link>
          <Link className="studio-primary" href="/admin/posts/new">
            <Plus size={16} />
            写文章
          </Link>
        </nav>
      </header>
      <section className="studio-start" aria-label="继续创作">
        <div>
          <small>
            {latest
              ? '最近的草稿' + (latest.seriesName ? '　/　' + latest.seriesName : '')
              : '没有待续写的草稿'}
          </small>
          <h2>{latest?.title || '写一篇新文章'}</h2>
          {latest?.excerpt && <p>{latest.excerpt}</p>}
          {latest && (
            <time>
              上次编辑　{latest.updatedAt.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}
            </time>
          )}
        </div>
        <Link
          prefetch={false}
          className="studio-primary"
          href={latest ? '/admin/posts/' + latest.id : '/admin/posts/new'}
        >
          {latest ? '继续编辑' : '开始写作'}
          <ArrowRight size={17} />
        </Link>
      </section>
      <div className="studio-metrics">
        {metrics.map(([label, count, href]) => (
          <Link key={href} href={href} prefetch={false}>
            <small>{label}</small>
            <strong>{count}</strong>
          </Link>
        ))}
      </div>
      <div className="studio-activity">
        <section aria-labelledby="recent-work">
          <h2 id="recent-work">最近编辑</h2>
          {posts.length ? (
            <div className="studio-list">
              {posts.map((post) => (
                <Link
                  key={post.id}
                  className="studio-row"
                  href={'/admin/posts/' + post.id}
                  prefetch={false}
                >
                  <strong>{post.title}</strong>
                  <small>{post.published ? '已公开' : '草稿'}</small>
                  <time>
                    {post.updatedAt.toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' })}
                  </time>
                </Link>
              ))}
            </div>
          ) : (
            <p>还没有文稿。</p>
          )}
        </section>
        <aside>
          <OfflineList />
          {site?.bangumiSyncStatus.startsWith('error') && (
            <p className="studio-banner" role="status">
              书架同步未完成，仍展示上次完整快照。<Link href="/admin/bangumi">前往重试 →</Link>
            </p>
          )}
          <details className="studio-record">
            <summary>核验公开状态</summary>
            <VerifyPublication />
          </details>
          <Link href="/" prefetch={false}>
            查看博客 ↗
          </Link>
        </aside>
      </div>
    </div>
  );
}
