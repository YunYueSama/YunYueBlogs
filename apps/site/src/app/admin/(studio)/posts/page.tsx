import { StudioBar } from '@/components/admin/AdminShell';
import { Plus } from 'lucide-react';
import { requireAdmin } from '@/lib/auth';
import { ThemeSelect } from '@/components/ThemeSelect';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { FilterBar, SearchInput } from '@/components/admin/WorkControls';
import { PostList } from '@/components/admin/PostList';
import type { Prisma } from '@prisma/client';
import { adminPage, ADMIN_PAGE_SIZE } from '@/lib/admin-pagination';
import { Pagination } from '@/components/admin/Pagination';
export default async function Posts({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    state?: string;
    series?: string;
    category?: string;
    tag?: string;
    sort?: string;
    page?: string;
  }>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const { q = '', state = '', series = '', category = '', tag = '', sort = '' } = params;
  const filters = { q, state, series, category, tag, sort };
  const page = adminPage(params.page);
  const listParams = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
  if (page > 1) listParams.set('page', String(page));
  const listQuery = listParams.size ? '?' + listParams : '';
  const seriesList = await prisma.post.findMany({
    where: { seriesName: { not: null } },
    distinct: ['seriesName'],
    select: { seriesName: true },
    orderBy: { seriesName: 'asc' },
  });
  const where: Prisma.PostWhereInput = {
    ...(category ? { categoryId: category } : {}),
    ...(tag ? { tags: { some: { id: tag } } } : {}),
    ...(series ? { seriesName: series } : {}),
    ...(q ? { OR: [{ title: { contains: q } }, { slug: { contains: q } }] } : {}),
    ...(state === 'draft' ? { published: false } : state === 'public' ? { published: true } : {}),
  };
  const [rows, total, categories, tags] = await Promise.all([
    prisma.post.findMany({
      where,
      skip: (page - 1) * ADMIN_PAGE_SIZE,
      take: ADMIN_PAGE_SIZE,
      orderBy: sort === 'views' ? [{ views: 'desc' }, { id: 'asc' }] : [{ updatedAt: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        title: true,
        coverImage: true,
        views: true,
        pinned: true,
        featured: true,
        slug: true,
        published: true,
        updatedAt: true,
        seriesName: true,
      },
    }),
    prisma.post.count({ where }),
    prisma.category.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.tag.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
  ]);
  return (
    <>
      <StudioBar>
        <Link prefetch={false} className="studio-primary" href={'/admin/posts/new' + listQuery}>
          <Plus size={16} />
          写文章
        </Link>
      </StudioBar>
      <h1 className="desk-title">
        文稿管理<small>{total} 篇</small>
      </h1>
      <FilterBar
        active={Object.entries({ q, series, state, category, tag })
          .filter(([, v]) => v)
          .map(([key, label]) => {
            const params = new URLSearchParams(filters);
            params.delete(key);
            return {
              key,
              label:
                key === 'category'
                  ? categories.find((row) => row.id === label)?.name || label
                  : key === 'tag'
                    ? tags.find((row) => row.id === label)?.name || label
                    : label,
              href: '?' + params,
            };
          })}
      >
        {' '}
        <form className="studio-filters">
          <SearchInput value={q} label="搜索文稿" />
          <input type="hidden" name="state" value={state} />
          <input type="hidden" name="sort" value={sort} />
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
          <ThemeSelect
            label="文章分类"
            name="category"
            defaultValue={category}
            options={[['', '全部分类'], ...categories.map((row) => [row.id, row.name] as [string, string])]}
          />
          <ThemeSelect
            label="文章标签"
            name="tag"
            defaultValue={tag}
            options={[['', '全部标签'], ...tags.map((row) => [row.id, row.name] as [string, string])]}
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
            href={'?' + new URLSearchParams({ ...filters, state: v })}
          >
            {l}
          </Link>
        ))}
      </nav>
      <PostList
        listQuery={listQuery}
        key={JSON.stringify(filters) + ':' + page}
        rows={rows.map(({ updatedAt, ...row }) => ({ ...row, version: updatedAt.toISOString() }))}
        categories={categories.map((row) => [row.id, row.name])}
        showViews={sort === 'views'}
      />
      <Pagination page={page} total={total} params={filters} />
    </>
  );
}
