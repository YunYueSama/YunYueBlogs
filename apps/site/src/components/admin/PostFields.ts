export type PostFields = {
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  coverImage: string;
  hideCoverInDetail: boolean;
  seriesName: string;
  seriesOrder: string;
  category: string;
  tags: string;
  featured: boolean;
  pinned: boolean;
  published: boolean;
};
export const blankPost: PostFields = {
  title: '',
  slug: '',
  excerpt: '',
  content: '',
  coverImage: '',
  hideCoverInDetail: false,
  seriesName: '',
  seriesOrder: '',
  category: '',
  tags: '',
  featured: false,
  pinned: false,
  published: false,
};
export const fieldLabels: Record<keyof PostFields, string> = {
  title: '标题',
  slug: '地址标识',
  excerpt: '摘要',
  content: '正文',
  coverImage: '封面',
  hideCoverInDetail: '详情页隐藏封面',
  seriesName: '系列',
  seriesOrder: '系列顺序',
  category: '分类',
  tags: '标签',
  featured: '精选',
  pinned: '置顶',
  published: '公开',
};
type PostRow = Omit<PostFields, 'tags' | 'category' | 'seriesName' | 'seriesOrder'> & {
  tags: { name: string }[];
  category: { name: string } | null;
  seriesName: string | null;
  seriesOrder: number | null;
};
export function editorFields(post: PostRow): PostFields {
  return {
    title: post.title,
    slug: post.slug,
    content: post.content,
    excerpt: post.excerpt,
    coverImage: post.coverImage,
    hideCoverInDetail: post.hideCoverInDetail,
    category: post.category?.name || '',
    seriesName: post.seriesName || '',
    seriesOrder: post.seriesOrder?.toString() || '',
    tags: post.tags.map((t) => t.name).join('，'),
    pinned: post.pinned,
    featured: post.featured,
    published: post.published,
  };
}
