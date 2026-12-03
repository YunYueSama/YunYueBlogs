import { deleteSession } from '@/lib/auth';
import { sameOrigin } from '@/components/admin/request-origin';
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: '请求来源无效。' }, { status: 403 });
  await deleteSession();
  return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
