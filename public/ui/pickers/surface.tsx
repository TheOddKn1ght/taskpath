import {
  createContext,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

type Panel = {
  anchor: HTMLElement;
  title: string;
  content: ReactNode;
  timed?: boolean;
  date?: boolean;
};
export const PickerContext = createContext<{
  open: (panel: Panel) => void;
  close: () => void;
  invalidate: () => void;
}>({ open() {}, close() {}, invalidate() {} });

export function PickerProvider({ children }: { children: ReactNode }) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [, revision] = useState(0);
  const invalidate = useCallback(() => revision((n) => n + 1), []);
  return (
    <PickerContext.Provider value={{ open: setPanel, close: () => setPanel(null), invalidate }}>
      {children}
      {panel &&
        createPortal(
          <Surface key={panel.title} panel={panel} close={() => setPanel(null)} />,
          document.body,
        )}
    </PickerContext.Provider>
  );
}

function Surface({ panel, close }: { panel: Panel; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null),
    content = useRef<HTMLDivElement>(null),
    finish = useRef(close);
  finish.current = close;
  useLayoutEffect(() => {
    const d = ref.current!,
      anchor = panel.anchor,
      owner = anchor.closest('dialog');
    const abort = new AbortController(),
      options = { signal: abort.signal };
    function place() {
      if (
        !anchor.isConnected ||
        (owner && !owner.open) ||
        document.body.classList.contains('vault-locked')
      ) {
        finish.current();
        return;
      }
      const vp = window.visualViewport,
        left = vp?.offsetLeft || 0,
        top = vp?.offsetTop || 0,
        width = vp?.width || innerWidth,
        height = vp?.height || innerHeight,
        mobile = matchMedia('(max-width:760px)').matches;
      d.classList.toggle('picker-sheet', mobile);
      d.style.width = `${mobile ? width : Math.min(panel.timed ? 600 : 360, width - 16)}px`;
      d.style.maxHeight = `${Math.max(100, height - (mobile ? 8 : 16))}px`;
      if (mobile) {
        d.style.left = left + 'px';
        d.style.top = top + height - d.getBoundingClientRect().height + 'px';
      } else if (panel.timed) {
        d.style.removeProperty('left');
        d.style.removeProperty('top');
      } else {
        const r = anchor.getBoundingClientRect(),
          b = d.getBoundingClientRect();
        d.style.left = Math.max(left + 8, Math.min(r.left, left + width - b.width - 8)) + 'px';
        d.style.top = Math.max(top + 8, Math.min(r.bottom + 6, top + height - b.height - 8)) + 'px';
      }
    }
    anchor.setAttribute('aria-expanded', 'true');
    d.showModal();
    place();
    const observer = new MutationObserver(() => {
      if (!anchor.isConnected || (owner && !owner.open)) finish.current();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open'],
    });
    const resize = new ResizeObserver(place);
    resize.observe(content.current!);
    for (const ev of ['resize', 'scroll']) {
      window.addEventListener(ev, place, { ...options, capture: true });
      window.visualViewport?.addEventListener(ev, place, options);
    }
    const revealInput = () => {
      const input = document.activeElement;
      if (input instanceof HTMLInputElement && d.contains(input)) {
        input.scrollIntoView({ block: 'nearest' });
      }
    };
    window.addEventListener('resize', revealInput, options);
    window.visualViewport?.addEventListener('resize', revealInput, options);
    owner?.addEventListener('close', close, options);
    window.addEventListener('taskpath-locked', close, options);
    const frame = requestAnimationFrame(() => {
      if (d.querySelector('input:focus')) return;
      const search = d.querySelector<HTMLInputElement>('input[type="search"]');
      const first = search
        ? matchMedia('(max-width:760px)').matches
          ? d.querySelector<HTMLElement>('h2')
          : search
        : d.querySelector<HTMLElement>('[autofocus], [tabindex="0"]') ||
          d.querySelector<HTMLElement>('input, .picker-body button');
      first?.focus({ preventScroll: true });
      d.querySelector<HTMLElement>('.picker-options [tabindex="0"]')?.scrollIntoView({
        block: 'nearest',
      });
    });
    return () => {
      abort.abort();
      observer.disconnect();
      resize.disconnect();
      cancelAnimationFrame(frame);
      d.close();
      anchor.setAttribute('aria-expanded', 'false');
      if (anchor.isConnected) anchor.focus({ preventScroll: true });
    };
  }, [panel.anchor, panel.timed]);
  return (
    <dialog
      ref={ref}
      className={
        'picker-surface' +
        (panel.date ? ' picker-date' : '') +
        (panel.timed ? ' picker-datetime' : '')
      }
      aria-label={panel.title}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          e.preventDefault();
          close();
        }
        if (e.key === 'Tab') {
          const items = [
            ...e.currentTarget.querySelectorAll<HTMLElement>(
              'button:not(:disabled),input:not(:disabled),[tabindex="0"]',
            ),
          ].filter((n) => n.tabIndex >= 0 && n.getClientRects().length);
          if (e.shiftKey && document.activeElement === items[0]) {
            e.preventDefault();
            items.at(-1)?.focus();
          } else if (!e.shiftKey && document.activeElement === items.at(-1)) {
            e.preventDefault();
            items[0]?.focus();
          }
        }
      }}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        if (
          e.target === e.currentTarget &&
          (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        )
          close();
      }}
    >
      <header className="picker-header">
        <h2 tabIndex={-1}>{panel.title}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label={'Close ' + panel.title}
          onClick={close}
        >
          ×
        </button>
      </header>
      <div ref={content} className="picker-content picker-body">
        {panel.content}
      </div>
    </dialog>
  );
}
