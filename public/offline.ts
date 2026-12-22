import { offlineRoutes } from './router.js';
import { rememberedLockExpired } from './auto-lock-settings.js';
import { retainVersions } from './task-history.js';
import { accountApi } from './api.js';
import type {
  Task,
  Profile,
  Envelope,
  Change,
  VaultConfig,
  EncryptedRecord,
  PlainRecord,
  PlainBoard,
  Board,
  ReminderMetadata,
  SyncResult,
  SyncBoard,
  ImportPreview,
  TaskInput,
} from './types.js';
import { RequestError, errorMessage, errorStatus } from './errors.js';
import { importTaskKey, normalizeTagCatalog } from './tags.js';
import {
  project,
  queueChange,
  queueArchiveBatch,
  queueTagManagement,
  validate,
} from './offline-model.js';
import { exportMarkdown } from './export-markdown.js';
import { parseMarkdown } from './markdown.js';
import {
  decryptEnvelope,
  encryptChange,
  validateConfig,
  validateEnvelope,
  PROFILE_ID,
  normalizeNickname,
} from './crypto.js';
import {
  localState,
  commit,
  rememberedKey,
  saveUnlock,
  forgetKeys,
  selectedAccount,
  selectAccount,
  loadAccount,
} from './persistence.js';
import { syncFiles } from './file-sync.js';
export { localState, selectedAccount } from './persistence.js';
let vaultKey: CryptoKey | null = null,
  epoch = -1,
  generation = 0;
const page = typeof window !== 'undefined';
const channel =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('taskpath-accounts-v1') : null;
const emit = (name: string) => {
  if (page) window.dispatchEvent(new Event(name));
};
function changed() {
  channel?.postMessage('changed');
  emit('taskpath-storage');
}
export const isUnlocked = () => Boolean(vaultKey);
export function clearMemory() {
  vaultKey = null;
  generation++;
  emit('taskpath-locked');
}
if (page && channel)
  channel.onmessage = async (event) => {
    if (event.data === 'account') {
      clearMemory();
      await loadAccount();
      emit('taskpath-locked');
      return;
    }
    if (event.data === 'lock') clearMemory();
    const record = await localState();
    if (vaultKey && epoch !== record.lockEpoch) clearMemory();
    emit('taskpath-storage');
  };
