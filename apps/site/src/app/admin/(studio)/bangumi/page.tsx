import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { syncShelf, reviewShelf } from '@/actions/bangumi';
import { StudioForm, Save } from '@/components/admin/Form';
import { RecordDetails } from '@/components/admin/ItemForm';
const labels: Record<string, string> = {
  wish: '想看',
  doing: '在看',
  collect: '看过',
  on_hold: '搁置',
  dropped: '抛弃',
};
export default async function BangumiManager({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  await requireAdmin();
  const { q = '' } = await searchParams;
  const [settings, items] = await Promise.all([
    prisma.siteSetting.findUnique({ where: { id: 'default' }, select: { bangumiUsername: true, bangumiLastSyncedAt: true, bangumiSyncStatus: true } }),
    prisma.bangumiItem.findMany({
      where: q ? { OR: [{ title: { contains: q } }, { originalTitle: { contains: q } }] } : {},
      orderBy: [{ updatedAt: 'desc' }, { subjectId: 'asc' }],
    }),
  ]);
  return (
    <>
      <header className="studio-heading">
        <div>
          <h1>ACG 书架</h1>
          <p>同步公开收藏，单独维护作品评分与短评。</p>
        </div>
      </header>
      <section className="studio-panel">
        <h2>同步公开书架</h2>
        <p>
          快照更新于{' '}
          {settings?.bangumiLastSyncedAt?.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }) ||
            '尚无同步记录'}
        </p>
        {settings?.bangumiSyncStatus?.startsWith('error') && (
          <p role="status">
            正在使用上次完整快照。{settings.bangumiSyncStatus.replace(/^error:\s*/, '')}
          </p>
        )}
        <StudioForm action={syncShelf}>
          <label>
            Bangumi 用户名
            <input name="username" defaultValue={settings?.bangumiUsername} required />
          </label>
          <Save>拉取并更新快照</Save>
        </StudioForm>
      </section>
      <form className="studio-filters">
        <input aria-label="查找书架条目" name="q" defaultValue={q} placeholder="搜索作品标题" />
        <button>查找</button>
      </form>
      {items.length === 0 && <p>没有匹配的作品。</p>}
      {items.map((item) => (
        <RecordDetails
          key={item.id}
          title={item.title}
          note={(labels[item.status] || item.status) + ' · ' + item.score + ' 分'}
        >
          <StudioForm action={reviewShelf}>
            <input type="hidden" name="id" value={item.id} />
            <label>
              评分
              <input type="number" min="0" max="10" step="0.1" name="score" defaultValue={item.score} />
            </label>
            <label>
              短评
              <textarea name="comment" defaultValue={item.comment} />
            </label>
            <label className="studio-check">
              <input type="checkbox" name="manualReview" defaultChecked={true} />
              在下次同步时保留本地评价
            </label>
            <Save />
          </StudioForm>
        </RecordDetails>
      ))}
    </>
  );
}
