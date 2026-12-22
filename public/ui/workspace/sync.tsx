import { useState } from 'react';
import { lock, syncAfterCurrent } from '../../offline.js';
import { navigate, refresh } from '../store';
import { syncStatus, type SyncState } from '../sync-status';
import { Icon } from '../icons';
import type { Run } from './toast';

function SyncRetry() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="subtle-button"
      disabled={busy}
      aria-busy={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await syncAfterCurrent({ waitForFiles: false });
        } catch {
          // Sync records failures locally. Keep the error beside the retry and preserve Undo.
        } finally {
          await refresh();
          setBusy(false);
        }
      }}
    >
      {busy ? 'Retrying…' : 'Try again'}
    </button>
  );
}

export function SyncIndicator({
  state,
  adding,
  failedAdds,
  inFiles,
  run,
}: {
  state: SyncState;
  adding: number;
  failedAdds: number;
  inFiles: boolean;
  run: Run;
}) {
  const status = syncStatus(state, navigator.onLine, adding, failedAdds);
  return (
    <>
      <span id="save-status" className={`save-status ${status.connectionStatus}`} role="status">
        <Icon
          name={
            status.connectionStatus === 'synced'
              ? 'check-circle'
              : status.connectionStatus === 'pending'
                ? 'sync'
                : 'info'
          }
        />
        {status.connection}
      </span>
      {navigator.onLine && state.online === false && !state.error && !state.authRequired && (
        <SyncRetry />
      )}
      {status.fileAttention && !inFiles && (
        <a
          href="#files"
          onClick={(event) => {
            event.preventDefault();
            navigate({ view: 'files' });
            window.scrollTo({ top: 0, behavior: 'instant' });
          }}
        >
          View files
        </a>
      )}
      {state.authRequired && (
        <a
          href="/login"
          onClick={(e) => {
            e.preventDefault();
            run(lock);
          }}
        >
          Sign in to sync
        </a>
      )}
    </>
  );
}

export function SyncError({ error }: { error: string }) {
  return (
    <div id="error-banner" className="error-banner" role="alert" tabIndex={-1}>
      <span>{error}</span>
      <SyncRetry />
    </div>
  );
}
