import type {
  Task,
  PlainRecord,
  PlainBoard,
  Board,
  ArchiveReceipt,
  MutationResult,
  ArchiveResult,
} from './types.js';
import { snoozeOptions } from './snooze.js';
import { availableTags, normalizeTagCatalog, normalizeTags } from './tags.js';
import { offlineRoutes } from './router.js';
import { validId } from './crypto.js';
import { pauseTracking } from './time-tracking.js';
// Pure projections shared by the page and service worker. Pending edits stay immutable.
// Constructing a formatter is far costlier than formatting; boards call this per task on every projection.
const calendarFormats = new Map<string, Intl.DateTimeFormat>();
export function calendarAt(time: number, timezone: string) {
  let format = calendarFormats.get(timezone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    calendarFormats.set(timezone, format);
  }
  const parts = format.formatToParts(new Date(time));
  const part = (name: string) => parts.find((p) => p.type === name)!.value;
  const day = `${part('year')}-${part('month')}-${part('day')}`;
  const monday = new Date(`${day}T12:00:00Z`);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return { day, week: monday.toISOString().slice(0, 10) };
}
export const REMINDER_TODAY_MOVE_ERROR =
  'This task has a reminder today. Change or clear the reminder to move it.';
export function reminderIsToday(
  task: Pick<Task, 'status' | 'reminderAt' | 'archivedAt' | 'deletedAt'>,
  day: string,
  timezone: string,
) {
  return (
    !task.deletedAt &&
    !task.archivedAt &&
    task.status !== 'done' &&
    !!task.reminderAt &&
    Number.isFinite(Date.parse(task.reminderAt)) &&
    calendarAt(Date.parse(task.reminderAt), timezone).day === day
  );
}
export function project(record: PlainRecord & { board: PlainBoard }, time?: number): Board;
export function project(record: PlainRecord | null, time?: number): Board | null;
export function project(
  record: PlainRecord | null,
  time = Date.now() + (record?.offset || 0),
): Board | null {
  if (!record?.board) return null;
  const rows = new Map(record.board.rows.map((task) => [task.id, { ...task }]));
  const changeIds = { ...record.board.changeIds };
  for (const change of record.pending) {
    changeIds[change.task.id] = change.changeId;
    const previous = rows.get(change.task.id);
    rows.set(change.task.id, { ...change.task, tags: change.task.tags ?? previous?.tags ?? [] });
  }
  for (const task of rows.values()) {
    task.tags = [...(task.tags ?? [])];
    task.archivedAt ??= null;
  }
  const timezone = record.board.timezone;
  const { day, week } = calendarAt(time, timezone);
  const order = (a: Task, b: Task) =>
    a.position - b.position || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
  const moving = [...rows.values()]
    .filter(
      (task) =>
        !task.archivedAt &&
        ['today', 'week'].includes(task.status) &&
        (task.plannedWeek !== week || (task.status === 'today' && task.plannedDay !== day)),
    )
    .sort(order);
  const originalStatuses = new Map(moving.map((t) => [t.id, t.status]));
  const ids = new Set(moving.map((t) => t.id));
  const ends = Object.fromEntries(
    ['later', 'week'].map((status) => [
      status,
      Math.max(
        -1,
        ...[...rows.values()]
          .filter((t) => !ids.has(t.id) && !t.deletedAt && !t.archivedAt && t.status === status)
          .map((t) => t.position),
      ),
    ]),
  );
  for (const task of moving) {
    if (task.plannedWeek !== week) {
      task.status = 'later';
      task.plannedDay = null;
      task.plannedWeek = null;
    } else {
      task.status = 'week';
      task.plannedDay = null;
    }
    task.position = ++ends[task.status];
  }
  let todayEnd = Math.max(
    -1,
    ...[...rows.values()]
      .filter((t) => !t.deletedAt && !t.archivedAt && t.status === 'today')
      .map((t) => t.position),
  );
  for (const task of [...rows.values()]
    .filter((t) => t.status !== 'today' && reminderIsToday(t, day, timezone))
    .sort(order)) {
    task.status = 'today';
    task.plannedDay = day;
    task.plannedWeek = week;
    task.position = ++todayEnd;
  }
  const tasks = [...rows.values()]
    .filter((t) => !t.deletedAt)
    .sort(
      (a, b) =>
        a.position - b.position ||
        a.createdAt.localeCompare(b.createdAt) ||
        a.id.localeCompare(b.id),
    );
  const serverTime = new Date(time).toISOString();
  const rollover = moving
    .filter((t) => !t.deletedAt && t.status !== originalStatuses.get(t.id))
    .map((t) => ({ id: t.id, from: originalStatuses.get(t.id)!, to: t.status }));
  return {
    ...record.board,
    rollover,
    changeIds,
    rows: [...rows.values()],
    tasks,
    day,
    week,
    serverTime,
    reminders: tasks.filter(
      (t) =>
        !t.archivedAt &&
        t.status !== 'done' &&
        t.reminderAt &&
        !t.reminderDismissedAt &&
        t.reminderAt <= serverTime,
    ),
  };
}
function validDate(value: unknown) {
  return (
    typeof value === 'string' &&
    /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) &&
    !value.startsWith('0000') &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
function timestamp(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
    !validDate(value.slice(0, 10)) ||
    !Number.isFinite(Date.parse(value)) ||
    Number(value.slice(11, 13)) > 23 ||
    Number(value.slice(14, 16)) > 59 ||
    Number(value.slice(17, 19)) > 59
  )
    throw new Error('Choose a valid timestamp with a timezone.');
  return new Date(value).toISOString();
}
export const TITLE_LIMIT = 240;
export const NOTES_LIMIT = 10_000;

