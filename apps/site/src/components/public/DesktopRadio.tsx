'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, Disc3, Minimize2, PictureInPicture2, SkipBack, SkipForward } from 'lucide-react';
import Link from '@/components/SiteLink';
import { PlayToggle, useCurrentLyric } from './Player';
import { usePlaybackTime, usePlayer } from './PlayerProvider';
import { useFloatingDrag } from './useFloatingDrag';
import { coverImage } from './track-art';
import { clock } from './lyrics';

type PictureWindow = Window & {
  documentPictureInPicture?: { requestWindow: (size: { width: number; height: number }) => Promise<Window> };
};

export default function DesktopRadio({ hidden }: { hidden: boolean }) {
  const { track, next, seek, duration, phase } = usePlayer();
  const playerRef = useRef<HTMLElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [popup, setPopup] = useState<Window | null>(null);
  const time = usePlaybackTime((expanded && !hidden) || !!popup);
  const lyric = useCurrentLyric(time);
  const [message, setMessage] = useState('');
  useEffect(() => () => { if (popup && !popup.closed) popup.close(); }, [popup]);
  async function openPictureWindow() {
    if (popup && !popup.closed) { popup.close(); return; }
    const api = (window as PictureWindow).documentPictureInPicture;
    if (!api) { setMessage('当前浏览器暂不支持独立播放器，可使用桌面版 Chrome 或 Edge 打开。'); return; }
    try {
      const win = await api.requestWindow({ width: 350, height: 200 });
      win.document.title = '云端旋律';
      const style = win.document.createElement('style');
      style.textContent = `
        * { box-sizing: border-box }
        body { margin:0; padding:18px; background:var(--paper); color:var(--ink); font:14px system-ui,sans-serif }
        strong, small { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
        strong { font: 600 21px Georgia,serif } small { margin:4px 0; opacity:.75 }
        .desktop-radio-controls { display:flex; justify-content:center; align-items:center; gap:14px; margin:12px 0 }
        button { display:grid; place-items:center; color:inherit; background:transparent; border:0; border-radius:50%; width:38px; height:38px; cursor:pointer }
        svg { width:17px }
        .radio-play { background:var(--accent); color:var(--paper); width:44px; height:44px }
        p { margin:6px 0; text-align:center; line-height:1.6 }
      `;
      win.document.head.append(style);
      const syncTheme = () => {
        const theme = getComputedStyle(document.documentElement);
        for (const [local, site] of [['--paper', '--bg-base'], ['--ink', '--text-primary'], ['--accent', '--accent']]) {
          win.document.body.style.setProperty(local, theme.getPropertyValue(site));
        }
      };
      syncTheme();
      window.addEventListener('yunyue:theme', syncTheme);
      win.addEventListener('pagehide', () => {
        window.removeEventListener('yunyue:theme', syncTheme);
        setPopup(null);
      }, { once: true });
      setMessage('');
      setPopup(win);
    } catch { setMessage('独立窗口未能打开，可以再点一次，或继续使用当前播放器。'); }
  }
  useFloatingDrag(playerRef, 'music-player-position-v1', '[data-drag-player]');
  const controls = <div className="desktop-radio-controls">
    <button type="button" className="shell-icon" aria-label="上一首" onClick={() => next(-1)}><SkipBack /></button>
    <PlayToggle />
    <button type="button" className="shell-icon" aria-label="下一首" onClick={() => next()}><SkipForward /></button>
  </div>;
  return <>
    <aside ref={playerRef} hidden={hidden} className="dock-music" data-expanded={expanded} aria-label="悬浮音乐播放器">
      {expanded ? <>
        <div className="desktop-radio-handle" data-drag-player tabIndex={0} aria-label="移动音乐播放器" title="拖动移动，Alt 加方向键移动，Alt 加 Home 复位"><span /></div>
        <div className="desktop-radio-title" data-drag-player>
          {coverImage(track,96) && <img className="desktop-radio-cover" src={coverImage(track,96)} alt="" width={44} height={44}/>}
          <div><strong>{track?.title}</strong><small>{track?.artist}</small></div>
          <button type="button" className="shell-icon" aria-label={popup ? '关闭独立播放器' : '独立悬浮播放器'} onClick={openPictureWindow}><PictureInPicture2 /></button>
          <button type="button" className="shell-icon" aria-label="最小化音乐播放器" onClick={() => setExpanded(false)}><Minimize2 /></button>
        </div>
        <p className="desktop-radio-lyric" data-drag-player>{lyric || (phase === 'resolving-track' ? '正在准备播放' : track?.album)}</p>
        {controls}
        <label className="desktop-radio-progress"><span>{clock(time)}</span><input type="range" aria-label="悬浮播放器进度" min={0} max={duration || 1} step={0.1} value={Math.min(time, duration)} disabled={!duration} onChange={(e) => seek(Number(e.target.value))} /><span>{clock(duration)}</span></label>
        <Link href="/music" className="desktop-radio-link">完整音乐页 <ArrowUpRight size={14} /></Link>
        {message && <p role="status" className="desktop-radio-message">{message}</p>}
      </> : <>
        <button type="button" className="dock-disc" data-drag-player title="点击展开，拖动移动" aria-label="展开迷你播放器" aria-expanded={false} onClick={() => setExpanded(true)}><Disc3 className={phase === 'playing' ? 'disc-turn' : ''} /></button>
        {(phase === 'playing' || duration > 0) && <PlayToggle className="shell-icon" />}
      </>}
    </aside>
    {popup && createPortal(<section aria-label="独立音乐播放器"><strong>{track?.title}</strong><small>{track?.artist}</small>{controls}<p>{lyric || track?.album}</p></section>, popup.document.body)}
  </>;
}
