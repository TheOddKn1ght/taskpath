import { availableTags } from '../tags.js';
import {
  Fragment,
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { dateLabel, dueLabel, relativeDay, reminderStateLabel } from '../dates.js';
import type { Board, Task } from '../types.js';
import {
  createSearchIndex,
  emptySearch,
  noteSnippet,
  searchTasks,
  type MatchRange,
  type SearchState,
} from '../search.js';
import { Dialog } from './dialog';
import { Select } from './pickers';
import { Icon } from './icons';
import { columns } from './store';

const pageSize = 50;

function Highlight({ text, ranges }: { text: string; ranges: MatchRange[] }) {
  let end = 0;
  const chunks = ranges.map(([a, b], i) => {
    const prefix = text.slice(end, a);
    end = b;
    return (
      <Fragment key={i}>
        {prefix}
        <mark>{text.slice(a, b)}</mark>
      </Fragment>
    );
  });
  return (
    <>
      {chunks}
      {text.slice(end)}
    </>
  );
}
const ResultDetails = memo(function ResultDetails({
  task,
  board,
  approximate,
}: {
  task: Task;
  board: Board;
  approximate: boolean;
}) {
  const inactive = task.status === 'done' || !!task.archivedAt;
  const overdue = task.dueDate && task.dueDate < board.day && !inactive;
  return (
    <span className="task-search-meta">
      <span>
        {columns[task.status]} · {task.category === 'work' ? 'Work' : 'Personal'}
      </span>
      {task.archivedAt && <span className="search-archive-badge">Archived</span>}
      {approximate && <span>Similar match</span>}
      {task.dueDate && (
        <time dateTime={task.dueDate} className={overdue ? 'overdue' : undefined}>
          <Icon name="calendar" />
          {dueLabel(task.dueDate, board.day, !inactive)}
        </time>
      )}
      {task.schedule && (
        <time dateTime={task.schedule.start} title={`Scheduled in ${board.timezone}`}>
          <Icon name="clock" />
          <span className="sr-only">Scheduled </span>
          {relativeDay(task.schedule.start.slice(0, 10), board.day)} ·{' '}
          {task.schedule.start.slice(11)}
        </time>
      )}
      {task.reminderAt && (
        <time dateTime={task.reminderAt} title="Reminder in device time">
          <Icon name={task.reminderDismissedAt || inactive ? 'bell-off' : 'bell'} />
          <span>
            <span className="sr-only">Reminder </span>
            {dateLabel(task.reminderAt)}
            {reminderStateLabel(task)}
          </span>
        </time>
      )}
    </span>
  );
});

export function TaskSearch({
  board,
  initialState,
  close,
  openTask,
  suspended,
  syncComplete,
  notice,
  review = false,
}: {
  board: Board;
  initialState: SearchState;
  close: () => void;
  openTask: (t: Task) => void;
  suspended: boolean;
  syncComplete: boolean;
  notice?: ReactNode;
  review?: boolean;
}) {
  const [state, change] = useState(initialState);
  useEffect(() => {
    change(initialState);
    setLimit(pageSize);
    setSelected(null);
    scroll.current = 0;
  }, [initialState]);
  const [indexCache] = useState(createSearchIndex);
  const [limit, setLimit] = useState(pageSize),
    [selected, setSelected] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const list = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null),
    filters = useRef<HTMLButtonElement>(null),
    scroll = useRef(0);
  const rememberScroll = () => {
    if (list.current) scroll.current = list.current.scrollTop;
  };
  const open = (task: Task) => {
    rememberScroll();
    openTask(task);
  };
  const dismiss = () => {
    rememberScroll();
    close();
  };
  const results = useMemo(
    () => (suspended ? [] : searchTasks(board.tasks, state, board, indexCache)),
    [board, state, suspended, indexCache],
  );
  const visible = results.slice(0, limit);
  const active = visible.findIndex((r) => r.task.id === selected);
  const index = active >= 0 ? active : 0;
  const resetScroll = () => {
    scroll.current = 0;
    if (list.current) list.current.scrollTop = 0;
  };
  const patch = (s: Partial<SearchState>) => {
    if (!filtersOpen || s.query !== undefined) resetScroll();
    setLimit(pageSize);
    setSelected(null);
    change({ ...state, ...s });
  };
  const clearFilters = (keepQuery: boolean) => {
    patch({ ...emptySearch(), query: keepQuery ? state.query : '' });
    if (keepQuery) setFiltersOpen(false);
    input.current?.focus();
  };
  const selectResult = (next: number, focus: boolean) => {
    const id = results[next].task.id;
    if (next >= limit) flushSync(() => setLimit(limit + pageSize));
    setSelected(id);
    const option = document.getElementById('search-result-' + id);
    if (focus) option?.focus({ preventScroll: true });
    option?.scrollIntoView({ block: 'nearest' });
  };
  const navigate = (e: KeyboardEvent) => {
    if (
      e.nativeEvent.isComposing ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      e.shiftKey ||
      !visible.length
    )
      return;
    const inQuery = e.currentTarget === input.current;
    if (e.key === 'Enter' && inQuery) {
      e.preventDefault();
      open(visible[index].task);
      return;
    }
    let next;
    if (e.key === 'ArrowDown') next = (active + 1) % results.length;
    else if (e.key === 'ArrowUp') next = index === 0 ? visible.length - 1 : index - 1;
    else if (!inQuery && e.key === 'Home') next = 0;
    else if (!inQuery && e.key === 'End') next = visible.length - 1;
    else return;
    e.preventDefault();
    selectResult(next, !inQuery);
  };
  useLayoutEffect(() => {
    if (!suspended && list.current) list.current.scrollTop = scroll.current;
  }, [suspended]);
  if (suspended) return null;
  const tags = filtersOpen ? [...new Set([...state.tags, ...availableTags(board)])].sort() : [];
  const chips: { key: string; text: string; clear: () => void }[] = [];
  const optionLabels = {
    scope: { all: 'All tasks', active: 'On board', open: 'Open', archived: 'Archived' },
    status: { all: 'All columns', ...columns },
    category: { all: 'All categories', work: 'Work', personal: 'Personal' },
    due: {
      any: 'Any due date',
      overdue: 'Overdue',
      today: 'Due today',
      week: 'Due this week',
      none: 'No due date',
    },
    reminder: {
      any: 'Any reminder',
      scheduled: 'Not dismissed',
      yes: 'Has reminder',
      no: 'No reminder',
    },
  };
  for (const key of ['scope', 'status', 'category', 'due', 'reminder'] as const) {
    if (state[key] !== emptySearch()[key])
      chips.push({
        key,
        text: (optionLabels[key] as Record<string, string>)[state[key]],
        clear: () => patch({ [key]: emptySearch()[key] }),
      });
  }
  for (const tag of state.tags)
    chips.push({
      key: 'tag:' + tag,
      text: '#' + tag,
      clear: () => patch({ tags: state.tags.filter((t) => t !== tag) }),
    });
  return (
    <Dialog
      id="task-search-dialog"
      fitViewport
      title={review ? 'Review tasks' : 'Search tasks'}
      focusInput={!review}
      className="task-search-dialog"
      onClose={dismiss}
    >
      <div className="task-search-controls">
        <div className="task-search-field">
          <Icon name="search" />
          <input
            ref={input}
            id="search"
            type="text"
            inputMode="search"
            enterKeyHint="search"
            placeholder="Title, notes, or tag"
            aria-label="Search all tasks"
            autoFocus={!review}
            autoComplete="off"
            spellCheck={false}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={true}
            aria-controls="task-search-results"
            aria-activedescendant={active >= 0 ? 'search-result-' + selected : undefined}
            value={state.query}
            onChange={(e) => patch({ query: e.target.value })}
            onKeyDown={navigate}
          />
          {state.query && (
            <button
              className="icon-button"
              aria-label="Clear search"
              onClick={() => {
                patch({ query: '' });
                input.current?.focus();
              }}
            >
              <Icon name="x" />
            </button>
          )}
        </div>
        <div className="task-search-tools">
          <span role="status" aria-live="polite">
            {results.length} {results.length === 1 ? 'result' : 'results'}
          </span>
          <button
            ref={filters}
            className="secondary-button"
            aria-expanded={filtersOpen}
            aria-controls={filtersOpen ? 'task-search-filters' : undefined}
            onClick={() => {
              resetScroll();
              setFiltersOpen(!filtersOpen);
            }}
          >
            Filters{chips.length ? ` (${chips.length})` : ''}
            <Icon name="chevron-down" />
          </button>
          {(chips.length > 0 || state.query) && (
            <button className="subtle-button" onClick={() => clearFilters(false)}>
              Clear all
            </button>
          )}
        </div>
      </div>
      {notice}
      <div className="task-search-scroll" ref={list}>
        {filtersOpen && (
          <div id="task-search-filters" className="task-search-filters">
            {(['scope', 'status', 'category', 'due', 'reminder'] as const).map((key) => (
              <label key={key}>
                {
                  {
                    scope: 'Include',
                    status: 'Column',
                    category: 'Category',
                    due: 'Due date',
                    reminder: 'Reminder',
                  }[key]
                }
                <Select
                  id={'search-filter-' + key}
                  label={'Search ' + key}
                  value={state[key]}
                  options={Object.entries(optionLabels[key]).map(([value, label]) => ({
                    value,
                    label,
                  }))}
                  onChange={(value) => patch({ [key]: value })}
                />
              </label>
            ))}
            <fieldset className="task-search-tags">
              <legend>Tags · match all selected</legend>
              {tags.length ? (
                tags.map((tag) => (
                  <label key={tag}>
                    <input
                      type="checkbox"
                      checked={state.tags.includes(tag)}
                      onChange={(e) =>
                        patch({
                          tags: e.target.checked
                            ? [...state.tags, tag]
                            : state.tags.filter((t) => t !== tag),
                        })
                      }
                    />
                    {tag}
                  </label>
                ))
              ) : (
                <span>No tags yet.</span>
              )}
            </fieldset>
          </div>
        )}
        {!!chips.length && (
          <div className="task-search-chips">
            {chips.map((chip) => (
              <button
                key={chip.key}
                className="tag-chip"
                aria-label={'Remove filter ' + chip.text}
                onClick={() => {
                  chip.clear();
                  filters.current?.focus();
                }}
              >
                {chip.text}
                <Icon name="x" />
              </button>
            ))}
          </div>
        )}
        {!syncComplete && (
          <p className="task-search-hint" role="status">
            Results cover downloaded tasks. More may appear as sync completes.
          </p>
        )}
        {!review && (
          <p className="task-search-hint">
            Use quotes for an exact phrase. Minor typos still match.
          </p>
        )}
        <div
          id="task-search-results"
          role="listbox"
          aria-label="Matching tasks"
          onKeyDown={navigate}
        >
          {visible.map((result, i) => {
            const t = result.task,
              snippet = noteSnippet(t.notes, result.notes);
            return (
              <button
                key={t.id}
                id={'search-result-' + t.id}
                className="task-search-result"
                role="option"
                aria-selected={i === active}
                aria-posinset={i + 1}
                aria-setsize={results.length}
                tabIndex={i === index ? 0 : -1}
                onFocus={() => setSelected(t.id)}
                onClick={() => open(t)}
              >
                <strong>
                  <Highlight text={t.title} ranges={result.title} />
                </strong>
                {snippet.text && (
                  <span className="task-search-snippet">
                    {snippet.before ? '…' : ''}
                    <Highlight text={snippet.text} ranges={snippet.ranges} />
                    {snippet.after ? '…' : ''}
                  </span>
                )}
                <ResultDetails task={t} board={board} approximate={result.approximate} />
                {!!t.tags.length && (
                  <span className="task-search-result-tags">
                    {t.tags.map((tag, j) => (
                      <span key={tag}>
                        #<Highlight text={tag} ranges={result.tags[j]} />
                      </span>
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {!results.length && (
          <div className="task-search-empty">
            {board.tasks.some((t) => !t.deletedAt) ? (
              <>
                <strong>No matching tasks</strong>
                {chips.length ? (
                  <button className="secondary-button" onClick={() => clearFilters(true)}>
                    {state.query ? 'Search without filters' : 'Clear filters'}
                  </button>
                ) : (
                  <p>Try fewer words or check the spelling.</p>
                )}
              </>
            ) : (
              <>
                <strong>No tasks yet</strong>
                <p>Create a task to find it here.</p>
              </>
            )}
          </div>
        )}
        {results.length > limit && (
          <button
            className="secondary-button search-more"
            onClick={() => selectResult(limit, true)}
          >
            Show more
          </button>
        )}
      </div>
    </Dialog>
  );
}
