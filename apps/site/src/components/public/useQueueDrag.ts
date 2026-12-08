import { useEffect, type RefObject } from 'react';

export function useQueueDrag(
  ref: RefObject<HTMLOListElement | null>,
  enabled: boolean,
  move: (from: string, to: string) => void,
) {
  useEffect(() => {
    const wall = ref.current;
    if (!wall || !enabled) return;
    const events = new AbortController();
    const options = { signal: events.signal };
    let source: HTMLElement | null = null, target: HTMLElement | null = null;
    let pointer = -1, x = 0, y = 0, frame = 0;

    function hit(x: number, y: number) {
      const row = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-track-id]');
      return row?.parentElement === wall ? row : null;
    }
    function update() {
      frame = 0;
      if (!source || !wall) return;
      const rect = wall.getBoundingClientRect();
      const inside = x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
      const speed = (distance: number) => Math.ceil(Math.max(0, 32 - distance) / 3);
      const dx = inside ? speed(rect.right - x) - speed(x - rect.left) : 0;
      const dy = inside ? speed(rect.bottom - y) - speed(y - rect.top) : 0;
      const left = wall.scrollLeft, top = wall.scrollTop;
      if (dx || dy) wall.scrollBy(dx, dy);
      const next = hit(x, y);
      if (next !== target) {
        target?.removeAttribute('data-drop');
        target = next;
        if (target && target !== source) target.dataset.drop = 'true';
      }
      if (wall.scrollLeft !== left || wall.scrollTop !== top) frame = requestAnimationFrame(update);
    }
    function clear() {
      cancelAnimationFrame(frame);
      frame = 0;
      source?.removeAttribute('data-moving');
      target?.removeAttribute('data-drop');
      source = target = null;
      if (wall?.hasPointerCapture(pointer)) wall.releasePointerCapture(pointer);
      pointer = -1;
    }
    wall.addEventListener('pointerdown', e => {
      if (pointer !== -1 || !e.isPrimary || e.button !== 0) return;
      source = hit(e.clientX, e.clientY);
      if (!source) return;
      e.preventDefault();
      source.dataset.moving = 'true';
      pointer = e.pointerId;
      wall.setPointerCapture(pointer);
    }, options);
    wall.addEventListener('pointermove', e => {
      if (e.pointerId !== pointer) return;
      x = e.clientX; y = e.clientY;
      if (!frame) frame = requestAnimationFrame(update);
    }, options);
    wall.addEventListener('pointerup', e => {
      if (e.pointerId !== pointer) return;
      const from = source?.dataset.trackId, to = hit(e.clientX, e.clientY)?.dataset.trackId;
      clear();
      if (from && to) move(from, to);
    }, options);
    const cancel = (e: PointerEvent) => { if (e.pointerId === pointer) clear(); };
    wall.addEventListener('lostpointercapture', cancel, options);
    wall.addEventListener('pointercancel', cancel, options);
    wall.addEventListener('dragstart', e => e.preventDefault(), options);
    return () => { events.abort(); if (source) clear(); };
  }, [ref, enabled, move]);
}
