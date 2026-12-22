import { useSyncExternalStore } from 'react';
import { lock } from '../../offline.js';
import type { Board } from '../../types.js';
import { changeAccount } from '../auth';
import { getInstallPrompt, subscribeInstall, installApp } from '../install';
import type { Run } from './toast';
import { Icon } from '../icons';
import { ActionMenu } from '../action-menu';

export type WorkspaceModal =
  | 'tags'
  | 'password'
  | 'nickname'
  | 'push'
  | 'import'
  | 'export'
  | 'guide'
  | 'history'
  | 'auto-lock'
  | 'rollover';

export interface WorkspaceOption {
  label: string;
  icon: string;
  disabled?: boolean;
  divider?: boolean;
  fn: () => void;
}

export function WorkspaceMenu({ options }: { options: WorkspaceOption[] }) {
  return (
    <ActionMenu
      label="Workspace options"
      triggerClassName="app-menu"
      popupClassName="app-menu-popover"
    >
      {options.map((option) => (
        <button
          type="button"
          role="menuitem"
          key={option.label}
          className={option.divider ? 'menu-divider' : undefined}
          disabled={option.disabled}
          onClick={option.fn}
        >
          <Icon name={option.icon} />
          <span>{option.label}</span>
        </button>
      ))}
    </ActionMenu>
  );
}

export function useWorkspaceOptions({
  board,
  setModal,
  archiveCompleted,
  enabled,
  toggleNotifications,
  theme,
  run,
}: {
  board: Board | null;
  setModal: (modal: WorkspaceModal) => void;
  archiveCompleted: () => Promise<void>;
  enabled: boolean;
  toggleNotifications: () => Promise<void>;
  theme: () => void;
  run: Run;
}): WorkspaceOption[] {
  const install = useSyncExternalStore(subscribeInstall, getInstallPrompt);
  const completed = board?.tasks.filter((t) => !t.archivedAt && t.status === 'done').length || 0;
  return [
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
      fn: () => run(archiveCompleted),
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
      label: 'Export tasks…',
      disabled: !board,
      fn: () => setModal('export'),
    },
    ...(install
      ? [
          {
            icon: 'download',
            label: 'Install Taskpath',
            fn: () => run(installApp),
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
}
