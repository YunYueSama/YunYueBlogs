import Form from 'next/form';
import Link from '@/components/SiteLink';
import { ThemeSelect } from '@/components/ThemeSelect';
import type { Prisma } from '@prisma/client';
import { Search } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { Empty, PageTitle, PostList } from '@/components/content/Common';
import {
  dateOfPost,
  dateText,
  param,
  newest,
  postCardFields,
  type Query,
} from '@/components/content/data';
export const metadata = { title: '文章归档' };
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const filters = await searchParams;
  const q = param(filters.q).trim().slice(0, 120),
    tag = param(filters.tag),
    sort = param(filters.sort),
    month = param(filters.month);
  const pageSize = 12;
  const contains = { contains: q };
  const where: Prisma.PostWhereInput = {
    published: true,
    ...(tag ? { tags: { some: { OR: [{ name: tag }, { slug: tag }] } } } : {}),
    ...(q
      ? {
          OR: [
            { title: contains },
            { excerpt: contains },
            { seriesName: contains },
            { tags: { some: { name: contains } } },
          ],
        }
      : {}),
  };
  const [publicCount, tags, dates] = await Promise.all([
    q || tag ? prisma.post.count({ where: { published: true } }) : null,
    prisma.tag.findMany({
      where: { posts: { some: { published: true } } },
      orderBy: { name: 'asc' },
      select: { slug: true, name: true },
    }),
    prisma.post.findMany({ where, select: { publishedAt: true, createdAt: true }, orderBy: newest }),
  ]);
  const total = publicCount ?? dates.length;
  const months = [...new Set(dates.map((p) => dateText(dateOfPost(p)).slice(0, 7)))];
  const allowedMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : '';
  if (allowedMonth && !months.includes(allowedMonth)) months.unshift(allowedMonth);
  const hits = dates.filter(
    (p) => !allowedMonth || dateText(dateOfPost(p)).startsWith(allowedMonth),
  ).length;
  const pageCount = Math.max(1, Math.ceil(hits / pageSize)),
    requestedPage = Number(param(filters.page)),
    page = Math.min(pageCount, Math.max(1, Number.isSafeInteger(requestedPage) ? requestedPage : 1));
  let selectedWhere = where;
  if (allowedMonth) {
    const [year, monthNo] = allowedMonth.split('-').map(Number);
    const bounds = {
      gte: new Date(Date.UTC(year, monthNo - 1, 1, -8)),
      lt: new Date(Date.UTC(year, monthNo, 1, -8)),
    };
    selectedWhere = {
      AND: [where, { OR: [{ publishedAt: bounds }, { publishedAt: null, createdAt: bounds }] }],
    };
  }
  const orderBy: Prisma.PostOrderByWithRelationInput[] =
    sort === 'hot'
      ? [{ views: 'desc' }, ...newest]
      : sort === 'oldest'
        ? [{ publishedAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }]
        : sort === 'title'
          ? [{ title: 'asc' }, { id: 'asc' }]
          : newest;
  const selected = await prisma.post.findMany({
    where: selectedWhere,
    orderBy,
    skip: (page - 1) * pageSize,
    take: pageSize,
    select: postCardFields,
  });
  const url = (value?: string, next = 1) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (tag) params.set('tag', tag);
    if (sort) params.set('sort', sort);
    if (value) params.set('month', value);
    if (next > 1) params.set('page', String(next));
    return '/archive' + (params.size ? '?' + params : '');
  };
  return (
    <div className="content-wrap collection-page">
      <PageTitle room="library" description={total + ' 篇公开文章，按时间与主题翻阅。'}>文章归档</PageTitle>
      <Form action="/archive" prefetch={false} className="collection-filters" role="search">
        <label>
          {allowedMonth && <input type="hidden" name="month" value={allowedMonth} />}
          <span>关键词</span>
          <span className="search-field">
            <Search size={16} />
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="标题、摘要或标签"
              maxLength={120}
            />
          </span>
        </label>
        <label>
          <span>主题</span>
          <ThemeSelect label="主题" name="tag" defaultValue={tag}
            options={[['', '所有主题'], ...tags.map((t) => [t.slug, t.name] as const)]} />
        </label>
        <label>
          <span>排序</span>
          <ThemeSelect label="排序" name="sort" defaultValue={sort}
            options={[[ '', '最新' ], ['hot', '最热'], ['oldest', '最早'], ['title', '按名称']]} />
        </label>
        <button className="accent-button">筛选</button>
        <Link className="quiet-button" href="/archive">
          重置
        </Link>
      </Form>
      <div className="archive-layout">
        <nav className="month-rail" aria-label="按年月筛选">
          <Link href={url()} aria-current={!month ? 'page' : undefined}>
            全部月份
          </Link>
          {months.map((m) => (
            <Link key={m} href={url(m)} aria-current={month === m ? 'page' : undefined}>
              <i />
              {m.slice(0, 4)} 年 {Number(m.slice(5))} 月
            </Link>
          ))}
        </nav>
        <section>
          <p className="results-count">
            {hits} 篇{allowedMonth ? ' · ' + month : ''}
          </p>
          {selected.length ? (
            <PostList posts={selected} chronological={sort !== 'hot' && sort !== 'title'} />
          ) : (
            <Empty>没有符合条件的文章。可以重置筛选后重新查找。</Empty>
          )}
          {pageCount > 1 && (
            <nav className="pagination" aria-label="文章分页">
              {page > 1 && <Link href={url(allowedMonth, page - 1)}>上一页</Link>}
              <span>
                第 {page} / {pageCount} 页
              </span>
              {page < pageCount && <Link href={url(allowedMonth, page + 1)}>下一页</Link>}
            </nav>
          )}
        </section>
      </div>
    </div>
  );
}
