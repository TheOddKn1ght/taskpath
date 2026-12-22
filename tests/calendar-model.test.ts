import { test, expect } from 'bun:test';
import { ClientStore } from './client-helpers';
import {
  calendarProgress,
  dayAgenda,
  threeDays,
  dayBlocks,
  isOverdue,
  tasksByDay,
  weekDays,
  weekStart,
} from '../public/calendar-model';
import type { Task } from '../public/types';
const task = (id: string, values: Partial<Task> = {}): Task => ({
  id,
  title: id,
  notes: '',
  tags: [],
  category: 'personal',
  status: 'later',
  position: 0,
  plannedDay: null,
  plannedWeek: null,
  completedAt: null,
  createdAt: '2026-09-20T00:00:00Z',
  updatedAt: '2026-09-20T00:00:00Z',
  deletedAt: null,
  archivedAt: null,
  dueDate: null,
  reminderAt: null,
  reminderDismissedAt: null,
  reminderNotifiedAt: null,
  ...values,
});
test('weeks start on Monday, across month and year boundaries', () => {
  expect(weekStart('2026-10-05')).toBe('2026-10-05');
  expect(weekStart('2026-10-11')).toBe('2026-10-05');
  expect(weekDays('2027-01-01')).toEqual([
    '2026-12-28',
    '2026-12-29',
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
    '2027-01-02',
    '2027-01-03',
  ]);
});
test('tasks land on due and reminder days; one entry when both fall on the same day', () => {
  const days = tasksByDay(
    [
      task('both', { dueDate: '2026-10-05', reminderAt: '2026-10-05T09:00:00Z' }),
      task('split', { dueDate: '2026-10-07', reminderAt: '2026-10-05T12:00:00Z' }),
      task('none'),
    ],
    'UTC',
  );
  expect(days.get('2026-10-05')!.map((e) => [e.task.id, e.due, e.reminder])).toEqual([
    ['both', true, true],
    ['split', false, true],
  ]);
  expect(days.get('2026-10-07')!.map((e) => [e.task.id, e.due, e.reminder])).toEqual([
    ['split', true, false],
  ]);
  expect([...days.keys()].sort()).toEqual(['2026-10-05', '2026-10-07']);
});
test('reminder days follow the workspace timezone', () => {
  const t = task('late', { reminderAt: '2026-10-05T23:30:00Z' });
  expect([...tasksByDay([t], 'UTC').keys()]).toEqual(['2026-10-05']);
  expect([...tasksByDay([t], 'Europe/Berlin').keys()]).toEqual(['2026-10-06']);
  expect([...tasksByDay([t], 'America/Los_Angeles').keys()]).toEqual(['2026-10-05']);
});
test('archived and deleted tasks are hidden; open tasks sort before done', () => {
  const days = tasksByDay(
    [
      task('b done', {
        dueDate: '2026-10-05',
        status: 'done',
        completedAt: '2026-10-05T10:00:00Z',
      }),
      task('c open', { dueDate: '2026-10-05' }),
      task('a open', { dueDate: '2026-10-05' }),
      task('archived', { dueDate: '2026-10-05', archivedAt: '2026-10-05T10:00:00Z' }),
      task('deleted', { dueDate: '2026-10-05', deletedAt: '2026-10-05T10:00:00Z' }),
    ],
    'UTC',
  );
  expect(days.get('2026-10-05')!.map((e) => e.task.id)).toEqual(['a open', 'c open', 'b done']);
});
test('only open tasks past their due date are overdue', () => {
  const [open, done, reminderOnly] = [
    task('open', { dueDate: '2026-10-01' }),
    task('done', { dueDate: '2026-10-01', status: 'done' }),
    task('reminder', { dueDate: '2026-10-09', reminderAt: '2026-10-01T09:00:00Z' }),
  ];
  const days = tasksByDay([open, done, reminderOnly], 'UTC');
  expect(days.get('2026-10-01')!.map((e) => [e.task.id, isOverdue(e, '2026-10-05')])).toEqual([
    ['open', true],
    ['reminder', false],
    ['done', false],
  ]);
  expect(isOverdue(days.get('2026-10-01')![0], '2026-10-01')).toBe(false);
});

