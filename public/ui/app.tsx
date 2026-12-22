import { TagManager } from './tags';
import { availableTags } from '../tags.js';
import { HistoryDialog, AutoLockDialog } from './recovery';
import { TaskSearch } from './search';
import { emptySearch, selectionSearch, type TaskSelection, type SearchState } from '../search.js';
import { WorkspaceNav } from './workspace-nav';
import { WorkspaceHeader } from './workspace-header';
import { BrandMark } from './brand';
import { Icon } from './icons';
import { ReminderPanel } from './reminders';
import { ArchiveDetails } from './archive-details';
import { DayComplete } from './day-complete';
import { Toast } from './toast';
import { Nickname } from './nickname';
import { getInstallPrompt, subscribeInstall, installApp } from './install';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Task, Status, ArchiveReceipt } from '../types.js';
import { subscribe, getSnapshot, navigate, mutate, move, refresh, message, columns } from './store';
import { isUnlocked, lock, offlineRequest, syncAfterCurrent } from '../offline.js';
import { Auth, PasswordDialog, changeAccount } from './auth';
import { Board, QuickEntryProvider } from './board';
import { Files, useFileUploads } from './files';
import { syncStatus } from './sync-status';
import { Editor } from './editor';
import { Dialog } from './dialog';
import { CalendarView } from './calendar';
import { StatsView } from './stats';
import { TimeTrackingView } from './time-tracking';
import { weekStart } from '../calendar-model.js';
import { ThemeDialog } from './theme';
import { PrivacyCopy, GuideCopy } from './copy';
import { PushDialog } from './push';
import { ImportDialog } from './import';
import { PickerProvider } from './pickers';
import { GREETINGS } from './greetings';
export function App() {
  const state = useSyncExternalStore(subscribe, getSnapshot),
    [publicDialog, setPublicDialog] = useState<'theme' | 'privacy' | null>(null);
  useLayoutEffect(() => {
    document.body.classList.toggle('vault-locked', state.phase !== 'unlocked');
    if (state.phase !== 'unlocked') setPublicDialog(null);
  }, [state.phase, state.epoch]);
  return (
    <>
      {state.phase === 'loading' ? (
        <section id="vault-loading" role="status">
          <h1>
            <BrandMark />
            taskpath<span>.</span>
          </h1>
          <p className="loading-status">
            <span className="loading-spinner" />
            Opening your workspace…
          </p>
        </section>
      ) : state.phase === 'locked' ? (
        <Auth theme={() => setPublicDialog('theme')} privacy={() => setPublicDialog('privacy')} />
      ) : (
        <PickerProvider key={state.epoch}>
          <QuickEntryProvider>
            <Workspace
              theme={() => setPublicDialog('theme')}
              privacy={() => setPublicDialog('privacy')}
            />
          </QuickEntryProvider>
        </PickerProvider>
      )}
      {publicDialog === 'theme' && <ThemeDialog close={() => setPublicDialog(null)} />}{' '}
      {publicDialog === 'privacy' && (
        <Dialog id="privacy-dialog" title="Privacy notice" onClose={() => setPublicDialog(null)}>
          <PrivacyCopy />
        </Dialog>
      )}
    </>
  );
}
function Workspace({ theme, privacy }: { theme: () => void; privacy: () => void }) {
  const state = useSyncExternalStore(subscribe, getSnapshot),
    { board, route } = state;
  const uploads = useFileUploads();
  const status = syncStatus(state, navigator.onLine, uploads.remaining, uploads.failures.length);
  const [editor, setEditor] = useState<{
      task: Task | null;
      draft?: Pick<Task, 'title' | 'notes' | 'tags' | 'category'>;
      due?: string;
      scheduledStart?: string;
      status: Status;
    } | null>(null),
    [details, setDetails] = useState<string | null>(null),
    [modal, setModal] = useState<
      | 'tags'
      | 'password'
      | 'nickname'
      | 'push'
      | 'import'
      | 'guide'
      | 'history'
      | 'auto-lock'
      | 'rollover'
      | null
    >(null),
    [toast, setToast] = useState<{
      text: string;
      undo?: () => Promise<void>;
    } | null>(null),
    [collapsed, setCollapsed] = useState(() => {
      try {
        return localStorage.getItem('taskpath-sidebar-collapsed') === 'true';
      } catch {
        return false;
      }
    }),
    [keyboard, setKeyboard] = useState(false),
    [notifications, setNotifications] = useState(() => {
      try {
        return localStorage.getItem('taskpath-notifications') !== 'off';
      } catch {
        return true;
      }
    }),
    [, render] = useState(0);
  const [rolloverDismissed, setRolloverDismissed] = useState('');
  const rollover = board?.rollover || [];
  const rolloverKey =
    (board?.day || '') +
    ':' +
    rollover
      .map((item) => item.id)
      .sort()
      .join(',');
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState(emptySearch);
  const [review, setReview] = useState<SearchState | null>(null);
  const reviewTasks = (selection: TaskSelection) => setReview(selectionSearch(route, selection));
  useEffect(() => {
    if (!route.query) return;
    setReview(null);
    setSearch({
      ...emptySearch(),
      query: route.query,
      scope: route.view === 'archive' ? 'archived' : 'active',
      category: route.category,
      tags: route.tag ? [route.tag] : [],
    });
    setSearchOpen(true);
    navigate({ query: '' }, true);
  }, [route.query, route.view, route.category, route.tag]);
  const install = useSyncExternalStore(subscribeInstall, getInstallPrompt);
  const alive = useRef(true),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    notificationBusy = useRef(false),
    desktopNotifications = useRef(new Set<Notification>()),
    exports = useRef(new Set<string>()),
    greeting = useRef<{ period: string; phrase: string } | null>(null);
  const notify = (text: string, undo?: () => Promise<void>) => {
    if (!alive.current || !isUnlocked()) return;
    clearTimeout(timer.current);
    setToast({ text, undo });
    timer.current = setTimeout(
      () => {
        if (alive.current) setToast(null);
      },
      undo ? 15000 : 5000,
    );
  };
  const run = (fn: () => Promise<unknown>) => void fn().catch((e) => notify(message(e)));
  const edit = (task: Task) => {
    if (task.archivedAt) setDetails(task.id);
    else setEditor({ task, status: task.status });
  };
  useEffect(() => {
    const shortcuts = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || !isUnlocked()) return;
      if (
        document.querySelector(
          'dialog[open], #task-context-menu, .action-menu-popover, .task-card.dragging',
        )
      )
        return;
      if (
        event.altKey ||
        event.repeat ||
        (event.target instanceof Element &&
          event.target.closest(
            'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]',
          ))
      )
        return;
      if (event.ctrlKey || event.metaKey) {
        const undo = document.getElementById('toast-action');
        if (undo && !event.shiftKey && event.key.toLowerCase() === 'z') {
          event.preventDefault();
          undo.click();
        }
        return;
      }
      if (event.key === '?') {
        event.preventDefault();
        setModal('guide');
      } else if (event.key.toLowerCase() === 'n' && getSnapshot().board) {
        event.preventDefault();
        setEditor({
          task: null,
          status: getSnapshot().route.focus === 'today' ? 'today' : 'later',
        });
      } else if (event.key === '/') {
        event.preventDefault();
        if (getSnapshot().route.view !== 'files' && getSnapshot().board) setSearchOpen(true);
        else document.querySelector<HTMLInputElement>('[aria-label="Search files"]')?.focus();
      }
    };
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  }, []);
  useEffect(() => {
    alive.current = true;
    const pref = (e: StorageEvent) => {
      if (e.key === 'taskpath-sidebar-collapsed' || e.key === null) {
        try {
          setCollapsed(localStorage.getItem('taskpath-sidebar-collapsed') === 'true');
        } catch {}
      }
    };
    window.addEventListener('storage', pref);
    return () => {
      alive.current = false;
      for (const notification of desktopNotifications.current) {
        notification.onclick = null;
        notification.close();
      }
      desktopNotifications.current.clear();
      clearTimeout(timer.current);
      for (const url of exports.current) URL.revokeObjectURL(url);
      exports.current.clear();
      window.removeEventListener('storage', pref);
    };
  }, []);
  useEffect(() => {
    let full = innerHeight;
    const update = () => {
      const vp = visualViewport;
      if (!vp) return;
      const editing = document.activeElement?.matches('input,textarea,[contenteditable="true"]');
      if (!editing) full = innerHeight;
      setKeyboard(
        matchMedia('(max-width:760px)').matches &&
          !!editing &&
          vp.scale === 1 &&
          full - vp.height > 120,
      );
    };
    const abort = new AbortController();
    for (const name of ['resize', 'focusin', 'focusout'])
      window.addEventListener(name, update, { signal: abort.signal });
    visualViewport?.addEventListener('resize', update, {
      signal: abort.signal,
    });
    return () => abort.abort();
  }, []);
  useEffect(() => {
    document.body.classList.toggle('files-view', route.view === 'files');
    return () => document.body.classList.remove('files-view');
  }, [route.view]);
  useEffect(() => {
    const context = document.modelContext;
    if (!context?.registerTool) return;
    const lifecycle = new AbortController();
    const register = (tool: WebMCPTool) => {
      try {
        Promise.resolve(context.registerTool(tool, { signal: lifecycle.signal })).catch(() => {});
      } catch {}
    };
    register({
      name: 'list_tasks',
      description: 'Read the tasks in this Taskpath workspace.',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      execute: async () => {
        const b = await offlineRequest('/api/board');
        return { tasks: b.tasks.filter((t) => !t.archivedAt) };
      },
    });
    register({
      name: 'create_task',
      description: 'Create a task and save it to the selected Taskpath column.',
      inputSchema: {
        type: 'object',
        properties: {
          title: { type: 'string', maxLength: 240 },
          status: { type: 'string', enum: Object.keys(columns) },
        },
        required: ['title', 'status'],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, untrustedContentHint: true },
      execute: async (input) => ({
        task: (await mutate('/api/tasks', 'POST', input)).task,
      }),
    });
    register({
      name: 'move_task',
      description: 'Move a saved Taskpath task into Later, This Week, Today, or Done.',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          status: { type: 'string', enum: Object.keys(columns) },
        },
        required: ['id', 'status'],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, untrustedContentHint: true },
      execute: async (input) => {
        if (
          !input ||
          typeof input.id !== 'string' ||
          typeof input.status !== 'string' ||
          !Object.hasOwn(columns, input.status)
        )
          throw new Error('Invalid task or column.');
        await mutate(`/api/tasks/${input.id}`, 'PATCH', {
          status: input.status,
        });
        return { id: input.id, status: input.status };
      },
    });
    return () => {
      lifecycle.abort();
      for (const name of ['list_tasks', 'create_task', 'move_task'])
        try {
          context.unregisterTool?.(name);
        } catch {}
    };
  }, []);
  const viewId =
    route.view === 'archive' || route.view === 'board' ? 'board' : `${route.view}-view`;
  useLayoutEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const view = document.getElementById(viewId);
    const animation = view?.animate(
      [
        { opacity: 0, transform: 'translateY(4px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 160, easing: 'ease-out' },
    );
    return () => animation?.cancel();
  }, [route.view, viewId]);
  const enabled =
    notifications && 'Notification' in window && Notification.permission === 'granted';
  useEffect(() => {
    if (!board) return;
    const upcoming = board.tasks.filter(
      (t) =>
        !t.archivedAt &&
        t.reminderAt &&
        !t.reminderDismissedAt &&
        t.status !== 'done' &&
        t.reminderAt > board.serverTime,
    );
    const timer = upcoming.length
      ? setTimeout(
          () => void refresh(),
          Math.max(
            500,
            Math.min(
              60000,
              Math.min(...upcoming.map((t) => Date.parse(t.reminderAt!))) -
                Date.parse(board.serverTime) +
                100,
            ),
          ),
        )
      : undefined;
    if (board.reminders.length && enabled && !notificationBusy.current) {
      notificationBusy.current = true;
      void (async () => {
        try {
          const { tasks } = await offlineRequest('/api/reminders/claim', 'POST', {});
          if (!alive.current || !isUnlocked() || !tasks.length) return;
          const task = tasks.length === 1 ? tasks[0] : null;
          const n = new Notification('Taskpath reminder', {
            body: 'You have a reminder in Taskpath.',
            tag: task ? 'taskpath-reminder-' + task.reminderToken : 'taskpath-reminders',
            icon: document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]')?.href,
          });
          desktopNotifications.current.add(n);
          n.onclose = () => desktopNotifications.current.delete(n);
          const taskId = task?.id;
          n.onclick = () => {
            window.focus();
            n.close();
            const current = getSnapshot().board?.tasks.find((t) => t.id === taskId);
            if (alive.current && isUnlocked() && current && !document.querySelector('#task-dialog'))
              edit(current);
          };
        } catch {
        } finally {
          notificationBusy.current = false;
        }
      })();
    }
    return () => clearTimeout(timer);
  }, [board, enabled]);
  async function toggleNotifications() {
    if (!('Notification' in window) || !isSecureContext) {
      notify('Desktop notifications are unavailable. In-app reminders still work.');
      return;
    }
    let next = false;
    if (!enabled) {
      const permission =
        Notification.permission === 'default'
          ? await Notification.requestPermission()
          : Notification.permission;
      next = permission === 'granted';
    }
    if (!alive.current) return;
    setNotifications(next);
    try {
      localStorage.setItem('taskpath-notifications', next ? 'on' : 'off');
    } catch {}
    notify(next ? 'Desktop notifications enabled.' : 'Using in-app reminders.');
  }
  async function moveTask(task: Task, status: Status, beforeId?: string | null) {
    const { undoCompletion } = await move(task, status, beforeId);
    if (undoCompletion) {
      notify('Task completed.', async () => {
        await mutate(`/api/tasks/${task.id}`, 'PATCH', undoCompletion);
        const restored = getSnapshot().board?.tasks.find((t) => t.id === task.id);
        if (restored) notify(`Back in ${columns[restored.status]}.`);
      });
    } else if (task.status === 'done' && status !== 'done') {
      notify(`Reopened in ${columns[status]}.`);
    }
  }
  async function remove(task: Task) {
    const { changeId } = await mutate(`/api/tasks/${task.id}`, 'DELETE');
    notify('Task deleted.', async () => {
      await mutate(`/api/tasks/${task.id}/restore`, 'POST', { expectedChangeId: changeId });
      notify('Task restored.');
    });
  }
  function archiveNotice(undo: ArchiveReceipt[]) {
    if (!undo.length) {
      notify('No completed tasks to archive.');
      return;
    }
    notify(undo.length === 1 ? 'Task archived.' : `${undo.length} tasks archived.`, async () => {
      const result = await mutate('/api/tasks/archive-undo', 'POST', {
        undo,
      });
      notify(
        `${result.restored} task${result.restored === 1 ? '' : 's'} restored.${result.skipped ? ` Skipped ${result.skipped} because they changed since archiving.` : ''}`,
      );
    });
  }
  async function archive(task: Task) {
    archiveNotice((await mutate(`/api/tasks/${task.id}/archive`, 'POST')).undo || []);
  }
  async function download(markdown: boolean) {
    const result = markdown
      ? await offlineRequest('/api/export?format=markdown')
      : await offlineRequest('/api/export');
    if (!alive.current || !isUnlocked()) return;
    const url = URL.createObjectURL(
      new Blob([typeof result === 'string' ? result : JSON.stringify(result, null, 2)], {
        type: markdown ? 'text/markdown;charset=utf-8' : 'application/json',
      }),
    );
    exports.current.add(url);
    const a = document.createElement('a');
    a.href = url;
    a.download = `taskpath-${board?.day || 'export'}.${markdown ? 'md' : 'json'}`;
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      exports.current.delete(url);
    }, 1000);
  }
  const period = (() => {
    const hour = new Date().getHours();
    return hour < 6 ? 'night' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  })();
  if (!greeting.current || greeting.current.period !== period) {
    const list = [...GREETINGS.general, ...GREETINGS[period]];
    greeting.current = {
      period,
      phrase: list[Math.floor(Math.random() * list.length)],
    };
  }
  const tags = [
    ...new Set([...(board ? availableTags(board) : []), ...(route.tag ? [route.tag] : [])]),
  ].sort();
  const archived = board?.tasks.find((t) => t.id === details && t.archivedAt);
  const showResults = (searchOpen || !!review) && !editor && !archived;
  const notice = toast && (
    <Toast
      text={toast.text}
      close={() => setToast(null)}
      undo={
        toast.undo
          ? () => {
              setToast(null);
              run(toast.undo!);
            }
          : undefined
      }
    />
  );
  const completed = board?.tasks.filter((t) => !t.archivedAt && t.status === 'done').length || 0;
  const running = board?.tasks.filter((t) => t.timeTracking?.startedAt) ?? [];
  const week = board
    ? (() => {
        const start = new Date(board.week + 'T12:00:00Z'),
          end = new Date(start);
        end.setUTCDate(end.getUTCDate() + 6);
        const format = (d: Date) =>
          d.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            timeZone: 'UTC',
          });
        return `${format(start)} – ${format(end)}`;
      })()
    : 'This week';
  const options = [
    { icon: 'edit', label: 'Manage tags…', disabled: !board, fn: () => setModal('tags') },
    {
      icon: 'restore',
      label: 'Previous task versions…',
      disabled: !board,
      fn: () => setModal('history'),
    },
    {
      icon: 'archive',
      label: `Archive all completed (${completed})`,
      disabled: !completed,
      fn: () =>
        run(async () =>
          archiveNotice((await mutate('/api/tasks/archive-completed', 'POST')).undo || []),
        ),
    },
    {
      divider: true,
      icon: enabled ? 'bell-off' : 'bell',
      label: enabled ? 'Turn off desktop notifications' : 'Enable desktop notifications',
      fn: () => run(toggleNotifications),
    },
    { icon: 'bell', label: 'Background reminders…', fn: () => setModal('push') },
    { icon: 'palette', label: 'Theme and font…', fn: theme },
    {
      icon: 'upload',
      label: 'Import Markdown…',
      disabled: !board,
      fn: () => setModal('import'),
      divider: true,
    },
    {
      icon: 'download',
      label: 'Export Markdown',
      disabled: !board,
      fn: () => run(() => download(true)),
    },
    {
      icon: 'download',
      label: 'Export JSON',
      disabled: !board,
      fn: () => run(() => download(false)),
    },
    ...(install
      ? [
          {
            icon: 'download',
            label: 'Install Taskpath',
            fn: () =>
              run(async () => {
                await installApp();
              }),
          },
        ]
      : []),
    { icon: 'help', label: 'How it works', fn: () => setModal('guide') },
    { icon: 'user', label: 'User ID and nickname…', fn: () => setModal('nickname'), divider: true },
    { icon: 'lock', label: 'Automatic locking…', fn: () => setModal('auto-lock') },
    { icon: 'switch', label: 'Switch account', fn: () => run(changeAccount) },
    { icon: 'key', label: 'Change password…', fn: () => setModal('password') },
    { icon: 'lock', label: 'Lock', fn: () => run(lock) },
  ];
  return (
    <>
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          const target = document.getElementById(viewId) ?? document.getElementById('error-banner');
          target?.focus({ preventScroll: true });
          target?.scrollIntoView({ block: 'start' });
        }}
      >
        Skip to content
      </a>
      <main
        id="main"
        className={`${collapsed ? 'sidebar-collapsed ' : ''}${keyboard ? 'mobile-keyboard' : ''}`}
      >
        <WorkspaceNav
          collapsed={collapsed}
          running={running.length}
          view={route.view}
          guide={() => setModal('guide')}
          lock={() => run(lock)}
          toggleCollapsed={() => {
            setCollapsed(!collapsed);
            try {
              localStorage.setItem('taskpath-sidebar-collapsed', String(!collapsed));
            } catch {}
          }}
        />
        <div className="workspace-content">
          <WorkspaceHeader
            board={board}
            reviewTasks={reviewTasks}
            syncStatus={
              <>
                <span
                  id="save-status"
                  className={`save-status ${status.connectionStatus}`}
                  role="status"
                >
                  <Icon
                    name={
                      status.connectionStatus === 'synced'
                        ? 'check-circle'
                        : status.connectionStatus === 'pending'
                          ? 'sync'
                          : 'info'
                    }
                  />
                  {status.connection}
                </span>
                {status.fileAttention && route.view !== 'files' && (
                  <a
                    href="#files"
                    onClick={(event) => {
                      event.preventDefault();
                      navigate({ view: 'files' });
                      window.scrollTo({ top: 0, behavior: 'instant' });
                    }}
                  >
                    View files
                  </a>
                )}
                {state.authRequired && (
                  <a
                    href="/login"
                    onClick={(e) => {
                      e.preventDefault();
                      run(lock);
                    }}
                  >
                    Sign in to sync
                  </a>
                )}
              </>
            }
            openSearch={() => setSearchOpen(true)}
            route={route}
            tags={tags}
            greeting={board?.nickname ? `${greeting.current.phrase}, ${board.nickname}` : ''}
            week={week}
            theme={theme}
            createTask={() =>
              setEditor({ task: null, status: route.focus === 'today' ? 'today' : 'later' })
            }
            options={options}
          />
          {state.error && (
            <div id="error-banner" className="error-banner" role="alert" tabIndex={-1}>
              <span>{state.error}</span>
              <button
                className="subtle-button"
                onClick={() =>
                  run(async () => {
                    await syncAfterCurrent();
                    await refresh();
                  })
                }
              >
                Try again
              </button>
            </div>
          )}
          {route.view === 'board' && rollover.length > 0 && rolloverDismissed !== rolloverKey && (
            <aside className="rollover-notice" aria-label="Planning review">
              <p>
                {rollover.length} unfinished task{rollover.length === 1 ? '' : 's'} moved back for
                replanning. At midnight, Today tasks return to This Week. On Monday, unfinished
                plans return to Later. Timezone: {board?.timezone}.
              </p>
              <button
                type="button"
                className="secondary-button"
                onClick={() => setModal('rollover')}
              >
                Review and replan
              </button>{' '}
              <button
                type="button"
                className="subtle-button"
                onClick={() => setRolloverDismissed(rolloverKey)}
              >
                Dismiss planning review
              </button>
            </aside>
          )}
          {route.view === 'board' && !!board?.reminders.length && (
            <ReminderPanel
              tasks={board.reminders}
              busy={state.busy}
              edit={edit}
              act={(task, action, snoozeMinutes) =>
                run(() =>
                  mutate(`/api/tasks/${task.id}/reminder`, 'POST', {
                    action,
                    snoozeMinutes,
                    reminderAt: task.reminderAt,
                  }),
                )
              }
            />
          )}
          {route.view === 'files' ? (
            <Files uploads={uploads} />
          ) : board && route.view === 'calendar' ? (
            <CalendarView
              board={board}
              route={route}
              edit={edit}
              create={(due, scheduledStart) =>
                setEditor({
                  task: null,
                  due: scheduledStart ? undefined : due,
                  scheduledStart,
                  status:
                    due === board.day ? 'today' : weekStart(due) === board.week ? 'week' : 'later',
                })
              }
            />
          ) : board && route.view === 'stats' ? (
            <StatsView board={board} route={route} reviewTasks={reviewTasks} />
          ) : board && route.view === 'time' ? (
            <TimeTrackingView
              board={board}
              running={running}
              route={route}
              complete={(task) => moveTask(task, 'done')}
            />
          ) : board ? (
            <Board
              board={board}
              route={route}
              actions={{
                move: moveTask,
                edit,
                duplicate: (task) =>
                  setEditor({
                    task: null,
                    status: task.status === 'done' ? 'later' : task.status,
                    draft: {
                      title: task.title,
                      notes: task.notes,
                      category: task.category,
                      tags: [...task.tags],
                    },
                  }),
                create: (status) => setEditor({ task: null, status }),
                remove,
                archive,
                notify,
              }}
            />
          ) : (
            !state.error &&
            !state.authRequired && (
              <section id="board" className="board" aria-busy="true" tabIndex={-1}>
                <p className="loading-message loading-status" role="status">
                  <span className="loading-spinner" />
                  Opening your tasks…
                </p>
              </section>
            )
          )}
          <footer className="board-footer">
            <p>Plan your week. Pick your day.</p>
            <button className="subtle-button" onClick={privacy}>
              Privacy notice
            </button>
          </footer>
        </div>
      </main>
      {board && (
        <TaskSearch
          board={board}
          initialState={search}
          close={() => setSearchOpen(false)}
          openTask={edit}
          suspended={!showResults || !searchOpen || !!review}
          notice={notice}
          syncComplete={state.syncComplete}
        />
      )}
      {board && review && (
        <TaskSearch
          review
          board={board}
          initialState={review}
          close={() => setReview(null)}
          openTask={edit}
          suspended={!showResults}
          notice={notice}
          syncComplete={state.syncComplete}
        />
      )}
      {editor && board && (
        <Editor
          key={editor.task?.id || 'new'}
          {...editor}
          board={board}
          initialTag={route.tag}
          initialCategory={route.category === 'work' ? 'work' : 'personal'}
          close={() => setEditor(null)}
          remove={remove}
          archive={archive}
          notify={notify}
          notifications={toggleNotifications}
          notificationsEnabled={enabled}
        />
      )}
      {board && archived && (
        <ArchiveDetails
          task={archived}
          timezone={board.timezone}
          close={() => setDetails(null)}
          remove={() =>
            run(async () => {
              await remove(archived);
              setDetails(null);
            })
          }
          restore={() =>
            run(async () => {
              await mutate(`/api/tasks/${archived.id}/unarchive`, 'POST');
              setDetails(null);
            })
          }
        />
      )}
      {modal === 'tags' && board && (
        <TagManager board={board} close={() => setModal(null)} syncComplete={state.syncComplete} />
      )}
      {modal === 'history' && <HistoryDialog close={() => setModal(null)} notify={notify} />}
      {modal === 'auto-lock' && <AutoLockDialog close={() => setModal(null)} />}
      {modal === 'rollover' && (
        <Dialog
          id="rollover-dialog"
          title="Review unfinished tasks"
          onClose={() => setModal(null)}
          busy={state.busy}
        >
          <p>
            Choose a fresh plan for these tasks. This review includes tasks hidden by your board
            filters.
          </p>
          {rollover.length === 0 && <p>All tasks in this review have been replanned.</p>}
          {rollover.map((item) => {
            const task = board?.tasks.find((t) => t.id === item.id);
            return (
              task && (
                <section key={item.id}>
                  <h3>{task.title}</h3>
                  <p>
                    {columns[item.from]} → {columns[item.to]}
                  </p>
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={state.busy}
                    onClick={() => run(() => move(task, 'today'))}
                  >
                    Plan for Today
                  </button>{' '}
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={state.busy}
                    onClick={() => run(() => move(task, 'week'))}
                  >
                    Plan for This Week
                  </button>{' '}
                  <button
                    type="button"
                    className="subtle-button"
                    disabled={state.busy}
                    onClick={() => run(() => move(task, 'later'))}
                  >
                    Keep in Later
                  </button>
                </section>
              )
            );
          })}
          <button
            type="button"
            className="primary-button"
            disabled={state.busy}
            onClick={() => {
              setRolloverDismissed(rolloverKey);
              setModal(null);
            }}
          >
            Finish review
          </button>
        </Dialog>
      )}
      {modal === 'password' && <PasswordDialog close={() => setModal(null)} notify={notify} />}{' '}
      {modal === 'nickname' && (
        <Nickname
          syncComplete={state.syncComplete}
          initial={board?.nickname || ''}
          close={() => setModal(null)}
        />
      )}{' '}
      {modal === 'push' && <PushDialog close={() => setModal(null)} />}{' '}
      {modal === 'import' && <ImportDialog close={() => setModal(null)} notify={notify} />}{' '}
      {modal === 'guide' && (
        <Dialog id="guide-dialog" title="How it works" onClose={() => setModal(null)}>
          <GuideCopy timezone={board?.timezone} />
        </Dialog>
      )}
      {board && <DayComplete board={board} />}
      {!showResults && notice}
      <div id="announcer" className="sr-only" aria-live="polite">
        {board?.reminders.length ? `${board.reminders.length} reminders are due.` : ''}
      </div>
    </>
  );
}
