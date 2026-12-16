import { useEffect, useRef, useState } from 'react';
import { readRobinText } from '@/lib/robin-stream';

export type ChatTurn = {
  role: 'user' | 'assistant';
  content: string;
  link?: { title: string; url: string };
  mode?: string;
};
type Exchange = { question: string; reply: string; interruption?: string };
type Preferences = { tone: string; spoilers: boolean };

function restoreHistory(): ChatTurn[] {
  try {
    const saved = JSON.parse(sessionStorage.getItem('robin-chat-v1') || '[]');
    if (Array.isArray(saved))
      return saved
        .filter(t => t && ['user', 'assistant'].includes(t.role) && typeof t.content === 'string')
        .slice(-12)
        .map(({ role, content, mode, link }) => ({
          role, content, mode,
          // Session data can be edited. Restore only the site's single-segment navigation links.
          link: typeof link?.title === 'string' && typeof link.url === 'string' && /^\/[a-z-]+$/.test(link.url) ? link : undefined,
        }));
  } catch { /* Storage may be disabled. */ }
  return [];
}

function restorePreferences(): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem('robin-preferences-v1') || '{}');
    return { tone: saved.tone === 'clear' ? 'clear' : 'lively', spoilers: saved.spoilers === true };
  } catch {
    return { tone: 'lively', spoilers: false };
  }
}

export function useRobinChat(open: boolean) {
  const [history, setHistory] = useState(restoreHistory);
  const [preferences, setPreferences] = useState(restorePreferences);
  const [input, setInput] = useState('');
  const [exchange, setExchange] = useState<Exchange | null>(null);
  const current = useRef<AbortController | null>(null);
  const busy = !!exchange && !exchange.interruption;

  useEffect(() => {
    if (!open && current.current) {
      current.current.abort();
      current.current = null;
      setInput(draft => draft || exchange?.question || '');
      setExchange(null);
    }
  }, [open, exchange]);
  useEffect(() => () => current.current?.abort(), []);

  function savePreferences(next: Preferences) {
    setPreferences(next);
    try { localStorage.setItem('robin-preferences-v1', JSON.stringify(next)); }
    catch { /* Preferences remain available until reload. */ }
  }

  function store(turns: ChatTurn[]) {
    const next = turns.slice(-12);
    setHistory(next);
    setExchange(null);
    try { sessionStorage.setItem('robin-chat-v1', JSON.stringify(next)); }
    catch { /* Continue in memory. */ }
  }

  function stop() {
    current.current?.abort();
    current.current = null;
    setExchange(item => item && { ...item, interruption: '已停止回复' });
  }

  async function submit(retry = false) {
    const question = retry ? exchange?.question : input.trim();
    if (!question || current.current) return;
    const abort = new AbortController();
    current.current = abort;
    if (!retry) setInput('');
    setExchange({ question, reply: '' });
    let reply = '';
    let frame = 0;
    let failure = '连接中断了，请重新发送。';
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'text/event-stream, application/json' },
        signal: abort.signal,
        body: JSON.stringify({
          message: question,
          history: history.slice(-6).map(({ role, content }) => ({ role, content })),
          path: window.location.pathname,
          ...preferences,
        }),
      });
      let answer: ChatTurn;
      if (response.ok && response.body && response.headers.get('content-type')?.includes('text/event-stream')) {
        for await (const delta of readRobinText(response.body)) {
          reply += delta;
          // One visual update per frame, without an artificial typewriter delay.
          if (!frame) frame = requestAnimationFrame(() => {
            frame = 0;
            if (current.current === abort) setExchange({ question, reply });
          });
        }
        answer = { role: 'assistant', content: reply.trim() };
      } else {
        const data = await response.json();
        if (!response.ok || typeof data.reply !== 'string' || !data.reply.trim()) {
          failure = typeof data.error === 'string' ? data.error : '没有收到完整回复。';
          throw new Error('invalid_reply');
        }
        answer = { role: 'assistant', content: data.reply, link: data.link, mode: data.mode };
      }
      if (current.current === abort) store([...history, { role: 'user', content: question }, answer]);
    } catch {
      if (current.current === abort) setExchange({ question, reply, interruption: failure });
    } finally {
      cancelAnimationFrame(frame);
      if (current.current === abort) current.current = null;
    }
  }

  return {
    history, exchange, busy, input, setInput, preferences, savePreferences,
    submit, stop, clear: () => store([]),
  };
}
