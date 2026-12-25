import { imageProps } from '@/lib/image-variants';
import Link from '@/components/SiteLink';
import { ArrowRight, ChevronLeft } from 'lucide-react';
import { prepareMarkdown } from '@/lib/markdown';
import { MahoyoLetter } from './MahoyoLetter';
import { Reader } from './Reader';
import { articleUrl, dateText, usableImage } from './data';
import 'katex/dist/katex.min.css';
import '@/styles/reading-fonts.css';
import '@/styles/article-font.css';
import '@/styles/content.css';
import '@/styles/legacy-reading.css';
type ArticleProps = {
  title: string;
  excerpt: string;
  source: string;
  url: string;
  slug?: string;
  date: Date;
  updated: Date;
  minutes: number;
  cover?: string;
  next?: { slug: string; title: string } | null;
  series?: string | null;
  tags?: { name: string; slug: string }[];
  kind: 'post' | 'essay';
};
export async function Article({
  title,
  excerpt,
  source,
  url,
  slug,
  date,
  updated,
  minutes,
  cover,
  next,
  series,
  tags = [],
  kind,
}: ArticleProps) {
  const document = await prepareMarkdown(source, title);
  const mahoyo = slug === 'mo-fa-shi-zhi-ye';
  const header = (
    <header className="article-heading">
      <Link className="content-back" href={kind === 'post' ? '/archive' : '/journal'}>
        <ChevronLeft size={15} />
        {kind === 'post' ? '文章归档' : '生活手记'}
      </Link>
      <h1>{title}</h1>
      {excerpt && <p>{excerpt}</p>}
      <div className="content-meta">
        <time dateTime={date.toISOString()}>{dateText(date)}</time>
        {dateText(updated) !== dateText(date) && <span>更新于 {dateText(updated)}</span>}
        <span>{source.replace(/\s/g, '').length.toLocaleString('zh-CN')} 字</span>
        <span>{minutes} 分钟阅读</span>
        {series && !tags.some((tag) => tag.name === series) && <span>{series}</span>}
        {tags.map((tag) => (
          <Link key={tag.slug} href={'/tags/' + encodeURIComponent(tag.slug)}>
            {tag.name}
          </Link>
        ))}
      </div>
    </header>
  );
  return (
    <div
      data-mahoyo={mahoyo || undefined}
      className={'content-wrap article-page' + (kind === 'post' ? ' legacy-article' : '')}
    >
      {kind !== 'post' && header}
      <Reader
        headings={document.headings}
        title={title}
        url={url}
        slug={slug}
        header={kind === 'post' ? header : undefined}
      >
        {usableImage(cover) && (
          <img
            className="article-cover"
            alt={title + '封面'}
            {...imageProps(cover!, 960, '(max-width:767px) 92vw, 720px')}
          />
        )}
        {mahoyo ? (
          <MahoyoLetter document={document} />
        ) : (
          <div
            className="prose reader-prose"
            dangerouslySetInnerHTML={{ __html: document.serialize(document.children) }}
          />
        )}
        <nav className="reading-exit" aria-label="继续阅读">
          <Link href={kind === 'post' ? '/archive' : '/journal'}>
            <ChevronLeft size={16} />
            {kind === 'post' ? '返回归档' : '返回生活手记'}
          </Link>
          {next && (
            <Link href={articleUrl(next.slug)}>
              <span>
                <small>同系列下一篇</small>
                {next.title}
              </span>
              <ArrowRight size={18} />
            </Link>
          )}
        </nav>
      </Reader>
    </div>
  );
}
