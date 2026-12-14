import Link from 'next/link';
export default function NotFound() {
  return (
    <main className="missing-page">
      <small>404</small>
      <h1>找不到这一页</h1>
      <p>这条记录可能已移动或还未公开。</p>
      <Link href="/">返回首页</Link>
      <Link href="/archive">
        去文章归档
      </Link>
    </main>
  );
}
