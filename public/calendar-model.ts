import type { Task } from './types.js';
import { calendarAt } from './offline-model.js';
import { shiftDate } from './picker-model.js';
// Calendar placement for the workspace timezone. Weeks start on Monday, like the board.
export interface CalendarEntry {
  task: Task;
  due: boolean;
  reminder: boolean;
  scheduled: boolean;
}
export function weekStart(day: string): string {
  return shiftDate(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));
}
export function weekDays(day: string): string[] {
  const start = weekStart(day);
  return Array.from({ length: 7 }, (_, i) => shiftDate(start, i));
}
export function threeDays(day: string) {
  return [shiftDate(day, -1), day, shiftDate(day, 1)];
}
export const progressLabels = { open: 'Open', active: 'In progress', done: 'Completed' } as const;
export function calendarProgress(task: Task) {
  if (task.status === 'done') return 'done';
  return task.timeTracking?.startedAt || task.timeTracking?.elapsedMs ? 'active' : 'open';
}
export function tasksByDay(tasks: Task[], timezone: string): Map<string, CalendarEntry[]> {
  const days = new Map<string, CalendarEntry[]>();
  const place = (day: string, task: Task, kind: 'due' | 'reminder' | 'scheduled') => {
    const list = days.get(day) || [];
    const entry = list.find((e) => e.task.id === task.id);
    if (entry) entry[kind] = true;
    else
      list.push({
        task,
        scheduled: kind === 'scheduled',
        due: kind === 'due',
        reminder: kind === 'reminder',
      });
    days.set(day, list);
  };
  for (const task of tasks) {
    if (task.deletedAt || task.archivedAt) continue;
    if (task.schedule) {
      const { start, duration } = task.schedule,
        day = start.slice(0, 10);
      place(day, task, 'scheduled');
      if (minutes(start.slice(11)) + duration > 1440) place(shiftDate(day, 1), task, 'scheduled');
    }
    if (task.dueDate) place(task.dueDate, task, 'due');
    const at = task.reminderAt ? Date.parse(task.reminderAt) : NaN;
    if (Number.isFinite(at)) place(calendarAt(at, timezone).day, task, 'reminder');
  }
  for (const list of days.values())
    list.sort(
      (a, b) =>
        Number(a.task.status === 'done') - Number(b.task.status === 'done') ||
        a.task.title.localeCompare(b.task.title),
    );
  return days;
}
export function isOverdue(entry: CalendarEntry, today: string): boolean {
  return (
    entry.due && entry.task.status !== 'done' && !!entry.task.dueDate && entry.task.dueDate < today
  );
}

export function minutes(clock: string) {
  return Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
}
export function clock(minute: number) {
  return (
    String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0')
  );
}
export function workspaceClock(time: number, timezone: string) {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: timezone,
  }).format(time);
}
export function scheduleSegment(day: string, { start, duration }: NonNullable<Task['schedule']>) {
  const from = minutes(start.slice(11)) - (start.startsWith(day) ? 0 : 1440);
  return { start: Math.max(0, from), end: Math.min(1440, from + duration) };
}
export function dayAgenda(day: string, entries: CalendarEntry[], timezone: string) {
  return entries
    .map((entry) => {
      const { task, scheduled, reminder } = entry;
      const start = scheduled && task.schedule ? scheduleSegment(day, task.schedule).start : 1440;
      const alert = reminder
        ? minutes(workspaceClock(Date.parse(task.reminderAt!), timezone))
        : 1440;
      return { entry, time: Math.min(start, alert), done: Number(task.status === 'done') };
    })
    .sort((a, b) => a.done - b.done || a.time - b.time)
    .map(({ entry }) => entry);
}
export interface Block {
  task: Task;
  start: number;
  end: number;
  reminder: boolean;
  lane: number;
  lanes: number;
}
export function dayBlocks(day: string, entries: CalendarEntry[], timezone: string) {
  const blocks: Block[] = [];
  for (const { task, scheduled, reminder } of entries) {
    if (scheduled && task.schedule) {
      blocks.push({
        task,
        ...scheduleSegment(day, task.schedule),
        reminder: false,
        lane: 0,
        lanes: 1,
      });
    }
    if (reminder) {
      const start = minutes(workspaceClock(Date.parse(task.reminderAt!), timezone));
      blocks.push({ task, start, end: start, reminder: true, lane: 0, lanes: 1 });
    }
  }
  // Size each connected overlap group independently. Reserve space for short labels.
  blocks.sort((a, b) => a.start - b.start || b.end - a.end);
  let group: Block[] = [],
    ends: number[] = [];
  const finish = () => {
    for (const block of group) block.lanes = ends.length;
  };
  for (const block of blocks) {
    if (ends.every((end) => end <= block.start)) {
      finish();
      group = [];
      ends = [];
    }
    const free = ends.findIndex((end) => end <= block.start);
    block.lane = free < 0 ? ends.length : free;
    ends[block.lane] = Math.max(block.start + 30, block.end);
    group.push(block);
  }
  finish();
  return blocks;
}
