'use client';
import { createContext, useContext, useState, useRef, useTransition, useEffect } from 'react';
import { togglePublished } from '@/actions/posts';
import { useRouter } from 'next/navigation';
import { ArrowUp, ArrowDown, Disc3, GripVertical, Pencil, Upload, FileUp, X } from 'lucide-react';
import { setVisibility, reorder, usePhotoCover } from '@/actions/content';
import { StudioImage } from './StudioImage';
import { imageVariant } from '@/lib/image-variants';
import { mediaReferences, setMediaDeleted } from '@/actions/media-references';
import { CopyLink, useStudioNotice } from './Form';
export function Drawer({
  title,
  icon,
  label,
  children,
}: {
  title: string;
  icon?: "upload"|"file";
  label?: string;
  children: React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()}>
        {icon==="upload"?<Upload size={16}/>:icon==="file"?<FileUp size={16}/>:<Pencil size={14} />}
        {label || title}
      </button>
      <dialog aria-label={title} className="studio-drawer" ref={dialog}>
        <header>
          <h2>{title}</h2>
          <button type="button" aria-label="关闭" onClick={() => dialog.current?.close()}>
            <X size={18} />
          </button>
        </header>
        <div className="drawer-body">{children}</div>
      </dialog>
    </>
  );
}
export function Visibility({
  kind,
  id,
  value,
  label,
}: {
  kind: Parameters<typeof setVisibility>[0];
  id: string;
  value: boolean;
  label: string;
}) {
  const [pending, start] = useTransition(),
    [msg, setMsg] = useState('');
  return (
    <>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        disabled={pending}
        className="studio-switch"
        onClick={() =>
          start(async () => {
            try {
              const result = await setVisibility(kind, id, !value);
              setMsg(result.ok ? '' : result.message);
            } catch {
              setMsg('保存未确认，请刷新核对。');
            }
          })
        }
      >
        {label}
      </button>
      {msg && <small role="status">{msg}</small>}
    </>
  );
}
const OrderContext = createContext<{id:string;order:number}[]>([]);
export function OrderScope({entries,children}:{entries:{id:string;order:number}[];children:React.ReactNode}) {
  return <OrderContext.Provider value={entries}>{children}</OrderContext.Provider>;
}
export function Ordered({
  kind,
  id,
  albumId,
  children,
}: {
  kind: Parameters<typeof reorder>[0];
  id: string;
  albumId?: string;
  children: React.ReactNode;
}) {
  const [pending, start] = useTransition(),
    [msg, setMsg] = useState('');
  const entries=useContext(OrderContext);
  const index=entries.findIndex(entry=>entry.id===id);
  const move=(from:string,to:string)=>start(async()=>{
    try { await reorder(kind,from,to,albumId,entries);setMsg('顺序已保存'); }
    catch { setMsg('列表可能已变化，排序未保存，请刷新后重试。'); }
  });
  return (
    <article
      className="order-card"
      data-record={id}
      aria-busy={pending}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('text/studio-order')) e.preventDefault();
      }}
      onDrop={(e) => {
        const from = e.dataTransfer.getData('text/studio-order');
        if (from && from !== id) {
          e.preventDefault();
          if(!pending) move(from,id);
        }
      }}
    >
      <span
        draggable
        title="拖动调整顺序"
        className="order-grip"
        onDragStart={(e) => e.dataTransfer.setData('text/studio-order', id)}
      >
        <GripVertical size={16} />
      </span>
      {index >= 0 && <span className="order-steps">
        <button type="button" aria-label="上移" disabled={pending||index===0} onClick={()=>move(id,entries[index-1].id)}><ArrowUp size={14}/></button>
        <button type="button" aria-label="下移" disabled={pending||index===entries.length-1} onClick={()=>move(id,entries[index+1].id)}><ArrowDown size={14}/></button>
      </span>}
      {children}
      {msg && <small role="alert">{msg}</small>}
    </article>
  );
}
export function CoverButton({ albumId, id }: { albumId: string; id: string }) {
  const [pending, start] = useTransition(),
    [msg, setMsg] = useState('');
  return (
    <>
      <button
        disabled={pending}
        onClick={() =>
          start(async () => {
            try {
              await usePhotoCover(albumId, id);
              setMsg('已设为封面');
            } catch {
              setMsg('未保存，请重试');
            }
          })
        }
      >
        设为封面
      </button>
      <small role="status">{msg}</small>
    </>
  );
}
export function SearchInput({
  name = 'q',
  value = '',
  label,
}: {
  name?: string;
  value?: string;
  label: string;
}) {
  const router = useRouter(),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <input
      name={name}
      aria-label={label}
      placeholder={label}
      defaultValue={value}
      onChange={(e) => {
        if (timer.current) clearTimeout(timer.current);
        const q = e.target.value;
        timer.current = setTimeout(() => {
          const url = new URL(location.href);
          url.searchParams.delete('page');
          if (q) url.searchParams.set(name, q);
          else url.searchParams.delete(name);
          router.replace(url.pathname + url.search, { scroll: false });
        }, 320);
      }}
    />
  );
}
export function MediaTile({ id, url, name, deleted, sizeKb }: {
  id: string; url: string; name: string; deleted: boolean; sizeKb: number;
}) {
  const announce = useStudioNotice();
  const [pending, start] = useTransition();
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState('');
  const [opened,setOpened] = useState(false);
  const [references,setReferences] = useState<Awaited<ReturnType<typeof mediaReferences>> | null>(null);
  const [error,setError] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const [size, setSize] = useState(''),
    d = useRef<HTMLDialogElement>(null);
  async function loadReferences() {
    setError('');
    setReferences(null);
    try { setReferences(await mediaReferences(url)); }
    catch { setError('暂时无法核对引用，请重试。'); }
  }
  function open(confirm: boolean) {
    setFailure('');
    setOpened(true);
    setDeleting(confirm);
    d.current?.showModal();
    void loadReferences();
  }
  function change() {
    start(async () => {
      try {
        const result = await setMediaDeleted(id, !deleted);
        if (result.ok) {
          d.current?.close();
          announce(result.message);
        } else {
          setFailure(result.message);
          if (!deleted) void loadReferences();
        }
      } catch { setFailure('操作未确认，请刷新素材库核对。'); }
    });
  }
  return (
    <>
      <button ref={trigger} className="media-thumb" aria-label={'放大' + name} onClick={() => open(false)}>
        <img
          loading="lazy"
          alt={name}
          src={imageVariant(url,480)}
        />
      </button>
      <strong title={name}>{name}</strong>
      <span>{sizeKb} KB · {url.startsWith('https://tu.yunyuesama.cn/') ? '图床' : 'WebP'}</span>
      <div className="media-tile-actions">
        {!deleted && <CopyLink url={url}/>}
        <button type="button" disabled={pending} onClick={() => deleted ? change() : open(true)}>{deleted ? '恢复' : '删除'}</button>
      </div>
      {deleted && failure && <p role="alert">{failure}</p>}
      <dialog className="studio-lightbox" ref={d} aria-label={name} onClose={()=>{setOpened(false); trigger.current?.focus();}}>
        <button onClick={() => d.current?.close()}>关闭</button>
        {opened && <><h2>{name}</h2><img alt={name} src={url} onLoad={event=>setSize(event.currentTarget.naturalWidth+' × '+event.currentTarget.naturalHeight)}/><p>{size} · WebP</p>
          <section className="media-references"><h3>使用位置</h3>
            {error?<p role="alert">{error}<button type="button" onClick={()=>void loadReferences()}>重试</button></p>:references?references.length?<ul>{references.map(reference=><li key={reference.key}><a href={reference.href}>{reference.label}</a></li>)}</ul>:<p>未找到直接引用。</p>:<p role="status">正在核对引用…</p>}
          </section>
          {deleting && (references?.length ? <p>这张图仍在使用，请先更换以上内容的配图。</p> :
            <><p>从素材库和选图列表移除，原文件和链接保留，可在回收站恢复。</p>
            <button className="studio-danger" disabled={pending || !references} onClick={change}>移入回收站</button></>)}
          {failure && <p role="alert">{failure}</p>}</>}
      </dialog>
    </>
  );
}

