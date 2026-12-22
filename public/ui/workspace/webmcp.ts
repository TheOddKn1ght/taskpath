import { useEffect } from 'react';
import { offlineRequest } from '../../offline.js';
import { columns, mutate } from '../store';

export function useWorkspaceTools() {
  useEffect(() => {
    const context = document.modelContext;
    if (!context?.registerTool) return;
    const lifecycle = new AbortController();
    const names: string[] = [];
    const register = (tool: WebMCPTool) => {
      names.push(tool.name);
      try {
        Promise.resolve(context.registerTool(tool, { signal: lifecycle.signal })).catch(() => {});
      } catch {}
    };
    register({
      name: 'list_tasks',
      description: 'Read the tasks in this Taskpath workspace.',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      execute: async () => {
        const b = await offlineRequest('/api/board');
        return { tasks: b.tasks.filter((t) => !t.archivedAt) };
      },
    });
    register({
      name: 'create_task',
      description: 'Create a task and save it to the selected Taskpath column.',
      inputSchema: {
        type: 'object',
        properties: {
          title: { type: 'string', maxLength: 240 },
          status: { type: 'string', enum: Object.keys(columns) },
        },
        required: ['title', 'status'],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, untrustedContentHint: true },
      execute: async (input) => ({
        task: (await mutate('/api/tasks', 'POST', input)).task,
      }),
    });
    register({
      name: 'move_task',
      description: 'Move a saved Taskpath task into Later, This Week, Today, or Done.',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          status: { type: 'string', enum: Object.keys(columns) },
        },
        required: ['id', 'status'],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, untrustedContentHint: true },
      execute: async (input) => {
        if (
          !input ||
          typeof input.id !== 'string' ||
          typeof input.status !== 'string' ||
          !Object.hasOwn(columns, input.status)
        )
          throw new Error('Invalid task or column.');
        await mutate(`/api/tasks/${input.id}`, 'PATCH', {
          status: input.status,
        });
        return { id: input.id, status: input.status };
      },
    });
    return () => {
      lifecycle.abort();
      for (const name of names)
        try {
          context.unregisterTool?.(name);
        } catch {}
    };
  }, []);
}
