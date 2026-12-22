import type { ReactNode } from 'react';
import type { Board, Route } from '../types.js';
import type { TaskSelection } from '../search.js';
import { deadlineCounts } from '../stats.js';
import { Icon } from './icons';
import { BrandMark } from './brand';
import { Select } from './pickers';
import { navigate } from './store';
import { WorkspaceMenu, type WorkspaceOption } from './workspace-menu';
export function WorkspaceHeader({
  board,
  reviewTasks,
  route,
  tags,
  greeting,
  week,
  theme,
  createTask,
  options,
  openSearch,
  syncStatus,
}: {
  syncStatus: ReactNode;
  openSearch: () => void;
  board: Board | null;
  reviewTasks: (selection: TaskSelection) => void;
  route: Route;
  tags: string[];
  greeting: string;
  week: string;
  theme: () => void;
  createTask: () => void;
  options: WorkspaceOption[];
}) {
  const filtered = !!route.tag || route.category !== 'all';
  const { overdue, dueToday } =
    board && route.view === 'board' && !route.focus
      ? deadlineCounts(board.tasks, board.day, route)
      : { overdue: 0, dueToday: 0 };
  return (
    <header
      className={
        route.view === 'board' || route.view === 'archive' ? 'app-header' : 'app-header inline-add'
      }
    >
      <div className="app-heading">
        <h1>
          <BrandMark />
          taskpath<span>.</span>
        </h1>
        <span id="week-label" className="week-label text-[12px] text-muted whitespace-nowrap">
          <Icon name="calendar" />
          {week}
        </span>
        <span
          id="greeting"
          className="week-label text-[12px] text-muted whitespace-nowrap"
          title={greeting}
        >
          {greeting}
        </span>
      </div>
      <div className="workspace-sync">{syncStatus}</div>
      <button
        id="theme-toggle"
        className="icon-button theme-toggle"
        aria-label="Choose theme"
        title="Theme and font"
        onClick={theme}
      >
        <Icon name="palette" />
      </button>
      <WorkspaceMenu options={options} />
      <div className="toolbar" hidden={!board}>
        <div className="search-group" hidden={route.view === 'files'}>
          <button
            id="open-search"
            type="button"
            className="search"
            aria-label="Search all tasks"
            aria-keyshortcuts="/"
            onClick={openSearch}
          >
            <Icon name="search" />
            <span>
              Search<span className="search-object"> tasks</span>…
            </span>
            <kbd>/</kbd>
          </button>
          {(overdue > 0 || dueToday > 0) && (
            <div className="deadlines" role="group" aria-label="Open tasks by due date">
              {overdue > 0 && (
                <button
                  type="button"
                  className="overdue"
                  onClick={() => reviewTasks({ due: 'overdue' })}
                >
                  <Icon name="info" />
                  {overdue} overdue
                </button>
              )}
              {dueToday > 0 && (
                <button type="button" onClick={() => reviewTasks({ due: 'today' })}>
                  <Icon name="calendar" />
                  {dueToday} due today
                </button>
              )}
            </div>
          )}
        </div>
        <div className="task-filters" data-category={route.category} data-tagged={!!route.tag}>
          <Select
            id="category-filter"
            label="Filter tasks by category"
            value={route.category}
            options={[
              { value: 'all', label: 'All tasks' },
              { value: 'work', label: 'Work' },
              { value: 'personal', label: 'Personal' },
            ]}
            onChange={(v) => navigate({ category: v as typeof route.category }, true)}
          />
          <Select
            id="tag-filter"
            label="Filter tasks by tag"
            value={route.tag}
            search
            options={[
              { value: '', label: 'All tags' },
              ...tags.map((value) => ({ value, label: value })),
            ]}
            onChange={(tag) => navigate({ tag }, true)}
          />
          {filtered && (
            <button
              type="button"
              className="icon-button clear-filters"
              title="Clear filters"
              aria-label="Clear filters"
              onClick={() => {
                navigate({ category: 'all', tag: '' }, true);
                document.getElementById('category-filter')?.focus({ preventScroll: true });
              }}
            >
              <Icon name="x" />
            </button>
          )}
          {route.view === 'board' && (
            <button
              id="focus-today"
              className="secondary-button"
              aria-label="Focus Today"
              title={route.focus === 'today' ? 'Show the full board' : 'Focus Today'}
              aria-pressed={route.focus === 'today'}
              onClick={() => navigate({ focus: route.focus === 'today' ? undefined : 'today' })}
            >
              <Icon name="focus" />
              <span>{route.focus === 'today' ? 'Full board' : 'Focus Today'}</span>
            </button>
          )}
        </div>
        <button
          id="new-task"
          className="primary-button"
          aria-label="New task"
          aria-keyshortcuts="N"
          title="New task (N)"
          hidden={route.view === 'archive'}
          onClick={createTask}
        >
          <Icon name="plus" />
          New task
        </button>
      </div>
    </header>
  );
}
