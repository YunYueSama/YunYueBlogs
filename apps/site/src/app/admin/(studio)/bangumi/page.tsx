import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { syncShelf } from '@/actions/bangumi';
import { StudioForm, Save } from '@/components/admin/Form';
const labels: Record<string, string> = {
  wish: '想看',
  doing: '在看',
  collect: '看过',
  on_hold: '搁置',
  dropped: '抛弃',
};
import { FilterBar, SearchInput } from '@/components/admin/WorkControls';
import { shelfThumbnail } from '@/app/(public)/bangumi/Shelf';
import { ShelfReview } from '@/components/admin/ShelfReview';
import { Pagination } from '@/components/admin/Pagination';
import { adminPage, ADMIN_PAGE_SIZE } from '@/lib/admin-pagination';
export default async function BangumiManager({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  await requireAdmin();
  const params=await searchParams;
  const { q = '', status = '' } = params;
  const page=adminPage(params.page);
  const where={...(status in labels ? { status } : {}),...(q ? { OR: [{ title: { contains: q } }, { originalTitle: { contains: q } }] } : {})};
  const [settings, items, total] = await Promise.all([
    prisma.siteSetting.findUnique({
      where: { id: 'default' },
      select: { bangumiUsername: true, bangumiLastSyncedAt: true, bangumiSyncStatus: true },
    }),
    prisma.bangumiItem.findMany({
      where,skip:(page-1)*ADMIN_PAGE_SIZE,take:ADMIN_PAGE_SIZE,
      orderBy: [{ updatedAt: 'desc' }, { subjectId: 'asc' }],
    }),
    prisma.bangumiItem.count({where}),
  ]);
  return (
    <>
      <header className="studio-heading">
        <div>
          <h1>ACG 书架</h1>
          <p>同步公开收藏，单独维护作品评分与短评。</p>
        </div>
      </header>
      <details className="studio-panel shelf-sync"><summary>同步公开书架 · {settings?.bangumiLastSyncedAt?.toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'}) || '尚未同步'}</summary>
        <p>
          快照更新于{' '}
          {settings?.bangumiLastSyncedAt?.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }) ||
            '尚无同步记录'}
        </p>
        {settings?.bangumiSyncStatus?.startsWith('error') && (
          <p role="status">正在使用上次完整快照。{settings.bangumiSyncStatus.replace(/^error:\s*/, '')}</p>
        )}
        <StudioForm action={syncShelf}>
          <label>
            Bangumi 用户名
            <input name="username" defaultValue={settings?.bangumiUsername} required />
          </label>
          <Save>拉取并更新快照</Save>
        </StudioForm>
      </details>
      <FilterBar
        active={Object.entries({ q, status })
          .filter(([, v]) => v)
          .map(([key, label]) => {
            const params = new URLSearchParams({ q, status });
            params.delete(key);
            return { key, label, href: '?' + params };
          })}
      >
        {' '}
        <form className="studio-filters">
          <SearchInput label="查找书架条目" value={q} />
          <input type="hidden" name="status" value={status} />
          <button>查找</button>
        </form>
      </FilterBar>
      {items.length === 0 && <p>没有匹配的作品。</p>}
      <nav className="studio-links">
        {Object.entries({ '': '全部', ...labels }).map(([key, label]) => (
          <a
            aria-current={status === key ? 'page' : undefined}
            key={key}
            href={'?' + new URLSearchParams({ status: key, q })}
          >
            {label}
          </a>
        ))}
      </nav>
      <div className="studio-cards">
        {items.map((item) => (
          <article key={item.id} className="studio-panel">
            <div className="shelf-summary">
              {item.coverUrl && (
                <img width="56" height="78" src={shelfThumbnail(item.coverUrl).src} alt="" loading="lazy" />
              )}
              <div>
                <h2>{item.title}</h2>
                <small>
                  {item.originalTitle} · {labels[item.status]}
                </small>
                <p>
                  {item.watchedEpisodes} / {item.totalEpisodes || '？'} 话{' '}
                  {item.manualReview && ' · 已保留本地评价'}
                </p>
              </div>
            </div>
            <progress max={item.totalEpisodes || 1} value={item.watchedEpisodes} />
            <ShelfReview
              id={item.id}
              status={item.status}
              score={item.score}
              comment={item.comment}
              options={Object.entries(labels)}
            />
          </article>
        ))}
      </div>
      <Pagination page={page} total={total} params={{q,status}}/>
    </>
  );
}
