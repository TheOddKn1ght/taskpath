import { useContext, useRef, useState, type KeyboardEvent } from 'react';
import { matchingOptions } from '../../picker-model.js';
import { PickerContext } from './surface';

export interface Option {
  value: string;
  label: string;
  disabled?: boolean;
}

export function List({
  label,
  source,
  selected,
  choose,
  search = false,
  multiple = false,
  create,
}: {
  label: string;
  source: () => Option[];
  selected: () => string[];
  choose: (v: string) => void;
  search?: boolean;
  multiple?: boolean;
  create?: (v: string) => void;
}) {
  const [query, setQuery] = useState(''),
    [error, setError] = useState(''),
    [, update] = useState(0),
    ref = useRef<HTMLDivElement>(null),
    prefix = useRef({ text: '', at: 0 });
  const picker = useContext(PickerContext),
    all = source(),
    options = matchingOptions(all, query),
    [current, setCurrent] = useState(
      selected()[0] || options.find((o) => !o.disabled)?.value || '',
    );
  const enabled = options.filter((o) => !o.disabled),
    active = enabled.some((o) => o.value === current) ? current : enabled[0]?.value;
  const name = query.trim().normalize('NFC').toLowerCase().normalize('NFC');
  const exact = name ? all.find((o) => !o.disabled && o.value === name) : undefined;
  const add = !!create && !!name && !exact;
  function pick(v: string) {
    try {
      choose(v);
      setError('');
      update((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  function focus(v: string | undefined) {
    if (v !== undefined) {
      setCurrent(v);
      ref.current?.querySelectorAll<HTMLButtonElement>('[data-value]').forEach((el) => {
        if (el.dataset.value === v) el.focus();
      });
    }
  }
  function keys(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing) return;
    if (e.target instanceof HTMLInputElement) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        focus((e.key === 'ArrowDown' ? enabled[0] : enabled.at(-1))?.value);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (add) addTag();
        else if (exact) pick(exact.value);
        else if (active !== undefined) pick(active);
      }
      return;
    }
    const i = enabled.findIndex((o) => o.value === active);
    if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      focus(
        enabled[
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? enabled.length - 1
              : (i + (e.key === 'ArrowDown' ? 1 : -1) + enabled.length) % enabled.length
        ]?.value,
      );
    } else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey) {
      prefix.current = {
        text: Date.now() - prefix.current.at > 700 ? e.key : prefix.current.text + e.key,
        at: Date.now(),
      };
      focus(
        enabled.find((o) => o.label.toLowerCase().startsWith(prefix.current.text.toLowerCase()))
          ?.value,
      );
    }
  }
  function addTag() {
    try {
      create?.(query);
      setQuery('');
      setError('');
      update((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <>
      {search && (multiple || all.length > 1 || query) && (
        <input
          type="search"
          placeholder="Search"
          aria-label={'Search ' + label.toLowerCase()}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setError('');
          }}
          onKeyDown={keys}
          autoComplete="off"
        />
      )}
      <div
        className="picker-options"
        ref={ref}
        role="listbox"
        aria-label={label}
        aria-multiselectable={multiple || undefined}
        onKeyDown={keys}
      >
        {options.map((o) => (
          <button
            type="button"
            key={o.value}
            className="picker-option"
            role="option"
            aria-selected={selected().includes(o.value)}
            data-value={o.value}
            disabled={o.disabled}
            tabIndex={o.value === active ? 0 : -1}
            onFocus={() => setCurrent(o.value)}
            onClick={() => pick(o.value)}
          >
            {o.label}
            <span aria-hidden="true">{selected().includes(o.value) ? '✓' : ''}</span>
          </button>
        ))}
        {!options.length && <p className="picker-empty">No matching options</p>}
      </div>
      {add && (
        <button type="button" className="picker-create" onClick={addTag}>
          Add “{query.trim()}”
        </button>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {multiple && (
        <button type="button" className="primary-button picker-done" onClick={picker.close}>
          Done
        </button>
      )}
    </>
  );
}
