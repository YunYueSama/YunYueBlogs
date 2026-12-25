import Form from 'next/form';
import Link from '@/components/SiteLink';
import { imageVariant } from '@/lib/image-variants';
import { prisma } from '@/lib/prisma';
import { Empty, PageTitle } from '@/components/content/Common';
import { ShelfImage } from '@/components/content/DeferredAlbumImage';
import { dateText, param, usableImage, type Query } from '@/components/content/data';
import shelfCovers from '@/lib/shelf-covers.json';
const localCovers: Record<string, { src: string; position: string }> = shelfCovers;
const statuses: Record<string, string> = {
  wish: '想看',
  doing: '在看',
  collect: '看过',
  on_hold: '搁置',
  dropped: '抛弃',
};
const pageSize = 24;

export function shelfThumbnail(value: string): { src: string; position?: string } {
  const source = usableImage(value);
  // Match the full upstream path so a replaced cover naturally uses its new image.
  const original =
    /^https:\/\/lain\.bgm\.tv\/(?:r\/\d+\/)?(pic\/cover\/[lmsg]\/[a-f0-9]{2}\/[a-f0-9]{2}\/[\w-]+\.(?:jpe?g|png|webp))$/i.exec(
      source,
    );
  if (original && localCovers[original[1]]) return localCovers[original[1]];
  return { src: original ? 'https://lain.bgm.tv/r/400/' + original[1] : imageVariant(source, 480) };
}
export async function Shelf({ filters }: { filters: Query }) {
  const rawStatus = param(filters.status),
    q = param(filters.q).trim().slice(0, 120);
  const status = Object.hasOwn(statuses, rawStatus) ? rawStatus : '';
  const where = {
    ...(status ? { status } : {}),
    ...(q ? { OR: [{ title: { contains: q } }, { originalTitle: { contains: q } }] } : {}),
  };
  const [count, settings, groups] = await Promise.all([
    prisma.bangumiItem.count({ where }),
    prisma.siteSetting.findUnique({
      where: { id: 'default' },
      select: { bangumiLastSyncedAt: true, bangumiSyncStatus: true },
    }),
    prisma.bangumiItem.groupBy({ by: ['status'] }),
  ]);
  const pageCount = Math.max(1, Math.ceil(count / pageSize)),
    rawPage = Number(param(filters.page)) || 1;
  const page = Math.min(pageCount, Math.max(1, Number.isSafeInteger(rawPage) ? rawPage : 1));
  const items = await prisma.bangumiItem.findMany({
    where,
    orderBy: [{ updatedAt: 'desc' }, { subjectId: 'desc' }],
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  const covers = items.map((item) => shelfThumbnail(item.coverUrl));
  const makeUrl = (s: string, p: number) => {
    const args = new URLSearchParams();
    if (q) args.set('q', q);
    if (s) args.set('status', s);
    if (p > 1) args.set('page', String(p));
    return '/bangumi' + (args.size ? '?' + args : '');
  };
  const sync = settings?.bangumiSyncStatus || '';
  const syncLabel = /error|fail|失败|异常/i.test(sync)
    ? '同步未完成，显示本地缓存快照'
    : /success|synced|成功|完成/i.test(sync)
      ? '已同步'
      : '本地缓存快照';
  const syncTime = settings?.bangumiLastSyncedAt;
  return (
    <div className="content-wrap collection-page">
      {covers[3]?.position && covers[3].src !== covers[0].src && (
        <link
          rel="preload"
          as="image"
          fetchPriority="high"
          href={covers[3].src}
          media="(min-width:768px)"
        />
      )}
      <PageTitle description="看过的故事、正在追的番，以及下一部期待。">ACG 书架</PageTitle>
      <p className="shelf-status">
        <span>{syncLabel}</span>
        {syncTime && <time dateTime={syncTime.toISOString()}>更新于 {dateText(syncTime)}</time>}
      </p>
      <nav className="chip-nav" aria-label="观看状态">
        {[
          ['', '全部'],
          ['doing', '在看'],
          ['collect', '看过'],
          ['wish', '想看'],
          ...Object.entries(statuses).filter(
            ([s]) => ['on_hold', 'dropped'].includes(s) && groups.some((g) => g.status === s),
          ),
        ].map(([s, l]) => (
          <Link href={makeUrl(s, 1)} key={s} aria-current={status === s ? 'page' : undefined}>
            {l}
          </Link>
        ))}
      </nav>
      <Form action="/bangumi" prefetch={false} className="collection-filters">
        <label>
          <span>作品名称</span>
          <input type="search" name="q" defaultValue={q} placeholder="搜索中文名或原名" maxLength={120} />
        </label>
        {status && <input type="hidden" name="status" value={status} />}
        <button className="accent-button">搜索</button>
        {q && (
          <Link href="/bangumi" className="quiet-button">
            重置
          </Link>
        )}
      </Form>
      <p className="results-count">{count} 部作品</p>
      {items.length ? (
        <div className="shelf-grid">
          {items.map((item, index) => (
            <article key={item.id}>
              <a href={'https://bgm.tv/subject/' + item.subjectId} target="_blank" rel="noreferrer">
                <ShelfImage {...covers[index]} index={index} />
                <h2>{item.title}</h2>
              </a>
              {item.originalTitle && item.originalTitle !== item.title && <p>{item.originalTitle}</p>}
              <div className="content-meta">
                <span>{statuses[item.status] || item.status}</span>
                {item.score > 0 && <span>评分 {item.score}</span>}
                {item.totalEpisodes > 0 && (
                  <span>
                    {item.watchedEpisodes}/{item.totalEpisodes} 集
                  </span>
                )}
              </div>
              {item.comment && <p>{item.comment}</p>}
            </article>
          ))}
        </div>
      ) : (
        <Empty>没有找到匹配的作品。</Empty>
      )}
      {pageCount > 1 && (
        <nav className="pagination" aria-label="书架分页">
          {page > 1 && <Link href={makeUrl(status, page - 1)}>上一页</Link>}
          {Array.from({ length: pageCount }, (_, i) => i + 1)
            .filter((p) => p === 1 || p === pageCount || Math.abs(page - p) < 2)
            .map((p) => (
              <Link
                key={p}
                aria-label={'第 ' + p + ' 页'}
                aria-current={page === p ? 'page' : undefined}
                href={makeUrl(status, p)}
              >
                {p}
              </Link>
            ))}
          {page < pageCount && <Link href={makeUrl(status, page + 1)}>下一页</Link>}
        </nav>
      )}
    </div>
  );
}
