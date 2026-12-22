import type { FileState, LocalFile } from '../file-persistence.js';

export function fileQueue(state: {
  files: Record<string, Pick<LocalFile, 'pending' | 'cached' | 'error'>>;
  deletions: string[];
  quota: FileState['quota'];
  error?: string;
}) {
  let pending = state.deletions.length;
  let failed = !!state.error;
  for (const file of Object.values(state.files)) {
    if (file.pending || !file.cached || file.error) pending++;
    if (file.error) failed = true;
  }
  // The quota arrives with the first manifest, including for an empty vault.
  return !state.quota && !pending && !failed ? null : { pending, failed };
}

export interface SyncState {
  online?: boolean;
  authRequired: boolean;
  syncComplete: boolean;
  error: string;
  taskPending: number;
  transfers: ReturnType<typeof fileQueue>;
}

export function syncStatus(state: SyncState, connected: boolean, adding = 0, failedAdds = 0) {
  const { taskPending, transfers } = state;
  const offline = !connected || state.online === false;
  const paused = state.authRequired || !!state.error;
  const fileAttention =
    adding > 0 || failedAdds > 0 || (!!transfers && (transfers.pending > 0 || transfers.failed));
  const parts: string[] = [];
  if (offline) parts.push(connected ? 'Sync interrupted' : 'Offline');
  else if (paused) parts.push('Sync paused');
  else if (!state.syncComplete) parts.push('Syncing tasks…');
  if (taskPending)
    parts.push(`${taskPending} change${taskPending === 1 ? '' : 's'} saved on this device`);
  else if (offline && state.syncComplete && !adding && !failedAdds)
    parts.push('Saved on this device');
  if (adding) parts.push(`Adding ${adding} file${adding === 1 ? '' : 's'}…`);
  if (failedAdds) parts.push(`${failedAdds} file${failedAdds === 1 ? '' : 's'} not added`);
  if (transfers?.pending) {
    const count = transfers.pending;
    parts.push(`${count} file${count === 1 ? '' : 's'} pending`);
  }
  if (transfers?.failed && !offline && !paused) parts.push('File sync paused');
  if (!transfers && !parts.length) parts.push('Checking files…');
  const connectionStatus = offline
    ? 'offline'
    : paused || transfers?.failed || failedAdds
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
