import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons';

// Dismiss explicitly: Safari pointer activation need not focus the action.
export function ActionMenu({
  label,
  children,
  triggerClassName,
  popupClassName,
  triggerContent,
  disabled = false,
}: {
  label: string;
  children: ReactNode;
  triggerClassName: string;
  popupClassName: string;
  triggerContent?: ReactNode;
  disabled?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null);
  const close = (restoreFocus = false) => {
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
    setOpen(false);
  };
  useLayoutEffect(() => {
    if (disabled) {
      setOpen(false);
      return;
    }
    if (!open) return;
    const popup = menu.current!,
      anchor = trigger.current!;
    const position = () => {
      const sidebar = document.getElementById('sidebar');
      const bottom =
        sidebar && getComputedStyle(sidebar).position === 'fixed' && sidebar.offsetHeight
          ? sidebar.getBoundingClientRect().top
          : innerHeight;
      popup.style.maxHeight = Math.max(0, bottom - 16) + 'px';
      const rect = anchor.getBoundingClientRect(),
        bounds = popup.getBoundingClientRect();
      popup.style.left =
        Math.max(8, Math.min(rect.right - bounds.width, innerWidth - bounds.width - 8)) + 'px';
      popup.style.top = Math.max(8, Math.min(rect.bottom + 6, bottom - bounds.height - 8)) + 'px';
    };
    position();
    const opened = anchor.getBoundingClientRect();
    (
      popup.querySelector<HTMLButtonElement>('button[aria-checked="true"]:not(:disabled)') ??
      popup.querySelector<HTMLButtonElement>('button:not(:disabled)')
    )?.focus({ preventScroll: true });
    const outside = (event: PointerEvent) => {
      if (!popup.contains(event.target as Node) && !anchor.contains(event.target as Node)) close();
    };
    // Scroll events arrive a frame late, so one from a scroll that finished before opening must not dismiss.
    const scroll = (event: Event) => {
      if (popup.contains(event.target as Node)) return;
      const now = anchor.getBoundingClientRect();
      if (Math.abs(now.top - opened.top) > 1 || Math.abs(now.left - opened.left) > 1) close();
    };
    const resize = () => close();
    document.addEventListener('pointerdown', outside);
    document.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', resize);
    };
  }, [open, disabled]);
  return (
    <>
      <button
        type="button"
        ref={trigger}
        className={`${triggerContent === undefined ? 'icon-button ' : ''}${triggerClassName}`}
        disabled={disabled}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {triggerContent ?? <Icon name="more" />}
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            id={id}
            className={`menu-content action-menu-popover fixed right-auto z-30 overflow-y-auto overscroll-contain max-h-[calc(100dvh-16px)] max-w-[calc(100vw-16px)] ${popupClassName}`}
            role="menu"
            aria-label={label}
            onPointerDown={(event) => event.stopPropagation()}
            onDragStart={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onClick={(event) => {
              event.stopPropagation();
              const button = (event.target as Element).closest('button');
              if (button && !button.disabled) close(true);
            }}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Escape' || event.key === 'Tab') {
                event.preventDefault();
                close(true);
                return;
              }
              const items = [
                ...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
              ];
              const index = items.indexOf(document.activeElement as HTMLButtonElement);
              if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
                event.preventDefault();
                const next =
                  event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? items.length - 1
                      : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) %
                        items.length;
                items[next]?.focus();
              }
            }}
          >
            {children}
          </div>,
          document.body,
        )}
    </>
  );
}
