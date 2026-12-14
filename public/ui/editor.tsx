import { availableTags } from '../tags.js';
import { useState, useRef, useEffect } from 'react';
import type { Board, Task, Status, Category, TaskDraft } from '../types.js';
import { Dialog } from './dialog';
import { Select, TagButton, DatePicker } from './pickers';
import { columns, message, mutate } from './store';
import { normalizeTags } from '../tags.js';
import { localReminderValue, reminderFromInput } from '../dates.js';
import { reminderIsToday } from '../offline-model.js';
export function Editor({
  task,
  draft,
  due: initialDue,
  scheduledStart,
  status,
  board,
  initialTag,
  initialCategory,
  close,
  remove,
  archive,
  notify,
  notifications,
}: {
  task: Task | null;
  draft?: TaskDraft;
  due?: string;
  scheduledStart?: string;
  status: Status;
  board: Board;
  initialTag: string;
  initialCategory: Category;
  close: () => void;
  remove: (t: Task) => Promise<void>;
  archive: (t: Task) => Promise<void>;
  notify: (s: string) => void;
  notifications: () => Promise<void>;
}) {
  const [title, setTitle] = useState(task?.title ?? draft?.title ?? ''),
    [notes, setNotes] = useState(task?.notes ?? draft?.notes ?? ''),
    [tags, setTags] = useState(task?.tags ?? draft?.tags ?? (initialTag ? [initialTag] : [])),
    [tag, setTag] = useState(''),
    [column, setColumn] = useState(task?.status || status),
    [category, setCategory] = useState<Category>(
      task?.category ?? draft?.category ?? initialCategory,
    ),
    [start, setStart] = useState(task?.schedule?.start || scheduledStart || ''),
    [duration, setDuration] = useState(String(task?.schedule?.duration ?? 30)),
    [due, setDue] = useState(task?.dueDate || initialDue || ''),
    [reminder, setReminder] = useState(localReminderValue(task?.reminderAt || null)),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const serialized = JSON.stringify({
    title,
    notes,
    tags,
    tag,
    column,
    category,
    due,
    reminder,
    start,
    duration,
  });
  const initial = useRef(serialized);
  const dirty = serialized !== initial.current;
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const requestClose = () => {
    if (dirty) setConfirmDiscard(true);
    else close();
  };
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  const reminderAt = () =>
    reminder === localReminderValue(task?.reminderAt || null)
      ? task?.reminderAt || null
      : reminderFromInput(reminder);
  const today = (() => {
    try {
      return reminderIsToday(
        {
          status: 'today',
          reminderAt: reminderAt(),
          deletedAt: null,
          archivedAt: null,
        },
        board.day,
        board.timezone,
      );
    } catch {
      return false;
    }
  })();
  useEffect(() => {
    if (today && column !== 'done') setColumn('today');
  }, [today, column]);
  const add = () => {
    if (!tag.trim()) return;
    try {
      setTags(normalizeTags([...tags, tag]));
      setTag('');
      setError('');
    } catch (e) {
      setError(message(e));
    }
  };
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await work();
      if (alive.current) close();
    } catch (e) {
      if (alive.current) setError(message(e));
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  return (
    <Dialog
      id="task-dialog"
      title={task ? 'Edit task' : 'New task'}
      className="task-dialog"
      onClose={requestClose}
      animateClose={!dirty}
      busy={busy}
    >
      {confirmDiscard && (
        <div role="alert" className="form-error">
          <p>Discard your unsaved changes?</p>
          <button
            type="button"
            className="secondary-button"
            onClick={() => setConfirmDiscard(false)}
          >
            Keep editing
          </button>{' '}
          <button type="button" className="secondary-button danger" onClick={close}>
            Discard changes
          </button>
        </div>
      )}
      <form
        id="task-form"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            const all = normalizeTags([...tags, ...(tag.trim() ? [tag] : [])]);
            const result = await mutate(
              task ? `/api/tasks/${task.id}` : '/api/tasks',
              task ? 'PATCH' : 'POST',
              {
                title,
                notes,
                tags: all,
                status: today && column !== 'done' ? 'today' : column,
                category,
                dueDate: due || null,
                schedule: start ? { start, duration: Number(duration) } : null,
                reminderAt: reminderAt(),
              },
            );
            notify(task ? 'Task saved.' : `Task added to ${columns[result.task.status]}.`);
          });
        }}
      >
        <label className="field">
          Task
          <input
            id="task-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            maxLength={240}
            placeholder="What needs doing?"
            autoFocus
          />
        </label>
        <label className="field">
          Notes <span className="optional">optional</span>
          <textarea
            id="task-notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={10000}
            placeholder="Details or a link"
          />
        </label>
        <div className="field tag-field">
          <label htmlFor="task-tag-input">
            Tags <span className="optional">optional</span>
          </label>
          <div id="task-tags" className="tag-chips">
            {tags.map((t) => (
              <button
                type="button"
                className="tag-chip"
                key={t}
                aria-label={'Remove tag ' + t}
                onClick={() => setTags(tags.filter((v) => v !== t))}
              >
                {t}
                <span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
          <div className="tag-entry">
            <input
              id="task-tag-input"
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  add();
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  e.currentTarget.parentElement
                    ?.querySelector<HTMLButtonElement>('#browse-tags')
                    ?.click();
                }
              }}
              placeholder="Add a tag"
            />
            <button type="button" id="add-tag" className="secondary-button" onClick={add}>
              Add
            </button>
            <TagButton available={availableTags(board)} tags={tags} onChange={setTags} />
          </div>
          <p className="schedule-hint">Press Enter to add · up to 10 tags</p>
        </div>
        <div className="field-row">
          <label className="field">
            Column
            <Select
              label="Column"
              value={column}
              options={Object.entries(columns).map(([value, label]) => ({
                value,
                label,
                disabled: today && (value === 'later' || value === 'week'),
              }))}
              onChange={(v) => setColumn(v as Status)}
            />
          </label>
          <label className="field">
            Category
            <Select
              label="Category"
              value={category}
              options={[
                { value: 'work', label: 'Work' },
                { value: 'personal', label: 'Personal' },
              ]}
              onChange={(v) => setCategory(v as Category)}
            />
          </label>
        </div>
        {today && (
          <p id="reminder-column-hint" className="schedule-hint" role="status">
            Tasks with a reminder today stay in Today. Change or clear the reminder to move to Later
            or This Week.
          </p>
        )}
        <details
          id="task-schedule"
          className="task-schedule"
          open={undefined}
          ref={(el) => {
            if (el && !el.dataset.initialized) {
              el.open = !!(task?.dueDate || task?.reminderAt || initialDue || start);
              el.dataset.initialized = 'true';
            }
          }}
        >
          <summary>
            Schedule, date &amp; reminder <span>optional</span>
          </summary>
          <div className="field-row schedule-fields">
            <label className="field">
              Scheduled start ({board.timezone})
              <DatePicker
                timed
                workspace={board}
                value={start}
                defaultDate={(due || board.day) + 'T09:00'}
                onChange={setStart}
              />
            </label>
            <label className="field">
              Duration (minutes)
              <input
                type="number"
                min="1"
                max="1440"
                required={!!start}
                disabled={!start}
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
              />
            </label>
          </div>
          {start && (
            <button type="button" className="subtle-button" onClick={() => setStart('')}>
              Remove schedule
            </button>
          )}
          <div className="field-row schedule-date-row">
            <div className="field">
              <label className="schedule-date-toggle">
                <input
                  type="checkbox"
                  checked={!!due}
                  onChange={(e) => setDue(e.target.checked ? board.day : '')}
                />{' '}
                Due date
              </label>
              {!!due && <DatePicker value={due} onChange={setDue} />}
            </div>
            <label className="field">
              Remind me
              <DatePicker timed value={reminder} defaultDate={due} onChange={setReminder} />
            </label>
          </div>
          <p className="schedule-hint">
            Reminder times use your device timezone:{' '}
            {Intl.DateTimeFormat().resolvedOptions().timeZone}.
          </p>
          <p className="schedule-hint">
            Missed reminders appear when you return. Enable Background reminders in workspace
            options for alerts while the app is closed.
          </p>
          <button type="button" className="subtle-button" onClick={() => void notifications()}>
            Enable desktop notifications
          </button>
          <button
            type="button"
            className="subtle-button"
            onClick={() => {
              setStart('');
              setDue('');
              setReminder('');
            }}
          >
            Clear dates
          </button>
        </details>
        {error && (
          <p id="form-error" className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          {task && (
            <>
              <button
                type="button"
                className="subtle-button danger"
                disabled={busy}
                onClick={() => void run(() => remove(task))}
              >
                Delete task
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={busy}
                onClick={() => void run(() => archive(task))}
              >
                Archive task
              </button>
            </>
          )}
          <button type="button" className="secondary-button" disabled={busy} data-dialog-close>
            Cancel
          </button>
          <button id="save-task" className="primary-button" disabled={busy}>
            {task ? 'Save changes' : 'Add task'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
