import type { Board } from '../../types.js';
import { Dialog } from '../dialog';
import { columns, move } from '../store';
import type { Run } from './toast';

export function rolloverKey(board: Board | null) {
  const ids = (board?.rollover ?? []).map((item) => item.id).sort();
  return (board?.day ?? '') + ':' + ids.join(',');
}

export function RolloverNotice({
  board,
  review,
  dismiss,
}: {
  board: Board;
  review: () => void;
  dismiss: () => void;
}) {
  const rollover = board.rollover ?? [];
  if (!rollover.length) return null;
  return (
    <aside className="rollover-notice" aria-label="Planning review">
      <p>
        {rollover.length} unfinished task{rollover.length === 1 ? '' : 's'} moved back for
        replanning. At midnight, Today tasks return to This Week. On Monday, unfinished plans return
        to Later. Timezone: {board.timezone}.
      </p>
      <button type="button" className="secondary-button" onClick={review}>
        Review and replan
      </button>{' '}
      <button type="button" className="subtle-button" onClick={dismiss}>
        Dismiss planning review
      </button>
    </aside>
  );
}

export function RolloverDialog({
  board,
  busy,
  run,
  close,
  dismiss,
}: {
  board: Board | null;
  busy: boolean;
  run: Run;
  close: () => void;
  dismiss: () => void;
}) {
  const rollover = board?.rollover ?? [];
  return (
    <Dialog id="rollover-dialog" title="Review unfinished tasks" onClose={close} busy={busy}>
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
                disabled={busy}
                onClick={() => run(() => move(task, 'today'))}
              >
                Plan for Today
              </button>{' '}
              <button
                type="button"
                className="secondary-button"
                disabled={busy}
                onClick={() => run(() => move(task, 'week'))}
              >
                Plan for This Week
              </button>{' '}
              <button
                type="button"
                className="subtle-button"
                disabled={busy}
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
        disabled={busy}
        onClick={() => {
          dismiss();
          close();
        }}
      >
        Finish review
      </button>
    </Dialog>
  );
}
