import { useEffect, useRef, useState } from 'react';
import { isUnlocked } from '../../offline.js';
import { message } from '../store';

export type Notify = (text: string, undo?: () => Promise<void>) => void;
export type Run = (fn: () => Promise<unknown>) => void;

export function useToast() {
  const [toast, setToast] = useState<{
    text: string;
    undo?: () => Promise<void>;
  } | null>(null);
  const alive = useRef(true),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      clearTimeout(timer.current);
    };
  }, []);

  const notify = (text: string, undo?: () => Promise<void>) => {
    if (!alive.current || !isUnlocked()) return;
    clearTimeout(timer.current);
    setToast({ text, undo });
    timer.current = setTimeout(
      () => {
        if (alive.current) setToast(null);
      },
      undo ? 15000 : 5000,
    );
  };
  const run = (fn: () => Promise<unknown>) => void fn().catch((e) => notify(message(e)));
  const notice = toast && (
    <Toast
      text={toast.text}
      close={() => setToast(null)}
      undo={
        toast.undo
          ? () => {
              setToast(null);
              run(toast.undo!);
            }
          : undefined
      }
    />
  );

  return { notify, run, notice };
}

function Toast({ text, undo, close }: { text: string; undo?: () => void; close: () => void }) {
  return (
    <div
      id="toast"
      className="toast fixed flex gap-4 items-center bg-toast text-on-toast rounded-md py-[11px] pr-[13px] pl-[17px] text-[12px] max-w-[calc(100vw-24px)] z-10"
      role="status"
    >
      <span id="toast-message">{text}</span>
      {undo && (
        <button
          id="toast-action"
          aria-keyshortcuts="Control+Z Meta+Z"
          className="text-on-toast text-[12px] p-[3px] underline underline-offset-[3px]"
          onClick={undo}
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
