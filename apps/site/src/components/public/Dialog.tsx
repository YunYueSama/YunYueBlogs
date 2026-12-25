'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useFloatingDrag } from './useFloatingDrag';
import { X } from 'lucide-react';

export function Dialog({
  open,
  close,
  title,
  children,
  className = '',
  dragKey,
  heading,
  actions,
}: {
  open: boolean;
  close: () => void;
  title: string;
  children: ReactNode;
  className?: string;
  dragKey?: string;
  heading?: ReactNode;
  actions?: ReactNode;
}) {
  const element = useRef<HTMLDialogElement>(null);
  useFloatingDrag(element, dragKey || '', '.shell-dialog-head', Boolean(dragKey && open));
  useLayoutEffect(() => {
    const dialog = element.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      if (
        dialog.classList.contains('robin-dialog') &&
        !document.documentElement.hasAttribute('data-still') &&
        !matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)').matches
      ) {
        const perch = Array.from(document.querySelectorAll('.dock-robin'))
          .find((button) => button.getClientRects().length)
          ?.getBoundingClientRect();
        if (perch) {
          const box = dialog.getBoundingClientRect();
          // Keep the pivot on the dialog, even when the viewport shrinks mid-open.
          const x = Math.min(100, Math.max(0, ((perch.x + perch.width / 2 - box.x) * 100) / box.width));
          const y = Math.min(
            100,
            Math.max(0, ((perch.y + perch.height / 2 - box.y) * 100) / box.height),
          );
          const origin = x + '% ' + y + '%';
          dialog.animate(
            [
              { transformOrigin: origin, transform: 'scale(.91)', opacity: 0.45 },
              { transformOrigin: origin, transform: 'scale(1)', opacity: 1 },
            ],
            { duration: 260, easing: 'cubic-bezier(.22,1,.36,1)' },
          );
        }
      }
    }
    if (!open && dialog.open) dialog.close();
    if (open) {
      const root = document.documentElement;
      const gutter = root.style.scrollbarGutter;
      // Reserve only an existing scrollbar: locking it must not shift the page,
      // while overlay-scrollbar devices must not gain an empty side strip.
      if (innerWidth > root.clientWidth) root.style.scrollbarGutter = 'stable';
      const previous = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = previous;
        root.style.scrollbarGutter = gutter;
      };
    }
  }, [open]);
  return (
    <dialog
      ref={element}
      className={'shell-dialog ' + className}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="shell-dialog-inner">
        <div
          className="shell-dialog-head"
          tabIndex={dragKey ? 0 : undefined}
          title={dragKey ? '拖动移动；Alt 加方向键移动，Alt 加 Home 复位' : undefined}
        >
          <h2>{heading || title}</h2>
          {actions}
          <button type="button" className="shell-icon" onClick={close} aria-label="关闭">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
