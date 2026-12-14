'use client';
import { useEffect, type RefObject } from 'react';

/** Native touch/wheel scrolling; mouse dragging adds a short, bounded coast. */
export function useWallDrag(ref: RefObject<HTMLOListElement | null>, enabled: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    const events = new AbortController(), options = { signal: events.signal };
    let frame = 0, suppressClick = false;
    let drag: { id: number; start: number; startX: number; last: number; lastX: number; at: number; top: number; left: number; velocity: number; velocityX: number; moved: boolean } | undefined;
    const stop = () => cancelAnimationFrame(frame);
    el.addEventListener('pointerdown', event => {
      stop(); suppressClick = false;
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      drag = {id:event.pointerId,start:event.clientY,startX:event.clientX,last:event.clientY,lastX:event.clientX,at:event.timeStamp,top:el.scrollTop,left:el.scrollLeft,velocity:0,velocityX:0,moved:false};
    }, options);
    el.addEventListener('pointermove', event => {
      if (!drag || drag.id !== event.pointerId) return;
      if (!drag.moved && Math.hypot(event.clientY - drag.start,event.clientX - drag.startX) < 7) return;
      if (!drag.moved) { drag.moved = true; el.setPointerCapture(event.pointerId); el.dataset.dragging = 'true'; }
      event.preventDefault();
      const dt = Math.max(8, event.timeStamp - drag.at);
      drag.velocity = Math.max(-1.8, Math.min(1.8, (drag.last - event.clientY) / dt));
      drag.velocityX = Math.max(-1.8, Math.min(1.8, (drag.lastX - event.clientX) / dt));
      drag.last = event.clientY; drag.lastX = event.clientX; drag.at = event.timeStamp;
      el.scrollTop = drag.top + drag.start - event.clientY;
      el.scrollLeft = drag.left + drag.startX - event.clientX;
    }, options);
    const finish = (event: PointerEvent) => {
      if (!drag || drag.id !== event.pointerId) return;
      const current = drag; drag = undefined;
      delete el.dataset.dragging;
      suppressClick = current.moved;
      if (el.hasPointerCapture(event.pointerId)) el.releasePointerCapture(event.pointerId);
      if (!current.moved || event.type !== 'pointerup' || event.timeStamp - current.at > 100 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      let velocity = current.velocity, velocityX = current.velocityX, last = performance.now(), began = last;
      const decay = Math.abs(velocityX) > .8 ? 245 : 145;
      const coast = (now: number) => {
        const dt = Math.min(32, now - last); last = now;
        const before = el.scrollTop, beforeX = el.scrollLeft;
        el.scrollTop += velocity * dt; el.scrollLeft += velocityX * dt;
        velocity *= Math.exp(-dt / 180);
        velocityX *= Math.exp(-dt / decay);
        if (Math.hypot(velocity,velocityX) > .025 && (el.scrollTop !== before || el.scrollLeft !== beforeX) && now - began < 700) frame = requestAnimationFrame(coast);
      };
      frame = requestAnimationFrame(coast);
    };
    el.addEventListener('pointerup', finish, options);
    el.addEventListener('pointercancel', finish, options);
    el.addEventListener('lostpointercapture', finish, options);
    el.addEventListener('click', event => { if (suppressClick) { event.preventDefault(); event.stopImmediatePropagation(); suppressClick = false; } }, {...options,capture:true});
    el.addEventListener('dragstart', event => event.preventDefault(), options);
    el.addEventListener('wheel', stop, {...options,passive:true});
    document.addEventListener('visibilitychange', stop, options);
    return () => { stop(); events.abort(); };
  }, [ref, enabled]);
}
