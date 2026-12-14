import Link from '@/components/SiteLink';
import { ArrowUpRight, FolderGit2 } from 'lucide-react';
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
import '@/styles/study.css';

export default async function Home() {
  const [settings, posts, projects, journal, albums] = await Promise.all([
    getPublicSettings(),
    prisma.post.findMany({
      where: { published: true },
      select: postCardFields,
      orderBy: [{ pinned: 'desc' }, { featured: 'desc' }, ...newest],
      take: 3,
    }),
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
  const relatedRows = lead?.seriesName
    ? await prisma.post.findMany({
        where: { published: true, id: { not: lead.id }, seriesName: lead.seriesName },
        orderBy: newest,
        take: 2,
        select: postCardFields,
      })
    : [];
  const companions = [
    ...new Map([...relatedRows, ...posts.slice(1)].map((post) => [post.id, post])).values(),
  ].slice(0, 2);
  const defaultCover = !settings?.desktopHeroImg || settings.desktopHeroImg === '/images/home-hero.webp';
  const mobileCover = settings?.mobileHeroImg && settings.mobileHeroImg !== '/images/home-hero-mobile.webp'
    ? settings.mobileHeroImg : '';
  return (
    <div className="content-wrap home-content">
      {defaultCover && !mobileCover && (
        <>
          <link rel="preload" as="image" type="image/avif" media="(max-width: 859px)" href="/images/study-wide.avif" fetchPriority="high" />
          <link rel="preload" as="image" type="image/avif" media="not all and (max-width: 859px)" href="/images/study-portrait.avif" fetchPriority="high" />
        </>
      )}
      <div className="study-spread">
        <section className="study-hero" aria-labelledby="study-title">
          <picture>
            {mobileCover && (
              <source media="(max-width:767px)" srcSet={usableImage(mobileCover)} />
            )}
            {defaultCover && (
              <>
                <source type="image/avif" media="(max-width: 859px)" srcSet="/images/study-wide.avif" />
                <source type="image/avif" srcSet="/images/study-portrait.avif" />
              </>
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
          </div>
          <HomeRadio />
        </section>
        <div className="study-index">
          <section id="recent" className="home-first">
            <SectionTitle href="/archive" link="全部文章">
              推荐阅读
            </SectionTitle>
            {lead ? (
              <SeriesClusterCard lead={lead} companions={companions} />
            ) : (
              <Empty>暂时还没有公开文章。</Empty>
            )}
          </section>
          {!!projects.length && (
            <section className="study-projects">
              <SectionTitle href="/projects" link="全部项目">
                精选项目
              </SectionTitle>

              <div className="study-links">
                {projects.map((project) => (
                  <article key={project.id} title={project.description}>
                    <FolderGit2 aria-hidden="true" />
                    <div>
                      <h3>{project.name}</h3>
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
            </section>
          )}
        </div>
      </div>
      {!!journal.length && (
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
        </section>
      )}
      {!!albums.length && (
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
        </section>
      )}
      <section className="home-section">
        <SectionTitle>选一种夜色</SectionTitle>
        <ThemeStrip />
      </section>
    </div>
  );
}
