'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { createContext, Fragment, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Search,
  ArrowUpRight,
  ChevronDown,
  Feather,
  Library,
  Images,
  GalleryHorizontal,
  CloudUpload,
  LayoutDashboard,
  LogOut,
  Menu,
  Music2,
  Settings,
  PanelLeft,
  Palette,
  X,
} from 'lucide-react';
import { setTheme, themes } from '../public/ThemeSwitcher';
import { clearDrafts } from './drafts';
import { useUnsavedNavigation } from './useUnsavedNavigation';
import { StudioNotices } from './Form';

// The rail can paint before hydration. Keep only the search intent until React takes over.
declare global {
  interface Window {
    takeStudioSearch?: () => boolean;
  }
}
const earlySearch = `(() => {
  let pending = false;
  function capture(e) {
    if (e.key === 'Escape') pending = false;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      pending = true;
    }
  }
  window.addEventListener('keydown', capture);
  window.takeStudioSearch = () => {
    window.removeEventListener('keydown', capture);
    delete window.takeStudioSearch;
    return pending;
  };
})()`;

const workspaces = [
  { text: '工作台', icon: LayoutDashboard, items: [['/admin', '工作台']] },
  {
    text: '创作',
    icon: Feather,
    items: [
      ['/admin/posts', '文稿', '文稿管理'],
      ['/admin/journal', '手记', '生活手记'],
      ['/admin/projects', '项目', '作品项目'],
    ],
  },
  {
    text: '音乐',
    icon: Music2,
    items: [
      ['/admin/music', '曲库', '曲库管理'],
      ['/admin/music?tab=sources', '音源管理', '音源管理与搜索'],
    ],
  },
  { text: '书架', icon: Library, items: [['/admin/bangumi', 'ACG 书架']] },
  { text: '素材库', icon: Images, items: [['/admin/media', '素材库']] },
  { text: '相册', icon: GalleryHorizontal, items: [['/admin/photowall', '相册', '相册管理']] },
  { text: '图床', icon: CloudUpload, items: [['/admin/imagebed', '图床', '图床设置']] },
  {
    text: '站点',
    icon: Settings,
    items: [
      ['/admin/settings', '站点设置'],
      ['/admin/account', '账号与密码'],
    ],
  },
];
const BarContext = createContext<ReactNode>(null);
export function StudioBar({ children }: { children?: ReactNode }) {
  return (
    <header className="desk-bar">
      {useContext(BarContext)}
      {children && <div className="desk-tools">{children}</div>}
    </header>
  );
}

