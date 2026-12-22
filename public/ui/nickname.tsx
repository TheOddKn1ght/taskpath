import { useEffect, useRef, useState } from 'react';
import { selectedAccount } from '../offline.js';
import { Dialog } from './dialog';
import { mutate, message } from './store';
import { UserId } from './user-id';
export function Nickname({
  initial,
  syncComplete,
  close,
}: {
  initial: string;
  syncComplete: boolean;
  close: () => void;
}) {
  const userId = selectedAccount();
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  return (
    <Dialog id="nickname-dialog" title="User ID and nickname" onClose={close} busy={busy}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || !syncComplete) return;
          setBusy(true);
          setError('');
          try {
            await mutate('/api/profile', 'POST', {
              nickname: new FormData(e.currentTarget).get('nickname'),
            });
            if (alive.current) close();
          } catch (e) {
            if (alive.current) {
              setBusy(false);
              setError(message(e));
            }
          }
        }}
      >
        <label className="field">
          Nickname (optional)
          <input
            name="nickname"
            defaultValue={initial}
            maxLength={80}
            readOnly={busy || !syncComplete}
            autoComplete="nickname"
            aria-describedby="nickname-hint"
          />
        </label>
        <p id="nickname-hint" className="schedule-hint">
          {syncComplete
            ? 'Use up to 40 characters. Taskpath encrypts your nickname and uses it only for your greeting.'
            : 'You can change your nickname once the initial download finishes.'}
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="primary-button" disabled={busy || !syncComplete}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </form>
      {userId && (
        <>
          <UserId value={userId} />
          <p className="schedule-hint">
            Use this ID and your password to sign in on another device.
          </p>
        </>
      )}
    </Dialog>
  );
}
