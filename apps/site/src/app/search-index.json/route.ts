import { articleUrl, essayUrl, jsonList, newest } from '@/components/content/data';
import { prisma } from '@/lib/prisma';

// The original search dialog filters this complete array in the browser.
export const dynamic = 'force-dynamic';

export async function GET() {
  const [posts, essays, projects] = await Promise.all([
    prisma.post.findMany({
      where: { published: true },
      select: { slug: true, title: true, excerpt: true, tags: { select: { name: true } } },
      orderBy: newest,
    }),
    prisma.journalEntry.findMany({
      where: { type: 'essay', published: true },
      select: { slug: true, title: true, excerpt: true },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.project.findMany({
      select: { name: true, description: true, techStack: true },
      orderBy: [{ order: 'asc' }, { id: 'asc' }],
    }),
  ]);
  return Response.json([
    ...posts.map((p) => ({
      title: p.title,
      description: p.excerpt,
      tags: p.tags.map((t) => t.name),
      url: articleUrl(p.slug),
      type: '文章',
    })),
    ...essays.map((e) => ({
      title: e.title || '长随笔',
      description: e.excerpt,
      tags: [],
      url: essayUrl(e.slug),
      type: '杂谈',
    })),
    ...projects.map((p) => ({
      title: p.name,
      description: p.description,
      tags: jsonList<string>(p.techStack),
      url: '/projects',
      type: '项目',
    })),
    ...[
      ['文章归档', '/archive'],
      ['说说与生活片刻', '/journal'],
      ['ACG 书架', '/bangumi'],
      ['视觉档案与相册', '/photowall'],
      ['云端音乐', '/music'],
      ['友链', '/friends'],
      ['关于作者', '/about'],
      ['阅读收藏与进度', '/library'],
    ].map(([title, url]) => ({ title, url, description: '', tags: [], type: '导航' })),
  ]);
}
