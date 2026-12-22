import type { LocalFile } from '../file-persistence.js';

export function fileQueue(state: {
  files: Record<string, Pick<LocalFile, 'pending' | 'cached' | 'error'>>;
  deletions: string[];
  error?: string;
}) {
  let pending = state.deletions.length;
  let failed = !!state.error;
  for (const file of Object.values(state.files)) {
    if (file.pending || !file.cached || file.error) pending++;
    if (file.error) failed = true;
  }
  return { pending, failed };
}

export interface SyncState {
  online?: boolean;
  authRequired: boolean;
  syncComplete: boolean;
  error: string;
  taskPending: number;
  transfers: ReturnType<typeof fileQueue> | null;
}

export function syncStatus(state: SyncState, connected: boolean) {
  const { taskPending, transfers } = state;
  const offline = !connected || state.online === false;
  const paused = state.authRequired || !!state.error;
  const fileAttention = !!transfers && (transfers.pending > 0 || transfers.failed);
  const parts: string[] = [];
  if (offline) parts.push('Offline');
  else if (paused) parts.push('Sync paused');
  else if (!state.syncComplete) parts.push('Syncing tasks…');
  if (taskPending)
    parts.push(`${taskPending} change${taskPending === 1 ? '' : 's'} saved on this device`);
  else if (offline && state.syncComplete) parts.push('Saved on this device');
  if (transfers?.pending) {
    const count = transfers.pending;
    parts.push(`${count} file${count === 1 ? '' : 's'} pending`);
  }
  if (transfers?.failed && !offline && !paused) parts.push('File sync paused');
  if (!transfers && !parts.length) parts.push('Checking files…');
  const connectionStatus = offline
    ? 'offline'
    : paused || transfers?.failed
      ? 'error'
      : parts.length
        ? 'pending'
        : 'synced';
  return {
    connection: parts.join(' · ') || 'All changes synced',
    connectionStatus,
    fileAttention,
  } as const;
}
