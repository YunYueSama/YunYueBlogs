'use client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { usePublicPath } from './usePublicPath';
import portraits from '@/lib/generated-theme-portraits.json';
import { useTheme, type Theme } from './ThemeSwitcher';
import {
  mahoyoScenes,
  mahoyoQuoteAttribution,
  mahoyoQuoteLanguage,
  pickMahoyoQuote,
  type MahoyoQuote,
} from './mahoyo-scenes';
import { parseHitokoto, type HitokotoQuote } from './hitokoto';
import { ChevronDown, RefreshCw } from 'lucide-react';

let request: Promise<HitokotoQuote | null> | undefined;
let requestedAt = 0;
const quoteKey = 'yunyue:hitokoto:restored:v1';
function loadQuote() {
  if (request && Date.now() - requestedAt < 3600000) return request;
  requestedAt = Date.now();
  request = (async () => {
    try {
      const q = JSON.parse(sessionStorage.getItem(quoteKey) || 'null');
      if (
        q &&
        typeof q.text === 'string' &&
        q.text.length <= 160 &&
        typeof q.source === 'string' &&
        typeof q.href === 'string' &&
        new URL(q.href).origin === 'https://hitokoto.cn' &&
        Date.now() - q.cachedAt < 3600000
      )
        return q as HitokotoQuote;
    } catch {}
    try {
      const r = await fetch('https://v1.hitokoto.cn/?encode=json&c=a&c=d&c=i&c=k&max_length=24', {
        credentials: 'omit',
        signal: AbortSignal.timeout(3500),
      });
      if (!r.ok) return null;
      const q = parseHitokoto(await r.json());
      if (q)
        try {
          sessionStorage.setItem(quoteKey, JSON.stringify(q));
        } catch {}
      return q;
    } catch {
      return null;
    }
  })().then((quote) => {
    // Restoring session storage must not restart its TTL; a transient failure is not a quote.
    if (quote) requestedAt = quote.cachedAt;
    else request = undefined;
    return quote;
  });
  return request;
}
export function Hitokoto({ fallback = '' }: { fallback?: string }) {
  const path = usePublicPath();
  const [clipped, setClipped] = useState(false);
  const [quote, setQuote] = useState<HitokotoQuote | null>(null);
  const [ready, setReady] = useState(false);
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    const copy = root.current?.querySelector<HTMLElement>('.header-quote-copy');
    if (!copy) return;
    // Measure before reserving the expander, including late font swaps and split-screen resizing.
    const measure = () =>
      setClipped(
        [copy, ...copy.children].some(
          (node) => node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1,
        ),
      );
    const resize = new ResizeObserver(measure);
    resize.observe(copy);
    for (const child of copy.children) resize.observe(child);
    document.fonts.addEventListener('loadingdone', measure);
    return () => {
      resize.disconnect();
      document.fonts.removeEventListener('loadingdone', measure);
    };
  }, [quote, fallback, ready]);
  useEffect(() => {
    let active = true;
    const observer = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      observer.disconnect();
      void loadQuote().then((q) => {
        if (active) {
          setQuote(q);
          setReady(true);
        }
      });
    });
    if (root.current) observer.observe(root.current);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [path]);
  return (
    <aside ref={root} className="restored-hitokoto" aria-label="一言">
      <span className="hitokoto-mark" aria-hidden="true">
        “
      </span>
      {quote ? (
        <a
          className="header-quote-copy"
          href={quote.href}
          target="_blank"
          rel="noreferrer"
          title={quote.text + ' — ' + quote.source}
        >
          <span>{quote.text}</span>
          <small>— {quote.source}</small>
        </a>
      ) : (
        <div className="header-quote-copy">
          <span>{fallback || (ready ? '暂未取得一言，稍后再来看看。' : '正在拾取一句话…')}</span>
          {fallback && <small>站内摘句</small>}
        </div>
      )}
      {clipped && (
        <>
          <button
            className="quote-expand"
            type="button"
            popoverTarget="full-hitokoto"
            aria-label="展开完整一言"
          >
            <ChevronDown size={16} />
          </button>
          <div id="full-hitokoto" popover="auto">
            <p>{quote?.text || fallback}</p>
            {quote ? (
              <a target="_blank" rel="noreferrer" href={quote.href}>
                — {quote.source}
              </a>
            ) : (
              <small>站内摘句</small>
            )}
          </div>
        </>
      )}
    </aside>
  );
}
function subscribeCalendar(update: () => void) {
  window.addEventListener('yunyue:calendar', update);
  return () => window.removeEventListener('yunyue:calendar', update);
}

const birthdayQuotes = { aoko: 'aoko-witness', alice: 'alice-promise', soujuurou: 'souju-stars' };

export function CharacterQuote({ home = false }: { home?: boolean }) {
  const pathname = usePublicPath();
  return home === (pathname === '/') ? <BookmarkQuote home={home} /> : null;
}

function BookmarkQuote({ home }: { home: boolean }) {
  const current = useTheme();
  const theme = (current || 'aoko') as Theme;
  const birthday = useSyncExternalStore(
    subscribeCalendar,
    () => document.documentElement.dataset.birthday,
    () => '',
  );
  const celebrating = birthday === theme;
  const scene =
    mahoyoScenes.find(
      (s) => s.id === (theme === 'alice' ? 'garden' : theme === 'soujuurou' ? 'mountain' : 'blue'),
    ) || mahoyoScenes[0];
  const [selected, setSelected] = useState<Record<string, string>>({});
  const key = celebrating ? scene.id + '-birthday' : scene.id;
  const quoteId = selected[key] || (celebrating && birthdayQuotes[theme]);
  const quote: MahoyoQuote = scene.quotes.find((q) => q.id === quoteId) || scene.quotes[0];
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem('yunyue:character-quotes:v1') || '{}');
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) setSelected(saved);
    } catch {}
  }, []);
  function next() {
    const q = pickMahoyoQuote(scene.quotes, quote.id);
    const value = { ...selected, [key]: q.id };
    setSelected(value);
    try {
      sessionStorage.setItem('yunyue:character-quotes:v1', JSON.stringify(value));
    } catch {}
  }
  return (
    <aside className="restored-character-quote" aria-label="魔夜角色语录">
      {home ? (
        <span
          className="quote-art"
          aria-hidden="true"
          data-character={theme}
          style={
            current
              ? {
                  backgroundImage:
                    'var(--portrait-' + theme + ', url("' + portraits[theme].preview + '"))',
                }
              : undefined
          }
        />
      ) : (
        <img src={scene.image} width={scene.width} height={scene.height} alt="" loading="lazy" />
      )}
      <div>
        <span className="character-quote-label">
          {celebrating ? '生日书签' : '魔夜书签'} · {scene.name}
        </span>
        <blockquote lang={mahoyoQuoteLanguage(quote)}>{quote.text}</blockquote>
        <a href={quote.source} target="_blank" rel="noreferrer">
          {mahoyoQuoteAttribution(quote)}
          {'kind' in quote ? ' · ' + quote.kind : ' · 原作译文'}
        </a>
        <button type="button" onClick={next} aria-label="换一句角色语录">
          <RefreshCw size={15} />
          换一句
        </button>
      </div>
    </aside>
  );
}
