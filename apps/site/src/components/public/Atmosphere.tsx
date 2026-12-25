'use client';

import { useEffect } from 'react';

// Local dates follow the visitor, even across midnight in a long reading session.
export function Atmosphere() {
  useEffect(() => {
    const root = document.documentElement;
    let timer: number;
    function sync() {
      window.clearTimeout(timer);
      const paused = document.hidden || !document.hasFocus();
      root.toggleAttribute('data-away', paused);
      if (document.hidden) return;
      const now = new Date();
      const hour = now.getHours();
      const month = now.getMonth() + 1;
      const day = now.getDate();
      root.dataset.light = hour < 5 || hour >= 23 ? 'late' : hour < 7 || hour >= 18 ? 'night' : 'day';
      root.dataset.season = month === 12 || month <= 2 ? 'winter' : month <= 5 ? 'spring' : 'sun';
      root.toggleAttribute('data-christmas', month === 12 && (day === 24 || day === 25));
      const birthday =
        month === 7 && day === 7
          ? 'aoko'
          : month === 9 && day === 30
            ? 'alice'
            : month === 4 && day === 12
              ? 'soujuurou'
              : '';
      if (root.dataset.birthday !== birthday) {
        root.dataset.birthday = birthday;
        window.dispatchEvent(new Event('yunyue:calendar'));
      }
      // One wake-up at the next hour. No polling while away.
      if (!paused)
        timer = window.setTimeout(sync, new Date(now).setHours(hour + 1, 0, 0, 0) - now.getTime());
    }
    sync();
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('focus', sync);
    window.addEventListener('blur', sync);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('focus', sync);
      window.removeEventListener('blur', sync);
    };
  }, []);
  return <span className="character-air" aria-hidden="true" />;
}