export async function lock() {
  clearMemory();
  try {
    await forgetKeys();
  } catch (error) {
    if (page)
      window.dispatchEvent(
        new CustomEvent('taskpath-lock-error', {
          detail:
            'The page is locked, but this browser could not remove its remembered key. Do not rely on reload locking until browser storage is available.',
        }),
      );
    throw error;
  } finally {
    channel?.postMessage('lock');
  }
}
if (page) {
  window.addEventListener('pagehide', clearMemory);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) clearMemory();
  });
}
export async function activate(
  config: VaultConfig,
  key: CryptoKey,
  remember: boolean,
  expectedEpoch: number,
) {
  const started = generation;
  validateConfig(config);
  await saveUnlock(config, key, remember, expectedEpoch);
  // A lock in another tab between the commit and here must win.
  const record = await localState();
  if (started !== generation || record.lockEpoch !== expectedEpoch || record.inactive)
    throw new Error('Workspace was locked. Try again.');
  vaultKey = key;
  epoch = expectedEpoch;
  generation++;
  emit('taskpath-unlocked');
}
export async function restoreRemembered() {
  if (rememberedLockExpired()) {
    await forgetKeys();
    return false;
  }
  const before = generation,
    record = await localState(),
    remembered = await rememberedKey();
  const current = await localState();
  if (
    current.inactive ||
    current.userId !== remembered?.userId ||
    current.lockEpoch !== record.lockEpoch ||
    before !== generation ||
    !remembered ||
    remembered.lockEpoch !== record.lockEpoch ||
    remembered.vaultId !== record.config?.vaultId ||
    remembered.key.extractable
  )
    return false;
  vaultKey = remembered.key;
  epoch = record.lockEpoch;
  generation++;
  return true;
}
function assertUnlocked(
  record: EncryptedRecord,
  token = generation,
): asserts record is EncryptedRecord & { config: VaultConfig } {
  if (record.inactive || !vaultKey || token !== generation || epoch !== record.lockEpoch) {
    if (vaultKey && token === generation && (record.inactive || epoch !== record.lockEpoch))
      clearMemory();
    throw new RequestError('Unlock your workspace to continue.', 423);
  }
}
// File operations receive a scoped key only in an unlocked page. Never persist it.
export async function withFileKey<T>(
  work: (key: CryptoKey, userId: string, vaultId: string, lockEpoch: number) => Promise<T>,
): Promise<T> {
  const started = generation,
    record = await localState();
  if (!page) throw new Error('Unlock the workspace in a page.');
  assertUnlocked(record, started);
  const result = await work(vaultKey!, record.userId!, record.config.vaultId, record.lockEpoch);
  assertUnlocked(await localState(), started);
  return result;
}
export async function switchAccount(userId: string | null) {
  clearMemory();
  if (page && selectedAccount() && selectedAccount() !== userId) {
    const previous = selectedAccount(),
      started = generation;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        (async () => {
          const registration = await navigator.serviceWorker?.getRegistration();
          const subscription = await registration?.pushManager?.getSubscription();
          if (selectedAccount() === previous && generation === started)
            await subscription?.unsubscribe();
        })(),
        new Promise((resolve) => {
          timer = setTimeout(resolve, 1500);
        }),
      ]);
    } catch {
      /* Permission/device state may be unavailable offline; pushes contain no account or task text. */
    } finally {
      clearTimeout(timer);
    }
  }
  await selectAccount(userId);
  channel?.postMessage('account');
  emit('taskpath-locked');
}
const newer = (a: Envelope, b?: Envelope | null) =>
  !b || a.editedAt > b.editedAt || (a.editedAt === b.editedAt && a.changeId > b.changeId);
