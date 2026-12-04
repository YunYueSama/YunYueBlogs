'use client';
import { useEffect, useRef, useState } from 'react';
import type { MusicBackground } from './music-appearance';

export function MusicBackdrop({ mode, cover, playing }: { mode: MusicBackground; cover: string; playing: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let intersecting = false;
    const update = () => setVisible(intersecting && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => { intersecting = entry.isIntersecting; update(); });
    if (root.current) observer.observe(root.current);
    document.addEventListener('visibilitychange', update);
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', update); };
  }, []);
  return <div ref={root} className="music-backdrop" data-background={mode} data-moving={playing && visible} aria-hidden="true">
    {cover && mode !== 'common' && mode !== 'sora' && <img src={cover} alt="" decoding="async" referrerPolicy="no-referrer"/>}
    <div className="backdrop-field"/><div className="backdrop-texture"/><div className="backdrop-wash"/>
  </div>;
}
