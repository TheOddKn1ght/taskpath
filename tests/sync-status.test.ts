import { expect, test } from 'bun:test';
import { fileQueue, syncStatus, type SyncState } from '../public/ui/sync-status';

const ready: SyncState = {
  authRequired: false,
  online: true,
  taskPending: 0,
  syncComplete: true,
  transfers: fileQueue({ files: {}, deletions: [] }),
  error: '',
};

test('only report full sync after checking both queues', () => {
  expect(syncStatus(ready, true)).toEqual({
    connection: 'All changes synced',
    connectionStatus: 'synced',
    fileAttention: false,
  });
  for (const patch of [
    { transfers: null },
    { taskPending: 1 },
    { online: false },
    { authRequired: true },
    { error: 'Sync failed' },
    { syncComplete: false },
  ]) {
    expect(syncStatus({ ...ready, ...patch }, true).connectionStatus).not.toBe('synced');
  }
});

test('offline status retains pending task and file counts even after a successful sync', () => {
  const transfers = fileQueue({
    files: {
      uploaded: { cached: true },
      uploading: { cached: true, pending: 'upload' },
      renaming: { cached: true, pending: 'rename' },
      downloading: { cached: false },
    },
    deletions: ['removed'],
  });
  expect(syncStatus({ ...ready, transfers, taskPending: 2 }, false)).toEqual({
    connection: 'Offline · 2 changes saved on this device · 4 files pending',
    connectionStatus: 'offline',
    fileAttention: true,
  });
});

test('failed uploads count once and manifest failures remain visible even without a queue', () => {
  const transfers = fileQueue({
    files: { upload: { cached: true, pending: 'upload', error: 'Waiting for space' } },
    deletions: [],
  });
  expect(syncStatus({ ...ready, transfers }, true)).toEqual({
    connection: '1 file pending · File sync paused',
    connectionStatus: 'error',
    fileAttention: true,
  });
  const failure = fileQueue({ files: {}, deletions: [], error: 'Transfer interrupted' });
  expect(syncStatus({ ...ready, transfers: failure }, true)).toEqual({
    connection: 'File sync paused',
    connectionStatus: 'error',
    fileAttention: true,
  });
});