export function validate(task: unknown): asserts task is Task {
  if (!task || typeof task !== 'object' || Array.isArray(task)) throw new Error('Invalid value.');
  const value = task as Record<string, unknown>;
  if (typeof value.title !== 'string' || !value.title.trim() || value.title.length > TITLE_LIMIT)
    throw new Error(`Task must be between 1 and ${TITLE_LIMIT} characters.`);
  if (typeof value.notes !== 'string' || value.notes.length > NOTES_LIMIT)
    throw new Error(`Notes must be at most ${NOTES_LIMIT} characters.`);
  if (
    typeof value.status !== 'string' ||
    !['later', 'week', 'today', 'done'].includes(value.status) ||
    typeof value.category !== 'string' ||
    !['work', 'personal'].includes(value.category)
  )
    throw new Error('Invalid column or category.');
  if (value.schedule != null) {
    const { start, duration } = value.schedule as NonNullable<Task['schedule']>;
    if (
      typeof start !== 'string' ||
      start.length !== 16 ||
      !validDate(start.slice(0, 10)) ||
      !/^T([01]\d|2[0-3]):[0-5]\d$/.test(start.slice(10)) ||
      !Number.isInteger(duration) ||
      duration < 1 ||
      duration > 1440
    )
      throw new Error('Choose a valid scheduled start and a duration of 1 to 1440 minutes.');
    value.schedule = { start, duration };
  }
  if (value.dueDate != null && !validDate(value.dueDate))
    throw new Error('Choose a valid due date.');
  for (const field of [
    'reminderAt',
    'reminderDismissedAt',
    'reminderNotifiedAt',
    'createdAt',
    'updatedAt',
    'deletedAt',
    'completedAt',
    'archivedAt',
  ]) {
    if (value[field] != null) value[field] = timestamp(value[field]);
  }
  if (
    typeof value.position !== 'number' ||
    !Number.isFinite(value.position) ||
    Math.abs(value.position) > 1e12
  )
    throw new Error('Invalid task position.');
  if (typeof value.id !== 'string' || !/^[\w-]{1,80}$/.test(value.id))
    throw new Error('Invalid task identity.');
  for (const field of ['plannedDay', 'plannedWeek'])
    if (value[field] != null && !validDate(value[field])) throw new Error('Invalid planning date.');
  if (value.reminderToken != null && !/^[\w-]{32,80}$/.test(String(value.reminderToken)))
    throw new Error('Invalid reminder token.');
  if (value.reminderDismissedAt && !value.reminderAt)
    throw new Error('A dismissed reminder needs a reminder time.');
  value.archivedAt ??= null;
  if (value.timeTracking !== undefined) {
    const tracking = value.timeTracking;
    if (!tracking || typeof tracking !== 'object' || Array.isArray(tracking))
      throw new Error('Invalid time tracking.');
    const fields = tracking as Record<string, unknown>;
    if (
      Object.keys(fields).some((key) => !['elapsedMs', 'startedAt'].includes(key)) ||
      !Number.isSafeInteger(fields.elapsedMs) ||
      Number(fields.elapsedMs) < 0 ||
      !(fields.startedAt === null || typeof fields.startedAt === 'string')
    )
      throw new Error('Invalid time tracking.');
    value.timeTracking = {
      elapsedMs: fields.elapsedMs,
      startedAt: fields.startedAt === null ? null : timestamp(fields.startedAt),
    };
    if (
      fields.startedAt !== null &&
      (value.status === 'done' || value.archivedAt || value.deletedAt)
    )
      // Older clients preserve unknown fields when completing or archiving a task.
      pauseTracking(task as Task, Date.parse(timestamp(value.updatedAt)));
  }
  value.tags = normalizeTags(value.tags ?? []);
  value.title = value.title.trim();
  value.notes = value.notes.trim();
}

