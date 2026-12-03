import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { editorFields } from '@/components/admin/PostFields';
export async function GET(request: Request) {
  if (!(await getSession())) return Response.json({ error: '请重新登录。' }, { status: 401 });
  const id = new URL(request.url).searchParams.get('id');
  const post =
    id && (await prisma.post.findUnique({ where: { id }, include: { tags: true, category: true } }));
  return post
    ? Response.json(
        { fields: editorFields(post), version: post.updatedAt.toISOString() },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    : Response.json({ error: '文稿不存在。' }, { status: 404 });
}
