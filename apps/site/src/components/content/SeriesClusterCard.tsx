import Link from '@/components/SiteLink';
import { SnowNight } from './SnowNight';
import { ArrowRight, ArrowUpRight, Feather } from 'lucide-react';
import { articleUrl, dateOfPost, dateText, type PostCard } from './data';
import { BookmarkButton } from './BookmarkButton';

export function SeriesClusterCard({ lead, companions }: { lead: PostCard; companions: PostCard[] }) {
  const url = articleUrl(lead.slug);
  const mahoyo = lead.slug === 'mo-fa-shi-zhi-ye';
  const series = lead.seriesName && companions.every((p) => p.seriesName === lead.seriesName);
  return (
    <div className="series-cluster">
      <article className="study-lead">
        <div className="study-meta">
          {lead.seriesName && (
            <div className="study-series">
              {lead.seriesName}
              {lead.seriesOrder != null && '  /  第 ' + lead.seriesOrder + ' 篇'}
            </div>
          )}
          <time dateTime={dateOfPost(lead).toISOString()}>
            {dateText(dateOfPost(lead)).replaceAll('-', '.')}
          </time>
          <span>{lead.readingTime} 分钟阅读</span>
        </div>
        <h3>
          <Link href={url}>{lead.title}</Link>
          {mahoyo && <i lang="en">Witch on the Holy Night</i>}
        </h3>
        <SnowNight />
        <p>
          {mahoyo
            ? lead.excerpt.split(/(?<=[？，])/u).map((phrase, i) => <span key={i}>{phrase}</span>)
            : lead.excerpt}
        </p>
        <div className="study-read">
          <Link href={url}>
            阅读全文 <ArrowRight size={17} />
          </Link>
          <BookmarkButton url={url} title={lead.title} compact />
        </div>
      </article>
      {!!companions.length && (
        <section className="study-chapters">
          <h2>
            <Feather aria-hidden="true" size={19} />
            {series ? '同系列文章' : '最近文章'}
          </h2>
          {companions.map((post) => (
            <Link key={post.id} href={articleUrl(post.slug)}>
              <em>
                {series && post.seriesOrder != null
                  ? String(post.seriesOrder).padStart(2, '0')
                  : dateText(dateOfPost(post)).slice(5)}
              </em>
              <span>{post.title}</span>
              <ArrowUpRight size={17} />
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}
