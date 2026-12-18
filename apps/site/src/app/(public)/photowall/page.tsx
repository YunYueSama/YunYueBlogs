import { imageProps, imageVariant } from '@/lib/image-variants';
import { prisma } from '@/lib/prisma';
import { Gallery } from '@/components/content/Gallery';
import { Empty, PageTitle } from '@/components/content/Common';
import { usableImage } from '@/components/content/data';
export const metadata = { title: '视觉档案' };
export default async function Page() {
  const albums = await prisma.album.findMany({
    include: { photos: { orderBy: [{ order: 'asc' }, { id: 'asc' }] } },
    orderBy: [{ order: 'asc' }, { id: 'asc' }],
  });
  const lead = albums.find(album=>album.featured) || albums[0];
  return (
    <div className="content-wrap collection-page gallery-page">
      <PageTitle
        description={
          albums.length +
          ' 本相册 · ' +
          albums.reduce((count, a) => count + a.photos.length, 0) +
          ' 幅影像'
        }
      >
        视觉档案
      </PageTitle>
      {lead ? (
        <>
          <a className="photo-feature" href={'#album-' + lead.slug}>
            {usableImage(lead.coverUrl || lead.photos[0]?.imageUrl) && (
              <img
                alt=""
                {...imageProps(lead.coverUrl || lead.photos[0].imageUrl, 960, '(max-width:767px) 92vw, 90vw')}
                fetchPriority="high"
              />
            )}
            <span>
              <small>精选相册</small>
              <strong>{lead.title}</strong>
            </span>
          </a>
          <nav className="chip-nav" aria-label="相册分组">
            {albums.map((album) => (
              <a key={album.id} href={'#album-' + album.slug}>
                {album.title} · {album.photos.length}
              </a>
            ))}
          </nav>
          {albums.map((album, index) => (
            <section className="album-section" id={'album-' + album.slug} key={album.id}>
              <span id={'album-' + index} aria-hidden="true" />
              <header>
                <h2>{album.title}</h2>
                <p>{album.description}</p>
              </header>
              {album.photos.length ? (
                <Gallery
                  label={album.title}
                  images={album.photos
                    .map((p) => ({
                      url: usableImage(p.imageUrl),
                      thumbnail: imageVariant(p.imageUrl, 480),
                      preview: imageVariant(p.imageUrl, 1440),
                      caption: p.caption || p.title,
                    }))
                    .filter((p) => p.url)}
                />
              ) : (
                <Empty>相册暂时没有照片。</Empty>
              )}
            </section>
          ))}
        </>
      ) : (
        <Empty>相册整理中。</Empty>
      )}
    </div>
  );
}
