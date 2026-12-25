'use client';

import Link from '@/components/SiteLink';
import { usePublicPath } from './usePublicPath';
import { ChevronLeft, ChevronRight, Music2, SkipForward, X } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { usePlaybackTime, usePlayer } from './PlayerProvider';
import { PlayToggle } from './Player';
import { useFloatingDrag } from './useFloatingDrag';
import { prepareRobinPortrait, Robin, type RobinTab } from './Robin';
import dynamic from 'next/dynamic';
import { clock } from './lyrics';

const DesktopRadio = dynamic(() => import('./DesktopRadio'), { ssr: false });
const desktopQuery = '(min-width: 768px)';
function subscribeDesktop(update: () => void) {
  const media = matchMedia(desktopQuery);
  media.addEventListener('change', update);
  return () => media.removeEventListener('change', update);
}
const isDesktop = () => matchMedia(desktopQuery).matches;
const serverDesktop = () => false;

const robinPortrait = <i className="robin-perch" aria-hidden="true">
  <img src="/images/robin/avatar-43191644.webp" width={48} height={56} alt="" draggable={false} />
</i>;

export function FloatingDock() {
  const model = usePlayer();
  const robinDesktop=useRef<HTMLButtonElement>(null);
  const robinMobile=useRef<HTMLDivElement>(null);
  const path = usePublicPath();
  const desktop = useSyncExternalStore(subscribeDesktop, isDesktop, serverDesktop);
  useFloatingDrag(robinDesktop, 'robin-launcher-position-v1', '.dock-robin', desktop);
  useFloatingDrag(robinMobile, 'robin-mobile-position-v1', '.dock-robin', !desktop);
  const [aside, setAside] = useState(false);
  const [folded, setFolded] = useState(false);
  const [robin, showRobin] = useState(false);
  const [robinReady,prepareRobin]=useState(false);
  const [tab, setTab] = useState<RobinTab>('chat');
  const [dismissed, dismiss] = useState('');
  const pointer = useRef<number | null>(null);
  const titleViewport = useRef<HTMLSpanElement>(null);
  const active = model.phase === 'playing' || model.phase === 'resolving-track';
  const [resting, setResting] = useState(false);
  useEffect(() => {
    let timer: number;
    let last = 0;
    const wake = () => {
      const now = Date.now();
      if (now - last < 1000) return;
      last = now;
      window.clearTimeout(timer);
      setResting(false);
      timer = window.setTimeout(() => setResting(true), 120000);
    };
    wake();
    const events = ['pointerdown', 'keydown', 'scroll', 'focus'];
    for (const name of events) window.addEventListener(name, wake, { passive: true });
    return () => {
      window.clearTimeout(timer);
      for (const name of events) window.removeEventListener(name, wake);
    };
  }, []);
  const activity = model.phase === 'playing' ? 'music' : resting ? 'sleep' :
    path.startsWith('/posts/') || path.startsWith('/chatter/') ? 'reading' : 'awake';
  const [inView, setInView] = useState(path === '/');
  useEffect(() => {
    const radio = document.querySelector('.study-hero .home-radio');
    setInView(!!radio);
    if (!radio) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    observer.observe(radio);
    return () => observer.disconnect();
  }, [path]);
  const hasAudio = !!model.track && path !== '/music' && !(desktop && path === '/' && inView);
  const time = usePlaybackTime(aside && hasAudio && active && !folded);
  const openRobin = () => {
    setAside(false);
    setTab('chat');
    prepareRobin(true);
    showRobin(true);
  };
  useEffect(() => {
    const trigger = (e: MouseEvent) => {
      const opener = (e.target as Element | null)?.closest<HTMLElement>(
        '[data-robin-open], [data-robin-quiz]',
      );
      if (opener) {
        setTab(opener.dataset.robinOpen === 'chat' ? 'chat' : 'quiz');
        prepareRobin(true);
        showRobin(true);
      }
    };
    document.addEventListener('click', trigger);
    return () => document.removeEventListener('click', trigger);
  }, []);
  useEffect(() => {
    setAside(false);
  }, [path]);
  useEffect(() => {
    const viewport = titleViewport.current,
      text = viewport?.firstElementChild as HTMLElement | undefined;
    if (!viewport || !text) return;
    const measure = () => {
      const overflow = Math.max(0, text.scrollWidth - viewport.clientWidth);
      viewport.dataset.marquee = String(overflow > 2);
      viewport.style.setProperty('--song-drift', -overflow + 'px');
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(text);
    return () => observer.disconnect();
  }, [model.track?.title, active, folded, hasAudio]);
  useEffect(() => {
    if (model.phase !== 'error') dismiss('');
  }, [model.phase]);
  return (
    <>
      <div className="shell-desktop-dock">
        {desktop && model.track && <DesktopRadio hidden={!hasAudio} />}
        <button ref={robinDesktop} className="dock-robin" data-activity={activity} type="button" onPointerEnter={prepareRobinPortrait} onFocus={prepareRobinPortrait} onClick={openRobin} aria-label="打开罗宾" title="Robin · 点击聊天，拖动移动">
          {robinPortrait}
        </button>
      </div>
      <div
        ref={robinMobile}
        className="shell-mobile-dock"
        data-active={hasAudio && active}
        data-folded={folded && hasAudio && active}
        onTouchStart={(e) => {
          pointer.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (
            pointer.current !== null &&
            pointer.current - e.changedTouches[0].clientX > 32 &&
            hasAudio &&
            active
          ) {
            setFolded(true);
            setAside(false);
          }
          pointer.current = null;
        }}
      >
        {folded && hasAudio && active ? (
          <button
            type="button"
            className="dock-ear"
            aria-label="展开音乐与罗宾"
            onClick={() => setFolded(false)}
          >
            <ChevronLeft size={17} />
          </button>
        ) : (
          <>
            {hasAudio && active && (
              <>
                <button
                  type="button"
                  className="dock-mobile-song"
                  aria-expanded={aside}
                  aria-label="展开迷你播放器"
                  onClick={() => setAside((v) => !v)}
                >
                  <Music2 size={15} />
                  <span ref={titleViewport}>
                    <span>{model.track?.title}</span>
                  </span>
                </button>
                <PlayToggle className="dock-mobile-play" />
              </>
            )}
            <button className="dock-robin" data-activity={activity} type="button" onPointerEnter={prepareRobinPortrait} onFocus={prepareRobinPortrait} onClick={openRobin} aria-label="打开罗宾" title="Robin · 点击聊天，拖动移动">
              {robinPortrait}
            </button>
          </>
        )}
        {aside && hasAudio && active && !folded && (
          <div className="dock-mobile-panel">
            <strong>{model.track?.title}</strong>
            <span>
              {clock(time)} / {clock(model.duration)}
            </span>
            <div>
              <Link href="/music">私人电台</Link>
              <button type="button" aria-label="下一首" onClick={() => model.next()}>
                <SkipForward size={18} />
              </button>
              <button
                type="button"
                aria-label="贴边收起"
                onClick={() => {
                  setFolded(true);
                  setAside(false);
                }}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          </div>
        )}
      </div>
      {model.phase === 'error' && model.message && dismissed !== model.message && path !== '/music' && (
        <div className="radio-toast" role="alert">
          <span>{model.message}</span>
          <button type="button" onClick={() => model.play()}>
            重试
          </button>
          <button type="button" onClick={() => model.next()}>
            下一首
          </button>
          <button type="button" onClick={() => dismiss(model.message)} aria-label="关闭提示">
            <X size={15} />
          </button>
        </div>
      )}
      {robinReady && <Robin open={robin} tab={tab} setTab={setTab} close={() => showRobin(false)} />}
    </>
  );
}
