import { requireAdmin } from '@/lib/auth';
import { ThemeSelect } from '@/components/ThemeSelect';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
export default async function Posts({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; state?: string }>;
}) {
  await requireAdmin();
  const { q = '', state = '' } = await searchParams;
  const rows = await prisma.post.findMany({
    where: {
      ...(q ? { OR: [{ title: { contains: q } }, { slug: { contains: q } }] } : {}),
      ...(state === 'draft' ? { published: false } : state === 'public' ? { published: true } : {}),
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    select: { id: true, title: true, published: true, updatedAt: true, seriesName: true },
  });
  return (
    <>
      <header className="studio-heading">
        <div>
          <h1>文稿管理</h1>
          <p>整理文章、系列与未公开的草稿。</p>
        </div>
        <Link prefetch={false} className="studio-primary" href="/admin/posts/new">
          写文章
        </Link>
      </header>
      <form className="studio-filters">
        <input aria-label="搜索文稿" name="q" defaultValue={q} placeholder="搜索标题或地址" />
        <ThemeSelect label="公开状态" name="state" defaultValue={state}
          options={[[ '', '全部状态' ], ['draft', '草稿'], ['public', '已公开']]} />
        <button>筛选</button>
      </form>
      <div className="studio-list">
        {rows.length === 0 ? (
          <p>没有符合条件的文稿。</p>
        ) : (
          rows.map((row) => (
            <Link prefetch={false} className="studio-row" href={`/admin/posts/${row.id}`} key={row.id}>
              <span>
                <strong>{row.title}</strong>
                {row.seriesName && <small>{row.seriesName}</small>}
              </span>
              <span className="studio-status">{row.published ? '已公开' : '草稿'}</span>
              <time>{row.updatedAt.toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' })}</time>
            </Link>
          ))
        )}
      </div>
    </>
  );
}
