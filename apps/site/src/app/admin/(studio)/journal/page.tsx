import { StudioBar } from '@/components/admin/AdminShell';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { CollectionEditor } from '@/components/admin/CollectionEditor';
import { Visibility, SearchInput } from '@/components/admin/WorkControls';
import { Pagination } from '@/components/admin/Pagination';
import { adminPage, ADMIN_PAGE_SIZE } from '@/lib/admin-pagination';

export default async function JournalPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  await requireAdmin();
  const params = await searchParams,
    q = (params.q || '').slice(0, 160),
    page = adminPage(params.page);
  const where = q ? { OR: [{ title: { contains: q } }, { content: { contains: q } }] } : {};
  const [rows, total] = await Promise.all([
    prisma.journalEntry.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * ADMIN_PAGE_SIZE,
      take: ADMIN_PAGE_SIZE,
      select: {
        id: true,
        title: true,
        type: true,
        excerpt: true,
        content: true,
        published: true,
        createdAt: true,
      },
    }),
    prisma.journalEntry.count({ where }),
  ]);
  return (
    <>
      <StudioBar>
        <CollectionEditor kind="journal" title="写手记" label="写手记" />
      </StudioBar>
      <h1 className="desk-title">
        生活手记<small>{total} 条</small>
      </h1>
      <form className="studio-filters">
        <SearchInput value={q} label="搜索手记" />
        <button>搜索</button>
      </form>
      <div className="studio-timeline">
        {rows.map((row) => (
          <article key={row.id} className="studio-journal-row">
            <div>
              <small>
                {row.createdAt.toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' })} ·{' '}
                {row.type === 'essay' ? '长随笔' : '短动态'}
              </small>
              {row.title && <h2>{row.title}</h2>}
              <p>{row.excerpt || row.content.slice(0, 180)}</p>
            </div>
            <div className="studio-actions">
              <Visibility kind="journal" id={row.id} value={row.published} label="公开" />
              <CollectionEditor kind="journal" id={row.id} title="编辑手记" />
            </div>
          </article>
        ))}
        {!rows.length && <p>没有匹配的手记。可以清空搜索，或写下新的记录。</p>}
      </div>
      <Pagination page={page} total={total} params={{ q }} />
    </>
  );
}
