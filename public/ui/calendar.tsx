import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Board, Route, Task } from '../types.js';
import { monthDays, shiftDate, shiftMonth } from '../picker-model.js';
import {
  calendarProgress,
  clock,
  dayAgenda,
  workspaceClock,
  scheduleSegment,
  progressLabels,
  threeDays,
  isOverdue,
  tasksByDay,
  weekDays,
  type CalendarEntry,
} from '../calendar-model.js';
import { reminderStateLabel } from '../dates.js';
import { Icon } from './icons';
import { Dialog } from './dialog';
import { WeekGrid } from './week-grid';
import { columns } from './store';
const modes = { month: 'Month', week: 'Week', three: '3 days' };
type Mode = keyof typeof modes;
const MODE_KEY = 'taskpath-calendar-mode';
// Calendar dates are plain YYYY-MM-DD values; formatting at noon UTC avoids DST shifts.
const at = (day: string) => new Date(`${day}T12:00:00Z`);
const format = (day: string, options: Intl.DateTimeFormatOptions) =>
  at(day).toLocaleDateString(undefined, { ...options, timeZone: 'UTC' });
const fullDate = (day: string) => format(day, { weekday: 'long', month: 'long', day: 'numeric' });
const WEEKDAYS = weekDays('2024-01-01').map((day) => ({
  short: format(day, { weekday: 'short' }),
  narrow: format(day, { weekday: 'narrow' }),
}));
function periodLabel(mode: Mode, anchor: string, days: string[]) {
  if (mode === 'month') return format(anchor, { month: 'long', year: 'numeric' });

  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatRange(at(days[0]), at(days[days.length - 1]));
}
function CalendarTask({
  entry,
  day,
  today,
  timezone,
  edit,
  chip = false,
}: {
  entry: CalendarEntry;
  day?: string;
  today: string;
  timezone: string;
  edit: (t: Task) => void;
  chip?: boolean;
}) {
  const { task } = entry,
    progress = calendarProgress(task),
    overdue = isOverdue(entry, today);
  const period =
    day && entry.scheduled && task.schedule ? scheduleSegment(day, task.schedule) : null;
  const range = period ? clock(period.start) + '–' + clock(period.end) : '';
  const reminder = entry.reminder ? workspaceClock(Date.parse(task.reminderAt!), timezone) : '';
  const meta = [
    range,
    reminder ? 'Reminder ' + reminder + reminderStateLabel(task) : '',
    entry.due ? (overdue ? 'Overdue' : 'Due') : '',
  ].filter(Boolean);
  const detail = !chip ? (
    meta.join(' · ')
  ) : period ? (
    <>
      {clock(period.start)}
      <span className="calendar-end">–{clock(period.end)}</span>
    </>
  ) : (
    reminder
  );
  return (
    <button
      type="button"
      className={`calendar-task${chip ? ' is-chip' : ''}${overdue ? ' is-overdue' : ''}`}
      data-progress={progress}
      aria-label={`${task.title}. ${progressLabels[progress]}. ${meta.join(', ')}. ${columns[task.status]}.`}
      title={`${task.title} · ${progressLabels[progress]} · ${meta.join(' · ')}`}
      onClick={() => edit(task)}
    >
      <span className="calendar-task-title">{task.title}</span>
      {detail && <small>{detail}</small>}
    </button>
  );
}
export function CalendarView({
  board,
  route,
  edit,
  create,
}: {
  board: Board;
  route: Route;
  edit: (t: Task) => void;
  create: (due: string, start?: string) => void;
}) {
  const today = board.day;
  const [mode, setMode] = useState<Mode>(() => {
    try {
      const saved = localStorage.getItem(MODE_KEY);
      return saved === 'month' || saved === 'three' ? saved : 'week';
    } catch {
      return 'week';
    }
  });
  const [anchor, setAnchor] = useState(today),
    [selected, setSelected] = useState(today),
    [todayRequest, setTodayRequest] = useState(0),
    [agendaOpen, setAgendaOpen] = useState(false),
    [dueDay, setDueDay] = useState<string | null>(null);
  const agenda = useRef<HTMLElement>(null);
  const selectedDate = useRef<HTMLButtonElement>(null);
  const showAgenda = (day: string) => {
    flushSync(() => setSelected(day));
    agenda.current?.focus({ preventScroll: true });
    agenda.current?.scrollIntoView({ block: 'nearest' });
  };
  const days = useMemo(
    () => (mode === 'three' ? threeDays(anchor) : weekDays(anchor)),
    [mode, anchor],
  );
  const byDay = useMemo(
    () =>
      tasksByDay(
        board.tasks.filter(
          (t) =>
            (route.category === 'all' || t.category === route.category) &&
            (!route.tag || t.tags.includes(route.tag)),
        ),
        board.timezone,
      ),
    [board.tasks, board.timezone, route.category, route.tag],
  );
  const month = useMemo(
    () =>
      mode === 'month'
        ? monthDays(anchor).map((day) =>
            day ? { day, list: dayAgenda(day, byDay.get(day) ?? [], board.timezone) } : null,
          )
        : [],
    [mode, anchor, byDay, board.timezone],
  );
  const choose = (next: Mode) => {
    setMode(next);
    setAnchor(selected);
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {}
  };
  const step = (amount: number) => {
    const next =
      mode === 'month'
        ? shiftMonth(anchor, amount)
        : shiftDate(anchor, (mode === 'three' ? 1 : 7) * amount);
    setAnchor(next);
    setSelected(
      mode === 'month'
        ? next.slice(0, 7) === today.slice(0, 7)
          ? today
          : next.slice(0, 8) + '01'
        : next,
    );
  };
  const unit = mode === 'three' ? 'day' : mode;
  const addButton = (day: string) => (
    <button
      type="button"
      className="secondary-button calendar-add"
      aria-label={`Add task on ${fullDate(day)}`}
      onClick={() => create(day)}
    >
      <Icon name="plus" />
      Add task
    </button>
  );
  const selectedEntries = month.find((cell) => cell?.day === selected)?.list ?? [];
  const deadlines = dueDay ? (byDay.get(dueDay) ?? []).filter((entry) => entry.due) : [];
  const period = periodLabel(mode, anchor, days);
  const agendaList = (day: string, entries: CalendarEntry[]) => (
    <div className="calendar-list">
      {entries.map((entry) => (
        <CalendarTask
          key={entry.task.id}
          entry={entry}
          day={day}
          today={today}
          timezone={board.timezone}
          edit={(task) => {
            setDueDay(null);
            setAgendaOpen(false);
            edit(task);
          }}
        />
      ))}
    </div>
  );
  return (
    <section
      id="calendar-view"
      className={`calendar-view is-${mode}`}
      tabIndex={-1}
      aria-labelledby="calendar-title"
    >
      <header className="view-heading calendar-heading">
        <div className="calendar-period">
          <h2 id="calendar-title" aria-live="polite">
            {period}
          </h2>
          {mode !== 'month' && (
            <button
              type="button"
              className="secondary-button agenda-trigger"
              aria-haspopup="dialog"
              onClick={() => setAgendaOpen(true)}
            >
              <Icon name="agenda" /> Agenda
            </button>
          )}
        </div>
        <div className="calendar-controls">
          <div className="segmented" role="group" aria-label="Calendar layout">
            {(Object.keys(modes) as Mode[]).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => choose(m)}>
                {modes[m]}
              </button>
            ))}
          </div>
          <div className="calendar-step">
            <button
              type="button"
              className="icon-button"
              aria-label={`Previous ${unit}`}
              onClick={() => step(-1)}
            >
              ‹
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                setAnchor(today);
                setSelected(today);
                setTodayRequest((n) => n + 1);
              }}
            >
              Today
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={`Next ${unit}`}
              onClick={() => step(1)}
            >
              ›
            </button>
          </div>
        </div>
      </header>
      <div className="calendar-legend" aria-label="Task progress">
        {Object.entries(progressLabels).map(([key, label]) => (
          <span key={key} data-progress={key}>
            <i aria-hidden="true" />
            {label}
          </span>
        ))}
      </div>
      {mode === 'month' ? (
        <>
          <div className="month-grid">
            {WEEKDAYS.map((w) => (
              <span key={w.short} className="month-weekday" aria-hidden="true">
                <span className="weekday-short">{w.short}</span>
                <span className="weekday-narrow">{w.narrow}</span>
              </span>
            ))}
            {month.map((cell, i) => {
              if (!cell)
                return <span key={`pad-${i}`} className="month-cell is-empty" aria-hidden="true" />;
              const { day, list } = cell;
              const overdue = list.some((e) => isOverdue(e, today));
              return (
                <div
                  key={day}
                  className={`month-cell${day === today ? ' is-today' : ''}${day === selected ? ' is-selected' : ''}${day < today ? ' is-past' : ''}`}
                >
                  <button
                    ref={day === selected ? selectedDate : undefined}
                    type="button"
                    className="month-day"
                    aria-label={`${fullDate(day)}: ${list.length ? `${list.length} task${list.length === 1 ? '' : 's'}${overdue ? ', some overdue' : ''}` : 'no tasks'}`}
                    aria-current={day === today ? 'date' : undefined}
                    aria-pressed={day === selected}
                    aria-controls="calendar-agenda"
                    onClick={() => showAgenda(day)}
                  >
                    <span className="month-day-number">{Number(day.slice(8))}</span>
                  </button>
                  <div className="month-chips">
                    {list.slice(0, 3).map((e) => (
                      <CalendarTask
                        key={e.task.id}
                        day={day}
                        entry={e}
                        today={today}
                        timezone={board.timezone}
                        edit={edit}
                        chip
                      />
                    ))}
                    {list.length > 3 && (
                      <button
                        type="button"
                        className="calendar-more month-more"
                        aria-label={`+${list.length - 3} more on ${fullDate(day)}. Show all ${list.length} tasks`}
                        aria-controls="calendar-agenda"
                        onClick={() => showAgenda(day)}
                      >
                        +{list.length - 3} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <section
            ref={agenda}
            id="calendar-agenda"
            className="calendar-agenda"
            aria-labelledby="calendar-agenda-title"
            tabIndex={-1}
          >
            <header className="calendar-day-header">
              <button
                type="button"
                className="icon-button"
                aria-label="Back to selected date in month"
                title="Back to month"
                onClick={() => {
                  selectedDate.current?.focus({ preventScroll: true });
                  selectedDate.current?.scrollIntoView({ block: 'center' });
                }}
              >
                <Icon name="up" />
              </button>
              <h3 id="calendar-agenda-title">
                {selected === today
                  ? `Today, ${format(selected, { month: 'long', day: 'numeric' })}`
                  : fullDate(selected)}
              </h3>
              {addButton(selected)}
            </header>
            {selectedEntries.length ? (
              agendaList(selected, selectedEntries)
            ) : (
              <p className="calendar-empty">No tasks on this day.</p>
            )}
          </section>
        </>
      ) : (
        <WeekGrid
          board={board}
          todayRequest={todayRequest}
          days={days}
          byDay={byDay}
          create={create}
          edit={edit}
          step={step}
          showDue={setDueDay}
          dueChip={(entry) => (
            <CalendarTask
              key={entry.task.id}
              entry={{ ...entry, scheduled: false, reminder: false }}
              today={today}
              timezone={board.timezone}
              edit={edit}
              chip
            />
          )}
        />
      )}
      {agendaOpen && (
        <Dialog id="range-agenda" title="Agenda" onClose={() => setAgendaOpen(false)}>
          <p>
            {period} · {board.timezone}
          </p>
          <div className="agenda-days">
            {days.map((day) => {
              const entries = dayAgenda(day, byDay.get(day) ?? [], board.timezone);
              if (!entries.length) return null;
              return (
                <section key={day}>
                  <h3 aria-current={day === today ? 'date' : undefined}>
                    {day === today ? 'Today · ' : ''}
                    {fullDate(day)}
                  </h3>
                  {agendaList(day, entries)}
                </section>
              );
            })}
            {!days.some((day) => byDay.has(day)) && (
              <p className="calendar-empty">
                {route.tag || route.category !== 'all'
                  ? 'No tasks match your filters on these dates.'
                  : 'No scheduled tasks, reminders or deadlines on these dates.'}
              </p>
            )}
          </div>
        </Dialog>
      )}
      {dueDay && (
        <Dialog
          id="calendar-deadlines"
          title={`Due on ${fullDate(dueDay)}`}
          onClose={() => setDueDay(null)}
        >
          {deadlines.length ? (
            agendaList(dueDay, deadlines)
          ) : (
            <p className="calendar-empty">No tasks due on this day.</p>
          )}
        </Dialog>
      )}
      <p className="calendar-note">
        {board.timezone} ·{' '}
        {mode !== 'month'
          ? 'Select a time to schedule work or a date to add a deadline.'
          : 'Scheduled tasks, deadlines and reminders.'}
      </p>
    </section>
  );
}
