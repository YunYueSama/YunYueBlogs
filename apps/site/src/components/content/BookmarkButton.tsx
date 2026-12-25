'use client';
import { useEffect, useState } from 'react';
import { Bookmark, Check, Feather, Leaf, Sparkles } from 'lucide-react';
import { readBookmarks, saveBookmarks } from './bookmarks';

export function BookmarkButton({
  url,
  title,
  compact,
  notify,
}: {
  url: string;
  title: string;
  compact?: boolean;
  notify?: (message: string) => void;
}) {
  const [saved, setSaved] = useState(false);
  const [burst, setBurst] = useState(false);
  const [notice, setNotice] = useState('');
  const setMessage = notify ?? setNotice;
  useEffect(() => {
    const read = () => setSaved(readBookmarks().items.some((item) => item.url === url));
    read();
    window.addEventListener('yunyue:bookmarks', read);
    window.addEventListener('storage', read);
    return () => {
      window.removeEventListener('yunyue:bookmarks', read);
      window.removeEventListener('storage', read);
    };
  }, [url]);
  function toggleBookmark() {
    const { items, available } = readBookmarks();
    if (!available) {
      setMessage('浏览器未允许读取本机收藏。');
      return;
    }
    const exists = items.some((item) => item.url === url);
    const entries = items.filter((item) => item.url !== url);
    if (!exists) entries.unshift({ title, url, updatedAt: Date.now() });
    const written = saveBookmarks(entries);
    setBurst(written && !exists);
    setMessage(written ? (exists ? '已移出本机收藏。' : '已加入本机收藏。') : '浏览器未允许保存收藏。');
  }
  const label = saved ? '已收藏' : '收藏';
  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-pressed={saved}
        className="save-page"
        onClick={toggleBookmark}
      >
        {saved ? <Check /> : <Bookmark />}
        {!compact && label}
        {burst && (
          <span aria-hidden="true" className="bookmark-flight" onAnimationEnd={() => setBurst(false)}>
            <Sparkles />
            <Feather />
            <Leaf />
          </span>
        )}
      </button>
      {notice && <small role="status">{notice}</small>}
    </>
  );
}
