'use client';
import { useLayoutEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

// Navigation API can cancel a history traversal before Next changes the route.
type TraverseEvent = Event & { navigationType: string; cancelable: boolean };
declare global { interface Window { __studioTraverseGuard?: (event: PopStateEvent) => void; } }
let historyTracked = false;
function trackHistory() {
  if (historyTracked) return;
  historyTracked = true;
  const push = history.pushState.bind(history), replace = history.replaceState.bind(history);
  let index = Number(history.state?.studioPosition) || 0;
  replace({ ...history.state, studioPosition: index }, '');
  history.pushState = (state, unused, url) => { index = (Number(history.state?.studioPosition) || 0) + 1; push({ ...state, studioPosition: index }, unused, url); };
  history.replaceState = (state, unused, url) => replace({ ...state, studioPosition: history.state?.studioPosition ?? index }, unused, url);
}
export function useUnsavedNavigation(dirty: boolean, beforeLeave?: () => Promise<void>, backup = false) {
  const router = useRouter(), latest = useRef(beforeLeave);
  latest.current = beforeLeave;
  // Back on the first frame of the list must not reach the editor's old confirmation.
  useLayoutEffect(() => {
    const navigation = (window as unknown as { navigation?: EventTarget }).navigation;
    if (!navigation) trackHistory();
    if (!dirty) return;
    const message = backup ? '有未保存的修改。保留本机备份并离开？' : '有未保存的修改，确定离开并放弃修改？';
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    const click = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const link = target?.closest<HTMLAnchorElement>('a[href]');
      if (!link || link.target === '_blank' || link.hasAttribute('download') || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
      const url = new URL(link.href);
      if (url.origin !== location.origin || url.pathname + url.search === location.pathname + location.search) return;
      event.preventDefault(); event.stopPropagation();
      if (window.confirm(message)) void Promise.resolve(latest.current?.()).finally(() => router.push(url.pathname + url.search + url.hash));
    };
    const traverse = (event: Event) => {
      const next = event as TraverseEvent;
      if (next.navigationType !== 'traverse' || !next.cancelable) return;
      if (!window.confirm(message)) event.preventDefault();
      else void latest.current?.();
    };
    let restoring = false;
    const position = Number(history.state?.studioPosition) || 0;
    const fallback = (event: PopStateEvent) => {
      if (restoring) { restoring = false; return; }
      if (!window.confirm(message)) {
        event.stopImmediatePropagation(); restoring = true;
        // A cancelled Forward needs a negative delta; always calling forward loses the form.
        const next = Number(event.state?.studioPosition);
        history.go(Number.isFinite(next) ? position - next : 1);
      }
      else void latest.current?.();
    };
    window.addEventListener('beforeunload', unload);
    document.addEventListener('click', click, true);
    if (navigation) navigation.addEventListener('navigate', traverse);
    else window.__studioTraverseGuard = fallback;
    return () => {
      window.removeEventListener('beforeunload', unload);
      document.removeEventListener('click', click, true);
      navigation?.removeEventListener('navigate', traverse);
      if (window.__studioTraverseGuard === fallback) delete window.__studioTraverseGuard;
    };
  }, [dirty, backup, router]);
}
