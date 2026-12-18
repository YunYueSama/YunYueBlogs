import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { adminPage } from '@/lib/admin-pagination';

export async function GET(request: Request) {
  if (!(await getSession())) return Response.json({ error: '请先登录创作间。' }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const page = adminPage(params.get('page') || undefined);
  const query = (params.get('q') || '').trim().slice(0, 160);
  const rows = await prisma.media.findMany({
    where: { deletedAt: null, ...(query && { filename: { contains: query } }) },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    skip: (page - 1) * 24, take: 25,
    select: { id: true, url: true, filename: true, size: true },
  });
  return Response.json({ files: rows.slice(0, 24), hasNext: rows.length > 24 }, { headers: { 'Cache-Control': 'private, no-store' } });
}
