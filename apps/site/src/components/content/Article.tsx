import { imageProps } from '@/lib/image-variants';
import Link from '@/components/SiteLink';
import { ChevronLeft } from 'lucide-react';
import { renderMarkdown } from '@/lib/markdown';
import { Reader } from './Reader';
import { dateText, usableImage } from './data';
import 'katex/dist/katex.min.css';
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
  series,
  tags = [],
  kind,
}: ArticleProps) {
  const { html, headings } = await renderMarkdown(source);
  const header = (
<header className="article-heading">
        <Link className="content-back" href={kind === 'post' ? '/archive' : '/journal'}>
          <ChevronLeft size={15} />
          {kind === 'post' ? '文章归档' : '生活手记'}
        </Link>
        {kind === 'post' && <p className="article-eyebrow">Research note / {dateText(date)}</p>}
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
    <div className={"content-wrap article-page" + (kind === 'post' ? ' legacy-article' : '')}>
      {kind !== 'post' && header}
      <Reader headings={headings} title={title} url={url} slug={slug} header={kind === 'post' ? header : undefined} overview={kind === 'post' ? excerpt || '一篇来自个人知识库的公开记录。' : undefined}>
        {usableImage(cover) && (
          <img
            className="article-cover"
            alt={title + '封面'}
            {...imageProps(cover!, 960, '(max-width:767px) 92vw, 720px')}
          />
        )}
        <div className="prose reader-prose" dangerouslySetInnerHTML={{ __html: html }} />
      </Reader>
    </div>
  );
}
