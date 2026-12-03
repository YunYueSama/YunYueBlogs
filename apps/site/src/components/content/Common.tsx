import '@/styles/content.css';
import Link from '@/components/SiteLink';
import { ArrowUpRight } from 'lucide-react';
import { articleUrl, dateText, dateOfPost, type PostCard } from './data';
export function PageTitle({
  children,
  description,
}: {
  children: React.ReactNode;
  description?: string;
}) {
  return (
    <header className="content-heading">
      <h1>{children}</h1>
      {description && <p>{description}</p>}
    </header>
  );
}
export function SectionTitle({
  children,
  href,
  link,
}: {
  children: React.ReactNode;
  href?: string;
  link?: string;
}) {
  return (
    <header className="section-title">
      <h2>{children}</h2>
      {href && (
        <Link href={href}>
          {link || '查看全部'}
          <ArrowUpRight size={16} />
        </Link>
      )}
    </header>
  );
}
export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="content-empty">{children}</p>;
}
export function PostRow({ post }: { post: PostCard }) {
  return (
    <article className="post-row">
      <time>{dateText(dateOfPost(post))}</time>
      <div>
        <h3>
          <Link href={articleUrl(post.slug)}>{post.title}</Link>
        </h3>
        <p>{post.excerpt}</p>
        <div className="content-meta">
          {post.tags.map((tag) => (
            <Link key={tag.slug} href={'/tags/' + encodeURIComponent(tag.slug)}>
              {tag.name}
            </Link>
          ))}
          <span>{post.readingTime} 分钟阅读</span>
        </div>
      </div>
      <Link aria-label={'阅读' + post.title} href={articleUrl(post.slug)}>
        <ArrowUpRight size={18} />
      </Link>
    </article>
  );
}
