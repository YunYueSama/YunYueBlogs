'use client';
import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Search, Upload, X } from 'lucide-react';
import { imageVariant } from '@/lib/image-variants';

type Media = { id: string; url: string; filename: string; size: number };
export function MediaPicker({ onSelect, label = '选择图片', disabled = false }: {
  onSelect: (url: string) => void; label?: string; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  function close() { setOpen(false); requestAnimationFrame(() => trigger.current?.focus()); }
  return <>
    <button ref={trigger} type="button" disabled={disabled} onClick={() => setOpen(true)}><ImagePlus size={16}/>{label}</button>
    {open && <PickerPanel onSelect={url => { close(); onSelect(url); }} close={close}/>}
  </>;
}

function PickerPanel({ onSelect, close }: { onSelect: (url: string) => void; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(''), [page, setPage] = useState(1);
  const [files, setFiles] = useState<Media[]>([]), [next, setNext] = useState(false);
  const [busy, setBusy] = useState(true), [uploading, setUploading] = useState(false);
  const [error, setError] = useState(''), [retry, setRetry] = useState(0);
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true); setError('');
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/admin/media?' + new URLSearchParams({ q: query, page: String(page) }), { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || '图片暂时无法读取。');
        if (!controller.signal.aborted) { setFiles(data.files); setNext(data.hasNext); }
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : '图片暂时无法读取。');
      } finally { if (!controller.signal.aborted) setBusy(false); }
    }, query ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, page, retry]);
  async function add(file: File) {
    setUploading(true); setError('');
    try {
      const form = new FormData(); form.set('file', file);
      const response = await fetch('/api/upload', { method: 'POST', body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '上传失败，请重试。');
      // The picker can be dismissed or another image chosen during upload.
      // The file still belongs to the library, not the now-closed editor slot.
      if (dialog.current?.open) onSelect(data.url);
    } catch (error) { setError(error instanceof Error ? error.message : '上传失败，请重试。'); }
    finally { setUploading(false); }
  }
  return <dialog ref={dialog} className="studio-media-picker" aria-label="选择素材"
    onChange={event=>event.stopPropagation()} onKeyDown={event=>{
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') event.preventDefault();
      if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault();
    }} onCancel={event=>{event.preventDefault();close();}}>
    <header><div><h2>选择图片</h2><small>复用已有素材，或上传一张新图片。</small></div><button type="button" aria-label="关闭素材选择" onClick={close}><X size={20}/></button></header>
    <div className="media-picker-tools">
      <label><Search size={16}/><input autoFocus aria-label="搜索素材" placeholder="搜索文件名" value={query} onChange={e => { setQuery(e.target.value); setPage(1); }}/></label>
      <button type="button" disabled={uploading} onClick={() => upload.current?.click()}><Upload size={16}/>{uploading ? '上传处理中…' : '上传图片'}</button>
      <input hidden ref={upload} type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" onChange={e => { const file=e.target.files?.[0]; if(file) void add(file); e.target.value=''; }}/>
    </div>
    {error && <p role="alert">{error} <button type="button" onClick={() => setRetry(v=>v+1)}>重试</button></p>}
    <div className="media-picker-grid" aria-busy={busy}>
      {busy ? <p role="status">正在读取素材…</p> : files.map(file => <button type="button" key={file.id} onClick={() => onSelect(file.url)}>
        <img loading="lazy" decoding="async" src={imageVariant(file.url,480)} alt="" width={160} height={120}/><span>{file.filename}</span><small>{Math.ceil(file.size/1024)} KB</small>
      </button>)}
      {!busy && !files.length && !error && <p>没有匹配的图片。可以上传，或换一个关键词。</p>}
    </div>
    <footer><span>第 {page} 页</span><div>{page>1 && <button type="button" onClick={()=>setPage(v=>v-1)}>上一页</button>}{next && <button type="button" onClick={()=>setPage(v=>v+1)}>下一页</button>}</div></footer>
  </dialog>;
}