const editableFields = [
  'title',
  'notes',
  'category',
  'status',
  'dueDate',
  'schedule',
  'reminderAt',
  'tags',
] as const;
type EditField = (typeof editableFields)[number];
type Edits = Pick<Task, EditField>;

// Validation canonicalizes tag order and schedule shape. Older tasks may omit an empty schedule.
function sameValue(a: unknown, b: unknown) {
  return a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

export function editorPatch(original: Task, draft: Edits, expected = original) {
  const fields = editableFields.filter((key) => !sameValue(original[key], draft[key]));
  if (!fields.length) return null;
  return {
    ...Object.fromEntries(fields.map((key) => [key, draft[key]])),
    expected: Object.fromEntries(fields.map((key) => [key, expected[key]])),
  };
}

export class TaskEditConflict extends Error {
  constructor(
    readonly current: Task,
    readonly fields: EditField[],
  ) {
    super('This task changed while you were editing.');
  }
}

export function queueChange(
  record: PlainRecord,
  path: string,
  method: string,
  raw: unknown = {},
  now = Date.now(),
): MutationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid task input.');
  let input = raw as Record<string, unknown>;
  if (input && 'tags' in input) normalizeTags(input.tags);
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new Error('Invalid task input.');
  if (!record?.board || record.locked)
    throw new Error('Open your workspace online before making offline changes.');
  const time = Math.max(now + record.offset, (record.lastEdit || 0) + 1);
  const editedAt = new Date(time).toISOString();
  const board = project(record, time)!;
  const route = offlineRoutes.match(path);
  const taskId = route?.params.taskId;
  const creating = route?.name === 'tasks' && method === 'POST';
  let task: Task | undefined = creating
    ? {
        id: crypto.randomUUID(),
        title: '',
        notes: '',
        tags: [],
        category: 'personal',
        status: 'later',
        position: 0,
        plannedDay: null,
        plannedWeek: null,
        completedAt: null,
        createdAt: editedAt,
        updatedAt: editedAt,
        deletedAt: null,
        archivedAt: null,
        dueDate: null,
        reminderAt: null,
        reminderDismissedAt: null,
        reminderNotifiedAt: null,
      }
    : validId(taskId)
      ? board.rows.find((t) => t.id === taskId)
      : undefined;
  if (!task) throw new Error('That task no longer exists.');
  task = { ...task };
  const guarded = 'expectedChangeId' in input;
  const undoing = guarded && method === 'PATCH' && route?.name === 'task' && task.status === 'done';
  const restoring = method === 'POST' && route?.name === 'restore' && task.deletedAt;
  if (
    guarded &&
    ((!undoing && !restoring) ||
      typeof input.expectedChangeId !== 'string' ||
      input.expectedChangeId !== board.changeIds[task.id])
  )
    throw new Error('Can’t undo because this task has changed.');
  const oldStatus = task.status,
    oldReminder = task.reminderAt;
  const action = route?.name === 'task' ? undefined : route?.name;
  if (action === 'timer' && method !== 'POST')
    throw new Error('Use POST to control time tracking.');
  if (['archive', 'unarchive'].includes(action || '') && method !== 'POST')
    throw new Error('Use POST to archive or restore.');
  if (task.deletedAt && action !== 'restore') throw new Error('That task was deleted.');
  if (task.archivedAt && !['unarchive', 'restore'].includes(action || '') && method !== 'DELETE')
    throw new Error('Restore this archived task before changing it.');
  if ('reminderAt' in input && input.reminderAt != null)
    input = { ...input, reminderAt: timestamp(input.reminderAt) };
  if (undoing) {
    const { status, position, plannedDay, plannedWeek } = input;
    Object.assign(task, { status, position, plannedDay, plannedWeek, completedAt: null });
  } else if (method === 'DELETE') task.deletedAt = editedAt;
  else if (action === 'restore') task.deletedAt = null;
  else if (action === 'archive') task.archivedAt = editedAt;
  else if (action === 'unarchive') {
    if (!task.archivedAt) throw new Error('That task is not archived.');
    task.archivedAt = null;
    if (['today', 'week'].includes(task.status)) {
      if (task.plannedWeek !== board.week) {
        task.status = 'later';
        task.plannedDay = null;
        task.plannedWeek = null;
      } else if (task.status === 'today' && task.plannedDay !== board.day) {
        task.status = 'week';
        task.plannedDay = null;
      }
    }
  } else if (action === 'timer') {
    if (input.action === 'add') {
      if (task.status === 'done') throw new Error('Reopen this task before adding it to tracking.');
      task.timeTracking ??= { elapsedMs: 0, startedAt: null };
    } else if (input.action === 'start') {
      if (task.status === 'done') throw new Error('Reopen this task before starting its timer.');
      if (!task.timeTracking?.startedAt)
        task.timeTracking = { elapsedMs: task.timeTracking?.elapsedMs || 0, startedAt: editedAt };
    } else if (input.action === 'pause') pauseTracking(task, time);
    else throw new Error('Choose Add, Start or Pause.');
  } else if (action === 'reminder') {
    if (task.reminderAt !== input.reminderAt || task.reminderDismissedAt || task.status === 'done')
      throw new Error('This reminder has changed.');
    if (input.action === 'dismiss') task.reminderDismissedAt = editedAt;
    else if (input.action === 'snooze') {
      const minutes = input.snoozeMinutes === undefined ? 10 : input.snoozeMinutes;
      if (!snoozeOptions.some((option) => option.minutes === minutes))
        throw new Error('Choose a supported snooze duration.');
      task.reminderAt = new Date(time + Number(minutes) * 60000).toISOString();
      task.reminderDismissedAt = null;
      task.reminderNotifiedAt = null;
    } else throw new Error('Choose Dismiss or Snooze.');
  } else {
    if (task.deletedAt) throw new Error('That task was deleted.');
    const expected = input.expected;
    if (method === 'PATCH' && expected && typeof expected === 'object') {
      const current = task;
      const conflicts = editableFields.filter(
        (key) =>
          key in input &&
          key in expected &&
          !sameValue(current[key], (expected as Partial<Edits>)[key]) &&
          !sameValue(current[key], input[key]),
      );
      if (conflicts.length) throw new TaskEditConflict(current, conflicts);
    }
    for (const key of editableFields) if (key in input) Object.assign(task, { [key]: input[key] });
    if (
      'reminderAt' in input &&
      task.reminderAt !== board.rows.find((t) => t.id === task.id)?.reminderAt
    ) {
      task.reminderDismissedAt = null;
      task.reminderNotifiedAt = null;
    }
    if (creating && 'archivedAt' in input) Object.assign(task, { archivedAt: input.archivedAt });
    if (creating && input.reminderDismissedAt)
      Object.assign(task, { reminderDismissedAt: input.reminderDismissedAt });
    task.plannedDay = task.status === 'today' ? board.day : null;
    task.plannedWeek = ['week', 'today'].includes(task.status) ? board.week : null;
    task.completedAt = task.status === 'done' ? task.completedAt || editedAt : null;
  }
  if (task.status === 'done' || task.archivedAt || task.deletedAt) pauseTracking(task, time);
  validate(task);
  if (!undoing && reminderIsToday(task, board.day, board.timezone)) {
    if (
      !creating &&
      !action &&
      ['later', 'week'].includes(String(input.status)) &&
      task.reminderAt === oldReminder
    )
      throw new Error(REMINDER_TODAY_MOVE_ERROR);
    task.status = 'today';
    task.plannedDay = board.day;
    task.plannedWeek = board.week;
  }
  if (
    !undoing &&
    !task.archivedAt &&
    (creating ||
      oldStatus !== task.status ||
      'beforeId' in input ||
      action === 'restore' ||
      action === 'unarchive')
  ) {
    const peers = board.tasks.filter(
      (t) => !t.archivedAt && t.status === task.status && t.id !== task.id,
    );
    let index = peers.findIndex((t) => t.id === input.beforeId);
    if (input.beforeId && index < 0)
      throw new Error('That drop target no longer exists in this column.');
    if (index < 0) index = peers.length;
    let left = peers[index - 1]?.position;
    let right = peers[index]?.position;
    if (
      left !== undefined &&
      right !== undefined &&
      !((left + right) / 2 > left && (left + right) / 2 < right)
    ) {
      // Concurrent offline inserts can share a rank. Re-space the column only
      // when no representable midpoint remains, keeping the requested drop order.
      peers.forEach((peer, i) => {
        peer.position = i * 1024;
        peer.updatedAt = editedAt;
        record.pending.push({ changeId: crypto.randomUUID(), editedAt, task: { ...peer } });
      });
      left = peers[index - 1]?.position;
      right = peers[index]?.position;
    }
    task.position =
      left === undefined ? (right ?? 0) - 1 : right === undefined ? left + 1 : (left + right) / 2;
  }
  validate(task);
  if (task.reminderAt !== oldReminder || (task.reminderAt && !task.reminderToken))
    task.reminderToken = task.reminderAt ? crypto.randomUUID() : null;
  task.updatedAt = editedAt;
  const change = { changeId: crypto.randomUUID(), editedAt, task };
  const result: MutationResult = { task, ok: true, changeId: change.changeId };
  if (action === 'archive') result.undo = [{ id: task.id, changeId: change.changeId }];
  if (!creating && oldStatus !== 'done' && task.status === 'done') {
    // Let project() reapply rollovers and reminders to the original saved rank.
    const original =
      record.pending.findLast((c) => c.task.id === task.id)?.task ??
      record.board.rows.find((t) => t.id === task.id)!;
    const { status, position, plannedDay, plannedWeek } = original;
    result.undoCompletion = {
      expectedChangeId: change.changeId,
      status,
      position,
      plannedDay,
      plannedWeek,
    };
  }
  record.pending.push(change);
  record.lastEdit = time;
  return result;
}

