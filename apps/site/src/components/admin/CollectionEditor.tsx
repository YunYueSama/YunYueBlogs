'use client';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Pencil, Plus, X } from 'lucide-react';
import { journalRecord } from '@/actions/collection-editor';
import { useUnsavedNavigation } from './useUnsavedNavigation';
import type { CollectionKind } from '@/actions/content';
const prepare = () => import('./CollectionForm');
const CollectionForm = dynamic(prepare, { loading: Loading });
function Loading() {
  return (
    <div className="editor-loading" role="status" aria-label="正在准备编辑器">
      <i />
      <i />
      <i />
    </div>
  );
}
type Item = Record<string, unknown>;
type EditorProps = {
  kind: Exclude<CollectionKind, 'music'>;
  id?: string;
  title: string;
  label?: string;
  initial?: Item;
  albums?: [string, string][];
};
export function CollectionEditor({ label = '编辑', ...props }: EditorProps) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  function close() {
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  }
  return (
    <>
      <button
        ref={trigger}
        type="button"
        onPointerEnter={prepare}
        onFocus={prepare}
        onClick={() => setOpen(true)}
      >
        {props.id || props.initial?.id ? <Pencil size={15} /> : <Plus size={16} />}
        {label}
      </button>
      {open && <EditorPanel {...props} close={close} />}
    </>
  );
}
function EditorPanel({ kind, id, title, initial = {}, close, albums }: EditorProps & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [item, setItem] = useState<Item | null>(id ? null : initial),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [version, setVersion] = useState(0);
  useUnsavedNavigation(dirty);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (!id) return;
    let active = true;
    setError('');
    journalRecord(id)
      .then((data) => {
        if (active) setItem(data);
      })
      .catch(() => {
        if (active) setError('内容暂时无法读取，请重试。');
      });
    return () => {
      active = false;
    };
  }, [id, kind, retry]);
  function discard() {
    return (
      !dialog.current?.querySelector('form[aria-busy=true]') &&
      (!dirty || window.confirm('放弃这次未保存的修改？'))
    );
  }
  function leave() {
    if (discard()) close();
  }
  return (
    <dialog
      ref={dialog}
      className="studio-drawer collection-drawer"
      data-editor={kind}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button type="button" aria-label="关闭" onClick={leave}>
          <X size={18} />
        </button>
      </header>
      <div className="drawer-body">
        {error ? (
          <p role="alert">
            {error}
            <button type="button" onClick={() => setRetry((v) => v + 1)}>
              重试
            </button>
          </p>
        ) : item ? (
          <CollectionForm
            key={version}
            kind={kind}
            item={item}
            albums={albums}
            dirty={dirty}
            changed={() => setDirty(true)}
            saved={close}
            reset={() => {
              if (discard()) {
                setDirty(false);
                setVersion((v) => v + 1);
              }
            }}
          />
        ) : (
          <Loading />
        )}
      </div>
    </dialog>
  );
}
