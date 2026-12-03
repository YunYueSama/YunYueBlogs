'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import {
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
import { clearDrafts } from './drafts';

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
];
export function AdminShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [compact, setCompact] = useState(false),
    [opened, setOpened] = useState(false),
    [error, setError] = useState('');
  const current = navigation.find((item) =>
    item.href === '/admin' ? path === item.href : path.startsWith(item.href),
  );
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
    <div className={`studio-layout ${compact ? 'is-compact' : ''} ${opened ? 'menu-open' : ''}`}>
      <button
        type="button"
        className="studio-mobile-menu"
        aria-expanded={opened}
        aria-controls="studio-sidebar"
        onClick={() => setOpened(!opened)}
      >
        {opened ? <X /> : <Menu />}
        {current?.text || '创作间'}
      </button>
      {opened && (
        <button
          type="button"
          className="studio-scrim"
          aria-label="关闭导航"
          onClick={() => setOpened(false)}
        />
      )}
      <aside id="studio-sidebar" className="studio-sidebar">
        <Link prefetch={false} className="studio-brand" href="/admin" onClick={() => setOpened(false)}>
          <span>月</span>
          <b>云月创作间</b>
        </Link>
        <nav aria-label="创作间导航">
          {navigation.map(({ href, text, icon: Icon }) => (
            <Link
              prefetch={false}
              key={href}
              href={href}
              title={text}
              aria-current={current?.href === href ? 'page' : undefined}
              onClick={() => setOpened(false)}
            >
              <Icon size={18} />
              <span>{text}</span>
            </Link>
          ))}
        </nav>
        <div className="studio-sidebar-foot">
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
      <main className="studio-main">
        {error && <p role="alert">{error}</p>}
        {children}
      </main>
    </div>
  );
}
