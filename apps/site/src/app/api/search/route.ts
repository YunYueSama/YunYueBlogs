import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { articleUrl, essayUrl, newest } from '@/components/content/data';
export const dynamic = 'force-dynamic';
const routes = [
  ['文章归档', '/archive'],
  ['主题探索', '/explore'],
  ['项目', '/projects'],
  ['生活手记', '/journal'],
  ['云端音乐', '/music'],
  ['ACG 书架', '/bangumi'],
  ['相册与视觉档案', '/photowall'],
  ['阅读收藏', '/library'],
  ['友链', '/friends'],
  ['关于', '/about'],
];
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get('q')?.trim().slice(0, 120) || '';
  const postFields = { title: true, slug: true, excerpt: true };
  if (!query) {
    const posts = await prisma.post.findMany({
      where: { published: true },
      select: postFields,
      orderBy: newest,
      take: 8,
    });
    return NextResponse.json({
      results: posts.map((p) => ({
        title: p.title,
        url: articleUrl(p.slug),
        description: p.excerpt,
        type: '文章',
      })),
    });
  }
  const contains = { contains: query };
  const [posts, essays, projects, tags] = await Promise.all([
    prisma.post.findMany({
      where: {
        published: true,
        OR: [
          { title: contains },
          { excerpt: contains },
          { content: contains },
          { seriesName: contains },
          { tags: { some: { name: contains } } },
        ],
      },
      select: postFields,
      orderBy: newest,
      take: 15,
    }),
    prisma.journalEntry.findMany({
      where: {
        published: true,
        type: 'essay',
        OR: [{ title: contains }, { excerpt: contains }, { content: contains }],
      },
      select: { title: true, slug: true, excerpt: true },
      orderBy: { createdAt: 'desc' },
      take: 6,
    }),
    prisma.project.findMany({
      where: { OR: [{ name: contains }, { description: contains }, { techStack: contains }] },
      select: { id: true, name: true, description: true },
      orderBy: [{ order: 'asc' }, { id: 'asc' }],
      take: 4,
    }),
    prisma.tag.findMany({
      where: { name: contains, posts: { some: { published: true } } },
      select: { name: true, slug: true },
      take: 4,
      orderBy: { name: 'asc' },
    }),
  ]);
  const results = [
    ...routes
      .filter(([name]) => name.toLowerCase().includes(query.toLowerCase()))
      .map(([title, url]) => ({ title, url, description: '', type: '导航' })),
    ...posts.map((p) => ({
      title: p.title,
      url: articleUrl(p.slug),
      description: p.excerpt,
      type: '文章',
    })),
    ...essays.map((e) => ({
      title: e.title || '随笔',
      url: essayUrl(e.slug),
      description: e.excerpt,
      type: '长随笔',
    })),
    ...projects.map((p) => ({
      title: p.name,
      url: '/projects?q=' + encodeURIComponent(p.name),
      description: p.description,
      type: '项目',
    })),
    ...tags.map((t) => ({
      title: t.name,
      url: '/tags/' + encodeURIComponent(t.slug),
      description: '相关文章',
      type: '主题',
    })),
  ];
  const term = query.toLocaleLowerCase();
  results.sort(
    (a, b) =>
      Number(b.title.toLocaleLowerCase().includes(term)) -
      Number(a.title.toLocaleLowerCase().includes(term)),
  );
  return NextResponse.json({ results: results.slice(0, 16) });
}
