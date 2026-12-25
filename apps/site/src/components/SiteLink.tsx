'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, type ComponentProps } from 'react';

function canPrepare(link: HTMLAnchorElement) {
  // Bookmarks and search results can also point outside the current public view.
  if (!link.isConnected || link.origin !== location.origin || link.target || link.hasAttribute('download') ||
      link.search || link.pathname === location.pathname || /^\/(admin|api)(\/|$)/.test(link.pathname)) return false;
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } };
  return !document.hidden && navigator.onLine && !connection?.saveData &&
    connection?.effectiveType !== '2g' && connection?.effectiveType !== 'slow-2g';
}

// A single archive can contain dozens of links. Let Next share in-flight and
// cached routes with the click, without prefetching everything in the viewport.
export default function SiteLink({
  onPointerEnter, onPointerLeave, onPointerDown, onFocus, onBlur, ...props
}: ComponentProps<typeof Link>) {
  const router = useRouter();
  const timer = useRef<number | undefined>(undefined);
  function cancel() {
    window.clearTimeout(timer.current);
  }
  function prepare(link: HTMLAnchorElement) {
    cancel();
    if (canPrepare(link)) router.prefetch(link.pathname);
  }
  function dwell(link: HTMLAnchorElement) {
    cancel();
    timer.current = window.setTimeout(() => prepare(link), 85);
  }
  return (
    <Link {...props} prefetch={false}
      onPointerEnter={event => {
        onPointerEnter?.(event);
        if (event.pointerType === 'mouse' && !event.buttons) dwell(event.currentTarget);
      }}
      onPointerLeave={event => { cancel(); onPointerLeave?.(event); }}
      onFocus={event => {
        onFocus?.(event);
        if (event.currentTarget.matches(':focus-visible')) dwell(event.currentTarget);
      }}
      onBlur={event => { cancel(); onBlur?.(event); }}
      onPointerDown={event => {
        onPointerDown?.(event);
        if (event.button || !event.isPrimary || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        // Touching a card often starts a scroll. Only warm a touch target immediately in the menu.
        if (event.pointerType === 'touch' && !event.currentTarget.closest('nav')) return;
        prepare(event.currentTarget);
      }}
    />
  );
}
