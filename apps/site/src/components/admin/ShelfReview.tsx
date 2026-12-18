'use client';
import { useState, useTransition } from 'react';
import { ThemeSelect } from '../ThemeSelect';
import { reviewShelf } from '@/actions/bangumi';
export function ShelfReview({
  id,
  status,
  score,
  comment,
  options,
}: {
  id: string;
  status: string;
  score: number;
  comment: string;
  options: [string, string][];
}) {
  const [pending, start] = useTransition(),
    [msg, setMsg] = useState('');
  function save(key: string, v: string) {
    const form = new FormData();
    form.set('id', id);
    form.set('attr', key);
    form.set(key, v);
    form.set('manualReview', 'on');
    start(async () => {
      try {
        const r = await reviewShelf({ ok: false, message: '' }, form);
        setMsg(r.message);
      } catch {
        setMsg('保存未确认，请重试。');
      }
    });
  }
  return (
    <div className="studio-stack">
      <div className="studio-actions">
        <ThemeSelect
          disabled={pending}
          label="观看状态"
          value={status}
          options={options}
          onValueChange={(v) => save('status', v)}
        />
        <ThemeSelect
          disabled={pending}
          label="评分"
          value={String(score)}
          options={[...new Set([score, ...Array.from({ length: 11 }, (_, i) => i)])]
            .sort((a, b) => a - b)
            .map((n) => [String(n), n + ' 分'])}
          onValueChange={(v) => save('score', v)}
        />
      </div>
      <form
        className="studio-actions"
        onSubmit={(e) => {
          e.preventDefault();
          save('comment', String(new FormData(e.currentTarget).get('comment') || ''));
        }}
      >
        <input name="comment" aria-label="短评" defaultValue={comment} placeholder="写短评，回车保存"
          disabled={pending} onInput={()=>setMsg('有未保存的修改')} onKeyDown={event=>{
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}/>
        <button disabled={pending}>保存短评</button>
      </form>
      <small role="status">{pending ? '正在保存…' : msg}</small>
    </div>
  );
}
