'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Check, Palette } from 'lucide-react';
import { Dialog } from './Dialog';
import portraits from '@/lib/generated-theme-portraits.json';

export const themes = [
  {
    id: 'aoko',
    name: '苍崎青子',
    label: '青色回路',
    swatches: ['#F5F8F6', '#183537', '#08767C'],
  },
  {
    id: 'alice',
    name: '久远寺有珠',
    label: '洋馆月色',
    swatches: ['#171522', '#F0EAF5', '#C4ABD9'],
  },
  {
    id: 'soujuurou',
    name: '静希草十郎',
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
  const reduced = matchMedia(
    '(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce)',
  ).matches;
  if (document.hidden || reduced) {
    apply();
    return;
  }
  // Touch devices can miss several frames taking a full viewport snapshot. Animate only the small seal.
  if (!document.startViewTransition || matchMedia('(pointer: coarse), (hover: none)').matches) {
    apply();
    document.querySelector('.shell-brand > span')?.animate?.(
      [{ opacity: 0.72, transform: 'scale(0.93)' }, { opacity: 1, transform: 'scale(1)' }],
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
export function ThemeSwitcher() {
  const [open, setOpen] = useState(false);
  const [primed, setPrimed] = useState(false);
  const [ready, setReady] = useState(0);
  const theme = useTheme();
  useEffect(() => {
    // Decode the small bundled portraits in idle time, before a first tap on touch screens.
    if (typeof window.requestIdleCallback === 'function') {
      const idle = window.requestIdleCallback(() => setPrimed(true));
      return () => window.cancelIdleCallback(idle);
    }
    const timer = window.setTimeout(() => setPrimed(true), 350);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <>
      <button
        type="button"
        className="shell-icon"
        onPointerEnter={() => setPrimed(true)}
        onFocus={() => setPrimed(true)}
        onClick={() => { setPrimed(true); setOpen(true); }}
        aria-label="切换角色主题"
        aria-haspopup="dialog"
      >
        <Palette />
      </button>
      <Dialog open={open && ready >= themes.length} close={() => setOpen(false)} title="角色主题" className="theme-dialog">
        <div className="theme-options">
          {themes.map((t) => (
            <button
              type="button"
              key={t.id}
              aria-pressed={theme === t.id}
              onClick={() => {
                setTheme(t.id);
                setOpen(false);
              }}
            >
              {primed && (
                <img
                  className="theme-portrait"
                  src={portraits[t.id]}
                  width={40}
                  height={44}
                  decoding="sync"
                  onLoad={() => setReady((count) => count + 1)}
                  onError={() => setReady((count) => count + 1)}
                  alt=""
                />
              )}
              <span className="theme-swatches">
                {t.swatches.map((s) => (
                  <i key={s} style={{ background: s }} />
                ))}
              </span>
              <span>
                <strong>{t.name}</strong>
                <small>{t.label}</small>
              </span>
              {theme === t.id && <Check size={17} />}
            </button>
          ))}
        </div>
      </Dialog>
    </>
  );
}
