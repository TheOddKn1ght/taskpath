import { useState } from 'react';
import { weekStart } from '../../calendar-model.js';
import type { ArchiveReceipt, Board, Status, Task, TaskDraft } from '../../types.js';
import { columns, getSnapshot, move, mutate } from '../store';
import type { Notify } from './toast';

interface EditorState {
  task: Task | null;
  draft?: TaskDraft;
  due?: string;
  scheduledStart?: string;
  status: Status;
}

export function useTaskActions(board: Board | null, notify: Notify) {
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [details, setDetails] = useState<string | null>(null);
  const archived = board?.tasks.find((task) => task.id === details && task.archivedAt);

  const edit = (task: Task) => {
    if (task.archivedAt) setDetails(task.id);
    else setEditor({ task, status: task.status });
  };

  function create(status: Status) {
    setEditor({ task: null, status });
  }

  function createScheduled(due: string, scheduledStart?: string) {
    if (!board) return;
    setEditor({
      task: null,
      due: scheduledStart ? undefined : due,
      scheduledStart,
      status: due === board.day ? 'today' : weekStart(due) === board.week ? 'week' : 'later',
    });
  }

  function duplicate(task: Task) {
    setEditor({
      task: null,
      status: task.status === 'done' ? 'later' : task.status,
      draft: {
        title: task.title,
        notes: task.notes,
        category: task.category,
        tags: [...task.tags],
      },
    });
  }

  async function moveTask(task: Task, status: Status, beforeId?: string | null) {
    const { undoCompletion, changeId } = await move(task, status, beforeId);
    if (undoCompletion) {
      notify(`Completed · ${task.title}`, {
        changes: [{ id: task.id, changeId }],
        perform: async () => {
          await mutate(`/api/tasks/${task.id}`, 'PATCH', undoCompletion);
          const restored = getSnapshot().board?.tasks.find((t) => t.id === task.id);
          return restored ? `Back in ${columns[restored.status]}.` : 'Completion undone.';
        },
      });
    } else if (task.status === 'done' && status !== 'done') {
      notify(`Reopened in ${columns[status]}.`);
    }
  }

  async function remove(task: Task) {
    const { changeId } = await mutate(`/api/tasks/${task.id}`, 'DELETE');
    notify(`Deleted · ${task.title}`, {
      changes: [{ id: task.id, changeId }],
      perform: async () => {
        await mutate(`/api/tasks/${task.id}/restore`, 'POST', { expectedChangeId: changeId });
        return 'Task restored.';
      },
    });
  }

  function archiveNotice(undo: ArchiveReceipt[]) {
    if (!undo.length) {
      notify('No completed tasks to archive.');
      return;
    }
    const title =
      undo.length === 1 ? board?.tasks.find((t) => t.id === undo[0].id)?.title : undefined;
    notify(title ? `Archived · ${title}` : `${undo.length} completed tasks archived.`, {
      changes: undo,
      perform: async () => {
        const result = await mutate('/api/tasks/archive-undo', 'POST', {
          undo,
        });
        return `${result.restored} task${result.restored === 1 ? '' : 's'} restored.${result.skipped ? ` Skipped ${result.skipped} because they changed since archiving.` : ''}`;
      },
    });
  }

  async function archive(task: Task) {
    archiveNotice((await mutate(`/api/tasks/${task.id}/archive`, 'POST')).undo || []);
  }

  async function restore(task: Task) {
    const restored = await mutate(`/api/tasks/${task.id}/unarchive`, 'POST');
    notify(`Restored to ${columns[restored.task.status]}.`);
  }

  async function archiveCompleted() {
    archiveNotice((await mutate('/api/tasks/archive-completed', 'POST')).undo || []);
  }

  return {
    actions: { move: moveTask, edit, duplicate, create, remove, archive, restore, notify },
    editor,
    archived,
    closeEditor: () => setEditor(null),
    closeDetails: () => setDetails(null),
    createScheduled,
    archiveCompleted,
  };
}
