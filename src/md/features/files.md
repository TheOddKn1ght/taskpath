# Encrypted attachments

Attachments have a separate encrypted payload and transfer lifecycle from task records. Saving a task is not proof that its files have uploaded. The UI must expose pending or failed file transfers so users know when they still need the original file.

The workspace status covers tasks and files together, including while Files is closed. Only report that all changes are synced once both queues are clear. Keep pending file counts and transfer failures visible, with a way to open Files for details. Status updates need only the local file manifest, never file contents or names.

Keep file content and descriptive metadata encrypted in the browser. The server validates the encrypted file envelope, access, size, and quota without needing plaintext file content. Keep the shared file format usable by both browser and server.

Local file persistence and synchronization must preserve retryable work across connectivity failures. Changes to task sync must also account for pending attachments; clearing browser storage before synchronization can lose browser-only data.

A size or quota rejection applies to the affected upload. Retain its encrypted local bytes and show the error while continuing other uploads, renames, and downloads. A file queued under an older allowance must not block the rest of the vault after an administrator lowers that allowance.

When adding several files, try each independently and identify any that could not be saved locally. Count only cached content toward the on-device total. A failed image preview should explain the problem inside the dialog and keep the original available for download.

Key sources: `public/file-format.ts`, `public/file-crypto.ts`, `public/file-persistence.ts`, `public/file-sync.ts`, `public/ui/files.tsx`, and `src/db/files.ts`. See `tests/files.test.ts` and the [file regression record](../../../docs/files-regression.md).

Administrators can persist a per-account quota override in decimal MB, including zero to block new uploads, or reset it to the configured server default. Read overrides on every manifest and upload so changes apply without a restart. Lowering a quota never deletes files or prevents downloads, renames, deletions, or identical upload retries. Keep the per-file limit and file-count limit independent of total quota. Store overrides as account-scoped settings so existing databases and full backups retain them without rewriting encrypted data.

Administrators can separately override the per-file limit in whole decimal MB or reset it to the 10 MB default. Zero blocks new uploads. The effective upload limit is the smaller of this setting and total quota. A 1,000 MB transfer ceiling bounds the current in-memory encryption and transfer path; reject larger administrator settings. Validate retained file manifests and downloads against that ceiling, not a newly lowered limit, so existing files remain accessible. Browser additions use the last synchronized allowance, including offline; server enforcement is authoritative.

Bound upload reads by the available quota and per-file allowance. A retained file can still be retried at its original size after either allowance falls.
