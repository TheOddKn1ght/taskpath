import {
  createContext,
  useContext,
  type ReactNode,
  useRef,
  useState,
  useEffect,
  useLayoutEffect,
  type DragEvent,
  type PointerEvent,
} from 'react';
import { flushSync } from 'react-dom';
import type { Board as BoardData, Task, Status, Route } from '../types.js';
import { columns, boardOrder, mutate, message, navigate } from './store';
import { Icon } from './icons';
import { ColumnArt } from './column-art';
import { useUnsavedChanges } from './dialog';
import { Select } from './pickers';
import { menuKeyDown, positionMenu } from './action-menu';
import { TaskMenu } from './task-menu';
import { dueLabel } from '../dates.js';
import { focusTimer, useTrackingClock } from './time-tracking';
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
  move: (task: Task, status: Status, beforeId?: string | null) => Promise<void>;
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
  const { move } = actions;
  const filtered = board.tasks.filter(
    (t) =>
      !!t.archivedAt === (route.view === 'archive') &&
      (route.category === 'all' || t.category === route.category) &&
      (!route.tag || t.tags.includes(route.tag)),
  );
  const workspaceDay = new Date(board.day + 'T12:00:00Z');
  const showArt =
    !route.tag &&
    route.category === 'all' &&
    !route.focus &&
    !board.tasks.some((t) => !t.archivedAt);
  const groups: Record<Status, Task[]> = { today: [], week: [], later: [], done: [] };
  for (const task of filtered) groups[task.status].push(task);
  const contextPeers = context ? groups[context.task.status] : [];
  const contextIndex = contextPeers.findIndex((task) => task.id === context?.task.id);
  const currentTask = contextPeers[contextIndex];
  useLayoutEffect(() => {
    if (
      context &&
      (!currentTask ||
        context.task.updatedAt !== currentTask.updatedAt ||
        context.task.archivedAt !== currentTask.archivedAt ||
        (route.focus === 'today' && currentTask.status !== 'today'))
    )
      setContext(null);
  }, [context, currentTask, route.focus]);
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
  useLayoutEffect(() => {
    if (!context) return;
    const el = menu.current!;
    el.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    positionMenu(el, context.x, context.y);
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
      // Hide floating controls before the first hit test, even if the finger stops here.
      flushSync(() => {
        setDragging(dragId.current);
        setContext(null);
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
  function reordered(t: Task, direction: number) {
    const peers = groups[t.status];
    const index = peers.findIndex((p) => p.id === t.id);
    if (index < 0 || index + direction < 0 || index + direction >= peers.length) return;
    run(() =>
      move(t, t.status, direction < 0 ? peers[index - 1].id : peers[index + 2]?.id || null),
    );
  }
  function card(t: Task, index: number, total: number) {
    const archived = !!t.archivedAt;
    const shownTags = archived ? t.tags : t.tags.slice(0, 2);
    if (!archived && route.tag && t.tags.indexOf(route.tag) > 1) shownTags[1] = route.tag;
    const tags = !!t.tags.length && (
      <div className="card-tags">
        {shownTags.map((tag) => (
          <button
            key={tag}
            className="tag-chip"
            aria-label={'Filter by tag ' + tag}
            aria-pressed={route.tag === tag}
            onClick={() => navigate({ tag: route.tag === tag ? '' : tag }, true)}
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
    );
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
        onClick={(event) => {
          if (
            !(event.target instanceof Element) ||
            !event.target.closest(
              '.task-notes, .task-date, .task-slot, .task-reminder, .archive-meta',
            )
          )
            return;
          if (!window.getSelection()?.isCollapsed) return;
          actions.edit(t);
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
              onClick={(event) => {
                const column = event.currentTarget.closest('.column');
                const keyboard = event.detail === 0;
                run(async () => {
                  await move(t, t.status === 'done' ? 'today' : 'done');
                  if (!keyboard || !column?.isConnected || document.activeElement !== document.body)
                    return;
                  const buttons = column.querySelectorAll<HTMLButtonElement>('.complete-button');
                  const next =
                    buttons[index] ??
                    buttons[index - 1] ??
                    column.querySelector<HTMLElement>('.quick-add-trigger:not([hidden])') ??
                    column;
                  if (next instanceof HTMLElement) next.focus();
                });
              }}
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
          (t.dueDate ||
            t.schedule ||
            t.timeTracking ||
            (t.reminderAt && !t.reminderDismissedAt && t.status !== 'done')) && (
            <div className="task-dates">
              {t.schedule && (
                <time
                  className="task-slot"
                  dateTime={t.schedule.start}
                  title={`Scheduled in ${board.timezone}`}
                >
                  <Icon name="clock" />
                  <span className="sr-only">Scheduled </span>
                  {dueLabel(t.schedule.start.slice(0, 10), board.day).replace(
                    'Overdue · ',
                    '',
                  )} · {t.schedule.start.slice(11)}
                </time>
              )}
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
                    <span className="sr-only">Due </span>
                    {dueLabel(t.dueDate, board.day).replace(
                      t.status === 'done' ? 'Overdue · ' : '\0',
                      '',
                    )}
                  </time>
                </span>
              )}
              {t.reminderAt && !t.reminderDismissedAt && t.status !== 'done' && (
                <span className="task-reminder" title={'Reminder: ' + dateLabel(t.reminderAt)}>
                  <Icon name="bell" />
                  <span className="sr-only">Reminder </span>
                  <time dateTime={t.reminderAt}>{dateLabel(t.reminderAt)}</time>
                </span>
              )}
              {t.timeTracking && <CardTimer task={t} />}
            </div>
          )}
        {archived && tags}
        <div className={archived ? 'archive-actions' : 'task-bottom'}>
          {!archived && tags}
          {archived && t.timeTracking && <CardTimer task={t} />}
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
          <>
            {route.focus !== 'today' && <ColumnLinks />}
            {boardOrder
              .filter((status) => route.focus !== 'today' || status === 'today')
              .map((status) => {
                const tasks = groups[status];
                return (
                  <section
                    key={status}
                    className={`column ${status}${target?.status === status ? ' drag-over' : ''}`}
                    data-status={status}
                    tabIndex={-1}
                    aria-labelledby={'column-' + status}
                  >
                    <header className="column-header">
                      <div className="column-title">
                        <Icon name={columnIcons[status]} />
                        <h2 id={'column-' + status}>{columns[status]}</h2>
                        <span className="column-count">{tasks.length}</span>
                        {status === 'today' && (
                          <time className="today-date" dateTime={board.day} title={board.timezone}>
                            <span>
                              {workspaceDay.toLocaleDateString('en-US', {
                                weekday: 'short',
                                timeZone: 'UTC',
                              })}
                              ,{' '}
                            </span>
                            {workspaceDay.toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              timeZone: 'UTC',
                            })}
                          </time>
                        )}
                      </div>
                      {status !== 'done' && tasks.length > 0 && (
                        <button
                          type="button"
                          className="icon-button column-add"
                          aria-label={`New task in ${columns[status]}`}
                          title={`New task in ${columns[status]}`}
                          onClick={() => actions.create(status)}
                        >
                          <Icon name="plus" />
                        </button>
                      )}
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
                          {showArt && <ColumnArt status={status} />}
                          {route.focus === 'today'
                            ? board.tasks.some((t) => !t.archivedAt && t.status === 'today')
                              ? 'No Today tasks match your filters.'
                              : 'No tasks for Today. Add one below or move a task from the full board.'
                            : route.tag || route.category !== 'all'
                              ? 'No matching tasks'
                              : columnHints[status]}
                        </div>
                      )}
                    </div>
                    {status !== 'done' && (
                      <QuickAdd status={status} route={route} notify={actions.notify} />
                    )}
                  </section>
                );
              })}
          </>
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
          onKeyDown={(e) => menuKeyDown(e, () => setContext(null))}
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
                  {
                    icon: 'up',
                    label: 'Move up',
                    disabled: contextIndex <= 0,
                    fn: () => reordered(context.task, -1),
                  },
                  {
                    icon: 'down',
                    label: 'Move down',
                    disabled: contextIndex < 0 || contextIndex === contextPeers.length - 1,
                    fn: () => reordered(context.task, 1),
                  },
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
              disabled={'disabled' in item && item.disabled}
              className={item.icon === 'trash' ? 'danger' : undefined}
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
const columnIcons = { today: 'sun', week: 'calendar', later: 'inbox', done: 'check-circle' };
const columnHints = {
  today: 'Add a priority for today.',
  week: 'Plan what you want to finish this week.',
  later: 'Keep ideas here until you’re ready to plan them.',
  done: 'Completed tasks appear here.',
};

function ColumnLinks() {
  const [current, setCurrent] = useState<Status>('today');
  const bar = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const nav = bar.current!;
    const columns = [...nav.parentElement!.querySelectorAll<HTMLElement>('.column')];
    const update = () => {
      if (!nav.offsetHeight) return;
      const bottom =
        window.scrollY > 0 &&
        document.documentElement.scrollHeight <= window.scrollY + innerHeight + 1;
      const top = nav.getBoundingClientRect().bottom;
      const threshold = top + Math.min(96, innerHeight * 0.2);
      const column = bottom
        ? (columns.find(
            (c) => c === document.activeElement && c.getBoundingClientRect().bottom > top,
          ) ?? columns.at(-1))
        : columns.findLast((c) => c.getBoundingClientRect().top <= threshold);
      setCurrent((column?.dataset.status as Status) || 'today');
    };
    const resize = new ResizeObserver(update);
    for (const column of columns) resize.observe(column);
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      window.removeEventListener('scroll', update);
      resize.disconnect();
    };
  }, []);
  return (
    <nav className="column-links" ref={bar} aria-label="Jump to column">
      {boardOrder.map((status) => (
        <button
          key={status}
          type="button"
          aria-current={status === current ? 'location' : undefined}
          onClick={() => {
            const column = document.getElementById('column-' + status)?.closest('section');
            setCurrent(status);
            column?.focus({ preventScroll: true });
            column?.scrollIntoView({ block: 'start' });
          }}
        >
          <Icon name={columnIcons[status]} />
          {columns[status]}
        </button>
      ))}
    </nav>
  );
}

