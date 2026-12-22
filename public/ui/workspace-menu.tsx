import { Icon } from './icons';
import { ActionMenu } from './action-menu';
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
