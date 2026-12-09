import Link from 'next/link';
import { ADMIN_PAGE_SIZE } from '@/lib/admin-pagination';

export function Pagination({ page, total, params = {}, size = ADMIN_PAGE_SIZE }: {
  page: number; total: number; params?: Record<string, string | undefined>; size?: number;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  const href = (target: number) => {
    const query = new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => !!entry[1]));
    query.set('page', String(target));
    return '?' + query;
  };
  return <nav className="studio-pagination" aria-label="列表分页">
    <span>共 {total} 项 · 第 {page} 页</span>
    <div>
      {page > 1 && <Link prefetch={false} href={href(page - 1)}>上一页</Link>}
      {page < pages && <Link prefetch={false} href={href(page + 1)}>下一页</Link>}
      {page > pages && <Link prefetch={false} href={href(1)}>返回第一页</Link>}
    </div>
  </nav>;
}
