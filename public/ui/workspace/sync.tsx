import { lock, syncAfterCurrent } from '../../offline.js';
import { navigate, refresh } from '../store';
import { syncStatus, type SyncState } from '../sync-status';
import { Icon } from '../icons';
import type { Run } from './toast';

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

export function SyncError({ error, run }: { error: string; run: Run }) {
  return (
    <div id="error-banner" className="error-banner" role="alert" tabIndex={-1}>
      <span>{error}</span>
      <button
        className="subtle-button"
        onClick={() =>
          run(async () => {
            await syncAfterCurrent();
            await refresh();
          })
        }
      >
        Try again
      </button>
    </div>
  );
}
