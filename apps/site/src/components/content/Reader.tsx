'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useSpring } from 'framer-motion';
import { BookOpenText, Copy, Focus, List, Share2, X } from 'lucide-react';
import type { Heading } from '@/lib/markdown';
import { Listen } from './ReadingMusic';
import { CodeCopy } from './CodeCopy';
import { BookmarkButton } from './BookmarkButton';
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
  const [message, setMessage] = useState('');
  const [active, setActive] = useState(headings[0]?.id || '');
  const readout = useRef<HTMLOutputElement>(null);
  const progress = useSpring(0, { stiffness: 230, damping: 34 });
  useEffect(() => {
    if (slug) recordView(slug);
    try {
      setFocus(localStorage.getItem('yunyue:reading-focus') === 'true');
      const stored = localStorage.getItem('yunyue:reading-size');
      setSize(
        stored === 'larger' ? 'large' : choices.some((row) => row.value === stored) ? stored! : 'normal',
      );
    } catch {}
  }, [slug]);
  useEffect(() => {
    if (!focus) return;
    const leave = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
        setFocus(false);
        try {
          localStorage.setItem('yunyue:reading-focus', 'false');
        } catch {}
      }
    };
    document.addEventListener('keydown', leave);
    return () => document.removeEventListener('keydown', leave);
  }, [focus]);
  useEffect(() => {
    const shell = root.current;
    if (!shell) return;
    const nodes = headings
      .map((h) => document.getElementById(h.id))
      .filter((node): node is HTMLElement => Boolean(node));
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let positions: { top: number; id: string }[] = [];
    let last = '';
    const update = () => {
      const body = shell.getBoundingClientRect();
      // The portrait begins before the heading nested inside it. Use the same
      // reading line for the directory and the accompanying track, even on jumps.
      const line = Math.max(window.innerHeight * 0.24, 150) - body.top;
      const current = positions.findLast((item) => item.top <= line)?.id ?? positions[0]?.id ?? '';
      if (current !== last) {
        last = current;
        setActive(current);
      }
      const fraction = Math.min(
        1,
        Math.max(0, (90 - body.top) / Math.max(1, body.height - window.innerHeight + 90)),
      );
      const percent = Math.round(fraction * 100) + '%';
      if (readout.current && readout.current.value !== percent) readout.current.value = percent;
      if (reduced.matches) progress.jump(fraction);
      else progress.set(fraction);
    };
    const measure = () => {
      const start = shell.getBoundingClientRect().top;
      positions = nodes.map((node) => ({
        id: node.id,
        top: (node.closest('.letter-character') || node).getBoundingClientRect().top - start,
      }));
      update();
    };
    const reveal = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        reveal.unobserve(entry.target);
        if (!reduced.matches && !document.documentElement.hasAttribute('data-still'))
          entry.target.animate(
            [
              { opacity: 0.62, transform: 'translateY(6px)' },
              { opacity: 1, transform: 'none' },
            ],
            { duration: 420, easing: 'ease-out' },
          );
      }
    });
    for (const node of nodes) if (node.tagName === 'H2') reveal.observe(node);
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(shell);
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      reveal.disconnect();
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
  const sectionDepth = Math.min(...headings.map((heading) => heading.depth));
  const activeIndex = headings.findIndex((heading) => heading.id === active);
  const portraitTrack =
    slug === 'mo-fa-shi-zhi-ye' && headings[activeIndex]?.depth === 3
      ? headings[activeIndex].text.match(/（(.+)）$/u)?.[1]
      : undefined;
  let parentIndex = activeIndex;
  while (parentIndex > 0 && headings[parentIndex].depth > sectionDepth) parentIndex--;
  const shownHeadings = headings.filter(
    (heading, index) =>
      heading.depth === sectionDepth ||
      (heading.depth <= sectionDepth + 1 &&
        index > parentIndex &&
        !headings.slice(parentIndex + 1, index).some((row) => row.depth === sectionDepth)),
  );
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
          {slug === 'mo-fa-shi-zhi-ye' && h.depth === 3 ? h.text.replace(/（.+）$/u, '') : h.text}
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
        <CodeCopy>{children}</CodeCopy>
      </article>
      <aside className="reader-side">
        {!focus && !!headings.length && (
          <section className="reader-directory">
            <strong>
              <BookOpenText size={18} />
              本文目录
              <output aria-live="off" ref={readout} />
            </strong>
            {contents(false)}
          </section>
        )}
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
          <button
            className="reader-focus"
            title={focus ? '退出专注' : '专注'}
            onClick={() => {
              setFocus(!focus);
              try {
                localStorage.setItem('yunyue:reading-focus', String(!focus));
              } catch {}
            }}
            aria-pressed={focus}
          >
            <Focus />
            专注
          </button>
          <BookmarkButton title={title} url={url} notify={setMessage} />
          <button onClick={copyUrl} title="复制链接">
            <Copy />
            复制链接
          </button>
          <button onClick={share} title="分享">
            <Share2 />
            分享
          </button>
        </div>
        {message && (
          <p role="status" className="reader-message">
            {message}
          </p>
        )}
        {!focus && portraitTrack && <Listen title={portraitTrack} variant="side" />}
        {!focus && (
          <a className="reader-explore" href="/archive">
            返回文章归档 →
          </a>
        )}
      </aside>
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
