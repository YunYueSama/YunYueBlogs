import { Prisma } from '@prisma/client';
import Link from '@/components/SiteLink';
import { ArrowDown, ArrowUpRight, FolderGit2 } from 'lucide-react';
import { imageProps } from '@/lib/image-variants';
import { getPublicSettings } from '@/lib/site-settings';
import { prisma } from '@/lib/prisma';
import { HomeRadio } from '@/components/public/Player';
import { DeferredAlbumImage } from '@/components/content/DeferredAlbumImage';
import { SeriesClusterCard } from '@/components/content/SeriesClusterCard';
import { SectionTitle, Empty } from '@/components/content/Common';
import { ThemeStrip } from '@/components/content/ThemeStrip';
import {
  newest,
  postCardFields,
  essayUrl,
  externalUrl,
  dateText,
  usableImage,
} from '@/components/content/data';
import '@/styles/content.css';

export default async function Home() {
  const [settings, posts, total, projects, journal, albums] = await Promise.all([
    getPublicSettings(),
    prisma.post.findMany({
      where: { published: true },
      select: postCardFields,
      orderBy: [{ pinned: 'desc' }, { featured: 'desc' }, ...newest],
      take: 3,
    }),
    prisma.post.count({ where: { published: true } }),
    prisma.project.findMany({
      orderBy: [{ featured: 'desc' }, { order: 'asc' }, { id: 'asc' }],
      take: 2,
    }),
    prisma.$queryRaw<
      {
        id: string;
        slug: string;
        type: string;
        title: string | null;
        excerpt: string;
        intro: string;
        createdAt: Date;
      }[]
    >`SELECT "id","slug","type","title","excerpt",substr("content",1,160) AS "intro","createdAt" FROM "JournalEntry" WHERE "published" = ${true} ORDER BY "createdAt" DESC, "id" DESC LIMIT 2`,
    prisma.album.findMany({ orderBy: [{ featured: 'desc' }, { order: 'asc' }, { id: 'asc' }], take: 3 }),
  ]);
  const lead = posts[0];
  const relatedRows =
    lead?.seriesName || lead?.coverImage
      ? await prisma.post.findMany({
          where: {
            published: true,
            id: { not: lead.id },
            OR: [
              ...(lead.seriesName ? [{ seriesName: lead.seriesName }] : []),
              ...(lead.coverImage ? [{ coverImage: lead.coverImage }] : []),
            ],
          },
          orderBy: newest,
          take: 2,
          select: postCardFields,
        })
      : [];
  const other = [
    ...new Map([...relatedRows, ...posts.slice(1)].map((post) => [post.id, post])).values(),
  ];
  const related = lead
    ? other.filter((post) =>
        Boolean(
          (lead.seriesName && lead.seriesName === post.seriesName) ||
          (lead.coverImage && lead.coverImage === post.coverImage),
        ),
      )
    : [];
  const companions = [...related, ...other.filter((post) => !related.includes(post))].slice(0, 2);
  const group = lead ? [lead, ...companions] : [];
  // Older imports only describe the series/day in their excerpt. Read a short prefix of those three records to distinguish their contents.
  const generic = group.filter((p) => !p.excerpt || /Day\s*\d+\s*学习笔记/i.test(p.excerpt));
  const snippets = generic.length
    ? await prisma.$queryRaw<{ id: string; intro: string }[]>(
        Prisma.sql`SELECT "id",substr("content",1,1800) AS "intro" FROM "Post" WHERE "published" = ${true} AND "id" IN (${Prisma.join(generic.map((p) => p.id))})`,
      )
    : [];
  const summaries = Object.fromEntries(
    snippets.map((p) => {
      const quoted = p.intro
        .split('\n')
        .filter((line) => line.trim().startsWith('>'))
        .map((line) => line.trim().replace(/^>\s*/, ''))
        .find((line) => line.length > 12 && !/^(日期|主题|进度|作者|时间)[：:]/.test(line));
      const sections = [...p.intro.matchAll(/^##(?!#)\s+(.+)$/gm)].map((m) =>
        m[1]
          .replace(/[*_`]/g, '')
          .replace(/^[一二三四五六七八九十]+、/, '')
          .trim(),
      );
      return [p.id, (quoted || sections.slice(0, 2).join(' · ')).replace(/[*_`]/g, '')];
    }),
  );
  const source = snippets.find((p) => p.id === lead?.id)?.intro || '';
  const keywords = [
    'RAG',
    'ReAct',
    'Function Calling',
    'Tool Calling',
    'LangChain',
    'Python',
    'TypeScript',
    'SQL',
  ]
    .filter((word) => new RegExp('\\b' + word + '\\b', 'i').test(source))
    .slice(0, 3);
  return (
    <div className="content-wrap home-content">
      <section className="study-hero" aria-labelledby="study-title">
        <picture>
          {(!settings?.mobileHeroImg || settings.mobileHeroImg === '/images/home-hero-mobile.webp') && (
            <source media="(max-width:767px)" type="image/avif" srcSet="/images/home-hero-mobile.avif" />
          )}
          <source
            media="(max-width:767px)"
            srcSet={usableImage(settings?.mobileHeroImg) || '/images/home-hero-mobile.webp'}
          />
          {(!settings?.desktopHeroImg || settings.desktopHeroImg === '/images/home-hero.webp') && (
            <source type="image/avif" srcSet="/images/home-hero.avif" />
          )}
          <img
            fetchPriority="high"
            width="1672"
            height="941"
            src={usableImage(settings?.desktopHeroImg) || '/images/home-hero.webp'}
            alt="云月在星光书房中执笔创作"
          />
        </picture>
        <div className="study-intro">
          <h1 id="study-title">{settings?.siteName || 'YunYueSama の 神隐之地'}</h1>
          <p>{settings?.subtitle || '把好奇写成代码，把日常收藏成故事。'}</p>
          <div className="study-actions">
            <a href="#recent">
              开始阅读 <ArrowDown size={16} />
            </a>
            <Link href="/archive">
              翻开归档 <ArrowUpRight size={16} />
            </Link>
          </div>
        </div>
        <div className="home-radio-desktop">
          <HomeRadio />
        </div>
      </section>
      <section id="recent" className="home-first">
        <SectionTitle href="/archive" link="文章归档">
          写在最近
        </SectionTitle>
        {lead ? (
          <SeriesClusterCard
            lead={lead}
            companions={companions}
            ordinal={total}
            summaries={summaries}
            keywords={keywords}
          />
        ) : (
          <>
            <Empty>暂时还没有公开文章。</Empty>
            <div className="home-radio-mobile">
              <HomeRadio />
            </div>
          </>
        )}
      </section>
      <section className="home-section">
        <SectionTitle href="/projects" link="全部项目">
          精选项目
        </SectionTitle>
        {projects.length ? (
          <div className="project-preview">
            {projects.map((project) => (
              <article key={project.id}>
                <FolderGit2 aria-hidden="true" />
                <div>
                  <h3>{project.name}</h3>
                  <p>{project.description}</p>
                </div>
                <a
                  href={externalUrl(project.repoUrl) || '/projects'}
                  aria-label={'查看 ' + project.name}
                >
                  <ArrowUpRight size={19} />
                </a>
              </article>
            ))}
          </div>
        ) : (
          <Empty>项目整理中。</Empty>
        )}
      </section>
      <section className="home-section">
        <SectionTitle href="/journal" link="全部手记">
          生活手记
        </SectionTitle>
        <div className="home-journal">
          {journal.map((item) => (
            <article key={item.id}>
              <time>{dateText(item.createdAt)}</time>
              <div>
                <h3>
                  <Link
                    href={
                      item.type === 'essay' && item.slug
                        ? essayUrl(item.slug)
                        : '/journal#entry-' + item.id
                    }
                  >
                    {item.title || '日常片刻'}
                  </Link>
                </h3>
                <p className="two-lines">
                  {item.excerpt || item.intro.replace(/[#>*_\x60]/g, '').slice(0, 110)}
                </p>
              </div>
            </article>
          ))}
        </div>
        {!journal.length && <Empty>还没有公开手记。</Empty>}
      </section>
      <section className="home-section">
        <SectionTitle href="/photowall" link="走进相册">
          相册精选
        </SectionTitle>
        <div className="home-albums">
          {albums.map((album) => (
            <Link href={'/photowall#album-' + album.slug} key={album.id}>
              {usableImage(album.coverUrl) && (
                <DeferredAlbumImage
                  {...imageProps(album.coverUrl, 480, '(max-width:767px) 92vw, 32vw')}
                />
              )}
              <h3>
                {album.title}
                <ArrowUpRight size={16} />
              </h3>
            </Link>
          ))}
        </div>
        {!albums.length && <Empty>相册整理中。</Empty>}
      </section>
      <section className="home-section">
        <SectionTitle>选一种夜色</SectionTitle>
        <ThemeStrip />
      </section>
    </div>
  );
}
