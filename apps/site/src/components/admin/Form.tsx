'use client';
import { createContext, startTransition, useActionState, useContext, useRef } from 'react';
import { emptyState, type FormAction } from './fields';
const Pending = createContext(false);
export function StudioForm({
  action,
  children,
  confirm,
  onSaved,
  onChange,
  className = 'studio-stack',
}: {
  action: FormAction;
  children: React.ReactNode;
  confirm?: string;
  onSaved?: () => void;
  onChange?: () => void;
  className?: string;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [state, submit, pending] = useActionState(async (previous: typeof emptyState, data: FormData) => {
    let result;
    try {
      result = await action(previous, data);
    } catch {
      return { ok: false, message: '保存未确认，请检查连接并刷新核对后重试。' };
    }
    if (result.ok && data.has('id') && !data.get('id')) form.current?.reset();
    if (result.ok) onSaved?.();
    return result;
  }, emptyState);
  return (
    <form
      ref={form}
      action={submit}
      className={className}
      onChange={onChange}
      onSubmit={(event) => {
        event.preventDefault();
        if (pending || (confirm && !window.confirm(confirm))) return;
        const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
        startTransition(() => submit(data));
      }}
    >
      <Pending.Provider value={pending}>{children}</Pending.Provider>
      {state.message && (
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
