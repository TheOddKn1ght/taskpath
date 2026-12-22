import { useEffect, useRef, useState } from 'react';
import { isUnlocked, offlineRequest } from '../offline.js';
import type { Board } from '../types.js';
import { Dialog } from './dialog';
import { Icon } from './icons';
import { message } from './store';

// Keep object URLs alive briefly after the dialog closes. Revoke them immediately on lock.
export function useDownload(day?: string) {
  const alive = useRef(true);
  const urls = useRef(new Set<string>());
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      for (const url of urls.current) URL.revokeObjectURL(url);
      urls.current.clear();
    };
  }, []);

  return async (format: 'markdown' | 'json') => {
    const markdown = format === 'markdown';
    const result = markdown
      ? await offlineRequest('/api/export?format=markdown')
      : await offlineRequest('/api/export');
    if (!alive.current || !isUnlocked()) return;
    const url = URL.createObjectURL(
      new Blob([typeof result === 'string' ? result : JSON.stringify(result, null, 2)], {
        type: markdown ? 'text/markdown;charset=utf-8' : 'application/json',
      }),
    );
    urls.current.add(url);
    const a = document.createElement('a');
    a.href = url;
    a.download = `taskpath-${day || 'export'}.${markdown ? 'md' : 'json'}`;
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      urls.current.delete(url);
    }, 1000);
  };
}

export function ExportDialog({
  board,
  syncComplete,
  download,
  close,
}: {
  board: Board;
  syncComplete: boolean;
  download: ReturnType<typeof useDownload>;
  close: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const archived = board.tasks.filter((task) => task.archivedAt).length;
  async function save(format: 'markdown' | 'json') {
    if (busy || !syncComplete) return;
    setError('');
    setBusy(true);
    try {
      await download(format);
      close();
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  }
  return (
    <Dialog id="export-dialog" title="Export tasks" onClose={close} busy={busy}>
      <p className="export-warning">
        <Icon name="info" />
        <span>
          <strong>The download is unencrypted.</strong> Anyone with the file can read your tasks and
          notes.
        </span>
      </p>
      <p>
        {syncComplete ? (
          <>
            Includes all tasks on this device, even those hidden by filters. Excludes files and
            previous versions.
          </>
        ) : (
          'Wait for the first task download to finish before exporting.'
        )}
      </p>
      {syncComplete && (
        <p className="export-scope">
          {board.tasks.length - archived} on board · {archived} archived
        </p>
      )}
      <div className="export-choices">
        <button
          type="button"
          disabled={busy || !syncComplete}
          aria-label="Download Markdown"
          onClick={() => save('markdown')}
          aria-describedby="markdown-contents"
        >
          <Icon name="download" />
          <strong>Download Markdown</strong>
          <span id="markdown-contents">
            A checklist with notes, tags and dates. Import up to 500 tasks and 256 KB at a time.
          </span>
        </button>
        <button
          type="button"
          disabled={busy || !syncComplete}
          aria-label="Download JSON"
          onClick={() => save('json')}
          aria-describedby="json-contents"
        >
          <Icon name="download" />
          <strong>Download JSON</strong>
          <span id="json-contents">
            Detailed records including IDs and tracked time. Taskpath can’t import JSON.
          </span>
        </button>
      </div>
      {busy && <p role="status">Preparing download…</p>}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </Dialog>
  );
}
