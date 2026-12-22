import { useLayoutEffect, useRef, useState } from 'react';
import type { Board as BoardData, Task, Status, Route } from '../../types.js';
import { columns, boardOrder } from '../store';
import { Icon } from '../icons';
import { ColumnArt } from '../column-art';
import { createTaskActions, type BoardActions } from './actions';
import { useBoardMenu } from './context-menu';
import { useBoardDrag } from './drag';
import { QuickAdd } from './quick-entry';
import { TaskCard } from './task-card';

export { QuickEntryProvider } from './quick-entry';

export function Board({
  board,
  route,
  actions,
}: {
  board: BoardData;
  route: Route;
  actions: BoardActions;
}) {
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

  const taskActions = createTaskActions(actions, groups);
  const menu = useBoardMenu(groups, route.focus, taskActions);
  const drag = useBoardDrag(board.tasks, taskActions.move, menu.close);
  const { target } = drag;
  const renderCard = (task: Task, index: number, peers: Task[]) => (
    <TaskCard
      key={task.id}
      task={task}
      index={index}
      total={peers.length}
      board={board}
      activeTag={route.tag}
      actions={taskActions}
      drag={drag}
      openMenu={menu.open}
    />
  );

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
        {...drag.boardEvents}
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
                  .map(renderCard)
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
            {route.focus !== 'today' && <ColumnLinks groups={groups} />}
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
                        tasks.map(renderCard)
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
      {drag.preview}
      {menu.popup}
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

function ColumnLinks({ groups }: { groups: Record<Status, Task[]> }) {
  const [current, setCurrent] = useState<Status | null>(null);
  const bar = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const nav = bar.current!;
    const columns = [...nav.parentElement!.querySelectorAll<HTMLElement>('.column')];
    const update = () => {
      if (!nav.offsetHeight) return;
      if (!matchMedia('(max-width: 760px)').matches) {
        setCurrent(null);
        return;
      }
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
          aria-label={columns[status]}
          aria-description={`${groups[status].length} ${groups[status].length === 1 ? 'task' : 'tasks'}`}
          aria-current={status === current ? 'location' : undefined}
          onClick={() => {
            const column = document.getElementById('column-' + status)?.closest('section');
            if (matchMedia('(max-width: 760px)').matches) setCurrent(status);
            column?.focus({ preventScroll: true });
            column?.scrollIntoView({ block: 'start' });
          }}
        >
          <Icon name={columnIcons[status]} />
          {columns[status]}
          <span aria-hidden="true">
            {groups[status].length > 99 ? '99+' : groups[status].length}
          </span>
        </button>
      ))}
    </nav>
  );
}
