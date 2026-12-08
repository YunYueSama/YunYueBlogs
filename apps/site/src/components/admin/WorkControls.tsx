'use client';
import { useState, useRef, useTransition, useEffect } from 'react';
import { togglePublished } from '@/actions/posts';
import { useRouter } from 'next/navigation';
import { Disc3, GripVertical, Pencil, X } from 'lucide-react';
import { setVisibility, reorder, usePhotoCover } from '@/actions/content';
export function Drawer({
  title,
  label,
  children,
}: {
  title: string;
  label?: string;
  children: React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()}>
        <Pencil size={14} />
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
          start(async () => {
            try {
              await reorder(kind, from, id, albumId);
              setMsg('');
            } catch {
              setMsg('排序未保存，请刷新后重试。');
            }
          });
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
          if (q) url.searchParams.set(name, q);
          else url.searchParams.delete(name);
          router.replace(url.pathname + url.search, { scroll: false });
        }, 320);
      }}
    />
  );
}
export function MediaTile({ url, name }: { url: string; name: string }) {
  const [size, setSize] = useState(''),
    d = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button className="media-thumb" aria-label={'放大' + name} onClick={() => d.current?.showModal()}>
        <img
          loading="lazy"
          alt={name}
          src={url}
          onLoad={(e) => setSize(e.currentTarget.naturalWidth + ' × ' + e.currentTarget.naturalHeight)}
        />
      </button>
      <small>{size}</small>
      <dialog className="studio-lightbox" ref={d} aria-label={name}>
        <button onClick={() => d.current?.close()}>关闭</button>
        <img alt={name} src={url} loading="lazy" />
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
  const [failed, setFailed] = useState(false);
  return (
    <span className="track-thumb">
      {url && !failed ? (
        <img src={url} alt="" loading="lazy" width="36" height="36" onError={() => setFailed(true)} />
      ) : (
        <Disc3 size={20} aria-hidden="true" />
      )}
    </span>
  );
}
