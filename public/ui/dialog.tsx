import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
export function useUnsavedChanges(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
}

function fitDialogViewport(dialog: HTMLDialogElement) {
  const viewport = window.visualViewport;
  // A phone keyboard can shrink and pan the visual viewport without resizing the page.
  function place() {
    const visible = viewport?.scale === 1 ? viewport : null;
    const height = visible?.height ?? innerHeight;
    const top = visible?.offsetTop ?? 0;
    const bottom = Math.max(0, innerHeight - height - top);
    dialog.style.setProperty('--dialog-height', height + 'px');
    dialog.style.setProperty('--dialog-top', top + 'px');
    dialog.style.setProperty('--dialog-bottom', bottom + 'px');
    dialog.toggleAttribute('data-compact', height < 400);
  }
  function resize() {
    place();
    if (viewport && viewport.scale !== 1) return;
    const active = document.activeElement;
    if (active?.closest('dialog') === dialog) active.scrollIntoView({ block: 'nearest' });
  }
  resize();
  const abort = new AbortController();
  const options = { signal: abort.signal };
  window.addEventListener('resize', resize, options);
  viewport?.addEventListener('resize', resize, options);
  viewport?.addEventListener('scroll', place, options);
  return () => abort.abort();
}

export function Dialog({
  id,
  title,
  children,
  onClose,
  className = '',
  busy = false,
  animateClose = true,
  focusInput = true,
  fitViewport = false,
}: {
  id: string;
  title: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
  busy?: boolean;
  animateClose?: boolean;
  focusInput?: boolean;
  fitViewport?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    close = useRef(onClose),
    closing = useRef(false);
  close.current = onClose;
  useLayoutEffect(() => {
    const d = ref.current!,
      opener = document.activeElement as HTMLElement | null;
    d.showModal();
    if (focusInput)
      d.querySelector<HTMLElement>('[autofocus],input:not([type="hidden"]),textarea')?.focus();
    return () => {
      d.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  useLayoutEffect(() => {
    if (fitViewport) return fitDialogViewport(ref.current!);
  }, [fitViewport]);
  // Plays the exit animation on the live dialog, then lets the owner unmount it.
  // Programmatic closes (save, lock) bypass this and stay immediate.
  function dismiss() {
    const d = ref.current;
    if (busy || closing.current || !d) return;
    if (!animateClose) return close.current();
    // Start from the current frame in case the enter animation is still running.
    const now = getComputedStyle(d);
    d.style.setProperty('--exit-opacity', now.opacity);
    d.style.setProperty('--exit-translate', now.translate === 'none' ? '0 0' : now.translate);
    d.style.setProperty('--exit-backdrop', getComputedStyle(d, '::backdrop').opacity);
    d.classList.add('closing');
    const exit = d.getAnimations();
    // Reduced motion disables the animation, so close synchronously as before.
    if (!exit.length) {
      d.classList.remove('closing');
      return close.current();
    }
    closing.current = true;
    d.inert = true;
    const reset = () => {
      closing.current = false;
      d.inert = false;
      d.classList.remove('closing');
    };
    // Background tabs may never finish the animation; don't leave the dialog stuck.
    const fallback = setTimeout(() => exit.forEach((a) => a.finish()), 400);
    void Promise.all(exit.map((a) => a.finished)).then(
      () => {
        clearTimeout(fallback);
        if (!d.isConnected) return;
        // Unmount in this frame: removing the class first would replay the enter animation.
        flushSync(() => close.current());
        // The owner may keep the dialog open, e.g. to confirm discarding changes.
        if (d.isConnected) reset();
      },
      () => {
        clearTimeout(fallback);
        reset();
      },
    );
  }
  return (
    <dialog
      id={id}
      ref={ref}
      className={className}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        dismiss();
      }}
      onClick={(e) => {
        if ((e.target as Element).closest('[data-dialog-close]')) {
          dismiss();
          return;
        }
        if (e.target !== e.currentTarget || busy) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
          dismiss();
      }}
    >
      <div className="dialog-top">
        <h2>{title}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label={'Close ' + title}
          disabled={busy}
          data-dialog-close
        >
          ×
        </button>
      </div>
      {children}
    </dialog>
  );
}
