import { StudioBar } from '@/components/admin/AdminShell';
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
import { StudioImage } from '@/components/admin/StudioImage';
import { shelfThumbnail } from '@/app/(public)/bangumi/Shelf';
import { ShelfReview } from '@/components/admin/ShelfReview';
import { Pagination } from '@/components/admin/Pagination';
import { adminPage, ADMIN_PAGE_SIZE } from '@/lib/admin-pagination';
export default async function BangumiManager({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; cover?: string; page?: string }>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const { q = '', status = '' } = params;
  const cover = params.cover === 'missing' ? 'missing' : '';
  const page = adminPage(params.page);
  const where = {
    ...(cover ? { coverUrl: '' } : {}),
    ...(Object.hasOwn(labels, status) ? { status } : {}),
    ...(q ? { OR: [{ title: { contains: q } }, { originalTitle: { contains: q } }] } : {}),
  };
  const [settings, items, total] = await Promise.all([
    prisma.siteSetting.findUnique({
      where: { id: 'default' },
      select: { bangumiUsername: true, bangumiLastSyncedAt: true, bangumiSyncStatus: true },
    }),
    prisma.bangumiItem.findMany({
      where,
      skip: (page - 1) * ADMIN_PAGE_SIZE,
      take: ADMIN_PAGE_SIZE,
      orderBy: [{ updatedAt: 'desc' }, { subjectId: 'asc' }],
    }),
    prisma.bangumiItem.count({ where }),
  ]);
  return (
    <>
      <StudioBar>
        <a className="desk-link" href="/bangumi" target="_blank" rel="noreferrer">
          查看书架 ↗
        </a>
      </StudioBar>
      <h1 className="desk-title">
        ACG 书架<small>{total} 部</small>
      </h1>
      <details className="studio-panel shelf-sync">
        <summary>
          {settings?.bangumiSyncStatus?.startsWith('error') ? '同步未完成，点击重试' : '同步公开书架'} ·{' '}
          {settings?.bangumiLastSyncedAt?.toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' }) ||
            '尚未同步'}
        </summary>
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
        active={Object.entries({ q, status, cover })
          .filter(([, v]) => v)
          .map(([key, label]) => {
            const params = new URLSearchParams({ q, status, cover });
            params.delete(key);
            return { key, label: key === 'cover' ? '无封面' : labels[label] || label, href: '?' + params };
          })}
      >
        {' '}
        <form className="studio-filters">
          <SearchInput label="查找书架条目" value={q} />
          <input type="hidden" name="status" value={status} />
          <input type="hidden" name="cover" value={cover} />
          <button>查找</button>
        </form>
      </FilterBar>
      {items.length === 0 && <p>没有匹配的作品。</p>}
      <nav className="studio-segments">
        {Object.entries({ '': '全部', ...labels }).map(([key, label]) => (
          <a
            aria-current={status === key ? 'page' : undefined}
            key={key}
            href={'?' + new URLSearchParams({ status: key, q, cover })}
          >
            {label}
          </a>
        ))}
        <a
          className="missing-cover"
          aria-current={cover ? 'page' : undefined}
          href={'?' + new URLSearchParams({ q, status, cover: cover ? '' : 'missing' })}
        >
          {cover ? '取消缺图筛选' : '无封面'}
        </a>
      </nav>
      <div className="studio-cards shelf-catalog">
        {items.map((item) => (
          <article key={item.id} className="studio-panel">
            <div className="shelf-summary">
              <span className="desk-book">
                <BookCover value={item.coverUrl} />
              </span>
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
            {item.totalEpisodes > 0 && (
              <progress aria-label="观看进度" max={item.totalEpisodes} value={item.watchedEpisodes} />
            )}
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
      <Pagination page={page} total={total} params={{ q, status, cover }} />
    </>
  );
}

function BookCover({ value }: { value: string }) {
  const { src, position } = shelfThumbnail(value);
  return (
    <StudioImage
      url={src}
      position={position}
      alt=""
      fallback={<small>{value ? '封面不可用' : '无封面'}</small>}
    />
  );
}
