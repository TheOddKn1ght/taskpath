import { useLayoutEffect, useRef, useState } from 'react';
import type { Route, Status, Task } from '../../types.js';
import { menuKeyDown, positionMenu } from '../action-menu';
import { Icon } from '../icons';
import { columns } from '../store';
import type { TaskActions } from './actions';

export function useBoardMenu(
  groups: Record<Status, Task[]>,
  focus: Route['focus'],
  actions: TaskActions,
) {
  const [context, setContext] = useState<{
      task: Task;
      x: number;
      y: number;
    } | null>(null),
    menu = useRef<HTMLDivElement>(null),
    origin = useRef<HTMLElement | null>(null);

  const contextPeers = context ? groups[context.task.status] : [];
  const contextIndex = contextPeers.findIndex((task) => task.id === context?.task.id);
  const currentTask = contextPeers[contextIndex];
  useLayoutEffect(() => {
    if (
      context &&
      (!currentTask ||
        context.task.updatedAt !== currentTask.updatedAt ||
        context.task.archivedAt !== currentTask.archivedAt ||
        (focus === 'today' && currentTask.status !== 'today'))
    )
      setContext(null);
  }, [context, currentTask, focus]);

  useLayoutEffect(() => {
    if (!context) return;
    const el = menu.current!;
    el.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    positionMenu(el, context.x, context.y);
    const dismiss = (e: Event) => {
      if (!el.contains(e.target as Node)) setContext(null);
    };
    window.addEventListener('pointerdown', dismiss);
    window.addEventListener('resize', dismiss);
    document.addEventListener('scroll', dismiss, true);
    return () => {
      window.removeEventListener('pointerdown', dismiss);
      window.removeEventListener('resize', dismiss);
      document.removeEventListener('scroll', dismiss, true);
      origin.current?.focus({ preventScroll: true });
    };
  }, [context]);

  function open(task: Task, element: HTMLElement, x: number, y: number) {
    origin.current = element;
    setContext({ task, x, y });
  }
  const close = () => setContext(null);
  const popup = context && (
    <div
      ref={menu}
      id="task-context-menu"
      className="context-menu"
      role="menu"
      aria-label={'Actions for ' + context.task.title}
      style={{ left: context.x, top: context.y }}
      onKeyDown={(e) => menuKeyDown(e, close)}
    >
      {[
        {
          icon: context.task.archivedAt ? 'info' : 'edit',
          label: context.task.archivedAt ? 'View details' : 'Edit task',
          fn: () => actions.edit(context.task),
        },
        ...(!context.task.archivedAt && context.task.status !== 'done' && !context.task.timeTracking
          ? [
              {
                icon: 'clock',
                label: 'Add to time tracking',
                fn: () => actions.addToTracking(context.task),
              },
            ]
          : []),
        ...(context.task.archivedAt
          ? [
              {
                icon: 'restore',
                label: 'Restore task',
                fn: () => actions.restore(context.task),
              },
            ]
          : [
              {
                icon: 'copy',
                label: 'Duplicate task',
                fn: () => actions.duplicate(context.task),
              },
              {
                icon: context.task.status === 'done' ? 'restore' : 'check-circle',
                label: context.task.status === 'done' ? 'Reopen in Today' : 'Mark as done',
                fn: () => actions.toggleCompletion(context.task),
              },
              ...Object.entries(columns)
                .filter(([s]) => s !== context.task.status && s !== 'done')
                .map(([s, label]) => ({
                  icon: s === 'today' ? 'sun' : s === 'week' ? 'calendar' : 'inbox',
                  label: 'Move to ' + label,
                  fn: () => actions.move(context.task, s as Status),
                })),
              {
                icon: 'up',
                label: 'Move up',
                disabled: contextIndex <= 0,
                fn: () => actions.reorder(context.task, -1),
              },
              {
                icon: 'down',
                label: 'Move down',
                disabled: contextIndex < 0 || contextIndex === contextPeers.length - 1,
                fn: () => actions.reorder(context.task, 1),
              },
              {
                icon: 'archive',
                label: 'Archive task',
                fn: () => actions.archive(context.task),
              },
            ]),
        {
          icon: 'trash',
          label: 'Delete task',
          fn: () => actions.remove(context.task),
        },
      ].map((item) => (
        <button
          key={item.label}
          disabled={'disabled' in item && item.disabled}
          className={item.icon === 'trash' ? 'danger' : undefined}
          role="menuitem"
          onClick={() => {
            item.fn();
            close();
          }}
        >
          <Icon name={item.icon} />
          {item.label}
        </button>
      ))}
    </div>
  );
  return { open, close, popup };
}
