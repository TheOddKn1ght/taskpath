import { authApi } from '../api.js';
import { startAuthentication } from './auth-startup';
import { useEffect, useRef, useState } from 'react';
import {
  createVault,
  unlockVault,
  replacePassword,
  validatePassword,
  validUserId,
  normalizeNickname,
} from '../crypto.js';
import {
  localState,
  activate,
  restoreRemembered,
  isUnlocked,
  syncAfterCurrent,
  switchAccount,
  selectedAccount,
  offlineRequest,
} from '../offline.js';
import { loadAccount } from '../persistence.js';
import { errorStatus, isGatewayOutage } from '../errors.js';
import { getSnapshot, publish, message } from './store';
import { Dialog } from './dialog';
import { BrandMark } from './brand';
import { Trail } from './trail';
import { Icon } from './icons';
import { UserId } from './user-id';
const fragment = new URLSearchParams(location.hash.slice(1));
let token = fragment.get('setup'),
  invited = fragment.get('user')?.trim().toLowerCase() || null;
if (token) history.replaceState(null, '', location.pathname + location.search);
export async function initializeAuth() {
  const epoch = getSnapshot().epoch;
  await startAuthentication({
    invitation: !!token,
    load: loadAccount,
    restore: restoreRemembered,
    current: () => epoch === getSnapshot().epoch,
    ready: (phase) => {
      if (phase === 'unlocked') window.dispatchEvent(new Event('taskpath-unlocked'));
      else publish({ phase });
    },
    failure: (error) => publish({ phase: 'locked', error }),
  });
}
export async function changeAccount() {
  token = null;
  invited = null;
  const id = selectedAccount();
  await switchAccount(null);
  await authApi.logout(id).catch(() => {});
}
const configuration = async (id: string | null) => {
  if (!id) throw new Error('Select an account first.');
  return authApi.configuration(id);
};
function PasswordField({
  name,
  label,
  current = false,
  busy,
}: {
  name: string;
  label: string;
  current?: boolean;
  busy: boolean;
}) {
  const field = useRef<HTMLInputElement>(null),
    [visible, setVisible] = useState(false),
    [check, setCheck] = useState<'idle' | 'valid' | 'invalid'>('idle');
  const id = name === 'password' ? 'unlock-password' : 'password-' + name,
    confirm = name === 'confirm',
    hint = confirm
      ? { idle: '', valid: 'Matches', invalid: 'No match' }
      : { idle: '15–1,024 characters', valid: 'Valid length', invalid: 'Use 15–1,024 characters' };
  useEffect(() => {
    const input = field.current!,
      form = input.form!,
      abort = new AbortController(),
      options = { signal: abort.signal },
      hide = () => setVisible(false),
      reset = () => {
        hide();
        setCheck('idle');
      };
    if (!current) {
      const password = form.querySelector<HTMLInputElement>('[autocomplete="new-password"]')!;
      const update = (event: Event) => {
        if (!input.value) return setCheck('idle');
        const typing = document.activeElement === input && event.type === 'input';
        if (confirm) {
          if (input.value === password.value) return setCheck('valid');
          setCheck(typing && input.value.length < password.value.length ? 'idle' : 'invalid');
        } else {
          try {
            validatePassword(input.value);
            setCheck('valid');
          } catch {
            setCheck(typing ? 'idle' : 'invalid');
          }
        }
      };
      form.addEventListener('input', update, options);
      input.addEventListener('blur', update, options);
    }
    form.addEventListener('submit', reset, options);
    form.addEventListener('reset', reset, options);
    document.addEventListener('visibilitychange', hide, options);
    window.addEventListener(
      'taskpath-locked',
      () => {
        reset();
        input.value = '';
      },
      options,
    );
    return () => abort.abort();
  }, [current, confirm]);
  return (
    <div className="field">
      <div className="password-label">
        <label htmlFor={id}>{label}</label>
        {!current && (
          <span id={id + '-hint'} className="password-hint" data-check={check} role="status">
            {check === 'valid' && <Icon name="check" />}
            {hint[check]}
          </span>
        )}
      </div>
      <div className="password-entry">
        <input
          ref={field}
          id={id}
          name={name}
          data-password
          type={visible ? 'text' : 'password'}
          required
          readOnly={busy}
          maxLength={name === 'password' ? 2048 : undefined}
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="none"
          autoComplete={current ? 'current-password' : 'new-password'}
          aria-invalid={check === 'invalid' || undefined}
          aria-describedby={!current ? id + '-hint' : undefined}
        />
        <button
          type="button"
          disabled={busy}
          aria-controls={id}
          aria-label={
            (visible ? 'Hide ' : 'Show ') +
            (confirm ? 'password confirmation' : label.toLowerCase())
          }
          onClick={() => setVisible(!visible)}
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      </div>
    </div>
  );
}
export function Auth({ theme, privacy }: { theme: () => void; privacy: () => void }) {
  const form = useRef<HTMLFormElement>(null),
    mounted = useRef(true);
  const [busy, setBusy] = useState(false),
    [help, setHelp] = useState(false),
    [error, setError] = useState(getSnapshot().error),
    [id, setId] = useState(invited || selectedAccount() || '');
  useEffect(() => {
    mounted.current = true;
    const failure = (e: CustomEvent<string>) => setError(e.detail);
    const account = () => setId(invited || selectedAccount() || '');
    window.addEventListener('taskpath-locked', account);
    window.addEventListener('taskpath-lock-error', failure);
    return () => {
      mounted.current = false;
      form.current?.reset();
      window.removeEventListener('taskpath-lock-error', failure);
      window.removeEventListener('taskpath-locked', account);
    };
  }, []);
  async function submit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const el = e.currentTarget,
      data = new FormData(el);
    setBusy(true);
    setError('');
    let epoch = getSnapshot().epoch;
    const valid = () =>
      mounted.current && getSnapshot().phase !== 'unlocked' && epoch === getSnapshot().epoch;
    try {
      const submittedId = token ? id : String(data.get('username') ?? '');
      setId(submittedId);
      const userId = submittedId.trim().toLowerCase();
      if (!validUserId(userId))
        throw new Error('Enter the full user ID from your invitation. It starts with u_.');
      if (!crypto.subtle)
        throw new Error('Open Taskpath over HTTPS or localhost to use encryption.');
      const password = String(data.get('password'));
      validatePassword(password);
      if (token && password !== data.get('confirm')) throw new Error('The passwords do not match.');
      const nickname = token ? normalizeNickname(data.get('nickname')) : '';
      if (selectedAccount() !== userId) {
        await switchAccount(userId);
        epoch = getSnapshot().epoch;
      }
      const record = await localState();
      let config,
        online = true;
      try {
        config = await configuration(userId);
      } catch (error) {
        const status = errorStatus(error);
        if (status !== undefined) {
          if (!isGatewayOutage(status) || token || !record.board || !record.config) throw error;
        } else if (
          !(error instanceof TypeError) &&
          !(error instanceof DOMException && ['AbortError', 'TimeoutError'].includes(error.name))
        )
          throw new Error('Could not read the vault configuration. Try again.');
        online = false;
        config = record.config;
      }
      let key;
      if (token) {
        if (config)
          throw new Error('This invitation has already been used. Choose “Sign in instead” below.');
        if (!online) throw new Error('Connect to accept your invitation.');
        const vault = await createVault(password);
        if (!valid()) return;
        await authApi.setup({ userId, token, config: vault.config, credential: vault.credential });
        config = vault.config;
        key = vault.key;
        token = null;
        invited = null;
      } else {
        if (!config)
          throw new Error(
            online
              ? 'User ID or password is incorrect, or the account is not available.'
              : 'This account has not been downloaded to this browser. Connect to sign in first.',
          );
        if (record.config && record.config.vaultId !== config.vaultId)
          throw new Error('Vault identity changed. Existing encrypted changes were kept.');
        let unlocked;
        try {
          unlocked = await unlockVault(password, config);
        } catch {
          throw new Error('User ID or password is incorrect.');
        }
        key = unlocked.key;
        if (!valid()) return;
        if (online)
          await authApi.login({
            userId,
            credential: unlocked.credential,
            revision: config.revision,
          });
      }
      if (!valid()) return;
      await activate(config, key, data.get('remember') === 'on', record.lockEpoch);
      if (nickname) {
        await syncAfterCurrent();
        if (isUnlocked() && selectedAccount() === userId)
          await offlineRequest('/api/profile', 'POST', { nickname });
      } else void syncAfterCurrent().catch(() => {});
    } catch (error) {
      if (valid()) setError(message(error));
    } finally {
      for (const input of el.querySelectorAll<HTMLInputElement>('[data-password]'))
        input.value = '';
      data.delete('password');
      data.delete('confirm');
      if (mounted.current) setBusy(false);
    }
  }
  const incompleteInvite = !!token && !validUserId(invited);
  return (
    <section id="unlock-screen" className="auth-shell">
      <div className="auth-landscape" aria-hidden="true">
        <Trail />
        <p>
          Plan your week.
          <br />
          <em>Pick your day.</em>
        </p>
      </div>
      <header className="auth-header">
        <h1>
          <BrandMark />
          taskpath<span>.</span>
        </h1>
        <button
          id="unlock-theme"
          className="secondary-button"
          onClick={theme}
          aria-haspopup="dialog"
        >
          <Icon name="palette" /> Theme
        </button>
      </header>
      <div className="auth-panel">
        <div className="auth-card">
          <h2 id="unlock-title">{token ? 'Your private vault' : 'Unlock your workspace'}</h2>
          {incompleteInvite ? (
            <p role="alert">
              This invitation is missing a valid user ID. Open the full invitation link or ask the
              sender for a new one.
            </p>
          ) : (
            <p>
              {token
                ? 'Save your user ID and password in a password manager. There’s no password reset.'
                : 'Use the ID from your invitation. You can work offline after the first sync.'}
            </p>
          )}
          {!incompleteInvite && (
            <form ref={form} id="unlock-form" onSubmit={submit} aria-labelledby="unlock-title">
              {token ? (
                <UserId value={id} setup />
              ) : (
                <label className="field">
                  User ID
                  <input
                    id="unlock-user"
                    name="username"
                    enterKeyHint="next"
                    value={id}
                    onChange={(e) => setId(e.target.value)}
                    readOnly={busy}
                    required
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    maxLength={80}
                  />
                </label>
              )}
              <PasswordField name="password" label="Password" current={!token} busy={busy} />
              {token && (
                <>
                  <PasswordField name="confirm" label="Confirm password" busy={busy} />
                  <div className="field">
                    <div className="password-label">
                      <label htmlFor="setup-nickname">Nickname (optional)</label>
                      <span className="password-hint" id="setup-nickname-hint">
                        40 characters max
                      </span>
                    </div>
                    <input
                      id="setup-nickname"
                      name="nickname"
                      autoComplete="nickname"
                      maxLength={80}
                      readOnly={busy}
                      aria-describedby="setup-nickname-hint"
                    />
                  </div>
                </>
              )}
              <label className="remember-option">
                <input
                  name="remember"
                  type="checkbox"
                  disabled={busy}
                  aria-describedby="remember-hint"
                />{' '}
                Remember this device
              </label>
              <p id="remember-hint">
                Anyone using this browser could open your tasks without a password.
              </p>
              {error && (
                <p id="unlock-error" className="form-error" role="alert">
                  {error}
                </p>
              )}
              <button
                id="unlock-submit"
                className="primary-button auth-submit"
                disabled={busy}
                aria-busy={busy}
              >
                {!busy && <Icon name={token ? 'key' : 'lock'} />}
                {busy
                  ? token
                    ? 'Creating vault…'
                    : 'Unlocking…'
                  : token
                    ? 'Create vault'
                    : 'Unlock'}
              </button>
              <p role="status" className="sr-only">
                {busy ? (token ? 'Creating your vault…' : 'Unlocking your workspace…') : ''}
              </p>
            </form>
          )}
        </div>
        <footer className="auth-footer">
          {token ? (
            <a href={busy ? undefined : '/'} aria-disabled={busy}>
              Sign in instead
            </a>
          ) : (
            <button onClick={() => setHelp(true)} aria-haspopup="dialog">
              <Icon name="help" /> Sign-in help
            </button>
          )}
          <button data-privacy-open onClick={privacy} aria-haspopup="dialog">
            <Icon name="lock" /> Privacy notice
          </button>
        </footer>
      </div>
      {help && (
        <Dialog id="sign-in-help" title="Sign-in help" onClose={() => setHelp(false)}>
          <div className="guide-copy">
            <p>
              <strong>New to Taskpath?</strong> Ask your administrator for an invitation. Open the
              link to set up your password.
            </p>
            <p>
              <strong>Need your user ID?</strong> On an unlocked device, open the workspace menu and
              choose <strong>User ID and nickname</strong>. You can also check your password manager
              or the original invitation.
            </p>
            <p>
              <strong>Offline?</strong> Use a browser where you’ve already synced your workspace.
              Keep browser data until all your changes have synced.
            </p>
            <p>
              <strong>Forgot your password?</strong> There’s no password reset or recovery key. If
              another device can still open your workspace, export your tasks and download your
              files before locking it.
            </p>
          </div>
        </Dialog>
      )}
    </section>
  );
}
export function PasswordDialog({
  close,
  notify,
}: {
  close: () => void;
  notify: (text: string) => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [changed, setChanged] = useState(false),
    alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  if (changed)
    return (
      <Dialog id="password-dialog" title="Password changed" onClose={close}>
        <p role="alert" className="password-result">
          Your password changed, but this browser couldn’t sign back in. When you’re online, sign in
          with your new password to resume syncing.
        </p>
        <button type="button" className="primary-button" autoFocus data-dialog-close>
          Back to workspace
        </button>
      </Dialog>
    );
  return (
    <Dialog id="password-dialog" title="Change password" onClose={close} busy={busy}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const el = e.currentTarget,
            data = new FormData(el);
          setBusy(true);
          setError('');
          const id = selectedAccount(),
            epoch = getSnapshot().epoch;
          let stage: 'checking' | 'sending' | 'changed' = 'checking';
          try {
            validatePassword(data.get('new'));
            if (data.get('new') !== data.get('confirm'))
              throw new Error('The new passwords do not match.');
            if (!id) throw new Error('Select an account first.');
            const config = await configuration(id).catch((error) => {
              if (errorStatus(error)) throw error;
              throw new Error('Connect to Taskpath to change your password.');
            });
            if (!config || config.vaultId !== (await localState()).config?.vaultId)
              throw new Error('Vault identity changed.');
            const replacement = await replacePassword(
              String(data.get('current')),
              String(data.get('new')),
              config,
            );
            if (epoch !== getSnapshot().epoch || !isUnlocked()) return;
            stage = 'sending';
            await authApi.changePassword(id, { ...replacement, revision: config.revision });
            stage = 'changed';
            await localState((record) => {
              if (
                record.config?.vaultId === config.vaultId &&
                record.config.revision < replacement.config.revision
              )
                record.config = replacement.config;
            }, id);
            if (epoch !== getSnapshot().epoch || !isUnlocked()) return;
            await authApi.login({
              userId: id,
              credential: replacement.credential,
              revision: replacement.config.revision,
            });
            if (alive.current) {
              notify('Password changed.');
              close();
            }
          } catch (e) {
            if (!alive.current) return;
            if (stage === 'changed') setChanged(true);
            else if (stage === 'sending' && (errorStatus(e) ?? 500) >= 500)
              setError(
                'Couldn’t confirm the change. Keep both passwords and try signing in with the new one first when you’re online.',
              );
            else
              setError(
                e instanceof Error && e.name === 'OperationError'
                  ? 'Current password is incorrect.'
                  : message(e),
              );
          } finally {
            el.reset();
            if (stage === 'changed' && alive.current) void syncAfterCurrent().catch(() => {});
            if (alive.current) setBusy(false);
          }
        }}
      >
        <PasswordField name="current" label="Current password" current busy={busy} />
        <PasswordField name="new" label="New password" busy={busy} />
        <PasswordField name="confirm" label="Confirm new password" busy={busy} />
        <p className="schedule-hint">
          Other devices must sign in again. Copied decryption keys cannot be revoked. There is no
          password reset.
        </p>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <button className="primary-button" disabled={busy} aria-busy={busy}>
          {busy ? 'Changing password…' : 'Change password'}
        </button>
      </form>
    </Dialog>
  );
}
