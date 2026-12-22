import { Icon } from './icons';

export function PrivacyCopy() {
  return (
    <div className="privacy-copy">
      <p>
        Taskpath is a private, invite-only task manager and file vault. This notice describes the
        app; the person operating this instance controls its hosting, logs and backups.
      </p>
      <h3>What stays encrypted</h3>
      <p>
        Your browser encrypts task contents, tags, dates, nickname, file contents, filenames, file
        types and original modification dates before sending them to the server. Your vault password
        unlocks this data. The server stores ciphertext and wrapped keys, with no administrator
        decryption key.
      </p>
      <h3>What the operator can see</h3>
      <p>
        The server handles user IDs, invitations, authentication verifiers, sessions, opaque record
        IDs, file sizes, storage usage, sync timestamps and deletion markers. The hosting server or
        reverse proxy may log IP addresses, request paths, browser information and access times.
        Encryption does not hide this metadata or traffic patterns.
      </p>
      <h3>Signing in and this browser</h3>
      <p>
        The browser sends a password-derived login credential over HTTPS, not your vault password.
        The server stores a hash of that credential and uses an essential session cookie for
        sign-in. That cookie does not contain your password or decryption key.
      </p>
      <p>
        Taskpath keeps encrypted tasks, previous task versions, files and pending changes in browser
        storage for offline use, and caches app assets. Appearance and automatic locking preferences
        are stored locally. Searches and tag filters clear on lock or reload. With{' '}
        <strong>Remember this device</strong> enabled, a decryption key is also saved in this
        browser profile; anyone using it may be able to open your workspace.
      </p>
      <p>
        <strong>Lock</strong> removes decrypted content and remembered keys from this browser's
        Taskpath tabs, while keeping encrypted offline data and pending changes. Browser storage can
        be evicted. Downloaded files and readable exports are outside Taskpath's control.
      </p>
      <h3>Optional notifications</h3>
      <p>
        Background reminders share scheduled reminder times, random identifiers and this device's
        push subscription with the server. Delivery uses your browser's push provider. Background
        notification text is generic and contains no task title or notes. Disable background
        reminders in workspace options when you no longer want them.
      </p>
      <h3>Deletion, backups and recovery</h3>
      <p>
        Data remains on the server and your devices until removed. Deleted tasks may remain as
        encrypted sync records and in bounded, encrypted version history on this device. Previous
        versions are not uploaded or included in exports. Permanently deleting a file removes its
        live server copy after sync; deletion markers, backups and copies on devices that have not
        synced may remain. The operator controls backup and log retention. Old plaintext backups
        from earlier versions remain plaintext.
      </p>
      <p>
        There is no password reset or recovery key. If you forget your password, an already unlocked
        or remembered device may still let you export data; otherwise it cannot be recovered by the
        server. Changing a password cannot revoke decryption keys someone has already copied.
      </p>
      <h3>Limits of encryption</h3>
      <p>
        An administrator cannot read your tasks or files from the database alone. Someone
        controlling the server could, however, serve malicious JavaScript that captures an entered
        password or unlocked data. A compromised device or browser extension can also expose it.
        Taskpath uses custom encryption that has not been independently audited. Only use an
        instance and devices you trust.
      </p>
      <h3>Tracking and questions</h3>
      <p>
        Taskpath itself includes no advertising or analytics trackers. Hosting infrastructure and
        optional push providers have their own data practices. Contact the person who invited you or
        operates this instance for questions about hosting, logs, retention or account deletion.
      </p>
    </div>
  );
}

export function GuideCopy({ timezone }: { timezone?: string }) {
  return (
    <div className="guide-copy">
      <section>
        <h3>
          <Icon name="board" />
          Plan your week
        </h3>
        <p>
          Collect ideas in <strong>Later</strong>. Move a few to <strong>This Week</strong>, then
          pick your priorities for <strong>Today</strong>. Check them off to send them to{' '}
          <strong>Done</strong>. If you checked one off by mistake, choose <strong>Undo</strong> to
          put it back. Its timer stays paused. If you finished several tasks, you can undo them one
          at a time, starting with the most recent.
        </p>
        <p>
          Drag a card or use its move button. On a phone, drag by the dotted handle. Choose{' '}
          <strong>Focus Today</strong> to hide the other columns.
        </p>
        <p>
          At midnight unfinished Today tasks return to This Week. On Monday unfinished plans return
          to Later. Done stays done.
        </p>
        {timezone && (
          <p id="guide-timezone">
            <Icon name="clock" />
            Planning time zone · {timezone}
          </p>
        )}
      </section>
      <section>
        <h3>
          <Icon name="calendar" />
          Dates and reminders
        </h3>
        <p>
          Schedule a time block on the calendar. Set a due date for a deadline. Neither changes the
          task’s column. A reminder for today brings an open task into Today. Choose
          <strong> Agenda</strong> in Week or 3 days to read the full list for those dates.
        </p>
        <p>
          Reminders use your device’s time zone. Turn on <strong>Background reminders</strong> in
          workspace options for alerts while Taskpath is closed.
        </p>
      </section>
      <section>
        <h3>
          <Icon name="lock" />
          Working offline
        </h3>
        <p>
          After the first sync you can edit offline. Wait for <strong>All changes synced</strong>{' '}
          before clearing browser data. Keep original files until they finish uploading.
        </p>
        <p>
          Locking clears unsaved drafts. Saved edits stay encrypted on this device. Keep your user
          ID and password safe. There’s no password reset.
        </p>
      </section>
      <section>
        <h3>
          <Icon name="search" />
          Search and shortcuts
        </h3>
        <p>
          Search titles, notes and tags, including archived tasks. Use quotes for an exact phrase.
          Use N and / when you’re not typing.
        </p>
        <dl className="guide-shortcuts">
          <div>
            <dt>New task</dt>
            <dd>
              <kbd>N</kbd>
            </dd>
          </div>
          <div>
            <dt>Search</dt>
            <dd>
              <kbd>/</kbd>
            </dd>
          </div>
          <div>
            <dt>How it works</dt>
            <dd>
              <kbd>?</kbd>
            </dd>
          </div>
          <div>
            <dt>Select a result</dt>
            <dd>
              <kbd>↑</kbd>
              <kbd>↓</kbd>
            </dd>
          </div>
          <div>
            <dt>Open a result</dt>
            <dd>
              <kbd>Enter</kbd>
            </dd>
          </div>
          <div>
            <dt>Move between cards from a focused card</dt>
            <dd>
              <kbd>←</kbd>
              <kbd>↑</kbd>
              <kbd>↓</kbd>
              <kbd>→</kbd>
            </dd>
          </div>
          <div>
            <dt>First or last card in a list</dt>
            <dd>
              <kbd>Home</kbd> or <kbd>End</kbd>
            </dd>
          </div>
          <div>
            <dt>Task menu on a focused card</dt>
            <dd>
              <kbd>Shift</kbd> + <kbd>F10</kbd>
            </dd>
          </div>
          <div>
            <dt>Save in the task editor</dt>
            <dd>
              <kbd>Ctrl</kbd> or <kbd>⌘</kbd> + <kbd>Enter</kbd>
            </dd>
          </div>
          <div>
            <dt>Undo while the notice is visible, outside a dialog or text field</dt>
            <dd>
              <kbd>Ctrl</kbd> or <kbd>⌘</kbd> + <kbd>Z</kbd>
            </dd>
          </div>
          <div>
            <dt>Close a dialog or menu</dt>
            <dd>
              <kbd>Esc</kbd>
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
