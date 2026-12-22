import { parseWorkspaceHash } from '../router.js';
import { startAutoLock } from '../auto-lock.js';
import { fileState } from '../file-persistence.js';
import { fileQueue, syncStatus, type SyncState } from './sync-status';
import type { Board, Route, Task, MutationResult, ArchiveResult } from '../types.js';
import {
  lock,
  offlineRequest,
  isUnlocked,
  selectedAccount,
  localState,
  syncAfterCurrent,
} from '../offline.js';
import { createRealtime } from '../realtime.js';
import { emptyRoute, readRoute, routeHash } from './routes';
export const columns = {
  later: 'Later',
  week: 'This Week',
  today: 'Today',
  done: 'Done',
};
export const boardOrder = ['today', 'week', 'later', 'done'] as const;
interface Snapshot extends SyncState, ReturnType<typeof syncStatus> {
  phase: 'loading' | 'locked' | 'unlocked';
  board: Board | null;
  route: Route;
  epoch: number;
  busy: boolean;
}
let snapshot: Snapshot = {
  phase: 'loading',
  board: null,
  route: { ...emptyRoute },
  epoch: 0,
  busy: false,
  error: '',
  connection: 'Connecting…',
  connectionStatus: 'pending',
  taskPending: 0,
  transfers: null,
  fileAttention: false,
  authRequired: false,
  syncComplete: false,
};
const listeners = new Set<() => void>();
export const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
export const getSnapshot = () => snapshot;
export function publish(patch: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...patch };
  if (snapshot.phase === 'unlocked')
    Object.assign(snapshot, syncStatus(snapshot, navigator.onLine));
  for (const fn of listeners) fn();
}
export function navigate(patch: Partial<Route>, replace = false) {
  const route = { ...snapshot.route, ...patch };
  if (route.view !== 'board') delete route.focus;
  const hash = routeHash(route);
  if (location.hash !== hash)
    history[replace ? 'replaceState' : 'pushState'](
      null,
      '',
      location.pathname + location.search + hash,
    );
  publish({ route });
}
let refreshing: Promise<void> | null = null;
let refreshAgain = false;
export function refresh(): Promise<void> {
  if (!isUnlocked()) return Promise.resolve();
  if (refreshing) {
    refreshAgain = true;
    return refreshing;
  }
  const run = async () => {
    do {
      refreshAgain = false;
      const epoch = snapshot.epoch,
        account = selectedAccount();
      try {
        const local = await localState();
        // A failed initial sync itself emits a storage notification. Keep this read local.
        const board = local.board ? await offlineRequest('/api/board') : null;
        if (!isUnlocked() || epoch !== snapshot.epoch || account !== selectedAccount()) continue;
        publish({
          board,
          error:
            local.error ||
            (!board && !local.authRequired && (local.online === false || !navigator.onLine)
              ? 'Connect to download your tasks for the first time.'
              : ''),
          authRequired: !!local.authRequired,
          syncComplete: !!local.syncComplete,
          online: local.online,
          taskPending: local.pending.length,
        });
      } catch (e) {
        if (epoch === snapshot.epoch && isUnlocked()) publish({ error: message(e) });
      }
    } while (refreshAgain && isUnlocked());
  };
  refreshing = run().finally(() => {
    refreshing = null;
    if (refreshAgain && isUnlocked()) return refresh();
  });
  return refreshing;
}
export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
export function mutate(
  path: '/api/tags',
  method: string,
  body: unknown,
): Promise<{ affected: number }>;
export function mutate(
  path: '/api/import/markdown',
  method: string,
  body?: unknown,
): Promise<{ imported: number; skipped: number }>;
export function mutate(
  path: '/api/tasks/archive-undo' | '/api/tasks/archive-completed',
  method: string,
  body?: unknown,
): Promise<ArchiveResult>;
export function mutate(path: string, method: string, body?: unknown): Promise<MutationResult>;
export async function mutate(path: string, method: string, body?: unknown): Promise<unknown> {
  if (snapshot.busy) throw new Error('A change is being saved. Try again in a moment.');
  const { epoch, board } = snapshot;
  const planned = (task: Task) =>
    !task.archivedAt &&
    !task.deletedAt &&
    task.status !== 'done' &&
    (task.status === 'today' || task.schedule?.start.slice(0, 10) === board?.day);
  const completing =
    method === 'PATCH' && (body as Partial<Task> | undefined)?.status === 'done'
      ? board?.tasks.find((task) => path === `/api/tasks/${task.id}` && planned(task))
      : undefined;
  publish({ busy: true });
  try {
    const result = await offlineRequest(path, method, body);
    await refresh();
    if (epoch !== snapshot.epoch || !isUnlocked())
      throw new Error('Workspace locked. Encrypted changes remain saved.');
    const next = snapshot.board;
    if (
      completing &&
      next &&
      next.day === board?.day &&
      next.tasks.some((task) => task.id === completing.id && task.status === 'done') &&
      !next.tasks.some(planned)
    ) {
      window.dispatchEvent(new Event('taskpath:day-complete'));
    }
    return result;
  } finally {
    if (epoch === snapshot.epoch) publish({ busy: false });
  }
}
export async function move(task: Task, status: Task['status'], beforeId?: string | null) {
  return mutate(`/api/tasks/${task.id}`, 'PATCH', {
    status,
    ...(beforeId !== undefined ? { beforeId } : {}),
  });
}
export function startRuntime(immediate: (fn: () => void) => void) {
  const stopAutoLock = startAutoLock(isUnlocked, lock);
  const abort = new AbortController(),
    options = { signal: abort.signal };
  const realtime = createRealtime({
    sync: syncAfterCurrent,
    needsRetry: async () => {
      const { failed, pending } = fileQueue(await fileState());
      return failed || pending > 0;
    },
    localState,
    url: location.href,
  });
  let fileRead = 0;
  const refreshFiles = async () => {
    if (!isUnlocked()) return;
    const epoch = snapshot.epoch,
      account = selectedAccount(),
      read = ++fileRead;
    const transfers = await fileState(account)
      .then(fileQueue)
      .catch(() => ({
        pending: 0,
        failed: true,
      }));
    if (
      abort.signal.aborted ||
      read !== fileRead ||
      !isUnlocked() ||
      epoch !== snapshot.epoch ||
      account !== selectedAccount()
    )
      return;
    if (
      transfers.pending !== snapshot.transfers?.pending ||
      transfers.failed !== snapshot.transfers?.failed
    )
      publish({ transfers });
  };
  const locked = () => {
    realtime.pause();
    immediate(() =>
      publish({
        phase: 'locked',
        board: null,
        route: { ...emptyRoute },
        epoch: snapshot.epoch + 1,
        busy: false,
        error: '',
        connection: '',
        connectionStatus: 'pending',
        taskPending: 0,
        online: undefined,
        transfers: null,
        fileAttention: false,
        authRequired: false,
        syncComplete: false,
      }),
    );
  };
  const opened = () => {
    publish({ phase: 'unlocked', route: readRoute(location.hash) });
    void refreshFiles();
    void refresh();
    void realtime.resume();
  };
  const foreground = () => {
    if (isUnlocked()) {
      void refreshFiles();
      void refresh();
      void realtime.resume();
    }
  };
  window.addEventListener('taskpath-locked', locked, options);
  window.addEventListener('taskpath-unlocked', opened, options);
  window.addEventListener('taskpath-files', refreshFiles, options);
  window.addEventListener(
    'taskpath-storage',
    () => {
      if (!isUnlocked()) return;
      void refresh();
      void realtime.reconcile();
    },
    options,
  );
  window.addEventListener('focus', foreground, options);
  window.addEventListener(
    'offline',
    () => {
      realtime.pause();
      if (isUnlocked()) publish({ online: false });
    },
    options,
  );
  window.addEventListener(
    'online',
    () => {
      if (isUnlocked()) void syncAfterCurrent().catch(() => {});
    },
    options,
  );
  window.addEventListener('pagehide', () => realtime.pause(), options);
  document.addEventListener(
    'visibilitychange',
    () => {
      if (!document.hidden) foreground();
    },
    options,
  );
  window.addEventListener(
    'hashchange',
    () => {
      if (!location.hash || parseWorkspaceHash(location.hash))
        publish({ route: readRoute(location.hash) });
    },
    options,
  );
  const timer = setInterval(() => {
    if (isUnlocked() && !document.hidden) {
      void refresh(); // Keep the workspace calendar and local reminders current.
      void realtime.poll().catch(() => {});
    }
  }, 15000);
  return () => {
    abort.abort();
    stopAutoLock();
    clearInterval(timer);
    realtime.pause();
  };
}
