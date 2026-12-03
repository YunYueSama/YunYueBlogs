'use client';
import { useEffect, useState } from 'react';
import Link from '@/components/SiteLink';
import { Bookmark, X } from 'lucide-react';
import { readBookmarks, saveBookmarks, type BookmarkEntry } from './bookmarks';
export function Library() {
  const [items, setItems] = useState<BookmarkEntry[] | null>(null);
  const [message, setMessage] = useState('');
  useEffect(() => {
    const refresh = () => {
      const snapshot = readBookmarks();
      setItems(snapshot.items);
      if (!snapshot.available) setMessage('浏览器暂时未允许访问本机收藏。');
    };
    refresh();
    window.addEventListener('storage', refresh);
    window.addEventListener('yunyue:bookmarks', refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('yunyue:bookmarks', refresh);
    };
  }, []);
  function write(next: BookmarkEntry[]) {
    setMessage(saveBookmarks(next) ? '收藏已更新。' : '浏览器未允许保存收藏。');
  }
  return (
    <section className="library-list">
      {items === null ? (
        <p>正在读取本机收藏…</p>
      ) : items.length ? (
        <>
          <header>
            <strong>{items.length} 篇收藏</strong>
            <button
              className="quiet-button"
              onClick={() => {
                if (confirm('清空这台浏览器的全部阅读收藏？')) write([]);
              }}
            >
              清空收藏
            </button>
          </header>
          {items.map((item) => (
            <article key={item.url}>
              <Bookmark size={18} />
              <Link href={item.url}>{item.title}</Link>
              <button
                aria-label={'移除' + item.title}
                onClick={() => write(readBookmarks().items.filter((row) => row.url !== item.url))}
              >
                <X size={16} />
              </button>
            </article>
          ))}
        </>
      ) : (
        <div className="content-empty">
          <p>还没有收藏。阅读文章时点「收藏」，就能从这里找回来。</p>
          <Link href="/archive">浏览文章 →</Link>
        </div>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
