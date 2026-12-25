'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Mountain, MoonStar, Orbit, Palette } from 'lucide-react';
import { Dialog } from './Dialog';
import portraits from '@/lib/generated-theme-portraits.json';

export const themes = [
  {
    id: 'aoko',
    name: '苍崎青子',
    icon: Orbit,
    label: '青色回路',
    swatches: ['#F5F8F6', '#183537', '#08767C'],
  },
  {
    id: 'alice',
    name: '久远寺有珠',
    icon: MoonStar,
    label: '洋馆月色',
    swatches: ['#171522', '#F0EAF5', '#C4ABD9'],
  },
  {
    id: 'soujuurou',
    name: '静希草十郎',
    icon: Mountain,
    label: '山间来风',
    swatches: ['#F3EEE3', '#3D3B2D', '#5C7350'],
  },
] as const;
export type Theme = (typeof themes)[number]['id'];
function applyTheme(theme: Theme) {
  const legacy = theme === 'soujuurou' ? 'souju' : theme;
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.character = legacy;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', themes.find((t) => t.id === theme)!.swatches[0]);
  try {
    localStorage.setItem('yunyue-theme', theme);
    localStorage.setItem('yunyue-character-theme-v1', legacy);
  } catch {
    /* This visit still uses the selected theme. */
  }
  window.dispatchEvent(new Event('yunyue:theme'));
}

let activeTransition: ViewTransition | undefined;
let selection = 0;

export function setTheme(theme: Theme) {
  const latest = ++selection;
  const root = document.documentElement;
  activeTransition?.skipTransition();
  activeTransition = undefined;
  delete root.dataset.themeChanging;
  if (root.dataset.theme === theme) return;

  const apply = () => {
    if (latest === selection && root.dataset.theme !== theme) applyTheme(theme);
  };
  const reduced = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)').matches;
  if (document.hidden || reduced) {
    apply();
    return;
  }
  // Touch devices can miss several frames taking a full viewport snapshot. Animate only the small seal.
  if (!document.startViewTransition || matchMedia('(pointer: coarse), (hover: none)').matches) {
    apply();
    document.querySelector('.shell-brand > span')?.animate?.(
      [
        { opacity: 0.72, transform: 'scale(0.93)' },
        { opacity: 1, transform: 'scale(1)' },
      ],
      { duration: 180, easing: 'cubic-bezier(.22,1,.36,1)' },
    );
    return;
  }
  // A new selection can arrive while the browser is still preparing the previous snapshot.
  root.dataset.themeChanging = '';
  try {
    const transition = document.startViewTransition(apply);
    activeTransition = transition;
    const finish = () => {
      if (selection !== latest) return;
      apply();
      delete root.dataset.themeChanging;
      activeTransition = undefined;
    };
    void transition.finished.then(finish, finish);
  } catch {
    delete root.dataset.themeChanging;
    apply();
  }
}

function subscribeTheme(update: () => void) {
  window.addEventListener('yunyue:theme', update);
  return () => window.removeEventListener('yunyue:theme', update);
}
export function useTheme() {
  return useSyncExternalStore(
    subscribeTheme,
    () => document.documentElement.dataset.theme,
    () => undefined,
  );
}
// Changing src on a hidden dialog can discard the first bitmap before the new
// request finishes. Keep the same crop visible until the HD image has decoded.
type SceneLoad = 'preview' | 'low' | 'auto';
function ThemePicture({ id, priority }: { id: Theme; priority: SceneLoad }) {
  const { preview, src } = portraits[id];
  const [ready, setReady] = useState(false);
  return (
    <>
      {!ready && <img className="theme-scene" src={preview} decoding="sync" alt="" />}
      {priority !== 'preview' && (
        <img
          className="theme-scene"
          alt=""
          fetchPriority={priority}
          src={src}
          hidden={!ready}
          decoding="async"
          onLoad={(event) => {
            void event.currentTarget.decode().then(
              () => {
                setReady(true);
                // The home bookmark shares this decoded frame and the same bandwidth policy.
                document.documentElement.style.setProperty('--portrait-' + id, 'url("' + src + '")');
              },
              () => setReady(false),
            );
          }}
        />
      )}
    </>
  );
}

