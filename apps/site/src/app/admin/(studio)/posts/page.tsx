import { requireAdmin } from '@/lib/auth';
import { ThemeSelect } from '@/components/ThemeSelect';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { FilterBar, SearchInput, PublishSwitch } from '@/components/admin/WorkControls';
export default async function Posts({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; state?: string; series?: string; sort?: string }>;
}) {
  await requireAdmin();
  const { q = '', state = '', series = '', sort = '' } = await searchParams;
  const seriesList = await prisma.post.findMany({
    where: { seriesName: { not: null } },
    distinct: ['seriesName'],
    select: { seriesName: true },
    orderBy: { seriesName: 'asc' },
  });
  const rows = await prisma.post.findMany({
    where: {
      ...(series ? { seriesName: series } : {}),
      ...(q ? { OR: [{ title: { contains: q } }, { slug: { contains: q } }] } : {}),
      ...(state === 'draft' ? { published: false } : state === 'public' ? { published: true } : {}),
    },
    orderBy: sort === 'views' ? [{ views: 'desc' }, { id: 'asc' }] : [{ updatedAt: 'desc' }, { id: 'asc' }],
    select: {
      id: true,
      title: true,
      views: true,
      pinned: true,
      featured: true,
      slug: true,
      published: true,
      updatedAt: true,
      seriesName: true,
    },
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
      <FilterBar
        active={Object.entries({ q, series, state })
          .filter(([, v]) => v)
          .map(([key, label]) => {
            const params = new URLSearchParams({ q, series, state });
            params.delete(key);
            return { key, label, href: '?' + params };
          })}
      >
        {' '}
        <form className="studio-filters">
          <SearchInput value={q} label="搜索文稿" />
          <input type="hidden" name="state" value={state} />
          <ThemeSelect
            label="文章系列"
            name="series"
            defaultValue={series}
            options={[
              ['', '全部系列'],
              ...seriesList.flatMap((s) =>
                s.seriesName ? [[s.seriesName, s.seriesName] as [string, string]] : [],
              ),
            ]}
          />
          <button>筛选</button>
        </form>
      </FilterBar>
      <nav className="studio-segments">
        {[
          ['', '全部'],
          ['public', '已公开'],
          ['draft', '草稿'],
        ].map(([v, l]) => (
          <Link
            aria-current={v === state ? 'page' : undefined}
            key={v}
            href={'?' + new URLSearchParams({ q, series, state: v, sort })}
          >
            {l}
          </Link>
        ))}
      </nav>
      <div className="studio-list">
        {rows.length === 0 ? (
          <p>没有符合条件的文稿。</p>
        ) : (
          rows.map((row) => (
            <div className="studio-row" key={row.id}>
              <Link prefetch={false} href={'/admin/posts/' + row.id}>
                <span>
                  <strong>
                    {row.pinned ? '⌖ ' : row.featured ? '☆ ' : ''}
                    {row.title}
                  </strong>
                  {row.seriesName && <small>{row.seriesName}</small>}
                </span>
              </Link>
              <PublishSwitch id={row.id} version={row.updatedAt.toISOString()} value={row.published} />
              {row.published && <Link href={'/posts/' + encodeURIComponent(row.slug)}>预览 ↗</Link>}
              {sort === 'views' && <small>{row.views} 次浏览</small>}
              <time>{row.updatedAt.toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' })}</time>
            </div>
          ))
        )}
      </div>
    </>
  );
}
