import { workspaceViews as views } from '../../router.js';
import type { Route } from '../../types.js';
import { Icon } from '../icons';
import { navigate } from '../store';
export function WorkspaceNav({
  collapsed,
  running,
  view,
  toggleCollapsed,
  guide,
  lock,
}: {
  collapsed: boolean;
  running: number;
  view: Route['view'];
  toggleCollapsed: () => void;
  guide: () => void;
  lock: () => void;
}) {
  const activity = running ? `${running} running timer${running === 1 ? '' : 's'}` : undefined;
  return (
    <aside id="sidebar">
      <div className="sidebar-inner">
        <div className="sidebar-heading">
          <span className="nav-label">Workspace</span>
          <button
            id="sidebar-toggle"
            className="icon-button"
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={toggleCollapsed}
          >
            <Icon name="sidebar" />
          </button>
        </div>
        <nav aria-label="Workspace">
          {(Object.keys(views) as (keyof typeof views)[]).map((target) => (
            <button
              key={target}
              data-view={target}
              aria-label={views[target]}
              aria-description={target === 'time' ? activity : undefined}
              title={
                target === 'time' && activity
                  ? 'Time tracking · ' + activity
                  : collapsed
                    ? views[target]
                    : undefined
              }
              aria-current={view === target ? 'page' : undefined}
              onClick={() => {
                navigate({ view: target });
                window.scrollTo({ top: 0, behavior: 'instant' });
              }}
            >
              {target === 'time' ? (
                <span className="nav-clock" data-running={activity ? '' : undefined}>
                  <Icon name="clock" />
                </span>
              ) : (
                <Icon name={target} />
              )}
              <span className="nav-label">
                {target === 'time' ? (
                  <>
                    <span className="time-label-desktop">Time tracking</span>
                    <span className="time-label-mobile">Time</span>
                  </>
                ) : (
                  views[target]
                )}
              </span>
            </button>
          ))}
        </nav>
        <div className="sidebar-tools">
          <button
            type="button"
            onClick={guide}
            title="How it works (?)"
            aria-label="How it works"
            aria-keyshortcuts="?"
          >
            <Icon name="help" />
            <span className="nav-label">How it works</span>
            {!collapsed && <kbd aria-hidden="true">?</kbd>}
          </button>
          <button type="button" onClick={lock} title="Lock workspace" aria-label="Lock workspace">
            <Icon name="lock" />
            <span className="nav-label">Lock workspace</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
