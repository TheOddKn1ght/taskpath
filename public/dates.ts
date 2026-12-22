import type { Task } from './types.js';

export function reminderStateLabel(task: Task) {
  if (task.reminderDismissedAt) return ' (dismissed)';
  return task.status === 'done' || task.archivedAt ? ' (paused)' : '';
}

export function localReminderValue(iso: string | null | undefined) {
  if (!iso) return '';
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function reminderFromInput(value: string) {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))
    throw new Error('Choose a valid reminder date and time.');
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || localReminderValue(date.toISOString()) !== value) {
    throw new Error(
      'That local time does not exist. Choose another time (check the daylight-saving transition).',
    );
  }
  return date.toISOString();
}

export function relativeDay(dueDate: string, today: string) {
  const delta = Math.round(
    (Date.parse(`${dueDate}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000,
  );
  if (delta === 0) return 'Today';
  if (delta === 1) return 'Tomorrow';
  return new Date(`${dueDate}T12:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    ...(dueDate.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}),
  });
}

export function dueLabel(dueDate: string, today: string, active = true) {
  const day = relativeDay(dueDate, today);
  if (active && dueDate < today) return 'Overdue · ' + day;
  return 'Due ' + (day === 'Today' || day === 'Tomorrow' ? day.toLowerCase() : day);
}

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
