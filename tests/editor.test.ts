import { expect, test } from 'bun:test';
import { editorPatch, TaskEditConflict } from '../public/offline-model';
import { ClientStore } from './client-helpers';

test('editor saves preserve unrelated changes and keep draft checks out of the task', () => {
  const store = new ClientStore();
  const task = store.create({ title: 'Plan', tags: ['red'] });
  expect(editorPatch(task, { ...task, tags: ['red'], schedule: null })).toBeNull();
  const schedule = { start: '2027-01-01T10:00', duration: 45 };
  store.update(task.id, { status: 'done', tags: ['blue'], schedule });
  const result = store.update(task.id, editorPatch(task, { ...task, notes: 'Bring pass' }));
  expect(result).toMatchObject({ status: 'done', notes: 'Bring pass', tags: ['blue'], schedule });
  expect(store.record.pending.at(-1)!.task).not.toHaveProperty('expected');
});

test('confirmation guards against a second competing edit and skips identical changes', () => {
  const store = new ClientStore();
  const task = store.create({ title: 'Plan' });
  const draft = { ...task, title: 'Schedule', notes: 'Draft' };
  const first = store.update(task.id, { notes: 'New' });
  expect(() => store.update(task.id, editorPatch(task, draft))).toThrow(TaskEditConflict);
  const next = store.update(task.id, { title: 'Schedule', notes: 'Newer' });
  expect(() => store.update(task.id, editorPatch(task, draft, first))).toThrow(TaskEditConflict);
  expect(store.record.pending).toHaveLength(3);
  const saved = store.update(task.id, editorPatch(task, draft, next));
  expect(saved.notes).toBe('Draft');
  expect(saved.title).toBe('Schedule');
  expect(store.update(task.id, editorPatch(task, { ...task, title: 'Schedule' })).notes).toBe(
    'Draft',
  );
});