export function PublishSwitch({ id, version, value }: { id: string; version: string; value: boolean }) {
  const [pending, start] = useTransition(),
    [msg, setMsg] = useState('');
  return (
    <div>
      <button
        className="studio-switch"
        role="switch"
        aria-checked={value}
        disabled={pending}
        onClick={() => {
          if (!window.confirm(value ? '将文章撤回为草稿？' : '将文章公开到博客？')) return;
          start(async () => {
            try {
              const r = await togglePublished(id, version, !value);
              setMsg(r.ok ? '' : r.message);
            } catch {
              setMsg('保存未确认，请刷新核对。');
            }
          });
        }}
      >
        {value ? '已公开' : '草稿'}
      </button>
      {msg && <small role="status">{msg}</small>}
    </div>
  );
}

export function FilterBar({
  children,
  active,
}: {
  children: React.ReactNode;
  active: { key: string; label: string; href: string }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className={'filter-wrap ' + (open ? 'filters-open' : '')}>
      <button type="button" aria-expanded={open} className="filter-toggle" onClick={() => setOpen(!open)}>
        筛选{active.length ? ' · ' + active.length : ''}
      </button>
      {children}
      <div className="filter-chips">
        {active.map((f) => (
          <a key={f.key} href={f.href} aria-label={'移除筛选 ' + f.label}>
            {f.label} ×
          </a>
        ))}
      </div>
    </div>
  );
}

export function TrackThumb({ url }: { url: string }) {
  return (
    <span className="track-thumb">
      <StudioImage url={url} music alt="" fallback={<Disc3 size={20} aria-hidden="true" />} />
    </span>
  );
}