// A batch becomes one IndexedDB commit; each task keeps its own encrypted sync operation.
export function queueArchiveBatch(
  record: PlainRecord,
  action: string,
  input: Record<string, unknown> = {},
  now = Date.now(),
): ArchiveResult {
  const copy = structuredClone(record),
    undo: ArchiveReceipt[] = [];
  let restored = 0,
    skipped = 0;
  if (action === 'completed') {
    for (const task of project(copy, now + (copy.offset || 0))!.tasks.filter(
      (t) => !t.archivedAt && t.status === 'done',
    )) {
      undo.push(...queueChange(copy, `/api/tasks/${task.id}/archive`, 'POST', {}, now).undo!);
    }
  } else if (action === 'undo') {
    if (
      !Array.isArray(input.undo) ||
      input.undo.some(
        (item) => !item || typeof item.id !== 'string' || typeof item.changeId !== 'string',
      )
    )
      throw new Error('Invalid archive undo.');
    for (const receipt of input.undo) {
      const board = project(copy, now + (copy.offset || 0))!,
        task = board.tasks.find((t) => t.id === receipt.id);
      if (!task?.archivedAt || board.changeIds[receipt.id] !== receipt.changeId) {
        skipped++;
        continue;
      }
      queueChange(copy, `/api/tasks/${task.id}/unarchive`, 'POST', {}, now);
      restored++;
    }
  } else throw new Error('Unsupported archive operation.');
  record.pending = copy.pending;
  record.lastEdit = copy.lastEdit;
  return { archived: undo.length, restored, skipped, undo };
}

