import { articleUrl, essayUrl } from '@/components/content/data';
import { prisma } from '@/lib/prisma';
import { sitemapXml } from '@/lib/site-discovery';

export const dynamic = 'force-dynamic';

export async function GET() {
  const [posts, essays, tags] = await Promise.all([
    prisma.post.findMany({
      where: { published: true },
      select: { slug: true },
      orderBy: { slug: 'asc' },
    }),
    prisma.journalEntry.findMany({
      where: { type: 'essay', published: true },
      select: { slug: true },
      orderBy: { slug: 'asc' },
    }),
    prisma.tag.findMany({
      where: { posts: { some: { published: true } } },
      select: { slug: true },
      orderBy: { slug: 'asc' },
    }),
  ]);
  return sitemapXml('urlset', [
    '/',
    '/about',
    '/archive',
    '/bangumi',
    '/explore',
    '/friends',
    '/journal',
    '/library',
    '/music',
    '/photowall',
    '/projects',
    ...posts.map((p) => articleUrl(p.slug)),
    ...essays.map((e) => essayUrl(e.slug)),
    ...tags.map((t) => '/tags/' + encodeURIComponent(t.slug)),
  ]);
}
