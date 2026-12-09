'use client';

import Link from '@/components/SiteLink';
import { Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Dialog } from './Dialog';
import { useRouter } from 'next/navigation';

type Result = { title: string; url: string; description?: string; type?: string };
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter(), list = useRef<HTMLUListElement>(null);
  const cached = useRef(new Map<string, { at: number; results: Result[] }>());
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    try { const items = JSON.parse(sessionStorage.getItem('yunyue:recent-searches') || '[]');
      if (Array.isArray(items)) setRecent(items.filter(item=>typeof item==='string'&&item.length<=160).slice(0,5));
    } catch {}
  }, []);
  function remember() {
    const q = term.trim(); if (!q) return;
    const items = [q,...recent.filter(item=>item!==q)].slice(0,5); setRecent(items);
    try { sessionStorage.setItem('yunyue:recent-searches',JSON.stringify(items)); } catch {}
  }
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
    const previous = cached.current.get(q);
    if (previous && Date.now()-previous.at<30000) { setResults(previous.results);setState('done');return; }
    setState('loading');
    const wait = window.setTimeout(async () => {
      try {
        const response = await fetch('/api/search?q=' + encodeURIComponent(q), { signal: abort.signal });
        if (!response.ok) throw new Error();
        const data = (await response.json()) as { results: Result[] };
        if (!abort.signal.aborted) {
          if (cached.current.size>=20) cached.current.delete(cached.current.keys().next().value!);
          cached.current.set(q,{at:Date.now(),results:data.results});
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
            onKeyDown={event=>{
              const links=list.current?.querySelectorAll<HTMLAnchorElement>('a');
              if ((event.key==='ArrowDown'||event.key==='ArrowUp')&&links?.length) {event.preventDefault();links[event.key==='ArrowDown'?0:links.length-1]?.focus();}
              if(event.key==='Enter'&&results[0]){event.preventDefault();remember();setOpen(false);router.push(results[0].url);}
            }}
          />
          <kbd>Esc</kbd>
        </label>
        {!term && !!recent.length && <div className="shell-recent-searches" aria-label="最近搜索">{recent.map(query=><button type="button" key={query} onClick={()=>setTerm(query)}>{query}</button>)}</div>}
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
          <ul ref={list} className="shell-search-results" onKeyDown={event=>{
            if(!['ArrowDown','ArrowUp'].includes(event.key))return;
            const links=Array.from(list.current?.querySelectorAll<HTMLAnchorElement>('a')||[]),at=links.indexOf(document.activeElement as HTMLAnchorElement);
            if(at<0)return;event.preventDefault();const next=at+(event.key==='ArrowDown'?1:-1);if(next<0||next>=links.length)input.current?.focus();else links[next].focus();
          }}>
            {results.map((r) => (
              <li key={r.url}>
                <Link href={r.url} onClick={() => {remember();setOpen(false);}}>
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