// Queue the entire operation before persistence so catalog and assignments commit together.
export function queueTagManagement(
  record: PlainRecord & { board: PlainBoard },
  raw: Record<string, unknown>,
  now = Date.now(),
) {
  const board = project(record, now + record.offset);
  const names = availableTags(board);
  const name = normalizeTags([raw.name])[0];
  const action = raw.action;
  if (action !== 'add' && action !== 'rename' && action !== 'delete')
    throw new Error('Choose Add, Rename or Delete.');
  if (action !== 'add' && !names.includes(name)) throw new Error('That tag no longer exists.');
  const replacement = action === 'rename' ? normalizeTags([raw.replacement])[0] : name;
  const savedTags = normalizeTagCatalog(
    action === 'add'
      ? [...(board.savedTags ?? []), name]
      : [...names.filter((t) => t !== name), ...(action === 'rename' ? [replacement] : [])],
  );
  const updates =
    action === 'add'
      ? []
      : board.tasks
          .filter((t) => t.tags.includes(name))
          .map((task) => ({
            ...task,
            tags: normalizeTags(
              task.tags.flatMap((t) =>
                t === name ? (action === 'rename' ? [replacement] : []) : [t],
              ),
            ),
          }));
  for (const task of updates) {
    const time = Math.max(now + record.offset, record.lastEdit + 1);
    const editedAt = new Date(time).toISOString();
    record.pending.push({
      task: { ...task, updatedAt: editedAt },
      editedAt,
      changeId: crypto.randomUUID(),
    });
    record.lastEdit = time;
  }
  return { savedTags, affected: updates.length };
}
