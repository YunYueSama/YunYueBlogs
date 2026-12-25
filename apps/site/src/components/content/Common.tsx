import '@/styles/content.css';
import Link from '@/components/SiteLink';
import { ArrowUpRight } from 'lucide-react';
import { articleUrl, dateText, dateOfPost, type PostCard } from './data';
const rooms = {
  library: '/manor/library-a6a22448.webp',
  dusk: '/manor/dusk-59e862f1.webp',
  salon: '/manor/salon-cce2ed75.webp',
};

export function PageTitle({
  children,
  description,
  room,
}: {
  children: React.ReactNode;
  description?: string;
  room?: keyof typeof rooms;
}) {
  return (
    <header className="content-heading" data-room={room}>
      {room && <img src={rooms[room]} alt="" width={640} height={361} loading="lazy" decoding="async" />}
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
export function PostList({ posts, chronological = true }: { posts: PostCard[]; chronological?: boolean }) {
  let previous = '';
  return posts.map((post) => {
    const month = dateText(dateOfPost(post)).slice(0, 7);
    const first = chronological && previous !== month;
    previous = month;
    return (
      <div key={post.id}>
        {first && <h2 className="post-month">{month.slice(0, 4)} 年 {Number(month.slice(5))} 月</h2>}
        <PostRow post={post} />
      </div>
    );
  });
}
function PostRow({ post }: { post: PostCard }) {
  return (
    <article className="post-row">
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
        </div>
      </div>
      <time dateTime={dateOfPost(post).toISOString()}>
        {dateText(dateOfPost(post))}<span>{post.readingTime} 分钟阅读</span>
      </time>
      <Link aria-label={'阅读' + post.title} href={articleUrl(post.slug)}>
        <ArrowUpRight size={18} />
      </Link>
    </article>
  );
}
