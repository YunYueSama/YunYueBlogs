'use client';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { bulkUpdatePosts } from '@/actions/posts';
import { PublishSwitch } from './WorkControls';
import { ThemeSelect } from '../ThemeSelect';
import {StudioImage} from './StudioImage';
import {FileText} from 'lucide-react';

type Row = { id: string; title: string; slug: string; coverImage: string; views: number; pinned: boolean; featured: boolean; published: boolean; version: string; seriesName: string | null };
export function PostList({ rows, categories, showViews, listQuery }: { listQuery: string; rows: Row[]; categories: [string,string][]; showViews: boolean }) {
  const [selected, setSelected] = useState<string[]>([]), [kind, setKind] = useState('category'), [categoryId, setCategory] = useState('');
  const [message, setMessage] = useState(''), [pending, start] = useTransition();
  function toggle(id: string) { setSelected(list => list.includes(id) ? list.filter(item => item !== id) : [...list,id]); }
  function apply() {
    if (kind === 'draft' && !window.confirm(`将本页选中的 ${selected.length} 篇文章撤回为草稿？公开页面和搜索将不再展示，内容保留。`)) return;
    start(async () => {
      try {
        const result = await bulkUpdatePosts(rows.filter(row => selected.includes(row.id)).map(row => ({id:row.id,version:row.version})),
          kind === 'category' ? {kind:'category',categoryId} : {kind:'published',published:kind==='public'});
        setMessage(result.message); if (result.ok) setSelected([]);
      } catch { setMessage('更新未确认，请刷新核对后重试。'); }
    });
  }
  if (!rows.length) return <p>没有符合条件的文稿。<Link href="/admin/posts">清空筛选</Link>，或<Link href={'/admin/posts/new'+listQuery}>开始写作</Link>。</p>;
  return <>
    <div className="studio-bulk-tools">
      <label className="studio-check"><input type="checkbox" aria-label="选择本页文章" disabled={pending} checked={selected.length===rows.length} onChange={event=>setSelected(event.target.checked?rows.map(row=>row.id):[])}/>本页 {selected.length}/{rows.length}</label>
      {!!selected.length && <><ThemeSelect label="批量整理方式" value={kind} onValueChange={setKind} options={[["category","调整分类"],["public","公开文章"],["draft","撤回为草稿"]]}/>
        {kind==='category' && <ThemeSelect label="批量分类" value={categoryId} onValueChange={setCategory} options={[["","未分类"],...categories]}/>}
        <button type="button" disabled={pending} onClick={apply}>{pending?'正在保存…':`应用到 ${selected.length} 篇`}</button></>}
      {message&&<small role="status">{message}</small>}
    </div>
    <div className="studio-list studio-post-list">{rows.map(row=><div className="studio-row" key={row.id}>
      <input type="checkbox" aria-label={'选择 '+row.title} checked={selected.includes(row.id)} disabled={pending} onChange={()=>toggle(row.id)}/>
      <Link prefetch={false} href={'/admin/posts/'+row.id+listQuery}>
        <span className="post-thumb"><StudioImage url={row.coverImage} alt="" fallback={<FileText size={18}/>}/></span>
        <span><strong>{row.pinned?'⌖ ':row.featured?'☆ ':''}{row.title}</strong>{row.seriesName&&<small>{row.seriesName}</small>}</span>
      </Link>
      <PublishSwitch id={row.id} version={row.version} value={row.published}/>
      {row.published&&<Link className="post-preview-link" prefetch={false} href={'/posts/'+encodeURIComponent(row.slug)}>预览 ↗</Link>}
      {showViews&&<small>{row.views} 次浏览</small>}<time>{new Date(row.version).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'})}</time>
    </div>)}</div>
  </>;
}
