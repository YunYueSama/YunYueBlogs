import 'dotenv/config';
import path from 'node:path';
import { readFile, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import matter from 'gray-matter';
import { PrismaClient } from '@prisma/client';
import { studioStudies } from './studio-studies';
import { musicServiceUrl } from '../src/components/public/legacy-music';

const db = new PrismaClient();
const source = path.resolve(process.env.YUNYUE_LEGACY_ROOT || '../../YunYueBlog');
const load = async (name: string) =>
  JSON.parse(await readFile(path.join(source, 'src/data', name + '.json'), 'utf8'));
async function documents(folder: string) {
  const dir = path.join(source, folder);
  return Promise.all(
    (await readdir(dir))
      .filter((file) => file.endsWith('.md'))
      .sort()
      .map(async (file) => {
        const { data, content } = matter(await readFile(path.join(dir, file), 'utf8'));
        return { data, content, slug: file.slice(0, -3) };
      }),
  );
}
function date(value: string | Date) {
  if (value instanceof Date) return value;
  const normalized = value.replace(' ', 'T');
  return new Date(
    /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?$/.test(normalized) ? normalized + '+08:00' : normalized,
  );
}
async function seed() {
  // Site settings and the first import share a transaction. Running setup again must never resurrect deleted content.
  if (!(await db.siteSetting.findUnique({ where: { id: 'default' } }))) {
    const [site, projects, albums, friends, shelf, posts, essays, moments, about] = await Promise.all([
      load('site'),
      load('projects'),
      load('albums'),
      load('friends'),
      load('bangumi-shelf'),
      documents('posts'),
      documents('chatters'),
      documents('moments'),
      readFile(path.join(source, 'content/about.md'), 'utf8'),
    ]);
    const snapshot = shelf as {
      username: string;
      syncedAt: string;
      items: {
        id: number;
        name: string;
        nameCn: string;
        image: string;
        status: number;
        userRate: number;
        score: number;
        comment: string;
        updatedAt: string;
      }[];
    };
    await db.$transaction(
      async (tx) => {
        await tx.siteSetting.create({
          data: {
            id: 'default',
            siteName: site.title,
            subtitle: '把好奇写成代码，把日常收藏成故事。',
            desktopHeroImg: site.homeHero || '/images/home-hero.webp',
            mobileHeroImg: '/images/home-hero-mobile.webp',
            defaultTheme: 'aoko',
            quotesJson: JSON.stringify(site.danmaku || []),
            aboutContent: matter(about).content,
            icpBeian: site.icp?.name || '',
            bangumiUsername: site.bangumiUsername,
            bangumiLastSyncedAt: date(snapshot.syncedAt),
            bangumiSyncStatus: 'success',
            musicQuality: site.musicPlayback?.defaultQuality === 'lossless' ? 'lossless' : 'high',
            musicSourceUrl: musicServiceUrl(new URL('/api/music', site.siteUrl).href).href,
            robinKnowledgeJson: JSON.stringify([
              {
                question: '怎么收藏文章',
                answer: '打开文章后，使用标题下的收藏按钮；已收藏的文章在当前浏览器的阅读收藏中。',
              },
              {
                question: '怎么切换主题',
                answer: '点顶部的调色盘，可以选择青色回路、洋馆月色或山间来风。',
              },
              {
                question: '怎么听音乐',
                answer: '首页的小电台和音乐页共用一个播放器，点播放后就可以继续浏览文章。',
              },
            ]),
          },
        });
        for (const post of posts) {
          const { data, content, slug } = post;
          const tags = (data.tags || []) as string[];
          const series = String(data.description || '').match(/^(.+?)\s*·\s*Day\s*(\d+)\b/i);
          const publishedAt = date(data.date);
          await tx.post.create({
            data: {
              id: slug,
              slug,
              title: data.title,
              content,
              excerpt: data.description || '',
              coverImage: data.cover || '',
              hideCoverInDetail: !data.cover || /封面LOGO|article-default/i.test(data.cover),
              seriesName: series?.[1]?.trim(),
              seriesOrder: series ? Number(series[2]) : null,
              readingTime: Math.max(1, Math.ceil(content.replace(/\s/g, '').length / 500)),
              published: !data.draft,
              createdAt: publishedAt,
              updatedAt: publishedAt,
              publishedAt: data.draft ? null : publishedAt,
              tags: {
                connectOrCreate: tags.map((name) => ({ where: { name }, create: { name, slug: name } })),
              },
            },
          });
        }
        for (const [type, entries] of [
          ['essay', essays],
          ['moment', moments],
        ] as const) {
          for (const { data, slug, content } of entries)
            await tx.journalEntry.create({
              data: {
                id: slug,
                slug,
                type,
                title: data.title || null,
                excerpt: data.description || '',
                content,
                images: JSON.stringify(data.images || (data.cover ? [data.cover] : [])),
                mood: data.mood || null,
                published: !data.draft,
                createdAt: date(data.date),
                updatedAt: date(data.date),
              },
            });
        }
        await tx.journalEntry.create({
          data: {
            slug: 'studio-first-note',
            type: 'moment',
            title: '书房手记 · 草稿示例',
            content: '今晚的书房还亮着灯。',
            published: false,
          },
        });
        for (const [order, p] of projects.entries())
          await tx.project.create({
            data: {
              id: p.id,
              name: p.name,
              description: p.description,
              repoUrl: p.githubUrl || '',
              demoUrl: p.demoUrl || '',
              order,
              featured: order < 2,
              techStack: JSON.stringify(p.tags || []),
            },
          });
        for (const [order, a] of albums.entries())
          await tx.album.create({
            data: {
              id: a.id,
              slug: a.id,
              title: a.title,
              description: a.description || '',
              coverUrl: a.cover || '',
              featured: order === 0,
              order,
              photos: {
                create: a.photos.map((p: { url: string; caption?: string }, i: number) => ({
                  imageUrl: p.url,
                  caption: p.caption || '',
                  order: i,
                })),
              },
            },
          });
        for (const [order, f] of friends.entries())
          await tx.friendLink.create({
            data: {
              id: f.id,
              name: f.name,
              url: f.url,
              avatar: f.avatar || '',
              description: f.description || '',
              order,
            },
          });
        const status = ['', 'wish', 'collect', 'doing', 'on_hold', 'dropped'];
        for (const b of snapshot.items)
          await tx.bangumiItem.create({
            data: {
              subjectId: b.id,
              title: b.nameCn || b.name,
              originalTitle: b.name,
              coverUrl: b.image || '',
              status: status[b.status],
              score: b.userRate || b.score || 0,
              comment: b.comment || '',
              updatedAt: date(b.updatedAt),
            },
          });
        for (const [order, t] of site.musicTracks.entries())
          await tx.track.create({
            data: {
              id: t.key || `${t.source}:${t.id}`,
              sourcePlatform: t.source,
              sourceId: String(t.id),
              title: t.name,
              artist: t.artist || '',
              album: t.album || '',
              coverUrl: t.cover || '',
              order,
            },
          });
        for (const [i, t] of studioStudies.entries())
          await tx.track.create({ data: { ...t, order: site.musicTracks.length + i } });
      },
      { timeout: 60000 },
    );
    console.log(
      `已保留 ${posts.length} 篇文章的原地址、${albums.length} 本相册、${site.musicTracks.length} 首原歌单曲目和 ${snapshot.items.length} 项书架收藏。`,
    );
  }
  if (!(await db.user.count())) {
    const result = spawnSync(
      process.execPath,
      [path.resolve('node_modules/tsx/dist/cli.mjs'), 'scripts/admin-password.ts', '--initial'],
      { stdio: 'inherit' },
    );
    if (result.status !== 0) throw new Error('站长账号初始化失败');
  }
}
seed()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
