import { useEffect, useRef, useState } from 'react';
import { selectedAccount } from '../offline.js';
import { Dialog } from './dialog';
import { mutate, message } from './store';
import { UserId } from './user-id';
export function Nickname({ initial, close }: { initial: string; close: () => void }) {
  const userId = selectedAccount();
  const [error, setError] = useState(''),
    alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  return (
    <Dialog id="nickname-dialog" title="User ID and nickname" onClose={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await mutate('/api/profile', 'POST', {
              nickname: new FormData(e.currentTarget).get('nickname'),
            });
            if (alive.current) close();
          } catch (e) {
            if (alive.current) setError(message(e));
          }
        }}
      >
        <label className="field">
          Nickname (optional)
          <input
            name="nickname"
            defaultValue={initial}
            maxLength={80}
            aria-describedby="nickname-hint"
          />
        </label>
        <p id="nickname-hint" className="schedule-hint">
          Taskpath encrypts your nickname and uses it only for your greeting.
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="primary-button">Save</button>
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