function CardTimer({ task }: { task: Task }) {
  const running = !!task.timeTracking?.startedAt;
  const now = useTrackingClock(running);
  const duration = formatTrackedTime(trackedTime(task, now));
  return (
    <button
      type="button"
      className={running ? 'task-tracking running' : 'task-tracking'}
      onClick={() => {
        navigate({ view: 'time' });
        requestAnimationFrame(() => focusTimer(task.id));
      }}
      aria-label={`Track time for ${task.title}`}
      aria-description={running ? 'Running · ' + duration : duration}
    >
      <Icon name={running ? 'play' : 'clock'} />
      {running && <span className="timer-label">Running ·</span>}
      <span>{duration}</span>
    </button>
  );
}

type Entry = { title: string; busy: boolean; error: string };
const emptyEntry: Entry = { title: '', busy: false, error: '' };
type Entries = Partial<Record<Status, Entry>>;
const EntriesContext = createContext<{
  entries: Entries;
  update: (column: Status, value: Entry) => void;
} | null>(null);

// Keep drafts through navigation without rerendering every card on each keystroke.
export function QuickEntryProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<Entries>({});
  useUnsavedChanges(Object.values(entries).some((entry) => !!entry.title.trim()));
  function update(column: Status, value: Entry) {
    setEntries((current) => ({ ...current, [column]: value }));
  }
  return <EntriesContext.Provider value={{ entries, update }}>{children}</EntriesContext.Provider>;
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
  const { entries, update } = useContext(EntriesContext)!;
  const { title, busy, error } = entries[status] ?? emptyEntry;
  const [open, setOpen] = useState(!!title);
  const saving = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const focusRequested = useRef<'open' | 'save' | 'cancel' | null>(null);
  useLayoutEffect(() => {
    if (busy || !focusRequested.current) return;
    const request = focusRequested.current;
    focusRequested.current = null;
    if (request === 'cancel') trigger.current?.focus();
    else if (
      request === 'open' ||
      document.activeElement === document.body ||
      input.current?.form?.contains(document.activeElement)
    )
      input.current?.focus();
  }, [open, busy]);
  function cancel() {
    if (saving.current || busy) return;
    focusRequested.current = 'cancel';
    update(status, emptyEntry);
    setOpen(false);
  }
  return (
    <div className="quick-add-container">
      <button
        ref={trigger}
        type="button"
        className="quick-add-trigger"
        hidden={open}
        aria-expanded={open}
        onClick={() => {
          focusRequested.current = 'open';
          setOpen(true);
        }}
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
              cancel();
            }
          }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (saving.current || busy) return;
            saving.current = true;
            focusRequested.current = 'save';
            update(status, { title, busy: true, error: '' });
            try {
              const result = await mutate('/api/tasks', 'POST', {
                title,
                status,
                category: route.category === 'work' ? 'work' : 'personal',
                tags: route.tag ? [route.tag] : [],
              });
              update(status, emptyEntry);
              notify(`Task added to ${columns[result.task.status]}.`);
            } catch (e) {
              update(status, { title, busy: false, error: message(e) });
            } finally {
              saving.current = false;
            }
          }}
        >
          <input
            ref={input}
            aria-label={'Quick add task to ' + columns[status]}
            aria-describedby={error ? `quick-add-error-${status}` : undefined}
            placeholder="What needs doing?"
            required
            maxLength={240}
            autoComplete="off"
            value={title}
            onChange={(e) => update(status, { title: e.target.value, busy: false, error: '' })}
            disabled={busy}
          />
          <button
            type="button"
            className="icon-button"
            disabled={busy}
            onClick={cancel}
            aria-label={'Cancel quick add to ' + columns[status]}
          >
            <Icon name="x" />
          </button>
          <button
            className="icon-button"
            aria-label={'Save task to ' + columns[status]}
            disabled={busy}
          >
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
