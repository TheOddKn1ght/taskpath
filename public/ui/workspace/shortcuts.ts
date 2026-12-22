import { useEffect } from 'react';
import { isUnlocked } from '../../offline.js';
import { getSnapshot } from '../store';
import type { Status } from '../../types.js';

export function useWorkspaceShortcuts({
  guide,
  create,
  search,
}: {
  guide: () => void;
  create: (status: Status) => void;
  search: () => void;
}) {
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
        guide();
      } else if (event.key.toLowerCase() === 'n' && getSnapshot().board) {
        event.preventDefault();
        create(getSnapshot().route.focus === 'today' ? 'today' : 'later');
      } else if (event.key === '/') {
        event.preventDefault();
        if (getSnapshot().route.view !== 'files' && getSnapshot().board) search();
        else document.querySelector<HTMLInputElement>('[aria-label="Search files"]')?.focus();
      }
    };
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  }, []);
}
