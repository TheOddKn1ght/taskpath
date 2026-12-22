import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Route, Status } from '../../types.js';
import { TITLE_LIMIT } from '../../offline-model.js';
import { useUnsavedChanges } from '../dialog';
import { Icon } from '../icons';
import { columns, mutate, message } from '../store';

type Entry = { title: string; busy: boolean; error: string };
const emptyEntry: Entry = { title: '', busy: false, error: '' };
type Entries = Partial<Record<Status, Entry>>;
const EntriesContext = createContext<{
  entries: Entries;
  update: (column: Status, value: Entry) => void;
} | null>(null);

// Keep drafts through navigation without rerendering every card on each keystroke.
export function QuickEntryProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<Entries>({});
  useUnsavedChanges(Object.values(entries).some((entry) => !!entry.title.trim()));
  function update(column: Status, value: Entry) {
    setEntries((current) => ({ ...current, [column]: value }));
  }
  return <EntriesContext.Provider value={{ entries, update }}>{children}</EntriesContext.Provider>;
}

export function QuickAdd({
  status,
  route,
  notify,
}: {
  status: Status;
  route: Route;
  notify: (s: string) => void;
}) {
  const { entries, update } = useContext(EntriesContext)!;
  const { title, busy, error: saveError } = entries[status] ?? emptyEntry;
  const tooLong = title.trim().length > TITLE_LIMIT;
  const error = tooLong ? `Shorten the title to ${TITLE_LIMIT} characters or fewer.` : saveError;
  const [open, setOpen] = useState(!!title);
  const saving = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const focusRequested = useRef<'open' | 'save' | 'cancel' | null>(null);
  useLayoutEffect(() => {
    if (busy || !focusRequested.current) return;
    const request = focusRequested.current;
    focusRequested.current = null;
    if (request === 'cancel') trigger.current?.focus();
    else if (
      request === 'open' ||
      document.activeElement === document.body ||
      input.current?.form?.contains(document.activeElement)
    )
      input.current?.focus();
  }, [open, busy]);
  function cancel() {
    if (saving.current || busy) return;
    focusRequested.current = 'cancel';
    update(status, emptyEntry);
    setOpen(false);
  }
  return (
    <div className="quick-add-container">
      <button
        ref={trigger}
        type="button"
        className="quick-add-trigger"
        hidden={open}
        aria-expanded={open}
        onClick={() => {
          focusRequested.current = 'open';
          setOpen(true);
        }}
      >
        <Icon name="plus" /> Add task
      </button>
      {open && (
        <form
          className="quick-add"
          data-status={status}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault();
            if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.stopPropagation();
              cancel();
            }
          }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (saving.current || busy) return;
            if (tooLong) {
              input.current?.focus();
              return;
            }
            saving.current = true;
            focusRequested.current = 'save';
            update(status, { title, busy: true, error: '' });
            try {
              const result = await mutate('/api/tasks', 'POST', {
                title: title.trim(),
                status,
                category: route.category === 'work' ? 'work' : 'personal',
                tags: route.tag ? [route.tag] : [],
              });
              update(status, emptyEntry);
              notify(`Task added to ${columns[result.task.status]}.`);
            } catch (e) {
              update(status, { title, busy: false, error: message(e) });
            } finally {
              saving.current = false;
            }
          }}
        >
          <input
            ref={input}
            aria-label={'Quick add task to ' + columns[status]}
            aria-describedby={error ? `quick-add-error-${status}` : undefined}
            aria-invalid={tooLong}
            placeholder="What needs doing?"
            required
            autoComplete="off"
            value={title}
            onChange={(e) => update(status, { title: e.target.value, busy: false, error: '' })}
            disabled={busy}
          />
          <button
            type="button"
            className="icon-button"
            disabled={busy}
            onClick={cancel}
            aria-label={'Cancel quick add to ' + columns[status]}
          >
            <Icon name="x" />
          </button>
          <button
            className="icon-button"
            aria-label={'Save task to ' + columns[status]}
            disabled={busy}
          >
            <Icon name="arrow-right" />
          </button>
        </form>
      )}
      {error && (
        <p id={`quick-add-error-${status}`} className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
