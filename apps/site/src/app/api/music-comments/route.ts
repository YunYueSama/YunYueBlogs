import { prisma } from '@/lib/prisma';
import { musicServiceUrl } from '@/components/public/legacy-music';

const fail = (message: string, status: number) =>
  Response.json({ message }, { status, headers: { 'Cache-Control': 'no-store' } });
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const key = q.get('track') || '',
    page = Number(q.get('page') || '1'),
    source = q.get('source') || '';
  if (
    !key ||
    key.length > 180 ||
    !Number.isInteger(page) ||
    page < 1 ||
    page > 20 ||
    (source && !['netease', 'kugou'].includes(source))
  )
    return fail('请选择歌单中的曲目及评论来源。', 400);
  const [platform, sourceId] = key.split(':');
  const track = await prisma.track.findFirst({
    where: {
      active: true,
      OR: [{ id: key }, ...(sourceId ? [{ sourcePlatform: platform, sourceId }] : [])],
    },
    select: { sourcePlatform: true, sourceId: true },
  });
  if (!track) return fail('这首歌已从歌单移除。', 404);
  if (!track.sourcePlatform || !track.sourceId)
    return Response.json({ source: '', total: 0, hot: [], latest: [], more: false, link: '' });
  const setting = await prisma.siteSetting.findUnique({
    where: { id: 'default' },
    select: { musicSourceUrl: true },
  });
  if (!setting?.musicSourceUrl) return fail('还没有连接歌曲评论服务。', 503);
  try {
    const base = musicServiceUrl(setting.musicSourceUrl);
    const endpoint = new URL('/api/music-comments', base);
    endpoint.searchParams.set('track', track.sourcePlatform + ':' + track.sourceId);
    endpoint.searchParams.set('page', String(page));
    if (source) endpoint.searchParams.set('source', source);
    if (endpoint.origin === new URL(request.url).origin) return fail('评论服务需要独立地址。', 503);
    const response = await fetch(endpoint, {
      cache: 'force-cache',
      next: { revalidate: 300 },
      redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(15000)]),
    });
    if (!response.ok) return fail('当前平台的评论暂时无法获取，可以重试或更换来源。', 502);
    const body = await response.json();
    if (!Array.isArray(body.hot) || !Array.isArray(body.latest))
      return fail('当前平台没有返回可读取的评论。', 502);
    const comments = (
      rows: { id?: unknown; name?: unknown; avatar?: unknown; text?: unknown; date?: unknown; likes?: unknown }[],
    ) =>
      rows
        .slice(0, 20)
        .filter((r) => r && typeof r.text === 'string')
        .map((r, i) => ({
          id: String(r.id || i),
          name: String(r.name || '听友').slice(0, 80),
          avatar: typeof r.avatar === 'string' && r.avatar.length <= 2048 &&
            /^https:\/\/(?:[a-z\d-]+\.)*(?:music\.126\.net|kugou\.com|qlogo\.cn)\//i.test(r.avatar)
            ? r.avatar : '',
          text: String(r.text).slice(0, 3000),
          date: String(r.date || '').slice(0, 10),
          likes: Number(r.likes) || 0,
        }));
    return Response.json(
      {
        source: body.source === 'kugou' ? 'kugou' : 'netease',
        total: Number(body.total) || 0,
        hot: comments(body.hot),
        latest: comments(body.latest),
        more: body.more === true,
        link: typeof body.link === 'string' && /^https:\/\//.test(body.link) ? body.link : '',
      },
      { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300' } },
    );
  } catch {
    return fail('评论连接中断，请稍后重试。', 502);
  }
}
