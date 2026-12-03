'use client';

import Link from '@/components/SiteLink';
import { Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Dialog } from './Dialog';

type Result = { title: string; url: string; description?: string; type?: string };
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);
  useEffect(() => {
    const q = term.trim();
    if (!open || !q) {
      setResults([]);
      setState('idle');
      return;
    }
    const abort = new AbortController();
    setState('loading');
    const wait = window.setTimeout(async () => {
      try {
        const response = await fetch('/api/search?q=' + encodeURIComponent(q), { signal: abort.signal });
        if (!response.ok) throw new Error();
        const data = (await response.json()) as { results: Result[] };
        if (!abort.signal.aborted) {
          setResults(data.results);
          setState('done');
        }
      } catch {
        if (!abort.signal.aborted) setState('error');
      }
    }, 130);
    return () => {
      abort.abort();
      window.clearTimeout(wait);
    };
  }, [term, open]);
  return (
    <>
      <button
        type="button"
        title="搜索 (⌘K / Ctrl K)"
        className="shell-icon"
        aria-label="搜索全站"
        onClick={() => setOpen(true)}
      >
        <Search />
      </button>
      <Dialog title="搜索全站" open={open} close={() => setOpen(false)}>
        <label className="shell-search">
          <Search size={19} />
          <input
            ref={input}
            type="search"
            maxLength={160}
            value={term}
            placeholder="搜索文章、生活和项目"
            aria-label="搜索关键词"
            onChange={(e) => setTerm(e.target.value)}
          />
          <kbd>Esc</kbd>
        </label>
        <p role="status" className="shell-status">
          {state === 'loading'
            ? '正在搜索…'
            : state === 'error'
              ? '搜索暂时不可用，请重新输入关键词。'
              : state === 'done'
                ? results.length
                  ? '找到 ' + results.length + ' 条结果'
                  : '没有找到相关内容，换个关键词试试。'
                : '输入标题或关键词。'}
        </p>
        {state === 'done' && (
          <ul className="shell-search-results">
            {results.map((r) => (
              <li key={r.url}>
                <Link href={r.url} onClick={() => setOpen(false)}>
                  <strong>{r.title}</strong>
                  {r.description && <small>{r.description}</small>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Dialog>
    </>
  );
}
