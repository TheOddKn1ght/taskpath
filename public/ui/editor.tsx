import { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react';
import type { Board, Task, Status, Category, TaskDraft } from '../types.js';
import { Dialog, useUnsavedChanges } from './dialog';
import { Select, TagButton, DatePicker } from './pickers';
import { columns, message, mutate } from './store';
import { availableTags, normalizeTags } from '../tags.js';
import { localReminderValue, reminderFromInput } from '../dates.js';
import {
  editorPatch,
  NOTES_LIMIT,
  reminderIsToday,
  TaskEditConflict,
  TITLE_LIMIT,
} from '../offline-model.js';

const exits = {
  close: { title: 'Discard your unsaved changes?', action: 'Discard changes' },
  archive: { title: 'Discard changes and archive the task?', action: 'Discard and archive' },
  delete: { title: 'Discard changes and delete the task?', action: 'Discard and delete' },
};
type Exit = keyof typeof exits;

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
  notificationsEnabled,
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
  notificationsEnabled: boolean;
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
    [durationError, setDurationError] = useState(false),
    [due, setDue] = useState(task?.dueDate || initialDue || ''),
    [reminder, setReminder] = useState(localReminderValue(task?.reminderAt || null)),
    [error, setError] = useState(''),
    [tagError, setTagError] = useState(''),
    [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const tagInput = useRef<HTMLInputElement>(null);
  const titleTooLong = title.trim().length > TITLE_LIMIT;
  const notesTooLong = notes.trim().length > NOTES_LIMIT;
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (active?.matches('input, textarea') && form.current?.contains(active))
      active.scrollIntoView({ block: 'nearest' });
  }, [titleTooLong, notesTooLong, tagError]);
  const catalog = useMemo(() => availableTags(board), [board]);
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
    duration: start ? duration : null,
  });
  const initial = useRef(serialized);
  const dirty = serialized !== initial.current;
  const [pending, setPending] = useState<Exit | null>(null);
  const [conflict, setConflict] = useState<TaskEditConflict | null>(null);
  const keepEditing = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (pending || conflict) keepEditing.current?.focus();
  }, [pending, conflict]);
  function exit(action: Exit) {
    setPending(null);
    if (action === 'close') close();
    else if (task) void run(() => (action === 'delete' ? remove(task) : archive(task)));
  }
  function requestExit(action: Exit) {
    if (pending || conflict || busy) return;
    if (dirty) setPending(action);
    else exit(action);
  }
  useUnsavedChanges(dirty);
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
  const effectiveColumn = today && column !== 'done' ? 'today' : column;
  function tagsWithInput() {
    try {
      return normalizeTags(tag.trim() ? [...tags, tag] : tags);
    } catch (e) {
      setTagError(message(e));
      tagInput.current?.focus();
      return null;
    }
  }
  function add() {
    const next = tagsWithInput();
    if (!next) return;
    setTags(next);
    setTag('');
    setTagError('');
    tagInput.current?.focus();
  }
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await work();
      if (alive.current) close();
    } catch (e) {
      if (alive.current) {
        if (e instanceof TaskEditConflict) setConflict(e);
        else setError(message(e));
      }
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  function save(expected?: Task) {
    if (busy || pending) return;
    setConflict(null);
    if (titleTooLong || notesTooLong) {
      const field = form.current?.querySelector<HTMLElement>(
        titleTooLong ? '#task-title' : '#task-notes',
      );
      field?.focus({ preventScroll: true });
      field?.scrollIntoView({ block: 'nearest' });
      return;
    }
    const all = tagsWithInput();
    if (!all) return;
    void run(async () => {
      const draft = {
        title: title.trim(),
        notes: notes.trim(),
        tags: all,
        status: effectiveColumn,
        category,
        dueDate: due || null,
        schedule: start ? { start, duration: Number(duration) } : null,
        reminderAt: reminderAt(),
      };
      if (task) {
        const patch = editorPatch(task, draft, expected);
        if (!patch) return;
        await mutate(`/api/tasks/${task.id}`, 'PATCH', patch);
        notify('Task saved.');
      } else {
        const result = await mutate('/api/tasks', 'POST', draft);
        notify(`Task added to ${columns[result.task.status]}.`);
      }
    });
  }
  return (
    <Dialog
      id="task-dialog"
      fitViewport
      title={task ? 'Edit task' : 'New task'}
      className="task-dialog"
      onClose={() => requestExit('close')}
      animateClose={!dirty}
      busy={busy}
    >
      <form
        id="task-form"
        ref={form}
        inert={busy}
        onFocus={(e) => {
          if (e.target.matches(':focus-visible')) e.target.scrollIntoView({ block: 'nearest' });
        }}
        onKeyDown={(e) => {
          if (
            e.key === 'Enter' &&
            (e.ctrlKey || e.metaKey) &&
            !e.nativeEvent.isComposing &&
            (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
          ) {
            e.preventDefault();
            if (!e.repeat) e.currentTarget.requestSubmit();
          }
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!conflict) save();
        }}
      >
        <div className="field">
          <label htmlFor="task-title">Task</label>
          <input
            id="task-title"
            aria-invalid={titleTooLong}
            aria-describedby={titleTooLong ? 'task-title-error' : undefined}
            value={title}
            onChange={(e) => {
              const value = e.target.value;
              e.target.setCustomValidity(value && !value.trim() ? 'Enter a task title.' : '');
              setTitle(value);
            }}
            required
            placeholder="What needs doing?"
            autoFocus
          />
          {titleTooLong && (
            <p className="form-error" id="task-title-error" role="alert">
              Shorten the title to {TITLE_LIMIT} characters or fewer.
            </p>
          )}
        </div>
        <div className="field">
          <label htmlFor="task-notes">
            Notes <span className="optional">optional</span>
          </label>
          <textarea
            id="task-notes"
            aria-invalid={notesTooLong}
            aria-describedby={notesTooLong ? 'task-notes-error' : undefined}
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Details or a link"
          />
          {notesTooLong && (
            <p className="form-error" id="task-notes-error" role="alert">
              Use up to {NOTES_LIMIT.toLocaleString('en-US')} characters.
            </p>
          )}
        </div>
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
                onClick={(e) => {
                  if (e.detail === 0) {
                    const neighbor =
                      e.currentTarget.nextElementSibling ?? e.currentTarget.previousElementSibling;
                    if (neighbor instanceof HTMLElement) neighbor.focus();
                    else tagInput.current?.focus();
                  }
                  setTags(tags.filter((v) => v !== t));
                  setTagError('');
                }}
              >
                {t}
                <span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
          {tagError && (
            <p className="form-error" id="task-tag-error" role="alert">
              {tagError}
            </p>
          )}
          <div className="tag-entry">
            <input
              id="task-tag-input"
              ref={tagInput}
              aria-describedby={tagError ? 'task-tag-error' : 'task-tag-hint'}
              aria-invalid={!!tagError}
              value={tag}
              onChange={(e) => {
                setTag(e.target.value);
                setTagError('');
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey) return;
                if (e.key === 'Enter') {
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
            <TagButton
              available={catalog}
              tags={tags}
              onChange={(next) => {
                setTags(next);
                setTagError('');
              }}
            />
          </div>
          {!tagError && (
            <p className="schedule-hint" id="task-tag-hint">
              Press Enter to add · up to 10 tags
            </p>
          )}
        </div>
        <div className="field-row">
          <label className="field">
            Column
            <Select
              label="Column"
              value={effectiveColumn}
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
          <summary
            onClick={(e) => {
              const summary = e.currentTarget;
              if (!summary.closest('details')!.open)
                requestAnimationFrame(() => summary.scrollIntoView({ block: 'start' }));
            }}
          >
            Schedule, due date &amp; reminder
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
                aria-invalid={!!start && durationError}
                aria-describedby={start && durationError ? 'duration-error' : undefined}
                onInvalid={(e) => {
                  e.currentTarget.closest('details')!.open = true;
                  setDurationError(true);
                }}
                onChange={(e) => {
                  setDuration(e.target.value);
                  setDurationError(false);
                }}
              />
            </label>
          </div>
          {start && durationError && (
            <p className="form-error" id="duration-error" role="alert">
              Enter a duration of 1 to 1,440 whole minutes.
            </p>
          )}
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
              {!!due && <DatePicker workspace={board} value={due} onChange={setDue} />}
            </div>
            <label className="field">
              Remind me
              <DatePicker timed value={reminder} defaultDate={due} onChange={setReminder} />
            </label>
          </div>
          <p className="schedule-hint">
            Reminders use your device’s time zone (
            {Intl.DateTimeFormat().resolvedOptions().timeZone}).
          </p>
          <p className="schedule-hint">
            Missed reminders appear when you return. For alerts while Taskpath is closed, turn on
            Background reminders in workspace options.
          </p>
          <button type="button" className="subtle-button" onClick={() => void notifications()}>
            {notificationsEnabled
              ? 'Turn off desktop notifications'
              : 'Enable desktop notifications'}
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
      </form>
      <div className="dialog-actions">
        {error && (
          <p id="form-error" className="form-error" role="alert">
            {error}
          </p>
        )}
        {task && (
          <>
            <button
              type="button"
              className="subtle-button danger"
              disabled={busy}
              onClick={() => requestExit('delete')}
            >
              Delete task
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={busy}
              onClick={() => requestExit('archive')}
            >
              Archive task
            </button>
          </>
        )}
        <button type="button" className="secondary-button" disabled={busy} data-dialog-close>
          Cancel
        </button>
        <button
          id="save-task"
          form="task-form"
          className="primary-button"
          disabled={busy}
          aria-keyshortcuts="Control+Enter Meta+Enter"
          title="Save with Ctrl + Enter or ⌘ + Enter"
        >
          {task ? 'Save changes' : 'Add task'}
        </button>
      </div>
      {conflict && (
        <Dialog
          id="task-conflict"
          title="This task changed elsewhere"
          onClose={() => setConflict(null)}
        >
          <p>Saving your edits will replace these newer values.</p>
          <dl>
            {conflict.fields.map((field) => {
              const t = conflict.current;
              const [label, value] = {
                title: ['Task', t.title],
                notes: ['Notes', t.notes],
                tags: ['Tags', t.tags.join(', ')],
                category: ['Category', t.category],
                status: ['Column', columns[t.status]],
                dueDate: ['Due date', t.dueDate],
                schedule: [
                  'Schedule',
                  t.schedule &&
                    `${t.schedule.start.replace('T', ' ')} · ${t.schedule.duration} min`,
                ],
                reminderAt: [
                  'Reminder',
                  t.reminderAt && new Date(t.reminderAt).toLocaleString('en-US'),
                ],
              }[field];
              return (
                <div key={field}>
                  <dt>{label}</dt>
                  <dd>{value || 'None'}</dd>
                </div>
              );
            })}
          </dl>
          <div className="discard-actions">
            <button
              type="button"
              ref={keepEditing}
              className="primary-button"
              onClick={() => setConflict(null)}
            >
              Keep editing
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => save(conflict.current)}
            >
              Save my edits
            </button>
          </div>
        </Dialog>
      )}
      {pending && (
        <Dialog id="task-discard" title={exits[pending].title} onClose={() => setPending(null)}>
          <div className="discard-actions">
            <button
              ref={keepEditing}
              type="button"
              className="primary-button"
              onClick={() => setPending(null)}
            >
              Keep editing
            </button>
            <button type="button" className="secondary-button danger" onClick={() => exit(pending)}>
              {exits[pending].action}
            </button>
          </div>
        </Dialog>
      )}
    </Dialog>
  );
}