export function AdminShell({
  children,
  recent = [],
  name,
  avatar,
}: {
  children: ReactNode;
  recent?: { id: string; title: string }[];
  name: string;
  avatar: string;
}) {
  const path = usePathname(),
    filters = useSearchParams();
  const editing = path.startsWith('/admin/posts/');
  const sourcePage =
    path === '/admin/music' && (filters.get('tab') === 'sources' || !!filters.get('q')?.trim());
  const active = editing ? '/admin/posts' : sourcePage ? '/admin/music?tab=sources' : path;
  const workspace = workspaces.find((w) => w.items.some(([href]) => href === active))!;
  const [, section] = workspace.items.find(([href]) => href === active)!;
  const listHref = (href: string) =>
    editing && href === '/admin/posts' && filters.size ? href + '?' + filters : href;
  useUnsavedNavigation(false);
  const [compact, setCompact] = useState(false),
    [opened, setOpened] = useState(false),
    [error, setError] = useState('');
  const search = useRef<HTMLDialogElement>(null);
  // Confirmed navigation can be completed by the draft guard before a link's own handler runs.
  const route = path + '?' + filters;
  useEffect(() => {
    setOpened(false);
    search.current?.close();
  }, [route]);
  const menuButton = useRef<HTMLButtonElement>(null),
    sidebar = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!opened) return;
    const wide = window.matchMedia('(min-width:1024px)');
    const close = () => setOpened(false);
    wide.addEventListener('change', close);
    sidebar.current?.querySelector<HTMLElement>('a')?.focus();
    return () => {
      wide.removeEventListener('change', close);
      menuButton.current?.focus();
    };
  }, [opened]);

  const [query, setQuery] = useState('');
  const commands = [
    ...workspaces.flatMap((w) =>
      w.items.map(([href, label, full]) => ({ href: listHref(href), text: full || label })),
    ),
    { href: '/admin/posts/new', text: '写新文章' },
    ...recent.map((p) => ({ href: '/admin/posts/' + p.id, text: p.title })),
  ].filter((x) => x.text.toLowerCase().includes(query.trim().toLowerCase()));
  function openSearch() {
    setQuery('');
    search.current?.showModal();
    search.current?.querySelector('input')?.focus();
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        document.querySelector('dialog[open]') ||
        (CSS.supports('selector(:popover-open)') && document.querySelector(':popover-open'))
      )
        return;
      if (e.key === 'Escape') setOpened(false);
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openSearch();
      }
      if (e.key === '\\') {
        e.preventDefault();
        setCompact((v) => !v);
      }
    }
    window.addEventListener('keydown', shortcut);
    if (window.takeStudioSearch?.()) openSearch();
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  async function logout() {
    if (!window.confirm('退出创作间将清理本机离线草稿。请先保存需要保留的修改。')) return;
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) throw new Error();
      await clearDrafts().catch(() => {});
      window.location.replace('/admin/login');
    } catch {
      setError('退出未完成，请检查连接后重试。');
    }
  }

  const breadcrumb = (
    <div className="desk-location">
      <button
        type="button"
        ref={menuButton}
        className="studio-mobile-menu"
        aria-label="打开导航"
        aria-expanded={opened}
        aria-controls="studio-sidebar"
        onClick={() => setOpened(true)}
      >
        <Menu size={19} />
      </button>
      <button
        type="button"
        className="desk-fold"
        aria-controls="studio-sidebar"
        aria-expanded={!compact}
        aria-label={compact ? '展开侧栏' : '收起侧栏'}
        onClick={() => setCompact(!compact)}
      >
        <PanelLeft size={17} />
      </button>
      <nav aria-label="当前位置">
        <span>{workspace.text}</span>
        {workspace.items.length > 1 &&
          (editing ? (
            <Link href={listHref(active)} aria-label="← 文稿管理">
              {section}
            </Link>
          ) : (
            <span>{section}</span>
          ))}
        {editing && <span>{path.endsWith('/new') ? '新建' : '编辑'}</span>}
      </nav>
    </div>
  );
  return (
    <div
      className={[
        'studio-layout',
        compact ? 'is-compact' : '',
        opened ? 'menu-open' : '',
        editing ? 'studio-writing' : '',
      ].join(' ')}
      data-area={active.split('/')[2]?.split('?')[0] || 'home'}
    >
      <script dangerouslySetInnerHTML={{ __html: earlySearch }} />
      {opened && (
        <button
          type="button"
          className="studio-scrim"
          aria-label="收起导航遮罩"
          onClick={() => setOpened(false)}
        />
      )}
      <aside ref={sidebar} id="studio-sidebar" className="studio-sidebar">
        <Link
          prefetch={false}
          className="studio-brand"
          href="/admin"
          onClick={() => setOpened(false)}
          aria-label="云月创作间"
        >
          <span>YY</span>
          <b>云月创作间</b>
        </Link>
        <button className="mobile-close" aria-label="关闭导航" onClick={() => setOpened(false)}>
          <X size={18} />
        </button>
        <button className="command-open" onClick={openSearch} aria-label="搜索创作间">
          <Search size={15} />
          <span>搜索</span>
          <kbd>Ctrl K</kbd>
        </button>
        <nav aria-label="创作间导航">
          {workspaces.map(({ items, text, icon: Icon }) => {
            const selected = workspace.text === text,
              expanded = selected && items.length > 1;
            return (
              <Fragment key={text}>
                <Link
                  prefetch={false}
                  href={listHref(items[0][0])}
                  aria-label={text}
                  title={text}
                  aria-current={selected ? 'page' : undefined}
                  onClick={() => setOpened(false)}
                >
                  <Icon size={17} />
                  <span>{text}</span>
                  {expanded && <ChevronDown size={14} />}
                </Link>
                {expanded && (
                  <div className="studio-subnav" role="group" aria-label={text + '工作区'}>
                    {items.map(([href, label, full]) => (
                      <Link
                        key={href}
                        prefetch={false}
                        href={listHref(href)}
                        title={full || label}
                        aria-label={full || label}
                        onClick={() => setOpened(false)}
                        aria-current={href === active ? 'page' : undefined}
                      >
                        <span>{label}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </Fragment>
            );
          })}
        </nav>
        <div className="studio-sidebar-foot">
          <div className="desk-shortcuts">
            <Link
              prefetch={false}
              href="/"
              onClick={() => setOpened(false)}
              aria-label="查看博客"
              title="查看博客"
            >
              <ArrowUpRight size={17} />
              <span>查看博客</span>
            </Link>
            <button type="button" popoverTarget="desk-themes" aria-label="切换主题" title="切换主题">
              <Palette size={16} />
            </button>
          </div>
          <div id="desk-themes" popover="auto">
            {themes.map((t) => (
              <button
                type="button"
                key={t.id}
                onClick={(e) => {
                  setTheme(t.id);
                  e.currentTarget.parentElement?.hidePopover();
                }}
              >
                <i style={{ background: t.swatches[2] }} />
                {t.name}
              </button>
            ))}
          </div>
          <div className="desk-profile">
            <Link
              prefetch={false}
              href="/admin/account"
              onClick={() => setOpened(false)}
              aria-label="管理个人账号"
              title={name}
            >
              <img alt="" src={avatar} width="30" height="30" />
              <span>{name}</span>
            </Link>
            <button onClick={logout} title="退出登录" aria-label="退出登录">
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
      <dialog className="studio-command" aria-label="搜索创作间" ref={search}>
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索页面或最近文稿"
          aria-label="搜索页面或最近文稿"
        />
        <nav>
          {commands.map((x) => (
            <Link
              prefetch={false}
              key={x.href}
              href={x.href}
              onClick={() => {
                search.current?.close();
                setOpened(false);
              }}
            >
              {x.text}
            </Link>
          ))}
          {!commands.length && <p>没有匹配的页面或文稿。</p>}
        </nav>
        <button onClick={() => search.current?.close()}>关闭</button>
      </dialog>
      <main inert={opened || undefined} className="studio-main">
        {error && <p role="alert">{error}</p>}
        <BarContext.Provider value={breadcrumb}><StudioNotices>{children}</StudioNotices></BarContext.Provider>
      </main>
    </div>
  );
}
