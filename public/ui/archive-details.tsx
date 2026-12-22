import type { Task } from '../types.js';
import { Dialog } from './dialog';
import { columns } from './store';
import { dateLabel } from '../dates.js';
import { formatTrackedTime } from '../time-tracking.js';
export function ArchiveDetails({
  task,
  timezone,
  close,
  remove,
  restore,
}: {
  task: Task;
  timezone: string;
  close: () => void;
  remove: () => void;
  restore: () => void;
}) {
  return (
    <Dialog id="archive-details-dialog" title="Archived task" onClose={close}>
      <div id="archive-details-content">
        <h3>{task.title}</h3>
        <p className="text-muted text-[12px] leading-[1.6]">
          {columns[task.status]} · {task.category} · Archived {dateLabel(task.archivedAt)}
        </p>
        {task.notes && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{task.notes}</p>}
        {!!task.tags.length && <p>{task.tags.map((tag) => '#' + tag).join(' · ')}</p>}
        {task.schedule && (
          <p>
            Scheduled for{' '}
            <time dateTime={task.schedule.start}>{task.schedule.start.replace('T', ' ')}</time> (
            {timezone}) · {task.schedule.duration} min
          </p>
        )}
        {task.dueDate && <p>Due {task.dueDate}</p>}
        {task.timeTracking && (
          <p>Tracked time · {formatTrackedTime(task.timeTracking.elapsedMs)}</p>
        )}
        {task.reminderAt && (
          <p>
            Reminder · {dateLabel(task.reminderAt)} (
            {task.reminderDismissedAt ? 'dismissed' : 'paused while archived'})
          </p>
        )}
      </div>
      <div className="dialog-actions">
        <button className="subtle-button danger" onClick={remove}>
          Delete task
        </button>
        <button className="primary-button" onClick={restore}>
          Restore task
        </button>
      </div>
    </Dialog>
  );
}