export function ThemeSwitcher() {
  const [open, setOpen] = useState(false);
  const [priority, setPriority] = useState<SceneLoad>();
  const prepareScenes = () => setPriority('auto');
  const theme = useTheme();
  const glass = useSyncExternalStore(
    subscribeTheme,
    () => document.documentElement.hasAttribute('data-glass'),
    () => false,
  );
  const motion = useSyncExternalStore(
    subscribeTheme,
    () => !document.documentElement.hasAttribute('data-still'),
    () => true,
  );
  function toggleMotion() {
    document.documentElement.toggleAttribute('data-still', motion);
    try {
      if (motion) localStorage.setItem('yunyue:motion', 'off');
      else localStorage.removeItem('yunyue:motion');
    } catch {
      /* Only this tab can remember the setting. */
    }
    window.dispatchEvent(new Event('yunyue:theme'));
  }
  function toggleGlass() {
    document.documentElement.toggleAttribute('data-glass', !glass);
    try {
      if (glass) localStorage.removeItem('yunyue:glass');
      else localStorage.setItem('yunyue:glass', 'on');
    } catch {
      // Like the character choice, this still applies to the open page.
    }
    window.dispatchEvent(new Event('yunyue:theme'));
  }
  useEffect(() => {
    if (priority) return;
    // The first idle callback often fires before a reader can tap play. Leave
    // the connection free for that tap and any first buffer still in progress.
    let cancel: (() => void) | undefined;
    const preload = () => {
      if (document.hidden) return;
      if (document.querySelector('audio[data-yunyue-audio][aria-busy="true"]')) {
        schedule();
        return;
      }
      const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
      setPriority((current) => current ?? (connection?.saveData ? 'preview' : 'low'));
    };
    const schedule = () => {
      cancel?.();
      if (document.readyState !== 'complete' || document.hidden) return;
      const timer = window.setTimeout(() => {
        if (typeof window.requestIdleCallback !== 'function') return preload();
        const idle = window.requestIdleCallback(preload);
        cancel = () => window.cancelIdleCallback(idle);
      }, 1500);
      cancel = () => window.clearTimeout(timer);
    };
    schedule();
    window.addEventListener('load', schedule);
    document.addEventListener('visibilitychange', schedule);
    return () => {
      cancel?.();
      window.removeEventListener('load', schedule);
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [priority]);
  return (
    <>
      <button
        type="button"
        className="shell-icon"
        onPointerEnter={prepareScenes}
        onFocus={prepareScenes}
        onClick={() => {
          prepareScenes();
          setOpen(true);
        }}
        aria-label="切换角色主题"
        aria-haspopup="dialog"
      >
        <Palette />
      </button>
      <Dialog open={open} close={() => setOpen(false)} title="角色主题" className="theme-dialog">
        <div className="theme-options">
          {themes.map((t) => (
            <button
              type="button"
              key={t.id}
              data-palette={t.id}
              aria-pressed={theme === t.id}
              onClick={() => {
                setTheme(t.id);
                setOpen(false);
              }}
            >
              {priority && <ThemePicture id={t.id} priority={priority} />}
              <span className="theme-name">
                <span className="theme-emblem">
                  <t.icon size={24} aria-hidden="true" />
                </span>
                <strong>{t.name}</strong>
                <small>{t.label}</small>
              </span>
            </button>
          ))}
        </div>
        <label className="theme-motion">
          <span>
            环境动效<small>窗外飘雪、星光与 Robin 的小动作</small>
          </span>
          <input
            type="checkbox"
            role="switch"
            aria-label="环境动效"
            checked={motion}
            onChange={toggleMotion}
          />
        </label>
        <label className="theme-glass">
          <span>
            玻璃效果<small>系统已减少透明度，可在本站单独开启</small>
          </span>
          <input
            type="checkbox"
            role="switch"
            aria-label="玻璃效果"
            checked={glass}
            onChange={toggleGlass}
          />
        </label>
      </Dialog>
    </>
  );
}
