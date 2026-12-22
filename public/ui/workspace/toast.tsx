import { useEffect, useRef, useState } from 'react';
import type { ArchiveReceipt, Board } from '../../types.js';
import { isUnlocked } from '../../offline.js';
import { getSnapshot, message } from '../store';

type Undo = { changes: ArchiveReceipt[]; perform: () => Promise<string> };
type Notice = { text: string; actions: (Undo & { label: string })[] };
export type Notify = (text: string, undo?: Undo) => void;
export type Run = (fn: () => Promise<unknown>) => void;

export function useToast(board: Board | null) {
  const [toast, setToast] = useState<Notice | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (!board) return;
    setToast((current) => {
      if (!current?.actions.length) return current;
      const actions = current.actions.filter((action) =>
        action.changes.some(({ id, changeId }) => board.changeIds[id] === changeId),
      );
      if (actions.length === current.actions.length) return current;
      const text =
        actions[0] !== current.actions[0] && !current.text
          ? 'A newer edit replaced this change.'
          : current.text;
      return { text, actions };
    });
  }, [board]);

  const notify: Notify = (text, undo) => {
    if (!alive.current || !isUnlocked()) return;
    setToast((current) => {
      const actions = current?.actions ?? [];
      if (!undo) return { text, actions };
      return { text: '', actions: [{ ...undo, label: text }, ...actions.slice(0, 9)] };
    });
  };
  const run = (fn: () => Promise<unknown>) => void fn().catch((e) => notify(message(e)));
  const notice = toast && (
    <Toast
      toast={toast}
      close={() => setToast(null)}
      undo={async () => {
        const action = toast.actions[0];
        if (!action) return;
        if (getSnapshot().busy) {
          notify('Still saving. Try Undo again in a moment.');
          return;
        }
        const text = await action.perform().catch(message);
        if (!alive.current || !isUnlocked()) return;
        setToast(
          (current) =>
            current && {
              text,
              actions: current.actions.filter((a) => a !== action),
            },
        );
      }}
    />
  );
  return { notify, run, notice };
}

function Toast({
  toast,
  undo,
  close,
}: {
  toast: Notice;
  undo: () => Promise<void>;
  close: () => void;
}) {
  const action = toast.actions[0];
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const [busy, setBusy] = useState(false);
  const dismiss = useRef(close);
  dismiss.current = close;
  useEffect(() => {
    if (focused && !document.getElementById('toast')?.contains(document.activeElement)) {
      setFocused(false);
      return;
    }
    if (hover || focused || busy) return;
    const timer = setTimeout(() => dismiss.current(), action ? 15000 : 5000);
    return () => clearTimeout(timer);
  }, [toast, hover, focused, busy]);
  return (
    <div
      id="toast"
      className="toast fixed flex gap-4 items-center bg-toast text-on-toast rounded-md py-[11px] pr-[13px] pl-[17px] text-[12px] max-w-[calc(100vw-24px)] z-10"
      role="status"
      aria-atomic="true"
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') setHover(true);
      }}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <div className="toast-copy">
        {toast.text && <span id="toast-message">{toast.text}</span>}
        {action && (
          <span id="undo-label" title={action.label}>
            {action.label}
          </span>
        )}
      </div>
      {action && (
        <button
          id="toast-action"
          aria-keyshortcuts="Control+Z Meta+Z"
          aria-describedby="undo-label"
          aria-busy={busy}
          className="text-on-toast text-[12px] p-[3px] underline underline-offset-[3px]"
          onClick={async () => {
            if (busy) return;
            setBusy(true);
            try {
              await undo();
            } finally {
              setBusy(false);
            }
          }}
        >
          Undo
        </button>
      )}
      <button
        id="toast-close"
        className="icon-button text-on-toast! text-[12px] p-[3px]!"
        aria-label="Dismiss notification"
        onClick={close}
      >
        ×
      </button>
    </div>
  );
}
