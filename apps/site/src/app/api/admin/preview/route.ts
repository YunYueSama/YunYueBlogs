import { getSession } from '@/lib/auth';
import { renderMarkdown } from '@/lib/markdown';
import { sameOrigin } from '@/components/admin/request-origin';
export async function POST(request: Request) {
  if (!sameOrigin(request) || !(await getSession()))
    return Response.json({ error: '请重新登录创作间。' }, { status: 403 });
  const data = await request.json().catch(() => null);
  if (typeof data?.source !== 'string' || data.source.length > 500000)
    return Response.json({ error: '预览正文过长。' }, { status: 400 });
  const { html } = await renderMarkdown(data.source);
  return Response.json({ html }, { headers: { 'Cache-Control': 'no-store' } });
}
