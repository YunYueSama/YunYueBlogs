'use client';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Pencil, X } from 'lucide-react';
import { collectionRecord } from '@/actions/collection-editor';
import type { CollectionKind } from '@/actions/content';
const CollectionForm = dynamic(() => import('./CollectionForm'), { loading: () => <p role="status">正在准备编辑器…</p> });
type Item = Record<string, unknown>;

export function CollectionEditor({ kind, id, title, label = '编辑', initial = {} }: {
  kind: Exclude<CollectionKind, 'music'>; id?: string; title: string; label?: string; initial?: Item;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  function close() { setOpen(false); requestAnimationFrame(() => trigger.current?.focus()); }
  return <><button ref={trigger} type="button" onClick={() => setOpen(true)}><Pencil size={14}/>{label}</button>
    {open && <EditorPanel kind={kind} id={id} title={title} initial={initial} close={close}/>}
  </>;
}
function EditorPanel({ kind, id, title, initial, close }: {
  kind: Exclude<CollectionKind, 'music'>; id?: string; title: string; initial: Item; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [item, setItem] = useState<Item | null>(id ? null : initial), [error, setError] = useState(''), [retry, setRetry] = useState(0);
  const dirty = useRef(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    if (!id) return;
    let active = true;
    setError('');
    collectionRecord(kind, id).then(data => { if(active) setItem(data); }).catch(() => { if(active) setError('内容暂时无法读取，请重试。'); });
    return () => { active = false; };
  }, [id, kind, retry]);
  function leave() { if (!dirty.current || window.confirm('放弃这次未保存的修改？')) close(); }
  return <dialog ref={dialog} className="studio-drawer" aria-label={title} onCancel={event=>{event.preventDefault();leave();}}>
    <header><h2>{title}</h2><button type="button" aria-label="关闭" onClick={leave}><X size={18}/></button></header>
    <div className="drawer-body" onChange={()=>{dirty.current=true;}} onInput={()=>{dirty.current=true;}}>
      {error ? <p role="alert">{error}<button type="button" onClick={()=>setRetry(v=>v+1)}>重试</button></p> : item ? <CollectionForm kind={kind} item={item} changed={()=>{dirty.current=true;}} saved={()=>{dirty.current=false;close();}}/> : <p role="status">正在读取内容…</p>}
    </div>
  </dialog>;
}
