// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 chthollyphile and Folia contributors.
// VisualizerMonet.tsx / poster.rs. Pointer capture replaces the desktop drag controller.
// 2026-12-15: save just the horizontal offset, with keyboard and double-click reset.
import { useLayoutEffect, useRef } from 'react';

const storageKey = 'yunyue:monet-offset';
export function PortraitHanger() {
  const handle = useRef<HTMLDivElement>(null);
  const drag = useRef<{origin: number; offset: number} | undefined>(undefined);

  function move(offset: number, save = false) {
    const x = Math.round(Math.min(0, Math.max(-150, offset)));
    const node = handle.current!;
    node.setAttribute('aria-valuenow', String(x));
    node.closest<HTMLElement>('.music-page-grid')!.style.setProperty('--portrait-dx', x + 'px');
    if (save) {
      try { localStorage.setItem(storageKey, String(x)); } catch { /* Private mode. */ }
    }
  }
  const position = () => Number(handle.current!.getAttribute('aria-valuenow'));
  useLayoutEffect(() => {
    const grid = handle.current!.closest<HTMLElement>('.music-page-grid')!;
    try {
      const x = Number(localStorage.getItem(storageKey));
      if (Number.isFinite(x)) move(x);
    } catch { /* Storage is optional. */ }
    return () => { grid.style.removeProperty('--portrait-dx'); };
  }, []);
  return (
    <div
      className="portrait-hanger" ref={handle} role="slider" tabIndex={0}
      aria-label="封面水平位置" aria-valuemin={-150} aria-valuemax={0} aria-valuenow={0}
      title="左右拖动封面，双击复位"
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        drag.current = {origin: event.clientX, offset: position()};
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (drag.current && event.currentTarget.hasPointerCapture(event.pointerId))
          move(drag.current.offset + event.clientX - drag.current.origin);
      }}
      onPointerUp={(event) => {
        if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        move(position(), true);
        drag.current = undefined;
      }}
      onLostPointerCapture={() => {
        if (drag.current) move(drag.current.offset);
        drag.current = undefined;
      }}
      onDoubleClick={() => move(0, true)}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 25 : 5;
        switch (event.key) {
          case 'ArrowLeft': case 'ArrowDown': move(position() - step, true); break;
          case 'ArrowRight': case 'ArrowUp': move(position() + step, true); break;
          case 'Home': move(-150, true); break;
          case 'End': move(0, true); break;
          default: return;
        }
        event.preventDefault();
      }}
    />
  );
}
