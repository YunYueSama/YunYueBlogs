import { prisma } from '@/lib/prisma';
import { articleUrl, newest } from '@/components/content/data';
export const dynamic = 'force-static';
export const revalidate = 1800;
const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]!,
  );
export async function GET() {
  const origin = process.env.NEXT_PUBLIC_SITE_URL || 'https://yunyuesama.cn';
  const [posts, settings] = await Promise.all([
    prisma.post.findMany({
      where: { published: true },
      orderBy: newest,
      select: { slug: true, title: true, excerpt: true, publishedAt: true, createdAt: true },
    }),
    prisma.siteSetting.findUnique({
      where: { id: 'default' },
      select: { siteName: true, subtitle: true },
    }),
  ]);
  const entries = posts
    .map((p) => {
      const url = escape(new URL(articleUrl(p.slug), origin).href);
      // Astro's published GUIDs end in a slash. Changing them makes feed readers show old posts again.
      const guid = url + '/';
      return (
        '<item><title>' +
        escape(p.title) +
        '</title><description>' +
        escape(p.excerpt) +
        '</description><link>' +
        url +
        '</link><guid isPermaLink="true">' +
        guid +
        '</guid><pubDate>' +
        (p.publishedAt || p.createdAt).toUTCString() +
        '</pubDate></item>'
      );
    })
    .join('');
  return new Response(
    '<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>' +
      escape(settings?.siteName || 'YunYueSama') +
      '</title><link>' +
      escape(origin) +
      '</link><description>' +
      escape(settings?.subtitle || '最新文章') +
      '</description><language>zh-CN</language>' +
      entries +
      '</channel></rss>',
    { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } },
  );
}