test('overnight work splits at midnight and keeps independent markers', () => {
  const days = tasksByDay(
    [
      task('trip', {
        schedule: { start: '2026-10-04T23:45', duration: 60 },
        dueDate: '2026-10-05',
        reminderAt: '2026-10-04T22:15:00Z',
      }),
    ],
    'Europe/Berlin',
  );
  const blocks = (day: string) =>
    dayBlocks(day, days.get(day)!, 'Europe/Berlin').map((b) => [
      b.start,
      b.end,
      b.reminder,
      b.lanes,
    ]);
  expect(blocks('2026-10-04')).toEqual([[1425, 1440, false, 1]]);
  expect(blocks('2026-10-05')).toEqual([
    [0, 45, false, 2],
    [15, 15, true, 2],
  ]);
  expect(days.get('2026-10-05')![0].due).toBe(true);
});
test('month agenda follows local time and lists each task once, with completed work last', () => {
  const day = '2026-10-05';
  const timezone = 'Europe/Berlin';
  const entries = tasksByDay(
    [
      task('deadline', { dueDate: day }),
      task('meeting', { schedule: { start: day + 'T09:00', duration: 30 } }),
      task('trip', { schedule: { start: '2026-10-04T23:30', duration: 60 } }),
      task('prep', {
        dueDate: day,
        schedule: { start: day + 'T12:00', duration: 60 },
        reminderAt: day + 'T06:00:00Z',
      }),
      task('call', { reminderAt: day + 'T07:30:00Z' }),
      task('done', { reminderAt: day + 'T04:30:00Z', status: 'done' }),
    ],
    timezone,
  ).get(day)!;
  expect(dayAgenda(day, entries, timezone).map(({ task }) => task.id)).toEqual([
    'trip',
    'prep',
    'meeting',
    'call',
    'deadline',
    'done',
  ]);
  expect(entries[0].task.id).toBe('call');
});
test('overlaps reuse lanes and reset after a group ends', () => {
  const day = '2026-10-05';
  const tasks = ['09:00', '09:15', '09:45', '10:00'].map((time, i) =>
    task(time, { schedule: { start: day + 'T' + time, duration: i === 0 ? 60 : 30 } }),
  );
  const blocks = dayBlocks(day, tasksByDay(tasks, 'UTC').get(day)!, 'UTC');
  expect(blocks.map((b) => [b.lane, b.lanes])).toEqual([
    [0, 2],
    [1, 2],
    [1, 2],
    [0, 2],
  ]);
  expect(
    dayBlocks(
      day,
      tasksByDay(
        tasks.filter((_, i) => i !== 2),
        'UTC',
      ).get(day)!,
      'UTC',
    ).at(-1)?.lanes,
  ).toBe(1);
});
test('offline schedule changes preserve deadlines and reminder delivery', () => {
  const store = new ClientStore(':memory:');
  const original = store.create({
    title: 'plan',
    dueDate: '2027-01-01',
    reminderAt: '2027-01-01T10:15:00Z',
  });
  const schedule = { start: '2026-12-31T10:15', duration: 30 };
  store.update(original.id, { schedule });
  expect(store.board().tasks[0]).toMatchObject({
    schedule,
    dueDate: original.dueDate,
    reminderAt: original.reminderAt,
    reminderToken: original.reminderToken,
  });
  for (const invalid of [
    { ...schedule, start: '2026-02-30T12:00' },
    { ...schedule, start: '2026-12-31T24:00' },
    { ...schedule, duration: 0 },
    { ...schedule, duration: 1441 },
    { ...schedule, duration: 1.5 },
  ]) {
    expect(() => store.update(original.id, { schedule: invalid })).toThrow();
  }
  expect(store.update(original.id, { schedule: null }).schedule).toBeNull();
});

test('three days centers the selection across year boundaries', () => {
  expect(threeDays('2027-01-01')).toEqual(['2026-12-31', '2027-01-01', '2027-01-02']);
});
test('calendar colors reflect tracked work and completion independently of planning', () => {
  const work = task('planning', { status: 'today' });
  expect(calendarProgress(work)).toBe('open');
  work.timeTracking = { startedAt: null, elapsedMs: 0 };
  expect(calendarProgress(work)).toBe('open');
  work.timeTracking.startedAt = '2026-12-15T09:30:00Z';
  expect(calendarProgress(work)).toBe('active');
  work.timeTracking = { startedAt: null, elapsedMs: 1500 };
  expect(calendarProgress(work)).toBe('active');
  work.status = 'done';
  expect(calendarProgress(work)).toBe('done');
});
