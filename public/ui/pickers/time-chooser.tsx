import { useLayoutEffect, useRef, useState } from 'react';

export const validTime = /^([01]\d|2[0-3]):[0-5]\d$/;

export function TimeChooser({ value, change }: { value: string; change: (v: string) => void }) {
  const valid = validTime.test(value),
    [parts, setParts] = useState<(number | null)[]>(
      valid ? value.split(':').map(Number) : [null, null],
    );
  const previous = useRef(value),
    ref = useRef<HTMLDivElement>(null),
    typed = useRef({ text: '', at: 0, col: 0 });
  useLayoutEffect(() => {
    if (previous.current !== value) {
      previous.current = value;
      setParts(valid ? value.split(':').map(Number) : [null, null]);
    }
  }, [value, valid]);
  useLayoutEffect(() => {
    // Measure after the parent opens the modal, and reveal times entered by hand.
    if (!valid) return;
    const frame = requestAnimationFrame(() => {
      for (const list of ref.current!.querySelectorAll<HTMLElement>('[role="listbox"]')) {
        const item = list.querySelector<HTMLElement>('[aria-selected="true"]');
        if (
          item &&
          (item.offsetTop < list.scrollTop ||
            item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight)
        )
          list.scrollTop = item.offsetTop - (list.clientHeight - item.offsetHeight) / 2;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [valid, value]);
  return (
    <div className="picker-time" ref={ref}>
      <div className="picker-time-header">
        <strong>Time</strong>
        <span className="picker-time-value" aria-live="polite">
          {parts.map((p) => (p === null ? '––' : String(p).padStart(2, '0'))).join(':')}
        </span>
      </div>
      <div className="picker-time-columns">
        {[24, 60].map((count, col) => (
          <div key={col}>
            <p>{col ? 'Minute' : 'Hour'}</p>
            <div className="picker-time-list" role="listbox" aria-label={col ? 'Minute' : 'Hour'}>
              {Array.from({ length: count }, (_, n) => (
                <button
                  key={n}
                  type="button"
                  className="picker-option"
                  role="option"
                  aria-label={`${col ? 'Minute' : 'Hour'} ${String(n).padStart(2, '0')}`}
                  aria-selected={parts[col] === n}
                  tabIndex={n === (parts[col] ?? 0) ? 0 : -1}
                  data-value={n}
                  onFocus={(e) => {
                    for (const b of e.currentTarget.parentElement!.querySelectorAll('button'))
                      b.tabIndex = b === e.currentTarget ? 0 : -1;
                  }}
                  onKeyDown={(e) => {
                    let next = n;
                    if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
                      next = (n + (e.key === 'ArrowUp' ? -1 : 1) + count) % count;
                    else if (e.key === 'Home' || e.key === 'End')
                      next = e.key === 'Home' ? 0 : count - 1;
                    else if (/^\d$/.test(e.key)) {
                      typed.current = {
                        text:
                          col !== typed.current.col || Date.now() - typed.current.at > 700
                            ? e.key
                            : (typed.current.text + e.key).slice(-2),
                        at: Date.now(),
                        col,
                      };
                      next = Number(typed.current.text);
                    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                      e.preventDefault();
                      ref.current
                        ?.querySelectorAll('[role="listbox"]')
                        [1 - col]?.querySelector<HTMLElement>('[tabindex="0"]')
                        ?.focus();
                      return;
                    } else return;
                    e.preventDefault();
                    e.currentTarget.parentElement
                      ?.querySelector<HTMLElement>(`[data-value="${next}"]`)
                      ?.focus();
                  }}
                  onClick={() => {
                    const next = [...parts];
                    next[col] = n;
                    setParts(next);
                    if (next.every((p) => p !== null)) {
                      const v = next.map((p) => String(p).padStart(2, '0')).join(':');
                      previous.current = v;
                      change(v);
                    }
                  }}
                >
                  {String(n).padStart(2, '0')}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
