import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { OfflineList } from '@/components/admin/OfflineList';
import { VerifyPublication } from '@/components/admin/VerifyPublication';
export default async function Dashboard() {
  await requireAdmin();
  const [groups, tracks, albums, posts, site] = await Promise.all([
    prisma.post.groupBy({ by: ['published'], _count: { _all: true } }),
    prisma.track.count({ where: { active: true } }), prisma.album.count(),
    prisma.post.findMany({ orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], take: 8,
      select: { id: true, title: true, slug: true, published: true, updatedAt: true } }),
    prisma.siteSetting.findUnique({where:{id:'default'},select:{bangumiSyncStatus:true}}),
  ]);
  const latest = posts.find(post => !post.published) || posts[0];
  const metrics = [
    ['公开文章', groups.find(group => group.published)?._count._all || 0, '/admin/posts?state=public'],
    ['草稿', groups.find(group => !group.published)?._count._all || 0, '/admin/posts?state=draft'],
    ['上架曲目', tracks, '/admin/music'], ['相册', albums, '/admin/photowall'],
  ] as const;
  return <>
    <header className="studio-heading"><h1>工作台</h1><Link href="/" prefetch={false}>查看博客 ↗</Link></header>
    <section className="studio-start" aria-label="继续创作">
      <div><h2>{latest ? '继续写下去' : '写下第一篇记录'}</h2>
        <p>{latest?.title || '文章、日常和收藏，都从这里开始。'}</p>
        <Link prefetch={false} className="studio-primary" href={latest ? '/admin/posts/'+latest.id : '/admin/posts/new'}>{latest ? '继续编辑' : '开始写作'}</Link>
      </div>
      <nav className="studio-quick-links" aria-label="快速创建"><Link href="/admin/posts/new">写文章</Link><Link href="/admin/journal">记手记</Link><Link href="/admin/media">上传图片</Link></nav>
    </section>
    <div className="studio-metrics">{metrics.map(([label,count,href])=><Link key={label} href={href} prefetch={false}><strong>{count}</strong><small>{label}</small></Link>)}</div>
    <OfflineList/>
    {site?.bangumiSyncStatus.startsWith('error') && <p className="studio-banner" role="status">书架最近同步未完成，公开页面仍使用上次完整快照。<Link href="/admin/bangumi">前往重试 →</Link></p>}
    <section aria-labelledby="recent-work"><h2 id="recent-work">最近编辑</h2>
      {posts.length ? <div className="studio-list">{posts.map(post=><Link key={post.id} className="studio-row" href={'/admin/posts/'+post.id} prefetch={false}>
        <span><strong>{post.title}</strong><small>文章 · {post.published ? '公开' : '草稿'}</small></span><time>{post.updatedAt.toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'})}</time>
      </Link>)}</div> : <p>还没有文稿，开始写作后可以在这里继续。</p>}
    </section>
    <details className="studio-record" style={{marginTop:24}}><summary>核验公开状态</summary><div><VerifyPublication/></div></details>
  </>;
}
