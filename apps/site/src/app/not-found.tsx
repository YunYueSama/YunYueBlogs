import Link from 'next/link';
export default function NotFound() {
  return (
    <main style={{ maxWidth: 720, margin: '16vh auto', padding: 24 }}>
      <h1 style={{ fontSize: '2rem' }}>找不到这一页</h1>
      <p>这条记录可能已移动或还未公开。</p>
      <Link href="/archive" style={{ color: 'var(--accent)' }}>
        去文章归档
      </Link>
    </main>
  );
}
