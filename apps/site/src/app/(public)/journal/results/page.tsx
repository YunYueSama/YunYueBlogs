import Link from '@/components/SiteLink';
import { imageProps, imageVariant } from '@/lib/image-variants';
import { prisma } from '@/lib/prisma';
import { Empty, PageTitle } from '@/components/content/Common';
import { Gallery } from '@/components/content/Gallery';
import { Markdown } from '@/components/content/Markdown';
import { dateText, essayUrl, jsonList, param, usableImage, type Query } from '@/components/content/data';
export const metadata = { title: '生活手记' };
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const input = param((await searchParams).type);
  const type = ['moment', 'essay'].includes(input) ? input : '';
  const rows = await prisma.journalEntry.findMany({
    where: { published: true, ...(type ? { type } : {}) },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  return (
    <div className="content-wrap collection-page narrow-page">
      <PageTitle room="dusk" description="长一点是随笔，短一点是值得留住的日常。">生活手记</PageTitle>
      <nav className="chip-nav" aria-label="手记类型">
        {[
          ['', '全部'],
          ['moment', '短动态'],
          ['essay', '长随笔'],
        ].map(([value, label]) => (
          <Link
            key={label}
            href={value ? '/journal?type=' + value : '/journal'}
            aria-current={type === value ? 'page' : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
      <div className="journal-timeline">
        {rows.map((row) => {
          const imgs = jsonList<string>(row.images).map(usableImage).filter(Boolean);
          return (
            <article key={row.id} className="journal-entry" id={'entry-' + row.id}>
              <time>{dateText(row.createdAt)}</time>
              <div className="journal-paper">
                <div className="content-meta">
                  <span>{row.type === 'essay' ? '长随笔' : '短动态'}</span>
                  {row.mood && <span>{row.mood}</span>}
                </div>
                {row.type === 'essay' ? (
                  <>
                    <h2>
                      <Link href={essayUrl(row.slug)}>{row.title || '一篇随笔'}</Link>
                    </h2>
                    <p>{row.excerpt}</p>
                    <Link className="content-back" href={essayUrl(row.slug)}>
                      阅读随笔 →
                    </Link>
                  </>
                ) : (
                  <>
                    <Markdown source={row.content} />
                    <Gallery
                      compact
                      label={row.title || '日常配图'}
                      images={imgs.map((url) => ({
                        url,
                        thumbnail: imageVariant(url, 480),
                        preview: imageVariant(url, 1440),
                        caption: '',
                      }))}
                    />
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {!rows.length && <Empty>这一类手记暂时没有公开记录。</Empty>}
    </div>
  );
}
