import { useEffect, useRef, useState } from 'react';
import {
  addFile,
  listFiles,
  readStoredFile,
  renameStoredFile,
  deleteStoredFile,
  fileStatus,
  syncFiles,
} from '../file-client.js';
import { isUnlocked } from '../offline.js';
import { Icon } from './icons';
import { ActionMenu } from './action-menu';
import { Dialog, useUnsavedChanges } from './dialog';
import { getSnapshot, message } from './store';
const fileDate = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' });
function size(bytes: number) {
  if (bytes < 1000) return `${bytes} byte${bytes === 1 ? '' : 's'}`;
  const scale = bytes >= 1e6 ? 1e6 : 1000;
  const amount = (bytes / scale).toLocaleString('en', { maximumFractionDigits: 2 });
  return `${amount} ${scale === 1e6 ? 'MB' : 'KB'}`;
}
export function useFileUploads() {
  const queue = useRef<File[]>([]);
  const [remaining, setRemaining] = useState(0);
  const [failures, setFailures] = useState<string[]>([]);
  useUnsavedChanges(remaining > 0);
  useEffect(
    () => () => {
      queue.current = [];
    },
    [],
  );
  async function add(files: File[]) {
    if (!files.length || queue.current.length || !isUnlocked()) return;
    const { epoch } = getSnapshot();
    const failed: string[] = [];
    queue.current = files;
    setFailures([]);
    setRemaining(files.length);
    while (queue.current.length) {
      const file = queue.current[0];
      try {
        await addFile(file);
      } catch (e) {
        failed.push(`Could not add “${file.name}”. ${message(e)}`);
      }
      if (!isUnlocked() || getSnapshot().epoch !== epoch) return;
      queue.current.shift();
      setRemaining(queue.current.length);
    }
    setFailures(failed);
  }
  return { add, remaining, failures, dismiss: () => setFailures([]) };
}
export function Files({ uploads }: { uploads: ReturnType<typeof useFileUploads> }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof listFiles>> | null>(null),
    [query, setQuery] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [retrying, setRetrying] = useState(false),
    [drag, setDrag] = useState(false),
    [preview, setPreview] = useState<{ url: string; name: string; failed?: boolean } | null>(null),
    [edit, setEdit] = useState<{
      id: string;
      changeId: string;
      name: string;
      remove: boolean;
    } | null>(null);
  const input = useRef<HTMLInputElement>(null),
    alive = useRef(true),
    urls = useRef(new Set<string>()),
    revision = useRef(0),
    working = useRef(false);
  async function refresh() {
    const r = ++revision.current;
    try {
      const next = await listFiles();
      if (alive.current && isUnlocked() && r === revision.current) setData(next);
    } catch (e) {
      if (alive.current) setError(message(e));
    }
  }
  useEffect(() => {
    alive.current = true;
    void refresh();
    window.addEventListener('taskpath-files', refresh);
    return () => {
      alive.current = false;
      revision.current++;
      window.removeEventListener('taskpath-files', refresh);
      for (const url of urls.current) URL.revokeObjectURL(url);
      urls.current.clear();
    };
  }, []);
  async function action(fn: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError('');
    try {
      await fn();
      if (alive.current) await refresh();
    } catch (e) {
      if (alive.current) setError(message(e));
    } finally {
      working.current = false;
      if (alive.current) setBusy(false);
    }
  }
  const quota = data?.quota;
  const uploadsDisabled = quota?.maxFileBytes === 0;
  const localBytes = data?.files.reduce((sum, f) => sum + (f.cached ? f.bytes : 0), 0) ?? 0;
  const deletions = data?.deletions.length ?? 0;
  const pendingUploads = data?.files.some((file) => file.pending === 'upload');
  const adding = uploads.remaining > 0;
  async function retry() {
    setRetrying(true);
    setError('');
    try {
      await syncFiles({ afterCurrent: true });
      if (alive.current) await refresh();
    } finally {
      if (alive.current) setRetrying(false);
    }
  }
  function upload(files: File[]) {
    if (uploadsDisabled) return setError('Uploads are disabled for this account.');
    if (adding) return setError('Wait for the current files to finish saving, then try again.');
    setError('');
    void uploads.add(files);
  }
  async function open(id: string, view: boolean) {
    const file = await readStoredFile(id);
    try {
      if (!alive.current || !isUnlocked()) return;
      if (view && !file.imageType) throw new Error('This format is download-only.');
      const url = URL.createObjectURL(
        new Blob([file.bytes], {
          type: view ? file.imageType! : 'application/octet-stream',
        }),
      );
      urls.current.add(url);
      if (view) setPreview({ url, name: file.details.name });
      else {
        const a = document.createElement('a');
        a.href = url;
        a.download = file.details.name;
        a.click();
        setTimeout(() => {
          URL.revokeObjectURL(url);
          urls.current.delete(url);
        }, 30000);
      }
    } finally {
      file.bytes.fill(0);
    }
  }
  const files =
    data?.files
      .filter((f) =>
        f.details.name
          .normalize('NFC')
          .toLocaleLowerCase()
          .includes(query.normalize('NFC').toLocaleLowerCase()),
      )
      .sort(
        (a, b) =>
          b.envelope.createdAt.localeCompare(a.envelope.createdAt) ||
          a.envelope.fileId.localeCompare(b.envelope.fileId),
      ) || [];
  const closePreview = () => {
    if (preview) {
      URL.revokeObjectURL(preview.url);
      urls.current.delete(preview.url);
    }
    setPreview(null);
  };
  const attention = !!(error || data?.error || uploads.failures.length);
  const progress = !data
    ? 'Loading files…'
    : adding
      ? 'Saving files on this device. Keep this page open until they finish.'
      : pendingUploads
        ? 'Keep the original files until uploads finish.'
        : deletions
          ? `${deletions} deletion${deletions === 1 ? '' : 's'} waiting to sync`
          : '';
  return (
    <section
      id="files-view"
      tabIndex={-1}
      aria-label="Encrypted files"
      className={drag ? 'files-dragover' : ''}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDrag(true);
        }
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        upload([...e.dataTransfer.files]);
      }}
    >
      <header className="files-heading">
        <div>
          <h2>Files</h2>
          <p>
            <Icon name="lock" /> Encrypted on this device before upload.
          </p>
        </div>
        <button
          className="primary-button"
          disabled={busy || adding || uploadsDisabled}
          onClick={() => input.current?.click()}
        >
          <Icon name="upload" /> Upload files
        </button>
        <input
          type="file"
          ref={input}
          multiple
          hidden
          onChange={(e) => {
            upload([...(e.target.files || [])]);
            e.target.value = '';
          }}
        />
        <button
          className="file-sync-button"
          disabled={retrying}
          aria-busy={retrying}
          onClick={() => void retry()}
        >
          <Icon name="sync" /> {retrying ? 'Syncing…' : 'Retry sync'}
        </button>
      </header>
      <div className="files-toolbar">
        <label className="files-search">
          <Icon name="search" />
          <input
            type="search"
            aria-label="Search files"
            placeholder="Search filenames"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {data && (
          <div className="files-usage">
            <p>
              <span>{size(localBytes)} on this device</span>
              <span className="storage-separator"> · </span>
              {quota ? (
                <>
                  <span>
                    {size(quota.usedBytes)} of {size(quota.quotaBytes)} synced
                  </span>
                  {' · '}
                  <span>
                    {uploadsDisabled ? 'Uploads disabled' : `${size(quota.maxFileBytes)} per file`}
                  </span>
                  {quota.usedBytes > quota.quotaBytes && <strong> · Over quota</strong>}
                </>
              ) : (
                <span>Connect to check storage limits.</span>
              )}
            </p>
            {quota && quota.quotaBytes > 0 && (
              <meter
                aria-label="Synced storage"
                aria-valuetext={`${size(quota.usedBytes)} of ${size(quota.quotaBytes)}`}
                max={quota.quotaBytes}
                value={Math.min(quota.usedBytes, quota.quotaBytes)}
              />
            )}
          </div>
        )}
      </div>
      <div className="files-status" role="status" data-error={attention}>
        {uploads.failures.length > 0 && (
          <div className="file-failures">
            <span>{uploads.failures.join('\n')}</span>
            <button
              type="button"
              className="icon-button"
              aria-label="Dismiss file errors"
              onClick={uploads.dismiss}
            >
              <Icon name="x" />
            </button>
          </div>
        )}
        {error && !edit && <p>{error}</p>}
        {data?.error && <p>{data.error}</p>}
        {progress && <p>{progress}</p>}
      </div>
      <div className="files-list">
        {files.map((f) => (
          <article
            className="file-row"
            key={f.envelope.fileId}
            aria-labelledby={`file-name-${f.envelope.fileId}`}
          >
            <span className="file-type" aria-hidden="true">
              {f.details.name.match(/\.([a-z0-9]{1,4})$/i)?.[1].toUpperCase() ?? (
                <Icon name="files" />
              )}
            </span>
            <div className="file-info">
              <h3 id={`file-name-${f.envelope.fileId}`} dir="auto">
                {f.details.name}
              </h3>
              <p>
                <span>
                  {size(f.bytes)} · {fileDate.format(new Date(f.envelope.createdAt))}
                </span>
                <span className="file-state" data-error={!!f.error || 'unreadable' in f}>
                  <Icon
                    name={
                      f.error || 'unreadable' in f
                        ? 'info'
                        : f.pending || !f.cached
                          ? 'sync'
                          : 'check-circle'
                    }
                  />
                  {'unreadable' in f ? 'Cannot open this file' : fileStatus(f)}
                </span>
              </p>
            </div>
            <div className="file-actions">
              {['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(f.details.type) && (
                <button
                  className="file-action-button"
                  disabled={busy || !f.cached || 'unreadable' in f}
                  onClick={() => void action(() => open(f.envelope.fileId, true))}
                >
                  <Icon name="eye" /> Preview
                </button>
              )}
              <button
                className="file-action-button"
                disabled={busy || !f.cached || 'unreadable' in f}
                onClick={() => void action(() => open(f.envelope.fileId, false))}
              >
                <Icon name="download" /> Download
              </button>
              <ActionMenu
                key={f.envelope.metadata.changeId}
                label={'More options for ' + f.details.name}
                triggerClassName="file-menu-trigger"
                popupClassName="file-menu-popover"
              >
                <button
                  type="button"
                  role="menuitem"
                  disabled={busy || 'unreadable' in f}
                  onClick={() => {
                    setError('');
                    setEdit({
                      id: f.envelope.fileId,
                      changeId: f.envelope.metadata.changeId,
                      name: f.details.name,
                      remove: false,
                    });
                  }}
                >
                  <Icon name="edit" /> Rename
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="danger"
                  disabled={busy}
                  onClick={() => {
                    setError('');
                    setEdit({
                      id: f.envelope.fileId,
                      changeId: f.envelope.metadata.changeId,
                      name: f.details.name,
                      remove: true,
                    });
                  }}
                >
                  <Icon name="trash" />
                  {f.pending === 'upload' ? 'Discard' : 'Delete'}
                </button>
              </ActionMenu>
            </div>
          </article>
        ))}
        {data && !files.length && (
          <p className="files-empty">
            <Icon name={query ? 'search' : 'files'} />
            {query
              ? 'No matching files.'
              : uploadsDisabled
                ? 'No files yet. Uploads are disabled for this account.'
                : !quota
                  ? 'No files saved on this device.'
                  : 'Drop files here or choose Upload files.'}
          </p>
        )}
      </div>
      {preview && (
        <Dialog
          id="file-preview"
          title={preview.name}
          className="file-preview"
          onClose={closePreview}
        >
          {preview.failed ? (
            <>
              <p className="form-error" role="alert">
                This image cannot be displayed.
              </p>
              <a className="secondary-button" href={preview.url} download={preview.name}>
                Download original
              </a>
            </>
          ) : (
            <img
              alt={preview.name}
              src={preview.url}
              onError={() => setPreview({ ...preview, failed: true })}
            />
          )}
        </Dialog>
      )}
      {edit && (
        <Dialog
          id="file-action"
          title={edit.remove ? 'Delete file' : 'Rename file'}
          className="file-action-dialog"
          onClose={() => {
            setError('');
            setEdit(null);
          }}
          busy={busy}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const name = String(new FormData(e.currentTarget).get('name'));
              void action(async () => {
                if (edit.remove) await deleteStoredFile(edit.id, edit.changeId);
                else await renameStoredFile(edit.id, name, edit.changeId);
                if (alive.current) setEdit(null);
              });
            }}
          >
            <p>
              {edit.remove
                ? `Permanently delete “${edit.name}”? This cannot be undone.`
                : 'Choose a filename.'}
            </p>
            {!edit.remove && (
              <input
                name="name"
                aria-label="Filename"
                defaultValue={edit.name}
                maxLength={255}
                readOnly={busy}
                autoFocus
              />
            )}
            {error && <p role="alert">{error}</p>}
            <div className="dialog-actions">
              <button type="button" className="secondary-button" data-dialog-close disabled={busy}>
                Cancel
              </button>
              <button className="primary-button" disabled={busy}>
                {edit.remove ? 'Delete permanently' : 'Save'}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </section>
  );
}
