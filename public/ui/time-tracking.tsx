import { useEffect, useState } from 'react';
import type { Board, Route, Task } from '../types.js';
import { formatTrackedTime, trackedTime } from '../time-tracking.js';
import { getSnapshot, mutate, message, navigate } from './store';
import { Icon } from './icons';

export function useTrackingClock(running: boolean) {
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => refresh((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return Date.now() + getSnapshot().clockOffset;
}

function Duration({ task }: { task: Task }) {
  const now = useTrackingClock(!!task.timeTracking?.startedAt);
  return (
    <span className="time-task-total" aria-label="Tracked time">
      {formatTrackedTime(trackedTime(task, now))}
    </span>
  );
}

export function focusTimer(id: string) {
  const row = document.getElementById('timer-' + id);
  row?.focus({ preventScroll: true });
  row?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}

type TimerAction = 'add' | 'start' | 'pause' | 'complete';
const inactive = (task: Task) => task.status === 'done' || !!task.archivedAt;

export function TimeTrackingView({
  board,
  running,
  route,
  complete,
}: {
  board: Board;
  running: Task[];
  route: Route;
  complete: (task: Task) => Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [target, setTarget] = useState('');
  useEffect(() => {
    if (!target) return;
    focusTimer(target);
    setTarget('');
  }, [target]);
  const inScope = (task: Task) =>
    !task.deletedAt &&
    (route.category === 'all' || task.category === route.category) &&
    (!route.tag || task.tags.includes(route.tag));
  const available = board.tasks
    .filter(
      (task) => inScope(task) && !task.timeTracking && !task.archivedAt && task.status !== 'done',
    )
    .sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
  const selectedTask = available.find((task) => task.id === selected);
  const term = query.trim().toLocaleLowerCase();
  const matches = (task: Task) =>
    inScope(task) && task.timeTracking && task.title.toLocaleLowerCase().includes(term);
  const hidden = running.filter((task) => !matches(task));
  const tasks = board.tasks
    .filter(matches)
    .sort(
      (a, b) =>
        Number(!!b.timeTracking?.startedAt) - Number(!!a.timeTracking?.startedAt) ||
        a.title.localeCompare(b.title) ||
        a.id.localeCompare(b.id),
    );
  const open = tasks.filter((task) => !inactive(task)),
    history = tasks.filter(inactive);
  async function save(task: Task, action: TimerAction) {
    setBusy(task.id);
    setError('');
    try {
      if (action === 'complete') {
        await complete(task);
      } else {
        await mutate(`/api/tasks/${task.id}/timer`, 'POST', { action });
      }
      if (action === 'add') {
        setSelected('');
        setQuery('');
      }
      const index = open.indexOf(task);
      const next = action === 'complete' ? (open[index + 1] ?? open[index - 1]) : task;
      setTarget(next?.id ?? task.id);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  }
  return (
    <section id="time-view" className="time-view" tabIndex={-1} aria-labelledby="time-title">
      <header className="view-heading">
        <h2 id="time-title">Time tracking</h2>
        <p>Timers keep running when you close Taskpath. Pause for breaks.</p>
      </header>
      <div className="timer-tools">
        <form
          className="time-add-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (selectedTask && busy === null) void save(selectedTask, 'add');
          }}
        >
          <label className="field">
            Add task to track
            <select
              value={selectedTask ? selected : ''}
              onChange={(event) => setSelected(event.target.value)}
              disabled={busy !== null || !available.length}
            >
              <option value="">
                {available.length ? 'Choose a task…' : 'No tasks available to add'}
              </option>
              {available.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.title}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className="primary-button"
            disabled={!selectedTask || busy !== null}
          >
            Add to tracking
          </button>
        </form>
        <label className="field time-search">
          Find a task
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tracked tasks"
          />
        </label>
      </div>
      {hidden.length > 0 && (
        <div className="hidden-timers">
          <span role="status">
            {hidden.length} running {hidden.length === 1 ? 'timer is' : 'timers are'} hidden by
            filters.
          </span>
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setQuery('');
              navigate({ category: 'all', tag: '' }, true);
              setTarget(hidden[0]!.id);
            }}
          >
            Show all timers
          </button>
        </div>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <TimerGroup tasks={open} busy={busy} save={save} />
      <TimerGroup tasks={history} busy={busy} save={save} history />
      {!tasks.length && (
        <p className="stats-empty">
          {query || route.category !== 'all' || route.tag
            ? 'No matching tasks.'
            : 'No tasks added to tracking yet. Choose a task above and add it when you want to track its time.'}
        </p>
      )}
    </section>
  );
}

function timerStatus(task: Task) {
  if (task.archivedAt) return 'Archived';
  if (task.status === 'done') return 'Completed';
  if (task.timeTracking?.startedAt) return 'Running';
  return task.timeTracking?.elapsedMs ? 'Paused' : 'Ready to start';
}

function TimerGroup({
  tasks,
  history = false,
  busy,
  save,
}: {
  tasks: Task[];
  history?: boolean;
  busy: string | null;
  save: (task: Task, action: TimerAction) => Promise<void>;
}) {
  if (!tasks.length) return null;
  const heading = history ? 'timers-past' : 'timers-open';
  return (
    <section className="timer-group" aria-labelledby={heading}>
      <h3 id={heading}>
        {history ? 'Completed and archived' : 'Open tasks'}{' '}
        <span className="column-count">{tasks.length}</span>
      </h3>
      {history && (
        <p className="stats-caption">
          Completing or archiving pauses the timer. Reopen or restore a task to continue.
        </p>
      )}
      <ul className="time-task-list">
        {tasks.map((task) => {
          const running = !!task.timeTracking?.startedAt;
          const primary = running ? 'Pause' : task.timeTracking?.elapsedMs ? 'Resume' : 'Start';
          return (
            <li
              key={task.id}
              id={'timer-' + task.id}
              tabIndex={-1}
              aria-labelledby={'timer-title-' + task.id}
              className={'time-task' + (running ? ' is-running' : '')}
            >
              <div className="time-task-copy">
                <h4 id={'timer-title-' + task.id}>{task.title}</h4>
                <p>
                  {timerStatus(task)} · {task.category === 'work' ? 'Work' : 'Personal'}
                </p>
              </div>
              <Duration task={task} />
              {!history && (
                <div className="time-task-actions">
                  <button
                    type="button"
                    className={running ? 'secondary-button' : 'primary-button'}
                    disabled={busy !== null}
                    onClick={() => void save(task, running ? 'pause' : 'start')}
                    aria-label={primary + ' timer for ' + task.title}
                  >
                    <Icon name={running ? 'pause' : 'play'} />
                    {busy === task.id ? 'Saving…' : primary}
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={busy !== null}
                    onClick={() => void save(task, 'complete')}
                    aria-label={'Complete task ' + task.title}
                  >
                    <Icon name="check" />
                    Complete
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
