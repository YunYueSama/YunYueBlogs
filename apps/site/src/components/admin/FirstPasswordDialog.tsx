'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function FirstPasswordDialog({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    // The open attribute also exposes the native form before hydration.
    dialog.close();
    dialog.showModal();
  }, []);
  return <dialog open ref={ref} aria-labelledby="account-title" aria-describedby="account-description"
    className="first-password-dialog" onCancel={event => event.preventDefault()}>
    {children}
    <a href="/">返回公开博客</a>
  </dialog>;
}
