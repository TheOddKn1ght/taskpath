import type { Board, Task, Status } from '../../types.js';
import { dateLabel, dueLabel, relativeDay } from '../../dates.js';
import { formatTrackedTime, trackedTime } from '../../time-tracking.js';
import { Icon } from '../icons';
import { Select } from '../pickers';
import { columns, navigate } from '../store';
import { TaskMenu } from '../task-menu';
import { focusTimer, useTrackingClock } from '../time-tracking';
import type { TaskActions } from './actions';
import type { BoardDrag } from './drag';

function cardDestination(card: HTMLElement, key: string, index: number) {
  const list = card.parentElement!;
  if (key === 'Home') return list.firstElementChild;
  if (key === 'End') return list.lastElementChild;
  if (key === 'ArrowUp') return card.previousElementSibling;
  if (key === 'ArrowDown') return card.nextElementSibling;
  if (key !== 'ArrowLeft' && key !== 'ArrowRight') return;
  const column = card.closest('.column');
  let next = column;
  while (next) {
    next = key === 'ArrowRight' ? next.nextElementSibling : next.previousElementSibling;
    const peers = next?.querySelectorAll('.task-card');
    if (peers?.length) return peers[Math.min(index, peers.length - 1)];
  }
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

export function TaskCard({
  task: t,
  index,
  total,
  board,
  activeTag,
  actions,
  drag,
  openMenu,
}: {
  task: Task;
  index: number;
  total: number;
  board: Board;
  activeTag: string;
  actions: TaskActions;
  drag: BoardDrag;
  openMenu: (task: Task, element: HTMLElement, x: number, y: number) => void;
}) {
  const { dragging, target } = drag;
  const archived = !!t.archivedAt;
  const shownTags = archived ? t.tags : t.tags.slice(0, 2);
  if (!archived && activeTag && t.tags.indexOf(activeTag) > 1) shownTags[1] = activeTag;
  const tags = !!t.tags.length && (
    <div className="card-tags">
      {shownTags.map((tag) => (
        <button
          key={tag}
          className="tag-chip"
          aria-label={'Filter by tag ' + tag}
          aria-pressed={activeTag === tag}
          onClick={() => navigate({ tag: activeTag === tag ? '' : tag }, true)}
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
      className={`task-card ${archived ? 'archived-card' : ''} ${t.status === 'done' ? 'is-done' : ''} ${dragging === t.id ? 'dragging' : ''} ${target?.beforeId === t.id ? 'drop-before' : ''}`}
      data-id={t.id}
      draggable={!archived}
      tabIndex={0}
      aria-label={`${t.title}. ${archived ? 'Archived' : columns[t.status]}.`}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (!e.metaKey && !e.altKey && !e.ctrlKey && !e.shiftKey && !dragging) {
          const target = cardDestination(e.currentTarget, e.key, index);
          if (target instanceof HTMLElement) {
            e.preventDefault();
            target.focus({ preventScroll: true });
            target.scrollIntoView({ block: 'nearest' });
            return;
          }
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          actions.edit(t);
        }
        if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          openMenu(t, e.currentTarget, r.left, r.top);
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
        if (drag.isTouchActive()) return;
        openMenu(t, e.currentTarget, e.clientX, e.clientY);
      }}
      onDragStart={(e) => drag.startDrag(e, t)}
      onDragEnd={drag.endDrag}
    >
      <div className={archived ? 'archive-copy' : 'task-main'}>
        {!archived && (
          <button
            className="complete-button"
            aria-label={`${t.status === 'done' ? 'Reopen' : 'Complete'} ${t.title}`}
            onClick={(event) => {
              const column = event.currentTarget.closest('.column');
              const keyboard = event.detail === 0;
              actions.toggleCompletion(t, () => {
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
                {relativeDay(t.schedule.start.slice(0, 10), board.day)} ·{' '}
                {t.schedule.start.slice(11)}
              </time>
            )}
            {t.dueDate && (
              <span
                className={
                  'task-date' +
                  (t.dueDate < board.day && t.status !== 'done'
                    ? ' overdue'
                    : t.dueDate === board.day && t.status !== 'done'
                      ? ' due-today'
                      : '')
                }
              >
                <Icon name="calendar" />
                <time dateTime={t.dueDate}>
                  {dueLabel(t.dueDate, board.day, t.status !== 'done')}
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
              onClick={() => actions.restore(t)}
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
                  onChange={(v) => actions.move(t, v as Status)}
                />
              </span>
              <button
                className="icon-button drag-handle"
                aria-label={'Drag ' + t.title}
                tabIndex={-1}
                {...drag.handleEvents(t.id)}
              >
                <Icon name="grip" />
              </button>
            </>
          )}
          <TaskMenu title={t.title}>
            {!archived && t.status !== 'done' && !t.timeTracking && (
              <button type="button" role="menuitem" onClick={() => actions.addToTracking(t)}>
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
                  onClick={() => actions.reorder(t, -1)}
                >
                  <Icon name="up" />
                  Move up
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={index === total - 1}
                  onClick={() => actions.reorder(t, 1)}
                >
                  <Icon name="down" />
                  Move down
                </button>
                <button type="button" role="menuitem" onClick={() => actions.archive(t)}>
                  <Icon name="archive" />
                  Archive task
                </button>
              </>
            )}
            <button
              type="button"
              role="menuitem"
              className="danger"
              onClick={() => actions.remove(t)}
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
