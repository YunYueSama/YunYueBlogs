'use client';

import type { ReactNode } from 'react';

export function CodeCopy({ children }: { children: ReactNode }) {
  return (
    <div
      onClick={async (event) => {
        const button = (event.target as Element).closest<HTMLButtonElement>('[data-copy-code]');
        const code = button?.closest('figure')?.querySelector('pre code');
        if (!button || !code) return;
        try {
          await navigator.clipboard.writeText(code.textContent || '');
          button.textContent = '已复制';
        } catch {
          button.textContent = '请手动选择复制';
        }
      }}
    >
      {children}
    </div>
  );
}