export function reminderMetadata(task: Task, changeId: string): ReminderMetadata {
  const active =
    !task.deletedAt &&
    !task.archivedAt &&
    task.status !== 'done' &&
    task.reminderAt &&
    !task.reminderDismissedAt &&
    task.reminderToken;
  return {
    taskId: task.id,
    changeId,
    token: active ? task.reminderToken! : null,
    dueAt: active ? task.reminderAt : null,
  };
}
// Only opted-in accounts retain this small scheduling sidecar. Workers can send
// it alongside ciphertext, without opening the key store or decrypting tasks.
async function preparePushMetadata(userId: string) {
  if (!page || !vaultKey || userId !== selectedAccount()) return;
  const token = generation,
    key = vaultKey,
    record = await localState(undefined, userId);
  if (!record.pushEnabled || record.inactive || token !== generation) return;
  const latest = new Map<string, Envelope>();
  for (const e of [...(record.board?.rows || []), ...record.pending])
    if (e.taskId !== PROFILE_ID && newer(e, latest.get(e.taskId))) latest.set(e.taskId, e);
  const outbox = { ...record.reminderOutbox };
  let updated = false;
  for (const e of latest.values()) {
    if (
      record.reminderPublished?.[e.taskId] === e.changeId ||
      outbox[e.taskId]?.changeId === e.changeId
    )
      continue;
    const task = await decryptEnvelope(key, record.config!.vaultId, e);
    validate(task);
    outbox[e.taskId] = reminderMetadata(task, e.changeId);
    updated = true;
  }
  if (updated && token === generation && vaultKey)
    await commit(record.revision, { ...record, reminderOutbox: outbox });
}
export function acceptEncrypted(
  record: EncryptedRecord,
  input: unknown,
  now = Date.now(),
  expectedCursor?: string | null,
) {
  if (!input || typeof input !== 'object') throw new Error('Invalid sync response.');
  const response = input as SyncResult;
  if (
    response.format !== 1 ||
    !Array.isArray(response.rows) ||
    response.workspaceKey !== record.config?.vaultId
  ) {
    throw new RequestError(
      'This server has a different or unsupported workspace. Local encrypted changes were kept.',
      409,
    );
  }
  if (expectedCursor !== undefined) {
    if (
      response.protocol !== 2 ||
      typeof response.cursor !== 'string' ||
      !response.cursor ||
      typeof response.hasMore !== 'boolean'
    )
      throw new Error('Invalid incremental sync response.');
    if ((record.syncCursor ?? null) !== expectedCursor) return;
  }
  new Intl.DateTimeFormat('en', { timeZone: response.timezone });
  if (!Number.isFinite(Date.parse(response.serverTime))) throw new Error('Invalid server time.');
  for (const e of response.rows) validateEnvelope(e, record.config!.vaultId);
  const rows = new Map((record.board?.rows || []).map((e) => [e.taskId, e]));
  const displaced: Envelope[] = [];
  for (const e of response.rows) {
    const previous = rows.get(e.taskId);
    if (newer(e, previous)) {
      if (previous && previous.changeId !== e.changeId) displaced.push(previous);
      rows.set(e.taskId, e);
    } else if (previous && previous.changeId !== e.changeId) displaced.push(e);
  }
  const ack = new Set(response.acknowledged || []);
  for (const pending of record.pending) {
    const winner = rows.get(pending.taskId);
    if (ack.has(pending.changeId) && winner && winner.changeId !== pending.changeId)
      displaced.push(pending);
  }
  record.history = retainVersions(record.history, displaced);
  record.pending = record.pending.filter((e) => !ack.has(e.changeId));
  record.pushEnabled = response.pushEnabled === true;
  if (!record.pushEnabled) {
    record.reminderOutbox = {};
    record.reminderPublished = {};
  } else
    for (const r of response.reminderAcknowledged || []) {
      (record.reminderPublished ||= {})[r.taskId] = r.changeId;
      if (record.reminderOutbox?.[r.taskId]?.changeId === r.changeId)
        delete record.reminderOutbox[r.taskId];
    }
  record.board = {
    format: 1,
    workspaceKey: response.workspaceKey,
    timezone: response.timezone,
    serverTime: response.serverTime,
    rows: [...rows.values()],
  };
  if (expectedCursor !== undefined) {
    record.syncCursor = response.cursor;
    record.syncComplete = !response.hasMore;
  }
  record.offset = Date.parse(response.serverTime) - now;
  record.lastEdit = Math.max(
    record.lastEdit || 0,
    ...response.rows.map((e) => Date.parse(e.editedAt)),
  );
  record.online = true;
  record.authRequired = false;
  record.error = null;
  record.conflicts = response.conflicts || 0;
}
let syncingTasks: Promise<void> | null = null;
export async function syncAfterCurrent({ waitForFiles = true } = {}) {
  if (syncingTasks)
    try {
      await syncingTasks;
    } catch {}
  await syncTasks();
  const transfers = syncFiles({ afterCurrent: true });
  if (waitForFiles) await transfers;
}
export async function sync() {
  await syncTasks();
  await syncFiles();
}
function syncTasks() {
  if (syncingTasks) return syncingTasks;
  let continueSync = false;
  const run = async () => {
    if (!page) await loadAccount();
    const userId = selectedAccount();
    if (!userId || !(await localState(undefined, userId)).config) return;
    try {
      for (let batch = 0; batch < 20; batch++) {
        await preparePushMetadata(userId);
        const record = await localState(undefined, userId),
          changes = [];
        let bytes = 0;
        if (record.inactive) return;
        for (const change of record.pending.slice(0, 50)) {
          const size = new TextEncoder().encode(JSON.stringify(change)).length;
          if (changes.length && bytes + size > 1024 * 1024) break;
          changes.push(change);
          bytes += size;
        }
        const available = new Set(
          [...changes, ...(record.board?.rows || [])].map((e) => e.changeId),
        );
        const reminders = record.pushEnabled
          ? Object.values(record.reminderOutbox || {})
              .filter((r) => available.has(r.changeId))
              .slice(0, 50)
          : [];
        const posting = changes.length > 0 || reminders.length > 0;
        const cursor = record.syncCursor ?? null;
        try {
          const response = await accountApi(userId).sync({
            workspaceKey: record.config!.vaultId,
            changes,
            reminders,
            cursor,
          });
          await localState(
            (current) =>
              acceptEncrypted(current, response, Date.now(), posting ? undefined : cursor),
            userId,
          );
        } catch (error) {
          if (!posting && errorStatus(error) === 410) {
            await localState((current) => {
              if ((current.syncCursor ?? null) === cursor) {
                current.syncCursor = null;
                current.syncComplete = false;
              }
            }, userId);
            continue;
          }
          throw error;
        }
        await preparePushMetadata(userId);
        changed();
        const next = await localState(undefined, userId);
        if (
          !posting &&
          next.syncComplete &&
          !next.pending.length &&
          !Object.keys(next.reminderOutbox || {}).length
        )
          return;
      }
      continueSync = true;
    } catch (error) {
      await localState((record) => {
        record.online = Boolean(errorStatus(error));
        record.authRequired = errorStatus(error) === 401;
        record.error =
          errorStatus(error) && errorStatus(error) !== 401 ? errorMessage(error) : null;
      }, userId).catch(() => {});
      changed();
      throw error;
    }
  };
  syncingTasks = (
    globalThis.navigator?.locks ? navigator.locks.request('taskpath-accounts-sync', run) : run()
  ).finally(() => {
    syncingTasks = null;
    if (continueSync && page && isUnlocked())
      setTimeout(() => {
        void sync().catch(() => {});
      }, 0);
  });
  return syncingTasks;
}
async function plaintext(record: EncryptedRecord, token: number) {
  assertUnlocked(record, token);
  const key = vaultKey!,
    vaultId = record.config!.vaultId;
  const rows = await Promise.all(
    (record.board?.rows || []).map((e) => decryptEnvelope(key, vaultId, e)),
  );
  const pending = await Promise.all(
    record.pending.map(async (e) => ({
      task: await decryptEnvelope(key, vaultId, e),
      changeId: e.changeId,
      editedAt: e.editedAt,
    })),
  );
  const all = [...rows, ...pending.map((c) => c.task)];
  for (const task of all) {
    if (task.id === PROFILE_ID) {
      normalizeNickname(task.nickname);
      normalizeTagCatalog(task.savedTags ?? []);
    } else validate(task);
  }
  const isTask = (task: (typeof rows)[number]): task is (typeof rows)[number] & Task =>
    task.id !== PROFILE_ID;
  const profiles = [
    ...record.board!.rows.map((e, i) => ({ envelope: e, task: rows[i] })),
    ...record.pending.map((e, i) => ({ envelope: e, task: pending[i].task })),
  ].filter((p) => p.task.id === PROFILE_ID);
  const profile = profiles.reduce<(typeof profiles)[number] | null>(
    (best, next) => (newer(next.envelope, best?.envelope) ? next : best),
    null,
  )?.task;
  assertUnlocked(await localState(), token);
  return {
    ...record,
    nickname: typeof profile?.nickname === 'string' ? profile.nickname : '',
    board: {
      ...record.board!,
      nickname: typeof profile?.nickname === 'string' ? profile.nickname : '',
      savedTags: normalizeTagCatalog(profile?.savedTags ?? []),
      changeIds: Object.fromEntries(record.board!.rows.map((e) => [e.taskId, e.changeId])),
      rows: rows.filter(isTask),
    },
    pending: pending.filter((c): c is Change<(typeof rows)[number] & Task> => isTask(c.task)),
    locked: false,
  };
}
export async function readBoard(): Promise<Board & { userId?: string | null }> {
  const token = generation;
  let record = await localState();
  assertUnlocked(record, token);
  if (!record.board) {
    await syncAfterCurrent();
    record = await localState();
  }
  if (!record.board) throw new Error('Connect once to download this workspace.');
  const decoded = await plaintext(record, token);
  return { ...project(decoded), nickname: decoded.nickname, userId: record.userId };
}
let writing = Promise.resolve();
async function write<T>(
  operation: (
    record: PlainRecord & { board: PlainBoard; syncComplete?: boolean },
    profiles: Change<Profile>[],
  ) => T,
) {
  const token = generation;
  const run = async () => {
    for (let attempt = 0; attempt < 30; attempt++) {
      const current = await localState();
      assertUnlocked(current, token);
      if (!current.board) throw new Error('Connect once to download your workspace.');
      const decoded = await plaintext(current, token),
        count = decoded.pending.length;
      const profiles: Change<Profile>[] = [];
      const result = operation(decoded, profiles);
      const history = [...(current.history || [])];
      const pending = [...current.pending],
        reminderOutbox = { ...current.reminderOutbox };
      for (const change of [...decoded.pending.slice(count), ...profiles]) {
        const previous = [...pending, ...(current.board?.rows || [])]
          .filter((e) => e.taskId === change.task.id)
          .reduce<Envelope | undefined>(
            (best, next) => (newer(next, best) ? next : best),
            undefined,
          );
        if (previous) history.push(previous);
        pending.push(
          await encryptChange<Task | Profile>(vaultKey!, current.config.vaultId, change),
        );
        if (current.pushEnabled && !('nickname' in change.task))
          reminderOutbox[change.task.id] = reminderMetadata(change.task, change.changeId);
      }
      assertUnlocked(await localState(), token);
      if (
        await commit(current.revision, {
          ...current,
          history: retainVersions(history),
          pending,
          reminderOutbox,
          lastEdit: decoded.lastEdit,
        })
      ) {
        changed();
        return result;
      }
    }
    throw new Error('Another tab is updating. Please try again.');
  };
  const next = writing
    .catch(() => {})
    .then(() =>
      globalThis.navigator?.locks ? navigator.locks.request('taskpath-accounts-edit', run) : run(),
    );
  writing = next.then(
    () => {},
    () => {},
  );
  const result = await next;
  if (page) {
    try {
      const registration = await navigator.serviceWorker?.getRegistration();
      await registration?.sync?.register('taskpath-accounts-sync');
    } catch {}
    void sync().catch(() => {});
  }
  return result;
}
export function previewImport(
  tasks: unknown,
  record: PlainRecord,
  now = Date.now(),
): ImportPreview {
  if (!Array.isArray(tasks) || tasks.length > 500)
    throw new Error('Import up to 500 tasks at a time.');
  const copy = structuredClone(record),
    seen = new Set(project(copy, now)!.tasks.map(importTaskKey));
  const result = [];
  let skipped = 0;
  for (const input of tasks) {
    const task = queueChange(copy, '/api/tasks', 'POST', input, now).task;
    const key = importTaskKey(task);
    if (seen.has(key)) skipped++;
    else {
      seen.add(key);
      result.push(task);
    }
  }
  return { tasks: result, skipped };
}
export function offlineRequest(
  path: '/api/tags',
  method: string,
  body: unknown,
): Promise<{ affected: number }>;
export function offlineRequest(path: '/api/board', method?: string): Promise<Board>;
export function offlineRequest(
  path: '/api/export?format=markdown',
  method?: string,
): Promise<string>;
export function offlineRequest(
  path: '/api/export',
  method?: string,
): Promise<{ version: number; exportedAt: string; timezone: string; tasks: Task[] }>;
export function offlineRequest(
  path: '/api/import/preview',
  method: string,
  body: unknown,
): Promise<ImportPreview & { ignoredBlocks: number }>;
export function offlineRequest(
  path: '/api/import/markdown',
  method: string,
  body: unknown,
): Promise<{ imported: number; skipped: number }>;
export function offlineRequest(
  path: '/api/profile',
  method: string,
  body: unknown,
): Promise<{ nickname: string }>;
export function offlineRequest(
  path: '/api/reminders/claim',
  method: string,
  body?: unknown,
): Promise<{ tasks: Task[] }>;
export function offlineRequest(
  path: '/api/tasks/archive-completed' | '/api/tasks/archive-undo',
  method: string,
  body?: unknown,
): Promise<import('./types.js').ArchiveResult>;
export function offlineRequest(
  path: string,
  method?: string,
  body?: unknown,
): Promise<import('./types.js').MutationResult>;
export async function offlineRequest(path: string, method = 'GET', input?: unknown) {
  const token = generation;
  assertUnlocked(await localState(), token);
  if (input != null && (typeof input !== 'object' || Array.isArray(input)))
    throw new Error('Invalid task input.');
  const body = (input || {}) as Record<string, unknown>;
  const queryAt = path.indexOf('?');
  const pathname = queryAt < 0 ? path : path.slice(0, queryAt);
  const query = new URLSearchParams(queryAt < 0 ? '' : path.slice(queryAt + 1));
  const route = offlineRoutes.match(pathname);
  if (route?.name === 'board' && method === 'GET') return readBoard();
  if (route?.name === 'export') {
    if (!(await localState()).syncComplete)
      throw new Error('Syncing tasks… Wait for the initial download before exporting.');
    const board = await readBoard();
    return query.get('format') === 'markdown'
      ? exportMarkdown(board.tasks)
      : {
          version: 2,
          exportedAt: new Date().toISOString(),
          timezone: board.timezone,
          tasks: board.tasks,
        };
  }
  if (route?.name === 'importPreview') {
    const parsed = parseMarkdown(body.markdown),
      record = await plaintext(await localState(), token);
    return { ...previewImport(parsed.tasks, record), ignoredBlocks: parsed.ignoredBlocks };
  }
  if (route?.name === 'claimReminders') {
    const current = await localState();
    if (current.pending.length || current.pushEnabled) return { tasks: [] };
    const board = await readBoard();
    const due = board.reminders.filter((t) => t.reminderToken).slice(0, 100);
    try {
      const claimed = await accountApi(current.userId ?? null).claimReminders(
        due.map((t) => t.reminderToken!),
      );
      assertUnlocked(await localState(), token);
      const latest = await readBoard();
      return {
        tasks: latest.reminders.filter((t) =>
          Boolean(t.reminderToken && claimed.includes(t.reminderToken)),
        ),
      };
    } catch {
      return { tasks: [] };
    }
  }
  if (method === 'GET') throw new Error('Unsupported task operation.');
  return write((record, profiles) => {
    if (route?.name === 'profile' || route?.name === 'tags') {
      const managing = route.name === 'tags';
      if (managing && method !== 'POST') throw new Error('Use POST to manage tags.');
      if (!record.syncComplete)
        throw new Error(
          managing
            ? 'Wait for the initial download before managing tags.'
            : 'Wait for the initial download before changing your nickname.',
        );
      const result = managing ? queueTagManagement(record, body) : null;
      const nickname = managing ? record.board.nickname || '' : normalizeNickname(body.nickname);
      const savedTags = result?.savedTags ?? record.board.savedTags ?? [];
      const editedAt = new Date(
        Math.max(Date.now() + (record.offset || 0), (record.lastEdit || 0) + 1),
      ).toISOString();
      record.lastEdit = Date.parse(editedAt);
      profiles.push({
        task: { id: PROFILE_ID, updatedAt: editedAt, nickname, savedTags },
        changeId: crypto.randomUUID(),
        editedAt,
      });
      return result ? { affected: result.affected } : { nickname };
    }
    if (route?.name === 'importMarkdown') {
      const preview = previewImport(body.tasks, record);
      for (const task of preview.tasks) queueChange(record, '/api/tasks', 'POST', { ...task });
      return { imported: preview.tasks.length, skipped: preview.skipped };
    }
    if (route?.name === 'archiveCompleted' && method === 'POST')
      return queueArchiveBatch(record, 'completed');
    if (route?.name === 'archiveUndo' && method === 'POST')
      return queueArchiveBatch(record, 'undo', body);
    return queueChange(record, path, method, body);
  });
}

export async function readTaskHistory() {
  return withFileKey(async (key, _userId, vaultId) => {
    const record = await localState();
    const latest = new Map<string, Envelope>();
    for (const e of [...(record.board?.rows || []), ...record.pending]) latest.set(e.taskId, e);
    const currentIds = new Set([...latest.values()].map((e) => e.changeId));
    return Promise.all(
      (record.history || [])
        .filter((e) => !currentIds.has(e.changeId))
        .map(async (e) => {
          const task = await decryptEnvelope(key, vaultId, e);
          validate(task);
          return { changeId: e.changeId, task };
        }),
    );
  });
}
