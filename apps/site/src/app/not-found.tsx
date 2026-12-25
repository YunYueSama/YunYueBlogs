import Link from 'next/link';
export default function NotFound() {
  return (
    <main className="missing-page">
      <img src="/manor/yard-ea1da64f.webp" width="800" height="451" alt="冬日洋馆后院的小路" />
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
