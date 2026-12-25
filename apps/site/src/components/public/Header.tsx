'use client';

import Link from '@/components/SiteLink';
import { usePathname, useRouter } from 'next/navigation';
import { Bookmark, Menu } from 'lucide-react';
import { useEffect, useLayoutEffect, useState, useRef, useTransition } from 'react';
import { readBookmarks } from '@/components/content/bookmarks';
import { ThemeSwitcher } from './ThemeSwitcher';
import { CommandPalette } from './CommandPalette';
import { Dialog } from './Dialog';
import { Hitokoto } from './Quotes';
import { useMusicIntent } from './PlayerProvider';

const navigation = [
  ['/', '首页'],
  ['/archive', '文章'],
  ['/journal', '生活'],
  ['/music', '音乐'],
  ['/projects', '项目'],
  ['/bangumi', 'ACG 书架'],
  ['/photowall', '相册'],
  ['/explore', '探索'],
  ['/friends', '友链'],
  ['/about', '关于'],
] as const;
function current(path: string, href: string) {
  // Vercel can render the home page as /index while the browser hydrates /.
  if (href === '/') return path === '/' || path === '/index';
  if (href === '/archive' && (path.startsWith('/posts/') || path.startsWith('/tags/'))) return true;
  if (href === '/journal' && (path.startsWith('/chatter') || path.startsWith('/moments'))) return true;
  return path === href || path.startsWith(href + '/');
}
function Brand() {
  return (
    <Link className="shell-brand" href="/" aria-label="YunYueSama 首页">
      <span aria-hidden="true">
        <svg viewBox="0 0 40 40" fill="currentColor">
          <path d="M23 1A19 19 0 1 0 39 24 17 17 0 1 1 23 1Z" />
          <path d="M14 33Q18 25 26 16L17 25Q15 14 31 10L28 16 25 18 27 18Q24 25 17 27Z" />
          <path fill="var(--seal-gold)" d="M32 0Q33 7 39 7Q33 8 32 14Q31 8 25 7Q31 7 32 0Z"/>
          <circle cx="21" cy="7" r="1"/>
        </svg>
      </span>
      <strong>YunYueSama</strong>
    </Link>
  );
}

export function Header({ quote }: { quote: string }) {
  const path = usePathname();
  const header = useRef<HTMLElement>(null);
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [destination, setDestination] = useState(path);
  const prefetched = useRef(new Map<string, number>());
  const prepareMusic = useMusicIntent();
  const intent = (href: string) => {
    if (href === path || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    if ((prefetched.current.get(href) || 0) > Date.now()) return;
    prefetched.current.set(href, Date.now() + 30000);
    router.prefetch(href);
  };
  const navigate = (event: { preventDefault(): void }, href: string) => {
    event.preventDefault();
    if (href === '/music' && path !== href) prepareMusic();
    setDestination(href);
    showDrawer(false);
    startTransition(() => router.push(href));
  };
  const indicated = pending ? destination : path;
  const previous = useRef(indicated);
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = indicated;
    if (from === indicated || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const nav = header.current?.querySelector('.shell-desktop-nav');
    const prior = nav?.children[navigation.findIndex(([href]) => current(from, href))];
    const pill = nav?.querySelector<HTMLElement>('.shell-nav-pill');
    if (!prior || !pill) return;
    const before = prior.getBoundingClientRect(), after = pill.getBoundingClientRect();
    if (!after.width || !before.width) return;
    const offset = before.left + before.width / 2 - after.left - after.width / 2;
    const animation = pill.animate(
      [{ transform: 'translateX(' + offset + 'px)' }, { transform: 'none' }],
      { duration: 180, easing: 'cubic-bezier(.22,1,.36,1)' },
    );
    return () => animation.cancel();
  }, [indicated]);
  const [drawer, showDrawer] = useState(false);
  const [hidden, hide] = useState(false);
  const [count, setCount] = useState(0);
  useEffect(() => {
    const sync = () => setCount(readBookmarks().items.length);
    sync();
    window.addEventListener('storage', sync);
    window.addEventListener('yunyue:bookmarks', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('yunyue:bookmarks', sync);
    };
  }, []);
  useEffect(() => {
    showDrawer(false);
    hide(false);
    if (!path.startsWith('/posts/')) return;
    let previous = window.scrollY;
    const scroll = () => {
      if (header.current?.contains(document.activeElement) || header.current?.querySelector('dialog[open]')) { hide(false); previous = window.scrollY; return; }
      if (window.scrollY !== previous) hide(window.scrollY > 120 && window.scrollY > previous);
      previous = window.scrollY;
    };
    window.addEventListener('scroll', scroll, { passive: true });
    return () => window.removeEventListener('scroll', scroll);
  }, [path]);
  return (
    <header ref={header} className={'shell-header' + (hidden && !drawer ? ' hide-on-read' : '')}>
      <div className="shell-header-inner">
        <Brand />
        <Hitokoto fallback={quote}/>
        <nav className="shell-desktop-nav" aria-label="主导航" aria-busy={pending}>
          {navigation.map(([href, title]) => (
            <Link key={href} href={href} onMouseEnter={() => intent(href)} onFocus={() => intent(href)} onTouchStart={() => intent(href)} onNavigate={event => navigate(event, href)} aria-current={current(path, href) ? 'page' : undefined}>
              {current(indicated, href) && <span aria-hidden="true" className="shell-nav-pill" />}
              {title}
            </Link>
          ))}
        </nav>
        <div className="shell-header-actions">
          <Link
            className="shell-icon shell-bookmarks"
            aria-label={'阅读收藏，' + count + '篇'}
            href="/library"
          >
            <Bookmark />
            {count > 0 && <span>{count}</span>}
          </Link>
          <CommandPalette />
          <ThemeSwitcher />
          <button
            type="button"
            className="shell-icon shell-menu-button"
            aria-label="打开导航菜单"
            aria-expanded={drawer}
            onClick={() => showDrawer(true)}
          >
            <Menu />
          </button>
        </div>
      </div>
      <Dialog title="站内导航" open={drawer} close={() => showDrawer(false)} className="nav-drawer">
        <nav aria-label="移动端导航">
          {[...navigation, ['/library', '阅读收藏']].map(([href, title]) => (
            <Link
              key={href}
              href={href}
              aria-current={current(path, href) ? 'page' : undefined}
              onFocus={() => intent(href)}
              onTouchStart={() => intent(href)}
              onNavigate={event => navigate(event, href)}
            >
              {title}
            </Link>
          ))}
        </nav>
        {quote && <blockquote>{quote}</blockquote>}
      </Dialog>
    </header>
  );
}
