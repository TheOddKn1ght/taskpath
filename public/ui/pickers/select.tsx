import { useContext, useLayoutEffect, useRef } from 'react';
import { normalizeTags } from '../../tags.js';
import { List, type Option } from './option-list';
import { PickerContext } from './surface';

export function Select({
  value,
  options,
  onChange,
  label,
  id,
  search = false,
  move = false,
}: {
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  label: string;
  id?: string;
  search?: boolean;
  move?: boolean;
}) {
  const picker = useContext(PickerContext),
    latest = useRef({ value, options, onChange });
  latest.current = { value, options, onChange };
  useLayoutEffect(picker.invalidate, [options, value, picker.invalidate]);
  return (
    <button
      type="button"
      id={id}
      data-picker-for={id}
      className={'picker-trigger' + (move ? ' picker-move' : '')}
      aria-haspopup="dialog"
      aria-expanded="false"
      aria-label={`${label}: ${options.find((o) => o.value === value)?.label || 'Choose'}`}
      onClick={(e) =>
        picker.open({
          anchor: e.currentTarget,
          title: label,
          content: (
            <List
              label={label}
              source={() => latest.current.options}
              selected={() => [latest.current.value]}
              choose={(v) => {
                latest.current.onChange(v);
                picker.close();
              }}
              search={search}
            />
          ),
        })
      }
    >
      <span>{options.find((o) => o.value === value)?.label || 'Choose'}</span>
    </button>
  );
}

export function TagButton({
  available,
  tags,
  onChange,
}: {
  available: string[];
  tags: string[];
  onChange: (tags: string[]) => void;
}) {
  const picker = useContext(PickerContext),
    latest = useRef({ available, tags, onChange });
  latest.current = { available, tags, onChange };
  useLayoutEffect(picker.invalidate, [available, tags, picker.invalidate]);
  const update = (next: string[]) => {
    const normal = normalizeTags(next);
    latest.current.tags = normal;
    latest.current.onChange(normal);
  };
  return (
    <button
      type="button"
      id="browse-tags"
      className="secondary-button"
      aria-haspopup="dialog"
      onClick={(e) =>
        picker.open({
          anchor: e.currentTarget,
          title: 'Tags',
          content: (
            <List
              label="Tags"
              multiple
              search
              source={() =>
                [...new Set([...latest.current.available, ...latest.current.tags])]
                  .sort()
                  .map((value) => ({ value, label: value }))
              }
              selected={() => latest.current.tags}
              choose={(v) =>
                update(
                  latest.current.tags.includes(v)
                    ? latest.current.tags.filter((t) => t !== v)
                    : [...latest.current.tags, v],
                )
              }
              create={(v) => update([...latest.current.tags, v])}
            />
          ),
        })
      }
    >
      Choose tags
    </button>
  );
}
