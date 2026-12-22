# Offline edits and synchronization

The board must accept edits without a working connection. A rendered board combines the downloaded base with pending local changes. Projection must not mutate pending changes: those records are still needed for upload and reconciliation.

The server accepts encrypted changes scoped to the account's vault. A workspace mismatch must stop synchronization and retain local changes rather than uploading them into a different workspace. Acknowledgements identify changes; do not discard a newer local edit when an older edit is acknowledged.

Release the task sync lock before transferring files. A slow attachment must not delay sending task edits in this tab or another tab. Background workers still wait for both queues before finishing the sync event.

Downloads are paged. Server cursors are signed and bound to the account and vault. They can expire, including after a server restart; recovery restarts the encrypted download rather than treating an invalid cursor as proof that local edits are disposable.

Calendar behavior uses the workspace timezone and server-time offset. A new day moves unfinished Today tasks back to Week; a new week moves old planned tasks to Later. An active reminder due today brings its task into Today. Keep these rules in the shared pure model so the page and worker agree.

Due dates and reminders are independent. The editor must allow a reminder without a due date, and clearing a due date must preserve the reminder. The explicit Clear dates action clears both.

Keep unsaved editor drafts in memory only. Closing, archiving or deleting with unsaved edits requires an explicit choice, visible even at the bottom of a long form. Focus Keep editing first and let Escape return to the draft. Archive and delete still operate on the saved version. A desktop reminder must not replace an open editor. Locking always clears the draft immediately.

An open draft must not undo newer changes already present on this device. Save only fields changed in the editor. Compare those fields with the latest local task inside each write attempt. If both edits changed a field differently, show its saved value and require a choice before replacing it. This check is local and does not change reconciliation between disconnected devices. Dismiss an open board menu when its task changes or leaves the view.

Control or Command with Enter in a text field saves through the normal form validation and local mutation. Plain Enter in notes starts a new line and in the tag field adds a tag. Scroll fields separately from editor actions so focused controls and save errors stay visible on short screens. Prevent further edits while a save is in flight and keep failed drafts available for correction.

Due reminders offer snoozes of 5, 10, or 30 minutes, 1 or 3 hours, and 24 hours, with 10 minutes selected initially. Durations start at the action time (using the server-time offset), not the old reminder time; 24 hours is an elapsed duration rather than a calendar-day shortcut. Snoozing works offline, preserves task details, and rearms delivery with a new reminder token. Unsupported durations are rejected; callers that omit the duration retain the 10-minute default.

The snooze duration chooser uses the app's styled action menu instead of a native select. Its trigger shows the current duration, and the menu marks the selected choice. Choosing a duration only updates that reminder's selection; the separate Snooze action applies it. Preserve keyboard navigation, focus restoration, outside dismissal, and disabled controls while busy.

Overlapping UI refreshes share a pending result and repeat the board read when another refresh arrives. A save must wait for those reads to finish before reporting completion, so immediately reopening a task cannot capture an older board snapshot.

Before the first board download, a storage notification must not start another download. Otherwise a failed sync can trigger its own immediate retry loop. Show a recoverable error or sign-in action and allow retry on reconnect. Show loss of connectivity immediately even if the last sync succeeded, keeping counts of changes saved locally.

A working live connection does not guarantee that task requests succeed. While the browser is online, retry interrupted requests on the next regular poll, including a failed first download. Allow an immediate manual retry alongside the status or download error. Keep it busy until the task request settles and report failures there so a retry cannot displace Undo. File transfers proceed independently.

Key sources: `public/offline.ts`, `public/offline-model.ts`, `public/persistence.ts`, `public/sw.ts`, `src/store.ts`, and `src/db/workspace.ts`. Relevant checks include `tests/sync.test.ts`, `tests/incremental-sync.test.ts`, and `tests/reminder-today.test.ts`.

An optional schedule belongs inside the encrypted task. Store the workspace wall-clock start (YYYY-MM-DDTHH:mm) and 1–1440 minutes of planned time. This keeps plans on the same grid across devices and clock changes. A repeated hour shares one row and a skipped hour remains available for planning. Split overnight work at local midnight for display. Schedules are independent of board placement, deadlines, reminder delivery and tracked elapsed time. Clear dates removes all three date fields.

The disposable QA launcher must exercise the same live updates as the regular workspace. Preserve Bun's original upgrade request while translating the isolated QA cookie. A silent fallback to polling can hide connection problems during manual checks.

Quick entry keeps an unfinished title per column when switching views or entering Today focus. Keep drafts only in the unlocked page, warn before leaving with unsaved text, and clear them on cancellation, successful save or lock. Returning to a view must not summon the keyboard or jump to an unfinished field. Quick entry still uses the filters visible at submission.

During a temporary gateway outage (502, 503 or 504), serve the cached public shell for workspace and login navigation. If the account configuration request also fails this way, allow the usual password unlock of an existing local board. Keep invitations, first sign-in and server authentication decisions online. Never substitute cached credentials for an explicit rejection or an invalid configuration. Synchronization still needs a valid server session.

The encrypted profile may arrive on a later page of the first download. Wait for the complete download before saving a nickname so a missing profile cannot overwrite reusable tags with an empty list. Keep the account ID available while waiting.
