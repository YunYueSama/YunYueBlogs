'use client';
import {
  createContext,
  startTransition,
  useActionState,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { CheckCircle2, RotateCcw, Save as SaveIcon } from 'lucide-react';
import { emptyState, type FormAction } from './fields';
const Pending = createContext(false);
const Notice = createContext<(message: string) => void>(() => {});
export const useStudioNotice = () => useContext(Notice);
export function StudioNotices({ children }: { children: React.ReactNode }) {
  const [text, setText] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const announce = useCallback((message: string) => {
    clearTimeout(timer.current);
    setText(message);
    timer.current = setTimeout(() => setText(''), 3200);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <Notice.Provider value={announce}>
      {children}
      {text && (
        <div className="studio-notice" role="status">
          <CheckCircle2 size={17} />
          {text}
        </div>
      )}
    </Notice.Provider>
  );
}
export function StudioForm({
  action,
  children,
  confirm,
  onSaved,
  onChange,
  editor,
  inlineSave = false,
  className = 'studio-stack',
}: {
  action: FormAction;
  children: React.ReactNode;
  confirm?: string;
  onSaved?: () => void;
  onChange?: () => void;
  editor?: { dirty: boolean; label: string; reset?: () => void; hint?: string };
  inlineSave?: boolean;
  className?: string;
}) {
  const form = useRef<HTMLFormElement>(null);
  const announce = useStudioNotice();
  const [edited, setEdited] = useState(false);
  const saving = useRef(false);
  const [state, submit, pending] = useActionState(async (previous: typeof emptyState, data: FormData) => {
    let result;
    try {
      result = await action(previous, data);
    } catch {
      return { ok: false, message: '保存未确认，请检查连接并刷新核对后重试。' };
    } finally {
      saving.current = false;
    }
    if (result.ok && data.has('id') && !data.get('id')) form.current?.reset();
    if (result.ok) {
      if (form.current?.closest('dialog')) announce(result.message);
      onSaved?.();
    }
    return result;
  }, emptyState);
  const hasEditor = !!editor;
  useEffect(() => {
    if (!hasEditor) return;
    const shortcut = (event: KeyboardEvent) => {
      const node = form.current;
      if (
        !node ||
        event.defaultPrevented ||
        event.isComposing ||
        !(event.ctrlKey || event.metaKey) ||
        event.key.toLowerCase() !== 's'
      )
        return;
      const modal = Array.from(document.querySelectorAll('dialog[open]')).at(-1);
      if (modal && !modal.contains(node)) return;
      if (!node.getClientRects().length) return;
      event.preventDefault();
      if (!event.repeat && !saving.current) node.requestSubmit();
    };
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, [hasEditor]);
  return (
    <form
      ref={form}
      action={submit}
      className={className}
      aria-busy={pending}
      onKeyDown={(event) => {
        if (!inlineSave || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
        event.preventDefault();
        if (!event.repeat && !event.nativeEvent.isComposing) event.currentTarget.requestSubmit();
      }}
      onChange={() => {
        setEdited(true);
        onChange?.();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (pending || saving.current || (confirm && !window.confirm(confirm))) return;
        const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
        saving.current = true;
        setEdited(false);
        startTransition(() => submit(data));
      }}
    >
      <Pending.Provider value={pending}>
        {editor ? (
          <>
            <div className="editor-fields" inert={pending}>
              {children}
            </div>
            <div className="studio-save-bar editor-save-row">
              <span
                role={state.message ? 'status' : undefined}
                aria-live="polite"
                className={state.message && !state.ok && !edited ? 'studio-error' : ''}
              >
                {pending
                  ? '正在保存…'
                  : !edited && state.message && (!state.ok || !editor.dirty)
                    ? state.message + (state.ok && editor.hint ? ' ' + editor.hint : '')
                    : editor.dirty
                      ? '有未保存的修改'
                      : editor.hint || '尚未修改'}
              </span>
              {editor.reset && editor.dirty && (
                <button type="button" disabled={pending} onClick={editor.reset}>
                  <RotateCcw size={15} />
                  放弃修改
                </button>
              )}
              <button className="studio-primary" disabled={pending} title="保存 (Ctrl / ⌘ + S)">
                <SaveIcon size={16} />
                {editor.label}
              </button>
            </div>
          </>
        ) : (
          children
        )}
      </Pending.Provider>
      {!editor && state.message && !edited && (
        <p className={state.ok ? 'studio-success' : 'studio-error'} role="status">
          {state.message}
        </p>
      )}
    </form>
  );
}
export function Save({
  children = '保存',
  danger = false,
  name,
  value,
}: {
  children?: React.ReactNode;
  danger?: boolean;
  name?: string;
  value?: string;
}) {
  const pending = useContext(Pending);
  return (
    <button
      name={name}
      value={value}
      disabled={pending}
      className={danger ? 'studio-danger' : 'studio-primary'}
    >
      {pending ? '正在处理…' : children}
    </button>
  );
}
export function CopyLink({ url }: { url: string }) {
  const [state, action] = useActionState(async () => {
    try {
      await navigator.clipboard.writeText(new URL(url, location.origin).href);
      return '已复制链接';
    } catch {
      return '复制失败，请选择下方链接复制。';
    }
  }, '');
  return (
    <form action={action}>
      <button className="studio-secondary">复制链接</button>
      {state && <span role="status">{state}</span>}
      {state.startsWith('复制失败') && (
        <input
          aria-label="素材链接"
          readOnly
          value={new URL(url, location.origin).href}
          onFocus={(e) => e.target.select()}
        />
      )}
    </form>
  );
}
