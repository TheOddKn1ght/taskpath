import type { Status, Task } from '../../types.js';
import { message, mutate } from '../store';

export interface BoardActions {
  move: (task: Task, status: Status, beforeId?: string | null) => Promise<void>;
  edit: (task: Task) => void;
  duplicate: (task: Task) => void;
  create: (status: Status) => void;
  remove: (t: Task) => Promise<void>;
  archive: (t: Task) => Promise<void>;
  restore: (t: Task) => Promise<void>;
  notify: (s: string) => void;
}

export type TaskActions = ReturnType<typeof createTaskActions>;

export function createTaskActions(actions: BoardActions, groups: Record<Status, Task[]>) {
  const { move } = actions;
  const run = (fn: () => Promise<unknown>) => void fn().catch((e) => actions.notify(message(e)));
  async function addToTracking(task: Task) {
    await mutate(`/api/tasks/${task.id}/timer`, 'POST', { action: 'add' });
    actions.notify('Task added to time tracking.');
  }

  function reorder(t: Task, direction: -1 | 1) {
    const peers = groups[t.status];
    const index = peers.findIndex((p) => p.id === t.id);
    if (index < 0 || index + direction < 0 || index + direction >= peers.length) return;
    run(() =>
      move(t, t.status, direction < 0 ? peers[index - 1].id : peers[index + 2]?.id || null),
    );
  }

  function toggleCompletion(task: Task, onMoved?: () => void) {
    run(async () => {
      await move(task, task.status === 'done' ? 'today' : 'done');
      onMoved?.();
    });
  }

  return {
    edit: actions.edit,
    duplicate: actions.duplicate,
    move: (task: Task, status: Status, beforeId?: string | null) =>
      run(() => move(task, status, beforeId)),
    toggleCompletion,
    reorder,
    addToTracking: (task: Task) => run(() => addToTracking(task)),
    archive: (task: Task) => run(() => actions.archive(task)),
    remove: (task: Task) => run(() => actions.remove(task)),
    restore: (task: Task) => run(() => actions.restore(task)),
  };
}
