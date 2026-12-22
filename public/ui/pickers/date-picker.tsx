import { useContext, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { localReminderValue, reminderFromInput } from '../../dates.js';
import { monthDays, shiftDate, shiftMonth, validCalendarDate } from '../../picker-model.js';
import { PickerContext } from './surface';
import { TimeChooser, validTime } from './time-chooser';

export function DatePicker({
  value,
  onChange,
  timed = false,
  workspace,
  defaultDate = '',
}: {
  value: string;
  onChange: (value: string) => void;
  timed?: boolean;
  workspace?: { timezone: string; day: string };
  defaultDate?: string;
}) {
  const picker = useContext(PickerContext),
    label = !timed ? 'Due date' : workspace ? 'Scheduled start' : 'Remind me';
  return (
    <button
      type="button"
      className="picker-trigger"
      aria-haspopup="dialog"
      aria-label={`${label}: ${value.replace('T', ' · ') || 'Choose date'}`}
      onClick={(e) =>
        picker.open({
          anchor: e.currentTarget,
          title: label,
          timed,
          date: true,
          content: (
            <Calendar
              workspace={workspace}
              initial={value || defaultDate}
              timed={timed}
              commit={(v) => {
                onChange(v);
                picker.close();
              }}
            />
          ),
        })
      }
    >
      {value.replace('T', ' · ') || 'Choose date'}
    </button>
  );
}

export function Calendar({
  initial,
  workspace,
  timed,
  commit,
}: {
  initial: string;
  workspace?: { timezone: string; day: string };
  timed: boolean;
  commit: (v: string) => void;
}) {
  const today = workspace?.day || localReminderValue(new Date().toISOString()).slice(0, 10),
    [date, setDate] = useState(initial.slice(0, 10)),
    [time, setTime] = useState(initial.slice(11, 16)),
    [cursor, setCursor] = useState(validCalendarDate(date) ? date : today),
    [error, setError] = useState<{ field: 'date' | 'time'; message: string } | null>(null);
  const picker = useContext(PickerContext),
    calendar = useRef<HTMLDivElement>(null),
    fields = useRef<HTMLDivElement>(null),
    focus = useRef(false);
  useLayoutEffect(() => {
    if (!error) return;
    fields.current
      ?.querySelector<HTMLInputElement>('[aria-invalid="true"]')
      ?.focus({ preventScroll: true });
    fields.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);
  useLayoutEffect(() => {
    if (focus.current) {
      calendar.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
      focus.current = false;
    }
  }, [cursor]);
  const days = monthDays(cursor),
    month = new Date(cursor + 'T12:00:00Z').toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  const changeCursor = (v: string) => {
    focus.current = v !== cursor;
    setCursor(v);
  };
  function chooseDay(day: string) {
    setDate(day);
    if (error?.field === 'date') setError(null);
    changeCursor(day);
  }
  function changeTime(value: string) {
    setTime(value);
    if (error?.field === 'time') setError(null);
  }
  function apply() {
    if (!validCalendarDate(date)) {
      setError({ field: 'date', message: 'Enter a valid date as YYYY-MM-DD.' });
      return;
    }
    if (timed && !validTime.test(time)) {
      setError({ field: 'time', message: 'Choose an hour and minute or enter a time as HH:mm.' });
      return;
    }
    const value = date + (timed ? 'T' + time : '');
    if (timed && !workspace) {
      try {
        reminderFromInput(value);
      } catch (e) {
        setError({ field: 'time', message: e instanceof Error ? e.message : String(e) });
        return;
      }
    }
    commit(value);
  }
  function key(e: KeyboardEvent, value: string) {
    const offsets: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    let next = value;
    if (e.key in offsets) next = shiftDate(value, offsets[e.key]);
    else if (e.key === 'PageUp' || e.key === 'PageDown')
      next = shiftMonth(value, e.key === 'PageUp' ? -1 : 1);
    else if (e.key === 'Home' || e.key === 'End') {
      const day = (new Date(value + 'T12:00:00Z').getUTCDay() + 6) % 7;
      next = shiftDate(value, e.key === 'Home' ? -day : 6 - day);
    } else return;
    e.preventDefault();
    changeCursor(next);
  }
  return (
    <>
      <div className="picker-date-scroll">
        <div className="picker-datetime-layout">
          <div className="picker-date-section">
            <div className="picker-calendar" ref={calendar}>
              <div className="picker-month">
                <button
                  type="button"
                  aria-label="Previous month"
                  disabled={cursor.startsWith('0001-01')}
                  onClick={() => changeCursor(shiftMonth(cursor, -1))}
                >
                  ‹
                </button>
                <strong aria-live="polite">{month}</strong>
                <button
                  type="button"
                  aria-label="Next month"
                  disabled={cursor.startsWith('9999-12')}
                  onClick={() => changeCursor(shiftMonth(cursor, 1))}
                >
                  ›
                </button>
              </div>
              <div className="picker-days" role="grid" aria-label={month}>
                <div className="picker-week" role="row">
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                    <span key={d} role="columnheader">
                      {d}
                    </span>
                  ))}
                </div>
                {Array.from({ length: days.length / 7 }, (_, row) => (
                  <div key={row} className="picker-week" role="row">
                    {days.slice(row * 7, row * 7 + 7).map((d, i) => (
                      <div key={d || i} role="gridcell" aria-selected={d ? d === date : undefined}>
                        {d && (
                          <button
                            type="button"
                            aria-label={d}
                            aria-current={d === today ? 'date' : undefined}
                            tabIndex={d === cursor ? 0 : -1}
                            onKeyDown={(e) => key(e, d)}
                            onClick={() => chooseDay(d)}
                          >
                            {Number(d.slice(8))}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <div className="picker-shortcuts">
              <button type="button" className="subtle-button" onClick={() => chooseDay(today)}>
                Today
              </button>
              <button
                type="button"
                className="subtle-button"
                onClick={() => chooseDay(shiftDate(today, 1))}
              >
                Tomorrow
              </button>
            </div>
          </div>
          {timed && <TimeChooser value={time} change={changeTime} />}
        </div>
        <div
          ref={fields}
          className="picker-entry"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (!e.repeat) apply();
            }
          }}
        >
          <div className="picker-date-fields">
            <label>
              Date · YYYY-MM-DD
              <input
                aria-label="Date (YYYY-MM-DD)"
                aria-invalid={error?.field === 'date'}
                aria-describedby={error?.field === 'date' ? 'picker-error' : undefined}
                placeholder="YYYY-MM-DD"
                maxLength={10}
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setError(null);
                  if (validCalendarDate(e.target.value)) setCursor(e.target.value);
                }}
              />
            </label>
            {timed && (
              <label>
                Time · 24-hour
                <input
                  aria-label="Time (HH:mm)"
                  aria-invalid={error?.field === 'time'}
                  aria-describedby={error?.field === 'time' ? 'picker-error' : undefined}
                  placeholder="HH:mm"
                  maxLength={5}
                  value={time}
                  onChange={(e) => changeTime(e.target.value)}
                />
              </label>
            )}
          </div>
          {error && (
            <p id="picker-error" className="form-error" role="alert">
              {error.message}
            </p>
          )}
          {timed && (
            <p className="picker-hint">
              {workspace ? 'Workspace time' : 'Device time'} ·{' '}
              {workspace?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone}
            </p>
          )}
        </div>
      </div>
      <div className="picker-actions">
        <button type="button" className="subtle-button" onClick={() => commit('')}>
          Clear
        </button>
        <button type="button" className="secondary-button" onClick={picker.close}>
          Cancel
        </button>
        <button type="button" className="primary-button" onClick={apply}>
          Apply
        </button>
      </div>
    </>
  );
}
