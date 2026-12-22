import { useRef, useState } from 'react';
import { Icon } from './icons';

export function UserId({ value, setup = false }: { value: string; setup?: boolean }) {
  const id = setup ? 'unlock-user' : 'profile-user';
  const field = useRef<HTMLInputElement>(null),
    [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus('copied');
    } catch {
      field.current?.focus();
      field.current?.select();
      setStatus('manual');
    }
  }
  return (
    <div className="field user-id">
      <div>
        <label htmlFor={id}>User ID</label>
        <button type="button" onClick={copy} aria-label="Copy user ID">
          <Icon name={status === 'copied' ? 'check' : 'copy'} />
          {status === 'copied' ? 'Copied' : 'Copy'}
        </button>
      </div>
      <input
        id={id}
        name={setup ? 'username' : undefined}
        ref={field}
        value={value}
        readOnly
        autoComplete={setup ? 'username' : 'off'}
      />
      <span role="status" className={status === 'manual' ? undefined : 'sr-only'}>
        {status === 'manual'
          ? 'Copy the selected ID manually.'
          : status === 'copied'
            ? 'User ID copied.'
            : ''}
      </span>
    </div>
  );
}
