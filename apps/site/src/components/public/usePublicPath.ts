'use client';

import { usePathname } from 'next/navigation';

export function usePublicPath() {
  const path = usePathname();
  // Vercel can render / as /index. The quote must occupy the same slot during hydration.
  return path === '/index' ? '/' : path;
}
