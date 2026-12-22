import { expect, test } from 'bun:test';
import { emptyFiles } from '../public/file-persistence';
import { fileQueue, syncStatus, type SyncState } from '../public/ui/sync-status';

const ready: SyncState = {
  authRequired: false,
  online: true,
  taskPending: 0,
  syncComplete: true,
  transfers: fileQueue({
    ...emptyFiles(),
    quota: { quotaBytes: 0, usedBytes: 0, maxFileBytes: 0 },
  }),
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

test('an empty queue needs a manifest before it can count as synced', () => {
  const transfers = fileQueue(emptyFiles());
  expect(syncStatus({ ...ready, transfers }, true)).toEqual({
    connection: 'Checking files…',
    connectionStatus: 'pending',
    fileAttention: false,
  });
  expect(syncStatus({ ...ready, transfers }, false).connection).toBe(
    'Offline · Saved on this device',
  );
});

test('preparing files and local failures keep the workspace status actionable', () => {
  expect(syncStatus(ready, true, 2)).toEqual({
    connection: 'Adding 2 files…',
    connectionStatus: 'pending',
    fileAttention: true,
  });
  expect(syncStatus(ready, true, 0, 1)).toEqual({
    connection: '1 file not added',
    connectionStatus: 'error',
    fileAttention: true,
  });
});

test('offline status retains pending task and file counts even after a successful sync', () => {
  const transfers = fileQueue({
    quota: null,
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

test('distinguish an interrupted sync from a disconnected device and retain local counts', () => {
  const interrupted = { ...ready, online: false, taskPending: 1 };
  expect(syncStatus(interrupted, true).connection).toBe(
    'Sync interrupted · 1 change saved on this device',
  );
  expect(syncStatus(interrupted, false).connection).toBe('Offline · 1 change saved on this device');
});

test('failed uploads count once and manifest failures remain visible even without a queue', () => {
  const transfers = fileQueue({
    quota: null,
    files: { upload: { cached: true, pending: 'upload', error: 'Waiting for space' } },
    deletions: [],
  });
  expect(syncStatus({ ...ready, transfers }, true)).toEqual({
    connection: '1 file pending · File sync paused',
    connectionStatus: 'error',
    fileAttention: true,
  });
  const failure = fileQueue({ ...emptyFiles(), error: 'Transfer interrupted' });
  expect(syncStatus({ ...ready, transfers: failure }, true)).toEqual({
    connection: 'File sync paused',
    connectionStatus: 'error',
    fileAttention: true,
  });
});
