import Link from '@/components/SiteLink';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { articleUrl, dateOfPost, dateText, type PostCard } from './data';
import { BookmarkButton } from './BookmarkButton';

export function SeriesClusterCard({ lead, companions }: { lead: PostCard; companions: PostCard[] }) {
  const url = articleUrl(lead.slug);
  const series = lead.seriesName && companions.every((p) => p.seriesName === lead.seriesName);
  return (
    <div className="series-cluster">
      <article className="study-lead">
        {lead.seriesName && (
          <div className="study-series">
            {lead.seriesName}
            {lead.seriesOrder != null && '  /  第 ' + lead.seriesOrder + ' 篇'}
          </div>
        )}
        <h3>
          <Link href={url}>{lead.title}</Link>
        </h3>
        <p>{lead.excerpt}</p>
        <div className="study-read">
          <Link href={url}>
            阅读全文 <ArrowRight size={17} />
          </Link>
          <time dateTime={dateOfPost(lead).toISOString()}>{dateText(dateOfPost(lead))}</time>
          <span>{lead.readingTime} 分钟阅读</span>
          <BookmarkButton url={url} title={lead.title} compact />
        </div>
      </article>
      {!!companions.length && (
        <section className="study-chapters">
          <h2>{series ? '同系列文章' : '最近文章'}</h2>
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
