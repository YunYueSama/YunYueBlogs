import { prisma } from '../../lib/prisma';

const status: Record<number, string> = {
  1: 'wish',
  2: 'collect',
  3: 'doing',
  4: 'on_hold',
  5: 'dropped',
};
class ShelfError extends Error {}
type Entry = {
  subjectId: number;
  title: string;
  originalTitle: string;
  coverUrl: string;
  status: string;
  score: number;
  comment: string;
  totalEpisodes: number;
  watchedEpisodes: number;
};

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new ShelfError('外部书架数据格式异常。');
  return value as Record<string, unknown>;
}
function number(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}
function text(value: unknown) {
  return typeof value === 'string' ? value : '';
}
function entry(value: unknown): Entry {
  const row = object(value),
    subject = object(row.subject),
    subjectId = number(subject.id),
    title = text(subject.name_cn) || text(subject.name),
    state = status[number(row.type)];
  if (!Number.isSafeInteger(subjectId) || subjectId < 1 || !title || !state)
    throw new ShelfError('外部条目资料不完整。');
  const images = subject.images ? object(subject.images) : {};
  const image = text(images.large) || text(images.common) || text(images.medium);
  return {
    subjectId,
    title,
    originalTitle: text(subject.name),
    coverUrl: image.startsWith('https://') ? image : '',
    status: state,
    score: number(row.rate),
    comment: text(row.comment),
    totalEpisodes: Math.max(0, Math.trunc(number(subject.eps))),
    watchedEpisodes: Math.max(0, Math.trunc(number(row.ep_status))),
  };
}
async function fetchCollection(username: string, fetched: typeof fetch) {
  if (!/^[\p{L}\p{N}_-]{1,80}$/u.test(username)) throw new ShelfError('请输入有效的 Bangumi 用户名。');
  const entries = new Map<number, Entry>();
  let offset = 0,
    total = -1;
  do {
    const url = new URL('https://api.bgm.tv/v0/users/' + encodeURIComponent(username) + '/collections');
    url.searchParams.set('subject_type', '2');
    url.searchParams.set('limit', '50');
    url.searchParams.set('offset', String(offset));
    const response = await fetched(url, {
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'YunYueBlog/1.0 (https://github.com/YunYueSama/YunYueBlogs)',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok)
      throw new ShelfError(
        response.status === 404 ? '未找到该用户公开的书架。' : 'Bangumi 暂时无法提供收藏数据。',
      );
    const page = object(await response.json());
    if (!Array.isArray(page.data) || !Number.isSafeInteger(page.total) || Number(page.total) < 0)
      throw new ShelfError('外部书架分页资料不完整。');
    if (total !== -1 && total !== page.total) throw new ShelfError('外部收藏正在变化，请重新同步。');
    total = Number(page.total);
    if (total > 20000) throw new ShelfError('外部收藏超过本次同步容量。');
    if (page.data.length === 0 && offset < total) throw new ShelfError('外部书架尚未返回全部分页。');
    for (const item of page.data) {
      const normalized = entry(item);
      entries.set(normalized.subjectId, normalized);
    }
    offset += page.data.length;
  } while (offset < total);
  if (entries.size !== total) throw new ShelfError('外部收藏存在重复或遗漏，请重新同步。');
  return [...entries.values()];
}

export async function syncBangumi(username: string, request: typeof fetch = fetch) {
  const previous = await prisma.siteSetting.findUniqueOrThrow({
    where: { id: 'default' },
    select: { bangumiUsername: true, bangumiLastSyncedAt: true },
  });
  const guard = { id: 'default', ...previous };
  let entries: Entry[];
  try {
    entries = await fetchCollection(username, request);
  } catch (error) {
    const reason = error instanceof ShelfError ? error.message : '连接 Bangumi 失败，请稍后重试。';
    await prisma.siteSetting.updateMany({
      where: guard,
      data: { bangumiSyncStatus: 'error: ' + reason },
    });
    return { ok: false, message: reason + ' 已保留上次完整快照。' };
  }
  const result = await prisma.$transaction(
    async (tx) => {
      const updated = await tx.siteSetting.updateMany({
        where: guard,
        data: {
          bangumiUsername: username,
          bangumiLastSyncedAt: new Date(),
          bangumiSyncStatus: 'success',
        },
      });
      if (!updated.count) return { ok: false, message: '另一轮同步已经完成，请刷新查看最新快照。' };
      const current = await tx.bangumiItem.findMany({ select: { subjectId: true, manualReview: true } });
      const reviewed = new Set(
        previous.bangumiUsername === username
          ? current.filter((x) => x.manualReview).map((x) => x.subjectId)
          : [],
      );
      const incoming = new Set(entries.map((item) => item.subjectId));
      for (const data of entries) {
        const { score, comment, status, ...snapshot } = data;
        await tx.bangumiItem.upsert({
          where: { subjectId: data.subjectId },
          create: data,
          update: reviewed.has(data.subjectId) ? snapshot : { ...data, manualReview: false },
        });
      }
      const removed = current.filter((x) => !incoming.has(x.subjectId)).map((x) => x.subjectId);
      for (let i = 0; i < removed.length; i += 400)
        await tx.bangumiItem.deleteMany({ where: { subjectId: { in: removed.slice(i, i + 400) } } });
      return { ok: true, message: `已同步 ${entries.length} 项公开收藏。` };
    },
    { timeout: 120000 },
  );
  return result;
}
