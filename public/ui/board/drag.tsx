import { useEffect, useRef, useState, type DragEvent, type PointerEvent } from 'react';
import { flushSync } from 'react-dom';
import type { Status, Task } from '../../types.js';
import type { TaskActions } from './actions';

interface DropTarget {
  status: Status;
  beforeId: string | null;
}

function dropAt(element: Element | null, y: number, draggedId: string): DropTarget | null {
  const column = element?.closest<HTMLElement>('#board .column');
  if (!column) return null;
  const cards = column.getElementsByClassName('task-card') as HTMLCollectionOf<HTMLElement>;
  // Midpoints are ordered even when a column contains cards of different heights.
  let first = 0;
  let end = cards.length;
  while (first < end) {
    const mid = Math.floor((first + end) / 2);
    const rect = cards[mid].getBoundingClientRect();
    if (y < rect.top + rect.height / 2) end = mid;
    else first = mid + 1;
  }
  // Both slots touching the reserved source card keep its visible position.
  if (cards[first]?.dataset.id === draggedId || cards[first - 1]?.dataset.id === draggedId)
    return null;
  return { status: column.dataset.status as Status, beforeId: cards[first]?.dataset.id ?? null };
}

export type BoardDrag = ReturnType<typeof useBoardDrag>;

export function useBoardDrag(tasks: Task[], move: TaskActions['move'], closeMenu: () => void) {
  const [dragging, setDragging] = useState<string | null>(null),
    [target, setTarget] = useState<DropTarget | null>(null),
    dragId = useRef<string | null>(null),
    pointerType = useRef('mouse'),
    preview = useRef<HTMLDivElement>(null),
    touch = useRef<{
      pointer: number;
      handle: HTMLButtonElement;
      x: number;
      y: number;
      startX: number;
      startY: number;
      started: boolean;
    } | null>(null),
    raf = useRef(0);

  function clear() {
    cancelAnimationFrame(raf.current);
    dragId.current = null;
    const session = touch.current;
    touch.current = null;
    if (session?.handle.hasPointerCapture(session.pointer))
      session.handle.releasePointerCapture(session.pointer);
    setDragging(null);
    setTarget(null);
  }
  useEffect(() => {
    const cancel = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        clear();
        closeMenu();
      }
    };
    window.addEventListener('keydown', cancel);
    window.addEventListener('blur', clear);
    return () => {
      cancelAnimationFrame(raf.current);
      window.removeEventListener('keydown', cancel);
      window.removeEventListener('blur', clear);
    };
  }, []);

  function mark(element: Element | null, y: number) {
    const dest = dragId.current ? dropAt(element, y, dragId.current) : null;
    setTarget((prev) =>
      prev?.status === dest?.status && prev?.beforeId === dest?.beforeId ? prev : dest,
    );
  }
  function finish(element: Element | null, y: number) {
    const task = tasks.find((t) => t.id === dragId.current);
    const dest = task && dropAt(element, y, task.id);
    clear();
    if (task && dest) move(task, dest.status, dest.beforeId);
  }

  function startDrag(e: DragEvent, task: Task) {
    if (task.archivedAt || pointerType.current !== 'mouse') {
      e.preventDefault();
      return;
    }
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', task.id);
    dragId.current = task.id;
    setDragging(task.id);
    closeMenu();
  }

  function startTouch(e: PointerEvent<HTMLButtonElement>, id: string) {
    if (e.pointerType === 'mouse' || !e.isPrimary || e.button !== 0 || dragId.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragId.current = id;
    touch.current = {
      pointer: e.pointerId,
      handle: e.currentTarget,
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      started: false,
    };
  }

  function touchMove(e: PointerEvent) {
    const t = touch.current;
    if (!t || t.pointer !== e.pointerId) return;
    t.x = e.clientX;
    t.y = e.clientY;
    if (!t.started) {
      if (Math.hypot(t.x - t.startX, t.y - t.startY) < 7) return;
      t.started = true;
      // Hide floating controls before the first hit test, even if the finger stops here.
      flushSync(() => {
        setDragging(dragId.current);
        closeMenu();
      });
      const nav = document.querySelector<HTMLElement>('#sidebar');
      let lastFrame = performance.now();
      let remainder = 0;
      const scroll = (now: number) => {
        const p = touch.current;
        if (!p) return;
        if (!p.handle.isConnected) {
          clear();
          return;
        }
        const navTop =
          nav && matchMedia('(max-width: 760px)').matches ? nav.getBoundingClientRect().top : 0;
        const bottom = navTop > 0 ? navTop : innerHeight;
        const edge = Math.min(80, bottom / 3);
        const proximity =
          p.y < edge ? (p.y - edge) / edge : Math.max(0, (p.y - bottom + edge) / edge);
        const speed = Math.max(-1, Math.min(1, proximity));
        const distance = speed * Math.abs(speed) * Math.min(now - lastFrame, 32) + remainder;
        const pixels = Math.trunc(distance);
        remainder = speed ? distance - pixels : 0;
        lastFrame = now;
        if (pixels) {
          window.scrollBy({ top: pixels, behavior: 'instant' });
          mark(document.elementFromPoint(p.x, p.y), p.y);
        }
        raf.current = requestAnimationFrame(scroll);
      };
      raf.current = requestAnimationFrame(scroll);
    }
    e.preventDefault();
    preview.current?.style.setProperty('--finger-x', t.x + 'px');
    preview.current?.style.setProperty('--finger-y', t.y + 'px');
    mark(document.elementFromPoint(t.x, t.y), t.y);
  }

  function endTouch(e: PointerEvent) {
    if (touch.current?.pointer !== e.pointerId) return;
    if (touch.current.started) finish(document.elementFromPoint(e.clientX, e.clientY), e.clientY);
    else clear();
  }

  function cancelTouch(e: PointerEvent) {
    if (touch.current?.pointer === e.pointerId) clear();
  }

  return {
    dragging,
    target,
    startDrag,
    endDrag: clear,
    isTouchActive: () => !!touch.current,
    handleEvents: (id: string) => ({
      onPointerDown: (e: PointerEvent<HTMLButtonElement>) => startTouch(e, id),
      onPointerMove: touchMove,
      onPointerUp: endTouch,
      onPointerCancel: cancelTouch,
      onLostPointerCapture: cancelTouch,
    }),
    boardEvents: {
      onPointerDownCapture(e: PointerEvent) {
        if (e.isPrimary) pointerType.current = e.pointerType;
      },
      onDragOver(e: DragEvent) {
        if (!dragId.current) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        mark(e.target as Element, e.clientY);
      },
      onDragLeave(e: DragEvent) {
        if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)))
          setTarget(null);
      },
      onDrop(e: DragEvent) {
        if (!dragId.current) return;
        e.preventDefault();
        finish(e.target as Element, e.clientY);
      },
    },
    preview: (
      <div className="touch-drag-preview" ref={preview} aria-hidden="true">
        {dragging && touch.current?.started && tasks.find((t) => t.id === dragging)?.title}
      </div>
    ),
  };
}
