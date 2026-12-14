'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Fragment, useEffect, useRef, useState } from 'react';
import {
  KeyRound,
  Search,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Feather,
  FolderOpen,
  Home,
  Image as ImageIcon,
  LayoutDashboard,
  Library,
  LogOut,
  Menu,
  Music2,
  Settings,
  X,
} from 'lucide-react';
import { setTheme, themes } from '../public/ThemeSwitcher';
import { clearDrafts } from './drafts';
import { useUnsavedNavigation } from './useUnsavedNavigation';

const navigation = [
  { href: '/admin', text: '概览工作台', icon: LayoutDashboard },
  { href: '/admin/posts', text: '文稿管理', icon: Feather },
  { href: '/admin/journal', text: '生活手记', icon: BookOpen },
  { href: '/admin/projects', text: '作品项目', icon: FolderOpen },
  { href: '/admin/music', text: '音乐工作台', icon: Music2 },
  { href: '/admin/bangumi', text: 'ACG 书架', icon: Clapperboard },
  { href: '/admin/photowall', text: '相册管理', icon: ImageIcon },
  { href: '/admin/media', text: '素材库', icon: Library },
  { href: '/admin/settings', text: '站点设置', icon: Settings },
  { href: '/admin/account', text: '账号与密码', icon: KeyRound },
];
const workspaces = [
  { text: '工作台', icon: LayoutDashboard, paths: ['/admin'] },
  { text: '创作', icon: Feather, paths: ['/admin/posts', '/admin/journal', '/admin/projects'] },
  { text: '音乐', icon: Music2, paths: ['/admin/music'] },
  { text: '书架', icon: Clapperboard, paths: ['/admin/bangumi'] },
  { text: '素材', icon: ImageIcon, paths: ['/admin/media', '/admin/photowall'] },
  { text: '站点', icon: Settings, paths: ['/admin/settings', '/admin/account'] },
];
export function AdminShell({
  children,
  recent = [],
}: {
  children: React.ReactNode;
  recent?: { id: string; title: string }[];
}) {
  const path = usePathname();
  useUnsavedNavigation(false);
  const [compact, setCompact] = useState(false),
    [opened, setOpened] = useState(false),
    [error, setError] = useState('');
  const current = navigation.find((item) =>
    item.href === '/admin' ? path === item.href : path.startsWith(item.href),
  );
  const workspace = workspaces.find((item) => item.paths.includes(current?.href || ''));
  const editing = path.startsWith('/admin/posts/');
  const filters = useSearchParams();
  const listHref = (href: string) =>
    editing && href === '/admin/posts' && filters.size ? href + '?' + filters : href;
  const menuButton = useRef<HTMLButtonElement>(null),
    sidebar = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!opened) return;
    sidebar.current?.querySelector<HTMLElement>('a')?.focus();
    return () => menuButton.current?.focus();
  }, [opened]);
  const search = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const commands = [
    ...navigation,
    { href: '/admin/posts/new', text: '写新文章' },
    ...recent.map((p) => ({ href: '/admin/posts/' + p.id, text: p.title })),
  ].filter((x) => x.text.toLowerCase().includes(query.trim().toLowerCase()));
  function openSearch() {
    setQuery('');
    search.current?.showModal();
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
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
  return (
    <div
      className={`studio-layout ${compact ? 'is-compact' : ''} ${opened ? 'menu-open' : ''} ${editing ? 'studio-writing' : ''}`}
    >
      <button
        type="button"
        ref={menuButton}
        className="studio-mobile-menu"
        aria-expanded={opened}
        aria-controls="studio-sidebar"
        onClick={() => setOpened(!opened)}
      >
        {opened ? <X /> : <Menu />}
        {current?.text || '创作间'}
      </button>
      {['/admin', '/admin/posts'].includes(path) && (
        <Link className="mobile-write" href="/admin/posts/new">
          写文章
        </Link>
      )}
      {opened && (
        <button
          type="button"
          className="studio-scrim"
          aria-label="收起导航遮罩"
          onClick={() => setOpened(false)}
        />
      )}
      <aside ref={sidebar} id="studio-sidebar" className="studio-sidebar">
        <Link prefetch={false} className="studio-brand" href="/admin" onClick={() => setOpened(false)}>
          <span>YY</span>
          <b>云月创作间</b>
        </Link>
        <button className="mobile-close" onClick={() => setOpened(false)}>
          关闭导航
        </button>
        <button className="command-open" onClick={openSearch} aria-label="搜索创作间">
          <Search size={16} />
          <span>搜索创作间</span>
          <kbd>Ctrl K</kbd>
        </button>
        <nav aria-label="创作间导航">
          {workspaces.map(({ paths, text, icon: Icon }) => (
            <Fragment key={text}>
              <Link
                prefetch={false}
                href={listHref(paths[0])}
                aria-label={text}
                title={text}
                aria-current={workspace?.text === text ? 'page' : undefined}
                onClick={() => setOpened(false)}
              >
                <Icon size={18} />
                <span>{text}</span>
              </Link>
              {workspace?.text === text && paths.length > 1 && (
                <div className="studio-subnav" role="group" aria-label={text + '工作区'}>
                  {navigation
                    .filter((item) => paths.includes(item.href))
                    .map((item) => (
                      <Link
                        key={item.href}
                        prefetch={false}
                        href={listHref(item.href)}
                        title={item.text}
                        aria-label={item.text}
                        onClick={() => setOpened(false)}
                        aria-current={current?.href === item.href ? 'page' : undefined}
                      >
                        <item.icon size={16} />
                        <span>{item.text}</span>
                      </Link>
                    ))}
                </div>
              )}
            </Fragment>
          ))}
        </nav>
        <div className="studio-sidebar-foot">
          <div className="theme-dots">
            {themes.map((t) => (
              <button
                key={t.id}
                style={{ background: t.swatches[2] }}
                aria-label={'切换至' + t.name}
                title={t.name}
                onClick={() => setTheme(t.id)}
              />
            ))}
          </div>
          <Link prefetch={false} href="/" title="返回前台">
            <Home size={18} />
            <span>返回前台</span>
          </Link>
          <button onClick={logout} title="退出登录">
            <LogOut size={18} />
            <span>退出登录</span>
          </button>
          <button
            className="studio-collapse"
            onClick={() => setCompact(!compact)}
            aria-label={compact ? '展开侧栏' : '收起侧栏'}
          >
            {compact ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
            <span>收起侧栏</span>
          </button>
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
          {commands.map((x, i) => (
            <Link
              prefetch={false}
              key={i}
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

        {children}
      </main>
    </div>
  );
}
