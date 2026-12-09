'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useSpring } from 'framer-motion';
import { Bookmark, Check, Copy, Focus, List, Share2, X } from 'lucide-react';
import type { Heading } from '@/lib/markdown';
import { CodeCopy } from './CodeCopy';
import { readBookmarks, saveBookmarks } from './bookmarks';
const pendingViews = new Set<string>();
function recordView(slug: string) {
  const key = 'yunyue:view:' + slug;
  try {
    if (sessionStorage.getItem(key)) return;
  } catch {}
  if (pendingViews.has(key)) return;
  pendingViews.add(key);
  void fetch('/api/views', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug }),
    keepalive: true,
  })
    .then((response) => {
      if (response.ok) {
        try {
          sessionStorage.setItem(key, '1');
        } catch {}
      }
    })
    .catch(() => {})
    .finally(() => pendingViews.delete(key));
}
const choices = [
  { value: 'small', label: '小' },
  { value: 'normal', label: '中' },
  { value: 'large', label: '大' },
];
export function Reader({
  title,
  url,
  headings,
  children,
  slug,
  header,
}: {
  title: string;
  url: string;
  headings: Heading[];
  children: ReactNode;
  slug?: string;
  header?: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const toc = useRef<HTMLDialogElement>(null);
  const [focus, setFocus] = useState(false);
  const [size, setSize] = useState('normal');
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState('');
  const [active, setActive] = useState(headings[0]?.id || '');
  const progress = useSpring(0, { stiffness: 230, damping: 34 });
  useEffect(() => {
    if (slug) recordView(slug);
    const read = () => setSaved(readBookmarks().items.some((item) => item.url === url));
    read();
    window.addEventListener('yunyue:bookmarks', read);
    window.addEventListener('storage', read);
    try {
      setFocus(localStorage.getItem('yunyue:reading-focus') === 'true');
      const stored = localStorage.getItem('yunyue:reading-size');
      setSize(
        stored === 'larger' ? 'large' : choices.some((row) => row.value === stored) ? stored! : 'normal',
      );
    } catch {}
    return () => {
      window.removeEventListener('yunyue:bookmarks', read);
      window.removeEventListener('storage', read);
    };
  }, [url, slug]);
  useEffect(() => {
    const shell = root.current;
    if (!shell) return;
    const nodes = headings
      .map((h) => document.getElementById(h.id))
      .filter((node): node is HTMLElement => Boolean(node));
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      const body = shell.getBoundingClientRect();
      const fraction = Math.min(
        1,
        Math.max(0, (90 - body.top) / Math.max(1, body.height - window.innerHeight + 90)),
      );
      if (reduced.matches) progress.jump(fraction);
      else progress.set(fraction);
    };
    const mark = () => {
      const current = nodes
        .filter((n) => n.getBoundingClientRect().top <= window.innerHeight * 0.24)
        .at(-1);
      setActive((current || nodes[0])?.id || '');
    };
    const observer = new IntersectionObserver(mark, {
      rootMargin: '-8% 0px -67% 0px',
      threshold: [0, 1],
    });
    nodes.forEach((n) => observer.observe(n));
    mark();
    update();
    const resize = new ResizeObserver(update);
    resize.observe(shell);
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      observer.disconnect();
      resize.disconnect();
      window.removeEventListener('scroll', update);
    };
  }, [headings, progress]);
  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(location.origin + url);
      setMessage('文章链接已复制。');
    } catch {
      setMessage('请使用浏览器地址栏复制本文链接。');
    }
  }
  async function share() {
    if (!navigator.share) {
      await copyUrl();
      return;
    }
    try {
      await navigator.share({ title, url: location.origin + url });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) await copyUrl();
    }
  }
  function toggleBookmark() {
    const { items, available } = readBookmarks();
    if (!available) {
      setMessage('浏览器未允许读取本机收藏。');
      return;
    }
    const exists = items.some((item) => item.url === url);
    const entries = items.filter((item) => item.url !== url);
    if (!exists) entries.unshift({ title, url, updatedAt: Date.now() });
    setMessage(
      saveBookmarks(entries)
        ? exists
          ? '已移出本机收藏。'
          : '已加入本机收藏。'
        : '浏览器未允许保存收藏。',
    );
  }
  const sectionDepth = Math.min(...headings.map(heading => heading.depth));
  const activeIndex = headings.findIndex(heading => heading.id === active);
  let parentIndex = activeIndex;
  while (parentIndex > 0 && headings[parentIndex].depth > sectionDepth) parentIndex--;
  const shownHeadings = headings.filter((heading,index) => heading.depth === sectionDepth || (heading.depth <= sectionDepth + 1 && index > parentIndex && !headings.slice(parentIndex + 1,index).some(row => row.depth === sectionDepth)));
  const contents = (drawer: boolean) => (
    <nav aria-label={drawer ? '移动端文章目录' : '文章目录'}>
      {shownHeadings.map((h) => (
        <a
          key={h.id}
          data-depth={h.depth}
          href={'#' + encodeURIComponent(h.id)}
          aria-current={active === h.id ? 'location' : undefined}
          onClick={() => toc.current?.close()}
        >
          {h.text}
        </a>
      ))}
    </nav>
  );
  return (
    <div
      ref={root}
      className={'reader-layout' + (focus ? ' reader-focused' : '')}
      data-reading-size={size}
    >
      <motion.div className="reading-progress" style={{ scaleX: progress }} aria-hidden="true" />
      <article className="reader-column">
        {header}
        <div className="reader-tools" aria-label="阅读工具">
          {!!headings.length && (
            <button className="mobile-toc-trigger" onClick={() => toc.current?.showModal()}>
              <List />
              目录
            </button>
          )}
          <div className="reader-size" aria-label="正文字号">
            {choices.map((choice) => (
              <button
                key={choice.value}
                aria-pressed={size === choice.value}
                title={choice.label + '字号'}
                onClick={() => {
                  setSize(choice.value);
                  try {
                    localStorage.setItem('yunyue:reading-size', choice.value);
                  } catch {}
                }}
              >
                {choice.label}
              </button>
            ))}
          </div>
          <button onClick={() => {setFocus(!focus);try{localStorage.setItem('yunyue:reading-focus',String(!focus));}catch{}}} aria-pressed={focus}>
            <Focus />
            专注
          </button>
          <button onClick={toggleBookmark} aria-pressed={saved}>
            {saved ? <Check /> : <Bookmark />}
            {saved ? '已收藏' : '收藏'}
          </button>
          <button onClick={copyUrl}>
            <Copy />
            复制链接
          </button>
          <button onClick={share}>
            <Share2 />
            分享
          </button>
        </div>
        {message && (
          <p role="status" className="reader-message">
            {message}
          </p>
        )}
        <CodeCopy>{children}</CodeCopy>
      </article>
      {!focus && !!headings.length && (
        <aside className="reader-side">
          <section className="reader-directory"><strong>本文目录</strong>{contents(false)}</section>
          <a className="reader-explore" href="/archive">返回文章归档 →</a>
        </aside>
      )}
      <dialog
        className="toc-sheet"
        aria-label="本文目录"
        ref={toc}
        onClick={(event) => {
          if (event.target === toc.current) toc.current.close();
        }}
      >
        <div>
          <header>
            <h2>本文目录</h2>
            <button aria-label="关闭目录" onClick={() => toc.current?.close()}>
              <X />
            </button>
          </header>
          {contents(true)}
        </div>
      </dialog>
    </div>
  );
}
