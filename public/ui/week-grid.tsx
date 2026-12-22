import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Board, Task } from '../types.js';
import {
  clock,
  dayBlocks,
  minutes,
  calendarProgress,
  scheduleSegment,
  progressLabels,
  workspaceClock,
  type Block,
  type CalendarEntry,
} from '../calendar-model.js';
import { reminderStateLabel } from '../dates.js';
import { shiftDate } from '../picker-model.js';
import { TaskEditConflict } from '../offline-model.js';
import { getSnapshot, message, mutate } from './store';

type Schedule = NonNullable<Task['schedule']>;
type Gesture = {
  x: number;
  y: number;
  originMinute: number;
  block: Block;
  day: string;
  resize: boolean;
  active: boolean;
  touch: boolean;
  timer?: number;
  next?: Schedule;
};
const pct = (minute: number) => minute / 14.4 + '%';
const gridMinute = (y: number, rect: DOMRect) => ((y - rect.top) * 1440) / rect.height;
const hours = Array.from({ length: 24 }, (_, i) => clock(i * 60));
const clamp = (n: number, max: number) => Math.max(0, Math.min(n, max));

export function WeekGrid({
  board,
  todayRequest,
  days,
  byDay,
  create,
  edit,
  step,
  showDue,
  dueChip,
}: {
  board: Board;
  todayRequest: number;
  days: string[];
  byDay: Map<string, CalendarEntry[]>;
  create: (day: string, start?: string) => void;
  edit: (task: Task) => void;
  step: (n: number) => void;
  showDue: (day: string) => void;
  dueChip: (entry: CalendarEntry) => ReactNode;
}) {
  const { day: today, timezone } = board;

  const columns = useMemo(
    () =>
      days.map((day) => {
        const entries = byDay.get(day) ?? [];
        const date = new Date(day + 'T12:00:00Z');
        return {
          day,
          weekday: date.toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' }),
          label: date.toLocaleDateString(undefined, { dateStyle: 'full', timeZone: 'UTC' }),
          due: entries.filter((e) => e.due),
          blocks: dayBlocks(day, entries, timezone),
        };
      }),
    [days, byDay, timezone],
  );
  const hasDue = columns.some((col) => col.due.length > 0);
  const scroll = useRef<HTMLDivElement>(null),
    grid = useRef<HTMLDivElement>(null);
  const [phone, setPhone] = useState(() => matchMedia('(max-width: 760px)').matches);
  const dueLimit = phone ? 2 : 3;
  useEffect(() => {
    const media = matchMedia('(max-width: 760px)');
    const update = () => setPhone(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(timer);
  }, []);
  const timeLabel = workspaceClock(Date.now() + getSnapshot().clockOffset, timezone);
  const current = minutes(timeLabel);
  const thisWeek = days.includes(today);
  useLayoutEffect(() => {
    const pane = scroll.current!;
    const header = pane.firstElementChild!;
    const resize = new ResizeObserver(() => {
      pane.style.scrollPaddingTop = header.clientHeight + 6 + 'px';
    });
    resize.observe(header);
    return () => resize.disconnect();
  }, []);
  useLayoutEffect(() => {
    const pane = scroll.current!,
      body = grid.current!,
      hoursHeight = pane.clientHeight - pane.firstElementChild!.clientHeight;
    pane.scrollTop = (body.offsetHeight * current) / 1440 - hoursHeight * 0.4;
    if (todayRequest) pane.querySelector('.week-now')?.scrollIntoView({ block: 'nearest' });
  }, [todayRequest]);
  const gesture = useRef<Gesture | null>(null),
    swipe = useRef<{ x: number; y: number } | null>(null);
  const [preview, setPreview] = useState<{ task: Task; schedule: Schedule } | null>(null);
  const [error, setError] = useState('');
  const suppress = useRef(false);
  function cancel() {
    clearTimeout(gesture.current?.timer);
    gesture.current = null;
    swipe.current = null;
    setPreview(null);
  }
  function begin(block: Block, day: string, x: number, y: number, resize: boolean, touch: boolean) {
    if (block.reminder) return;
    const originMinute = gridMinute(y, grid.current!.getBoundingClientRect());
    const g: Gesture = { block, day, x, y, originMinute, resize, touch, active: false };
    gesture.current = g;
    if (touch)
      g.timer = window.setTimeout(() => {
        g.active = true;
        swipe.current = null;
        suppress.current = true;
        setPreview({ task: block.task, schedule: block.task.schedule! });
      }, 420);
  }
  function move(x: number, y: number) {
    const g = gesture.current;
    if (!g) return;
    if (!g.active) {
      if (Math.hypot(x - g.x, y - g.y) < 6) return;
      if (g.touch) {
        clearTimeout(g.timer);
        gesture.current = null;
        return;
      }
      g.active = true;
      suppress.current = true;
    }
    g.x = x;
    g.y = y;
    const rect = grid.current!.getBoundingClientRect(),
      pane = scroll.current!.getBoundingClientRect();
    const col = Math.floor(((x - rect.left) * days.length) / rect.width);
    const { task } = g.block,
      original = task.schedule!;
    const delta = Math.round((gridMinute(y, rect) - g.originMinute) / 15) * 15;
    if (
      !days[col] ||
      y < Math.max(rect.top, pane.top + scroll.current!.firstElementChild!.clientHeight) ||
      y > Math.min(rect.bottom, pane.bottom)
    ) {
      g.next = undefined;
      setPreview(null);
      return;
    }
    // Keep the grab offset even when dragging the second half of an overnight block.
    const source =
      minutes(original.start.slice(11)) - (original.start.startsWith(g.day) ? 0 : 1440);
    const target = source + delta;
    const targetDay = shiftDate(days[col], Math.floor(target / 1440));
    g.next = g.resize
      ? { ...original, duration: Math.max(1, Math.min(1440, original.duration + delta)) }
      : { start: targetDay + 'T' + clock((target + 1440) % 1440), duration: original.duration };
    setPreview({ task, schedule: g.next });
  }
  function finish(x: number, y: number) {
    const g = gesture.current;
    if (g?.active) move(x, y);
    cancel();
    if (!g?.next) return;
    const task = g.block.task;
    if (g.next.start === task.schedule?.start && g.next.duration === task.schedule.duration) return;
    setError('');
    void mutate('/api/tasks/' + task.id, 'PATCH', {
      schedule: g.next,
      expected: { schedule: task.schedule },
    }).catch((e) =>
      setError(
        e instanceof TaskEditConflict
          ? 'The schedule changed elsewhere. Your drop was canceled. Check the new time and try again.'
          : message(e),
      ),
    );
  }
  useEffect(() => {
    const pane = scroll.current!;
    // A touch can scroll normally until a stationary long press claims it.
    function preventScroll(e: TouchEvent) {
      if (gesture.current?.active && e.cancelable) e.preventDefault();
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') cancel();
    }
    function followScroll() {
      const g = gesture.current;
      if (g?.active) move(g.x, g.y);
    }
    pane.addEventListener('touchmove', preventScroll, { passive: false });
    window.addEventListener('scroll', followScroll, true);
    window.addEventListener('keydown', escape);
    window.addEventListener('blur', cancel);
    return () => {
      clearTimeout(gesture.current?.timer);
      pane.removeEventListener('touchmove', preventScroll);
      window.removeEventListener('scroll', followScroll, true);
      window.removeEventListener('keydown', escape);
      window.removeEventListener('blur', cancel);
    };
  }, [days]);
  return (
    <>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <div
        className="week-scroll"
        ref={scroll}
        onPointerDownCapture={() => {
          suppress.current = false;
        }}
        onClickCapture={(e) => {
          if (suppress.current && e.detail) {
            e.stopPropagation();
            e.preventDefault();
          }
        }}
        onPointerMove={(e) => {
          if (e.pointerType !== 'touch' && gesture.current) move(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (e.pointerType !== 'touch') finish(e.clientX, e.clientY);
        }}
        onPointerCancel={(e) => {
          if (e.pointerType !== 'touch') cancel();
        }}
        onTouchStart={(e) => {
          if (e.touches.length !== 1) {
            cancel();
            return;
          }
          const t = e.touches[0];
          swipe.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchMove={(e) => {
          const t = e.touches[0];
          if (t) move(t.clientX, t.clientY);
        }}
        onTouchCancel={cancel}
        onTouchEnd={(e) => {
          const origin = swipe.current,
            t = e.changedTouches[0];
          if (
            origin &&
            Math.abs(t.clientX - origin.x) > Math.max(55, Math.abs(t.clientY - origin.y) * 2)
          ) {
            suppress.current = true;
            cancel();
            step(t.clientX < origin.x ? 1 : -1);
          } else finish(t.clientX, t.clientY);
        }}
      >
        <div className="week-head">
          <span className="week-due-label">{hasDue ? 'Due' : ''}</span>
          <div className="week-grid">
            {columns.map(({ day, weekday, label, due }) => (
              <section key={day} className={'week-day' + (day === today ? ' is-today' : '')}>
                <h3 aria-current={day === today ? 'date' : undefined}>
                  <button
                    type="button"
                    aria-label={'Add task on ' + label}
                    onClick={() => create(day)}
                  >
                    <span>{weekday}</span>
                    <strong>{Number(day.slice(8))}</strong>
                  </button>
                </h3>
                {hasDue && (
                  <div className="week-due">
                    {due.length > dueLimit ? (
                      <>
                        {due.slice(0, dueLimit - 1).map(dueChip)}
                        <button
                          type="button"
                          className="calendar-more"
                          aria-haspopup="dialog"
                          aria-label={`+${due.length - dueLimit + 1} more. Show all ${due.length} tasks due on ${label}`}
                          onClick={() => showDue(day)}
                        >
                          +{due.length - dueLimit + 1}
                          {!phone && ' more'}
                        </button>
                      </>
                    ) : (
                      due.map(dueChip)
                    )}
                  </div>
                )}
              </section>
            ))}
          </div>
        </div>
        <div className="week-body">
          <div className="week-times" aria-hidden="true">
            {hours.map((h, i) => (
              <span key={h}>{thisWeek && Math.abs(i * 60 - current) < 27 ? '' : h}</span>
            ))}
          </div>
          <div className="week-hours" ref={grid}>
            {thisWeek && (
              <div className="week-time-line" style={{ top: pct(current) }}>
                <time
                  dateTime={timeLabel}
                  aria-label={'Current time ' + timeLabel + ' in ' + timezone}
                >
                  {timeLabel}
                </time>
              </div>
            )}
            {columns.map(({ day, label, blocks }) => (
              <div key={day} className={'week-track' + (day === today ? ' is-today' : '')}>
                <button
                  type="button"
                  className="week-slot"
                  aria-label={'Schedule task on ' + label}
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const minute = e.detail
                      ? clamp(Math.floor(((e.clientY - rect.top) * 96) / rect.height) * 15, 1425)
                      : 540;
                    create(day, day + 'T' + clock(minute));
                  }}
                />
                {blocks.map((block) => {
                  const { task, start, end, lane, lanes, reminder } = block;
                  const time = reminder
                    ? 'Reminder ' + clock(start) + reminderStateLabel(task)
                    : clock(start) + '–' + clock(end);
                  const progress = calendarProgress(task);
                  const title =
                    task.title + ' · ' + progressLabels[progress] + ' · ' + label + ' · ' + time;
                  const overdue = task.dueDate && task.dueDate < today && task.status !== 'done';
                  return (
                    <button
                      key={task.id + String(reminder)}
                      type="button"
                      title={title}
                      aria-label={title}
                      data-progress={progress}
                      className={`week-block${reminder ? ' is-reminder' : ''}${overdue ? ' is-overdue' : ''}`}
                      style={{
                        top: pct(start),
                        height: pct(end - start),
                        left: (lane * 100) / lanes + '%',
                        width: `calc(${100 / lanes}% - 2px)`,
                      }}
                      onClick={() => edit(task)}
                      onContextMenu={(e) => {
                        if (!reminder) e.preventDefault();
                      }}
                      onPointerDown={(e) => {
                        if (e.pointerType === 'touch' || e.button !== 0 || reminder) return;
                        e.currentTarget.setPointerCapture(e.pointerId);
                        begin(
                          block,
                          day,
                          e.clientX,
                          e.clientY,
                          (e.target as Element).matches('.week-resize'),
                          false,
                        );
                      }}
                      onTouchStart={(e) => {
                        const t = e.touches[0];
                        begin(block, day, t.clientX, t.clientY, false, true);
                      }}
                    >
                      <span>{task.title}</span>
                      <small>{reminder ? clock(start) : time}</small>
                      {!reminder &&
                        (end < 1440 ||
                          minutes(task.schedule!.start.slice(11)) + task.schedule!.duration ===
                            1440) && <i className="week-resize" aria-hidden="true" />}
                    </button>
                  );
                })}
                {day === today && <div className="week-now" style={{ top: pct(current) }} />}
                {preview && <SchedulePreview day={day} {...preview} />}
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function SchedulePreview({ day, task, schedule }: { day: string; task: Task; schedule: Schedule }) {
  const date = schedule.start.slice(0, 10);
  if (day !== date && day !== shiftDate(date, 1)) return null;
  const { start: top, end } = scheduleSegment(day, schedule);
  if (end <= top) return null;
  return (
    <div className="week-preview" style={{ top: pct(top), height: pct(end - top) }}>
      {schedule.start.slice(11)} · {schedule.duration} min {task.title}
    </div>
  );
}
