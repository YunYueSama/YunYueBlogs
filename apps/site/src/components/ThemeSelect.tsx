'use client';

import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import '../styles/theme-select.css';

type Props = {
  label: string;
  options: readonly (readonly [string, string])[];
  name?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  className?: string;
};

export function ThemeSelect({
  label,
  options,
  name,
  value,
  defaultValue,
  onValueChange,
  disabled,
  required,
  className,
}: Props) {
  const field = useRef<HTMLSelectElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const listId = useId();
  const search = useRef({ text: '', time: 0 });
  const [enhanced, setEnhanced] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [current, setCurrent] = useState(defaultValue);
  const selected = Math.max(
    0,
    options.findIndex(([key]) => key === (value ?? current)),
  );

  useEffect(() => {
    const select = field.current!;
    // Keep native selection and form submission working while scripts load, and on old browsers.
    if (!('showPopover' in HTMLElement.prototype)) return;
    const enhance = () => {
      setCurrent(select.value);
      setEnhanced(true);
    };
    // A reader may already be choosing in the server-rendered menu on a slow connection.
    if (document.activeElement === select) select.addEventListener('blur', enhance, { once: true });
    else enhance();
    // The studio resets its form after adding a record. Reset fires before the browser restores values.
    const reset = () => queueMicrotask(() => setCurrent(select.value));
    const form = select.form;
    form?.addEventListener('reset', reset);
    return () => {
      form?.removeEventListener('reset', reset);
      select.removeEventListener('blur', enhance);
    };
  }, []);

  function position() {
    const box = trigger.current!.getBoundingClientRect();
    const panel = menu.current!;
    const width = Math.min(Math.max(box.width, 176), document.documentElement.clientWidth - 16);
    const below = innerHeight - box.bottom - 14;
    const above = box.top - 14;
    const flip = below < Math.min(316, options.length * 44 + 12) && above > below;
    Object.assign(panel.style, {
      width: width + 'px',
      maxHeight: Math.max(44, Math.min(316, flip ? above : below)) + 'px',
      left:
        Math.max(8, Math.min(box.left, document.documentElement.clientWidth - width - 8)) + 'px',
      top: flip ? 'auto' : box.bottom + 5 + 'px',
      bottom: flip ? innerHeight - box.top + 5 + 'px' : 'auto',
    });
  }

  useLayoutEffect(() => {
    if (!open) return;
    if (disabled) {
      menu.current?.hidePopover();
      return;
    }
    const update = (e: Event) => {
      if (e.target !== menu.current) position();
    };
    window.addEventListener('resize', update);
    document.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      document.removeEventListener('scroll', update, true);
    };
  }, [open, disabled, options.length]);

  useLayoutEffect(() => {
    if (open) menu.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  function choose(index: number) {
    const select = field.current!;
    select.value = options[index][0];
    select.dispatchEvent(new Event('change', { bubbles: true }));
    menu.current?.hidePopover();
  }

  function keyboard(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return;
    const panel = menu.current!;
    // The next key can arrive before the browser delivers the queued toggle event.
    const expanded = panel.matches(':popover-open');
    const show = (index: number) => {
      setActive(index);
      if (!expanded) {
        position();
        panel.showPopover();
      }
    };
    switch (event.key) {
      case 'Enter':
      case ' ':
        if (expanded) choose(active);
        else show(selected);
        break;
      case 'ArrowDown':
        show(expanded ? Math.min(active + 1, options.length - 1) : selected);
        break;
      case 'ArrowUp':
        show(expanded ? Math.max(active - 1, 0) : selected);
        break;
      case 'Home':
        show(0);
        break;
      case 'End':
        show(options.length - 1);
        break;
      case 'Tab':
        if (expanded) choose(active);
        return;
      case 'Escape':
        if (!expanded) return;
        panel.hidePopover();
        event.stopPropagation();
        break;
      default: {
        if (event.key.length !== 1) return;
        const now = Date.now();
        const prefix =
          (now - search.current.time < 650 ? search.current.text : '') +
          event.key.toLocaleLowerCase();
        search.current = { text: prefix, time: now };
        const match = options.findIndex(([, title]) =>
          title.toLocaleLowerCase().startsWith(prefix),
        );
        if (match >= 0) show(match);
      }
    }
    event.preventDefault();
  }

  return (
    <span className={['theme-select', className].filter(Boolean).join(' ')}>
      {enhanced && (
        <button
          className="theme-select-trigger"
          type="button"
          role="combobox"
          ref={trigger}
          aria-label={label}
          aria-expanded={open}
          aria-controls={listId}
          aria-haspopup="listbox"
          aria-required={required}
          aria-activedescendant={open ? listId + '-' + active : undefined}
          disabled={disabled || !options.length}
          popoverTarget={listId}
          onClick={() => {
            setActive(selected);
            position();
          }}
          onKeyDown={keyboard}
        >
          <span>{options[selected]?.[1] ?? '请选择'}</span>
          <ChevronDown size={15} aria-hidden="true" />
        </button>
      )}
      <select
        className="theme-select-native"
        ref={field}
        name={name}
        aria-label={label}
        hidden={enhanced}
        value={value}
        defaultValue={value === undefined ? defaultValue : undefined}
        disabled={disabled}
        required={required}
        onChange={(e) => {
          setCurrent(e.currentTarget.value);
          onValueChange?.(e.currentTarget.value);
        }}
      >
        {options.map(([key, title]) => (
          <option key={key} value={key}>
            {title}
          </option>
        ))}
      </select>
      {enhanced &&
        createPortal(
          <div
            id={listId}
            ref={menu}
            popover="auto"
            className="theme-select-menu"
            role="listbox"
            aria-label={label}
            onToggle={(event) => {
              const visible = event.currentTarget.matches(':popover-open');
              setOpen(visible);
              if (!visible) search.current.text = '';
            }}
          >
            {options.map(([key, title], index) => (
              <div
                key={key}
                id={listId + '-' + index}
                role="option"
                aria-selected={index === selected}
                data-active={active === index || undefined}
                onPointerMove={(e) => {
                  if (e.pointerType === 'mouse') setActive(index);
                }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={(event) => {
                  // Portal events still bubble through React. Prevent the surrounding label from reopening the control.
                  event.preventDefault();
                  choose(index);
                  trigger.current?.focus({ preventScroll: true });
                }}
              >
                <span>{title}</span>
                {selected === index && <Check size={16} aria-hidden="true" />}
              </div>
            ))}
          </div>,
          field.current?.closest('dialog[open]') ?? document.body,
        )}
    </span>
  );
}
