import { useEffect, useState, useSyncExternalStore } from 'react';
import { lock } from '../../offline.js';
import {
  emptySearch,
  selectionSearch,
  type TaskSelection,
  type SearchState,
} from '../../search.js';
import { ArchiveDetails } from '../archive-details';
import { PasswordDialog } from '../auth';
import { Board } from '../board';
import { CalendarView } from '../calendar';
import { GuideCopy } from '../copy';
import { DayComplete } from '../day-complete';
import { Dialog } from '../dialog';
import { Editor } from '../editor';
import { ExportDialog, useDownload } from '../export';
import { Files, useFileUploads } from '../files';
import { ImportDialog } from '../import';
import { Nickname } from '../nickname';
import { PushDialog } from '../push';
import { HistoryDialog, AutoLockDialog } from '../recovery';
import { ReminderPanel } from '../reminders';
import { TaskSearch } from '../search';
import { StatsView } from '../stats';
import { subscribe, getSnapshot, navigate, mutate } from '../store';
import { TagManager } from '../tags';
import { TimeTrackingView } from '../time-tracking';
import { WorkspaceHeader } from './header';
import { WorkspaceLayout } from './layout';
import { useWorkspaceOptions, type WorkspaceModal } from './menu';
import { useDesktopReminders } from './notifications';
import { RolloverDialog, RolloverNotice, rolloverKey } from './rollover';
import { useWorkspaceShortcuts } from './shortcuts';
import { SyncError, SyncIndicator } from './sync';
import { useTaskActions } from './task-actions';
import { useToast } from './toast';
import { useWorkspaceTools } from './webmcp';

export function Workspace({ theme, privacy }: { theme: () => void; privacy: () => void }) {
  const state = useSyncExternalStore(subscribe, getSnapshot),
    { board, route } = state;
  const uploads = useFileUploads();
  const download = useDownload(board?.day);
  const { notify, run, notice } = useToast(board);
  const {
    actions,
    editor,
    archived,
    closeEditor,
    closeDetails,
    createScheduled,
    archiveCompleted,
  } = useTaskActions(board, notify);
  const { edit, remove, archive, create } = actions;
  const { enabled, toggleNotifications } = useDesktopReminders(board, edit, notify);
  const [modal, setModal] = useState<WorkspaceModal | null>(null);
  const closeModal = () => setModal(null);
  const guide = () => setModal('guide');
  const options = useWorkspaceOptions({
    board,
    setModal,
    archiveCompleted,
    enabled,
    toggleNotifications,
    theme,
    run,
  });
  const [rolloverDismissed, setRolloverDismissed] = useState('');
  const currentReview = rolloverKey(board);
  const dismissReview = () => setRolloverDismissed(currentReview);

  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState(emptySearch);
  const [review, setReview] = useState<SearchState | null>(null);
  const reviewTasks = (selection: TaskSelection) => setReview(selectionSearch(route, selection));
  const showResults = (searchOpen || !!review) && !editor && !archived;
  const openSearch = () => setSearchOpen(true);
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

  useWorkspaceShortcuts({ guide, create, search: openSearch });
  useWorkspaceTools();

  const running = board?.tasks.filter((t) => t.timeTracking?.startedAt) ?? [];
  return (
    <>
      <WorkspaceLayout
        running={running.length}
        view={route.view}
        guide={guide}
        lock={() => run(lock)}
        privacy={privacy}
      >
        <WorkspaceHeader
          board={board}
          reviewTasks={reviewTasks}
          syncStatus={
            <SyncIndicator
              state={state}
              adding={uploads.remaining}
              failedAdds={uploads.failures.length}
              inFiles={route.view === 'files'}
              run={run}
            />
          }
          openSearch={openSearch}
          route={route}
          theme={theme}
          createTask={() => create(route.focus === 'today' ? 'today' : 'later')}
          options={options}
        />
        {state.error && <SyncError error={state.error} />}
        {route.view === 'board' && board && rolloverDismissed !== currentReview && (
          <RolloverNotice
            board={board}
            review={() => setModal('rollover')}
            dismiss={dismissReview}
          />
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
          <CalendarView board={board} route={route} edit={edit} create={createScheduled} />
        ) : board && route.view === 'stats' ? (
          <StatsView board={board} route={route} reviewTasks={reviewTasks} />
        ) : board && route.view === 'time' ? (
          <TimeTrackingView
            board={board}
            running={running}
            route={route}
            complete={(task) => actions.move(task, 'done')}
          />
        ) : board ? (
          <Board board={board} route={route} actions={actions} />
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
      </WorkspaceLayout>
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
          close={closeEditor}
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
          close={closeDetails}
          remove={() =>
            run(async () => {
              await remove(archived);
              closeDetails();
            })
          }
          restore={() =>
            run(async () => {
              await actions.restore(archived);
              closeDetails();
            })
          }
        />
      )}
      {modal === 'tags' && board && (
        <TagManager board={board} close={closeModal} syncComplete={state.syncComplete} />
      )}
      {modal === 'history' && <HistoryDialog close={closeModal} notify={notify} />}
      {modal === 'auto-lock' && <AutoLockDialog close={closeModal} />}
      {modal === 'rollover' && (
        <RolloverDialog
          board={board}
          busy={state.busy}
          run={run}
          close={closeModal}
          dismiss={dismissReview}
        />
      )}
      {modal === 'password' && <PasswordDialog close={closeModal} notify={notify} />}{' '}
      {modal === 'nickname' && (
        <Nickname
          syncComplete={state.syncComplete}
          initial={board?.nickname || ''}
          close={closeModal}
        />
      )}{' '}
      {modal === 'push' && <PushDialog close={closeModal} />}{' '}
      {modal === 'import' && <ImportDialog close={closeModal} notify={notify} />}{' '}
      {modal === 'export' && board && (
        <ExportDialog
          board={board}
          syncComplete={state.syncComplete}
          download={download}
          close={closeModal}
        />
      )}
      {modal === 'guide' && (
        <Dialog id="guide-dialog" title="How it works" onClose={closeModal}>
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
