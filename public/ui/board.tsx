import { useRef, useState, useEffect, type DragEvent, type PointerEvent } from 'react';
import type { Board as BoardData, Task, Status, Route } from '../types.js';
import { columns, boardOrder, move, mutate, message, navigate } from './store';
import { Icon } from './icons';
import { Select } from './pickers';
import { TaskMenu } from './task-menu';
import { dueLabel } from '../dates.js';
import { useTrackingClock } from './time-tracking';
import { formatTrackedTime, trackedTime } from '../time-tracking.js';
export const dateLabel = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        ...(new Date(iso).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
      })
    : '';
interface Actions {
  edit: (task: Task) => void;
  duplicate: (task: Task) => void;
  create: (status: Status) => void;
  remove: (t: Task) => Promise<void>;
  archive: (t: Task) => Promise<void>;
  notify: (s: string) => void;
}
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
export function Board({
  board,
  route,
  actions,
}: {
  board: BoardData;
  route: Route;
  actions: Actions;
}) {
  const trackingNow = useTrackingClock(
    board.serverTime,
    board.tasks.some((task) => !!task.timeTracking?.startedAt),
  );
  const [context, setContext] = useState<{
      task: Task;
      x: number;
      y: number;
    } | null>(null),
    menu = useRef<HTMLDivElement>(null),
    [dragging, setDragging] = useState<string | null>(null),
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
    raf = useRef(0),
    origin = useRef<HTMLElement | null>(null);
  const filtered = board.tasks.filter(
    (t) =>
      !!t.archivedAt === (route.view === 'archive') &&
      (route.category === 'all' || t.category === route.category) &&
      (!route.tag || t.tags.includes(route.tag)),
  );
  const run = (fn: () => Promise<unknown>) => void fn().catch((e) => actions.notify(message(e)));
  async function addToTracking(task: Task) {
    await mutate(`/api/tasks/${task.id}/timer`, 'POST', { action: 'add' });
    actions.notify('Task added to time tracking.');
  }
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
        setContext(null);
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
  useEffect(() => {
    if (!context) return;
    const el = menu.current!;
    el.querySelector<HTMLElement>('button')?.focus();
    const rect = el.getBoundingClientRect();
    el.style.left = Math.max(8, Math.min(context.x, innerWidth - rect.width - 8)) + 'px';
    el.style.top = Math.max(8, Math.min(context.y, innerHeight - rect.height - 8)) + 'px';
    const dismiss = (e: Event) => {
      if (!el.contains(e.target as Node)) setContext(null);
    };
    window.addEventListener('pointerdown', dismiss);
    window.addEventListener('resize', dismiss);
    document.addEventListener('scroll', dismiss, true);
    return () => {
      window.removeEventListener('pointerdown', dismiss);
      window.removeEventListener('resize', dismiss);
      document.removeEventListener('scroll', dismiss, true);
      origin.current?.focus({ preventScroll: true });
    };
  }, [context]);
  function mark(element: Element | null, y: number) {
    const dest = dragId.current ? dropAt(element, y, dragId.current) : null;
    setTarget((prev) =>
      prev?.status === dest?.status && prev?.beforeId === dest?.beforeId ? prev : dest,
    );
  }
  function finish(element: Element | null, y: number) {
    const task = board.tasks.find((t) => t.id === dragId.current);
    const dest = task && dropAt(element, y, task.id);
    clear();
    if (task && dest) run(() => move(task, dest.status, dest.beforeId));
  }
  function touchMove(e: PointerEvent) {
    const t = touch.current;
    if (!t || t.pointer !== e.pointerId) return;
    t.x = e.clientX;
    t.y = e.clientY;
    if (!t.started) {
      if (Math.hypot(t.x - t.startX, t.y - t.startY) < 7) return;
      t.started = true;
      setDragging(dragId.current);
      setContext(null);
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
  function reordered(t: Task, direction: number) {
    const peers = board.tasks.filter((p) => !p.archivedAt && p.status === t.status);
    const index = peers.findIndex((p) => p.id === t.id);
    if (index + direction < 0 || index + direction >= peers.length) return;
    run(() =>
      move(t, t.status, direction < 0 ? peers[index - 1].id : peers[index + 2]?.id || null),
    );
  }
  function card(t: Task, index: number, total: number) {
    const archived = !!t.archivedAt;
    return (
      <article
        key={t.id}
        className={`task-card ${archived ? 'archived-card' : ''} ${t.status === 'done' ? 'is-done' : ''} ${dragging === t.id ? 'dragging' : ''} ${target?.beforeId === t.id ? 'drop-before' : ''}`}
        data-id={t.id}
        draggable={!archived}
        tabIndex={0}
        aria-label={`${t.title}. ${archived ? 'Archived' : columns[t.status]}.`}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter') {
            e.preventDefault();
            actions.edit(t);
          }
          if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
            e.preventDefault();
            const r = e.currentTarget.getBoundingClientRect();
            origin.current = e.currentTarget;
            setContext({ task: t, x: r.left, y: r.top });
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          if (touch.current) return;
          origin.current = e.currentTarget;
          setContext({ task: t, x: e.clientX, y: e.clientY });
        }}
        onDragStart={(e) => {
          if (archived || pointerType.current !== 'mouse') {
            e.preventDefault();
            return;
          }
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', t.id);
          dragId.current = t.id;
          setDragging(t.id);
          setContext(null);
        }}
        onDragEnd={clear}
      >
        <div className={archived ? 'archive-copy' : 'task-main'}>
          {!archived && (
            <button
              className="complete-button"
              aria-label={`${t.status === 'done' ? 'Reopen' : 'Complete'} ${t.title}`}
              onClick={() => run(() => move(t, t.status === 'done' ? 'today' : 'done'))}
            >
              {t.status === 'done' && <Icon name="check" />}
            </button>
          )}
          <button className="task-title" onClick={() => actions.edit(t)}>
            {t.title}
          </button>
          {archived && (
            <p className="archive-meta">
              {columns[t.status]} · Archived {dateLabel(t.archivedAt)}
            </p>
          )}
        </div>
        {!archived && t.notes && <p className="task-notes">{t.notes}</p>}
        {!archived &&
          (t.dueDate || (t.reminderAt && !t.reminderDismissedAt && t.status !== 'done')) && (
            <div className="task-dates">
              {t.dueDate && (
                <span
                  className={
                    'task-date' +
                    (t.dueDate < board.day && t.status !== 'done'
                      ? ' overdue'
                      : t.dueDate === board.day
                        ? ' due-today'
                        : '')
                  }
                >
                  <Icon name="calendar" />
                  <time dateTime={t.dueDate}>
                    {dueLabel(t.dueDate, board.day).replace(
                      t.status === 'done' ? 'Overdue · ' : '\0',
                      '',
                    )}
                  </time>
                </span>
              )}
              {t.reminderAt && !t.reminderDismissedAt && t.status !== 'done' && (
                <span className="task-reminder" aria-label={'Reminder: ' + dateLabel(t.reminderAt)}>
                  <Icon name="bell" />
                  {!t.dueDate && <time dateTime={t.reminderAt}>{dateLabel(t.reminderAt)}</time>}
                </span>
              )}
            </div>
          )}
        {!!t.tags.length && (
          <div className="card-tags">
            {t.tags.slice(0, archived ? 10 : 2).map((tag) => (
              <button
                key={tag}
                className="tag-chip"
                aria-label={'Filter by tag ' + tag}
                onClick={() => navigate({ tag }, true)}
              >
                {tag}
              </button>
            ))}
            {!archived && t.tags.length > 2 && (
              <button
                className="tag-chip"
                aria-label={`View all ${t.tags.length} tags`}
                onClick={() => actions.edit(t)}
              >
                +{t.tags.length - 2}
              </button>
            )}
          </div>
        )}
        <div className={archived ? 'archive-actions' : 'task-bottom'}>
          {t.timeTracking && (
            <button
              type="button"
              className="task-tracking"
              onClick={() => navigate({ view: 'time' })}
              aria-label={`Track time for ${t.title}`}
            >
              <Icon name="clock" />
              {t.timeTracking.startedAt ? 'Running · ' : ''}
              {formatTrackedTime(trackedTime(t, trackingNow))}
            </button>
          )}
          <div className="task-actions">
            {archived ? (
              <button
                className="secondary-button"
                aria-label={'Restore ' + t.title}
                onClick={() => run(() => mutate(`/api/tasks/${t.id}/unarchive`, 'POST'))}
              >
                Restore
              </button>
            ) : (
              <>
                <span className="move-control icon-button" title="Move task">
                  <Icon name="move" />
                  <Select
                    label={`Move ${t.title} to a column`}
                    move
                    value={t.status}
                    options={Object.entries(columns).map(([value, label]) => ({
                      value,
                      label,
                    }))}
                    onChange={(v) => run(() => move(t, v as Status))}
                  />
                </span>
                <button
                  className="icon-button drag-handle"
                  aria-label={'Drag ' + t.title}
                  tabIndex={-1}
                  onPointerDown={(e) => {
                    if (
                      e.pointerType === 'mouse' ||
                      !e.isPrimary ||
                      e.button !== 0 ||
                      dragId.current
                    )
                      return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    dragId.current = t.id;
                    touch.current = {
                      pointer: e.pointerId,
                      handle: e.currentTarget,
                      x: e.clientX,
                      y: e.clientY,
                      startX: e.clientX,
                      startY: e.clientY,
                      started: false,
                    };
                  }}
                  onPointerMove={touchMove}
                  onPointerUp={(e) => {
                    if (touch.current?.pointer !== e.pointerId) return;
                    if (touch.current.started)
                      finish(document.elementFromPoint(e.clientX, e.clientY), e.clientY);
                    else clear();
                  }}
                  onPointerCancel={(e) => {
                    if (touch.current?.pointer === e.pointerId) clear();
                  }}
                  onLostPointerCapture={(e) => {
                    if (touch.current?.pointer === e.pointerId) clear();
                  }}
                >
                  <Icon name="grip" />
                </button>
              </>
            )}
            <TaskMenu title={t.title}>
              {!archived && t.status !== 'done' && !t.timeTracking && (
                <button type="button" role="menuitem" onClick={() => run(() => addToTracking(t))}>
                  <Icon name="clock" />
                  Add to time tracking
                </button>
              )}
              <button type="button" role="menuitem" onClick={() => actions.edit(t)}>
                <Icon name={archived ? 'info' : 'edit'} />
                {archived ? 'View details' : 'Edit task'}
              </button>
              {!archived && (
                <>
                  <button type="button" role="menuitem" onClick={() => actions.duplicate(t)}>
                    <Icon name="copy" />
                    Duplicate task
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={index === 0}
                    onClick={() => reordered(t, -1)}
                  >
                    <Icon name="up" />
                    Move up
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={index === total - 1}
                    onClick={() => reordered(t, 1)}
                  >
                    <Icon name="down" />
                    Move down
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => run(() => actions.archive(t))}
                  >
                    <Icon name="archive" />
                    Archive task
                  </button>
                </>
              )}
              <button
                type="button"
                role="menuitem"
                className="danger"
                onClick={() => run(() => actions.remove(t))}
              >
                <Icon name="trash" />
                Delete task
              </button>
            </TaskMenu>
          </div>
        </div>
      </article>
    );
  }
  return (
    <>
      <section
        id="board"
        className={
          'board' +
          (route.view === 'archive' ? ' is-archive' : route.focus === 'today' ? ' is-focused' : '')
        }
        tabIndex={-1}
        aria-label={route.view === 'archive' ? 'Archived tasks' : 'Task planning board'}
        onPointerDownCapture={(e) => {
          if (e.isPrimary) pointerType.current = e.pointerType;
        }}
        onDragOver={(e: DragEvent) => {
          if (!dragId.current) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          mark(e.target as Element, e.clientY);
        }}
        onDragLeave={(e) => {
          if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)))
            setTarget(null);
        }}
        onDrop={(e) => {
          if (!dragId.current) return;
          e.preventDefault();
          finish(e.target as Element, e.clientY);
        }}
      >
        {route.view === 'archive' ? (
          <>
            <header className="archive-heading">
              <h2>Archive</h2>
              <p>Out of the way, here when you need them.</p>
            </header>
            <div className="archive-list">
              {filtered.length ? (
                filtered
                  .sort(
                    (a, b) =>
                      b.archivedAt!.localeCompare(a.archivedAt!) || a.id.localeCompare(b.id),
                  )
                  .map((t, i) => card(t, i, filtered.length))
              ) : (
                <p className="archive-empty">
                  {route.tag || route.category !== 'all'
                    ? 'No matching archived tasks.'
                    : 'No archived tasks yet. Archive a task from its menu.'}
                </p>
              )}
            </div>
          </>
        ) : (
          boardOrder
            .filter((status) => route.focus !== 'today' || status === 'today')
            .map((status) => {
              const tasks = filtered.filter((t) => t.status === status);
              return (
                <section
                  key={status}
                  className={`column ${status}${target?.status === status ? ' drag-over' : ''}`}
                  data-status={status}
                  aria-labelledby={'column-' + status}
                >
                  <header className="column-header">
                    <div className="column-title">
                      <h2 id={'column-' + status}>{columns[status]}</h2>
                      <span className="column-count">{tasks.length}</span>
                    </div>
                  </header>
                  <div
                    className="task-list"
                    data-append={
                      (target?.status === status && target.beforeId === null) || undefined
                    }
                  >
                    {tasks.length ? (
                      tasks.map((t, i) => card(t, i, tasks.length))
                    ) : (
                      <div className="empty-state">
                        {route.focus === 'today'
                          ? board.tasks.some((t) => !t.archivedAt && t.status === 'today')
                            ? 'No Today tasks match your filters.'
                            : 'No tasks for Today. Add one below or move a task from the full board.'
                          : route.tag || route.category !== 'all'
                            ? 'No matching tasks'
                            : 'Drop tasks here'}
                      </div>
                    )}
                  </div>
                  {status !== 'done' && (
                    <QuickAdd status={status} route={route} notify={actions.notify} />
                  )}
                </section>
              );
            })
        )}
      </section>
      <div className="touch-drag-preview" ref={preview} aria-hidden="true">
        {dragging && touch.current?.started && board.tasks.find((t) => t.id === dragging)?.title}
      </div>
      {context && (
        <div
          ref={menu}
          id="task-context-menu"
          className="context-menu"
          role="menu"
          aria-label={'Actions for ' + context.task.title}
          style={{ left: context.x, top: context.y }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              setContext(null);
            } else if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
              e.preventDefault();
              const items = [...e.currentTarget.querySelectorAll('button:not(:disabled)')],
                i = items.indexOf(document.activeElement as HTMLButtonElement);
              (
                items[
                  e.key === 'Home'
                    ? 0
                    : e.key === 'End'
                      ? items.length - 1
                      : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
                ] as HTMLElement
              )?.focus();
            }
          }}
        >
          {[
            {
              icon: context.task.archivedAt ? 'info' : 'edit',
              label: context.task.archivedAt ? 'View details' : 'Edit task',
              fn: () => actions.edit(context.task),
            },
            ...(!context.task.archivedAt &&
            context.task.status !== 'done' &&
            !context.task.timeTracking
              ? [
                  {
                    icon: 'clock',
                    label: 'Add to time tracking',
                    fn: () => run(() => addToTracking(context.task)),
                  },
                ]
              : []),
            ...(context.task.archivedAt
              ? [
                  {
                    icon: 'restore',
                    label: 'Restore task',
                    fn: () => run(() => mutate(`/api/tasks/${context.task.id}/unarchive`, 'POST')),
                  },
                ]
              : [
                  {
                    icon: 'copy',
                    label: 'Duplicate task',
                    fn: () => actions.duplicate(context.task),
                  },
                  {
                    icon: context.task.status === 'done' ? 'restore' : 'check-circle',
                    label: context.task.status === 'done' ? 'Reopen in Today' : 'Mark as done',
                    fn: () =>
                      run(() =>
                        move(context.task, context.task.status === 'done' ? 'today' : 'done'),
                      ),
                  },
                  ...Object.entries(columns)
                    .filter(([s]) => s !== context.task.status && s !== 'done')
                    .map(([s, label]) => ({
                      icon: s === 'today' ? 'sun' : s === 'week' ? 'calendar' : 'inbox',
                      label: 'Move to ' + label,
                      fn: () => run(() => move(context.task, s as Status)),
                    })),
                  { icon: 'up', label: 'Move up', fn: () => reordered(context.task, -1) },
                  { icon: 'down', label: 'Move down', fn: () => reordered(context.task, 1) },
                  {
                    icon: 'archive',
                    label: 'Archive task',
                    fn: () => run(() => actions.archive(context.task)),
                  },
                ]),
            {
              icon: 'trash',
              label: 'Delete task',
              fn: () => run(() => actions.remove(context.task)),
            },
          ].map((item) => (
            <button
              key={item.label}
              role="menuitem"
              onClick={() => {
                item.fn();
                setContext(null);
              }}
            >
              <Icon name={item.icon} />
              {item.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
function QuickAdd({
  status,
  route,
  notify,
}: {
  status: Status;
  route: Route;
  notify: (s: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (open && !busy) input.current?.focus();
  }, [open, busy]);
  return (
    <div className="quick-add-container">
      <button
        ref={trigger}
        type="button"
        className="quick-add-trigger"
        hidden={open}
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Icon name="plus" /> Add task
      </button>
      {open && (
        <form
          className="quick-add"
          data-status={status}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault();
            if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.stopPropagation();
              if (saving.current) return;
              setTitle('');
              setError('');
              setOpen(false);
              requestAnimationFrame(() => trigger.current?.focus());
            }
          }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (saving.current) return;
            saving.current = true;
            setBusy(true);
            setError('');
            try {
              const result = await mutate('/api/tasks', 'POST', {
                title,
                status,
                category: route.category === 'work' ? 'work' : 'personal',
                tags: route.tag ? [route.tag] : [],
              });
              if (alive.current) {
                setTitle('');
                notify(`Task added to ${columns[result.task.status]}.`);
              }
            } catch (e) {
              if (alive.current) setError(message(e));
            } finally {
              saving.current = false;
              if (alive.current) setBusy(false);
            }
          }}
        >
          <Icon name="plus" />
          <input
            ref={input}
            aria-label={'Quick add task to ' + columns[status]}
            aria-describedby={error ? `quick-add-error-${status}` : undefined}
            placeholder="What needs doing?"
            required
            maxLength={240}
            autoComplete="off"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={busy}
          />
          <button aria-label={'Save task to ' + columns[status]} disabled={busy}>
            <Icon name="arrow-right" />
          </button>
        </form>
      )}
      {error && (
        <p id={`quick-add-error-${status}`} className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
