import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
export async function POST(request: Request) {
  const incoming = request.headers.get('origin');
  if (incoming) {
    let origin: URL;
    try {
      origin = new URL(incoming);
    } catch {
      return NextResponse.json({ error: '请求来源无效。' }, { status: 403 });
    }
    // Next's local server can expose localhost in request.url for a browser using 127.0.0.1.
    const host = request.headers.get('host') || new URL(request.url).host;
    if (origin.host !== host || request.headers.get('sec-fetch-site') === 'cross-site')
      return NextResponse.json({ error: '不支持跨站记录。' }, { status: 403 });
  }
  if (!request.headers.get('content-type')?.startsWith('application/json'))
    return NextResponse.json({ error: '需要 JSON 请求。' }, { status: 415 });
  const data: unknown = await request.json().catch(() => null);
  const slug =
    typeof data === 'object' && data !== null && 'slug' in data && typeof data.slug === 'string'
      ? data.slug
      : '';
  if (!slug || slug.length > 250)
    return NextResponse.json({ error: '缺少有效的文章标识。' }, { status: 400 });
  // Reading a public page must not advance the author's optimistic edit version.
  const updated =
    await prisma.$executeRaw`UPDATE "Post" SET "views" = "views" + 1 WHERE "slug" = ${slug} AND "published" = ${true}`;
  if (!updated) return NextResponse.json({ error: '文章不存在。' }, { status: 404 });
  return NextResponse.json({ recorded: true });
}
