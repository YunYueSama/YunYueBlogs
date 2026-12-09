import { imageProps } from '@/lib/image-variants';
import Link from '@/components/SiteLink';
import { ArrowUpRight, Clock3 } from 'lucide-react';
import { HomeRadio } from '@/components/public/Player';
import { articleUrl, dateOfPost, dateText, realCover, type PostCard } from './data';

export function SeriesClusterCard({
  lead,
  companions,
}: {
  lead: PostCard;
  companions: PostCard[];
}) {
  const cover = realCover(lead);
  return (
    <div className="series-cluster">
      <article className="cluster-lead">
        <h3 className="cluster-title">
          <Link href={articleUrl(lead.slug)}>{lead.title}</Link>
        </h3>
        <div className="cluster-body">
          <div className="cluster-copy">
            <div className="content-meta">
              {lead.seriesName && (
                <span className="series-chip">
                  {lead.seriesName}
                  {lead.seriesOrder != null && ' · 第 ' + lead.seriesOrder + ' 篇'}
                </span>
              )}
              <time dateTime={dateOfPost(lead).toISOString()}>{dateText(dateOfPost(lead))}</time>
              <span>
                <Clock3 size={13} />
                {lead.readingTime} 分钟
              </span>
            </div>
            <p className="two-lines">{lead.excerpt}</p>
            <div className="content-tags">
              {lead.tags
                .map((tag) => (
                  <Link key={tag.slug} href={'/tags/' + encodeURIComponent(tag.slug)}>
                    {tag.name}
                  </Link>
                ))}
            </div>
          </div>
          {cover ? (
            <Link
              href={articleUrl(lead.slug)}
              className="cluster-cover"
              aria-label={'阅读' + lead.title}
            >
              <img {...imageProps(cover, 480, '(max-width:767px) 24vw, 20vw')} alt="" />
            </Link>
          ) : null}
        </div>
      </article>
      <div className="home-radio-mobile">
        <HomeRadio />
      </div>
      {!!companions.length && (
        <div className="cluster-siblings">
          {companions.map((post) => (
            <article key={post.id}>
              <span className="series-day">
                {post.seriesOrder != null
                  ? 'Day ' + post.seriesOrder
                  : dateText(dateOfPost(post)).slice(5)}
              </span>
              <div>
                <h3>
                  <Link href={articleUrl(post.slug)}>{post.title}</Link>
                </h3>
                <p>{post.excerpt}</p>
                <small>{post.readingTime} 分钟阅读</small>
              </div>
              <Link href={articleUrl(post.slug)} aria-label={'阅读' + post.title}>
                <ArrowUpRight size={17} />
              </Link>
            </article>
          ))}
        </div>
      )}
      <Link className="cluster-archive-link" href="/archive">
        全部文章 <ArrowUpRight size={14} />
      </Link>
    </div>
  );
}
