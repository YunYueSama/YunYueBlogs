'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { listPostDrafts } from './drafts';
export function OfflineList() {
  const [items, setItems] = useState<Awaited<ReturnType<typeof listPostDrafts>>>([]);
  useEffect(() => {
    listPostDrafts()
      .then(setItems)
      .catch(() => {});
  }, []);
  if (!items.length) return null;
  return <section className="pending-drafts"><h2>本机未同步</h2>{items.map((d) => (
    <Link key={d.key} className="studio-row" href={'/admin/posts/' + encodeURIComponent(d.key.slice(5))}>
      <strong>{d.fields.title || '未命名文稿'}</strong>
      <small>本机草稿 · {new Date(d.savedAt).toLocaleString('zh-CN')}</small>
    </Link>
  ))}</section>;
}
