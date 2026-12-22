import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import type { Route } from '../../types.js';
import { WorkspaceNav } from './nav';

function useSidebar() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('taskpath-sidebar-collapsed') === 'true';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    const pref = (e: StorageEvent) => {
      if (e.key === 'taskpath-sidebar-collapsed' || e.key === null) {
        try {
          setCollapsed(localStorage.getItem('taskpath-sidebar-collapsed') === 'true');
        } catch {}
      }
    };
    window.addEventListener('storage', pref);
    return () => window.removeEventListener('storage', pref);
  }, []);
  function toggleCollapsed() {
    setCollapsed(!collapsed);
    try {
      localStorage.setItem('taskpath-sidebar-collapsed', String(!collapsed));
    } catch {}
  }
  return { collapsed, toggleCollapsed };
}

function useMobileKeyboard() {
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    let full = innerHeight;
    const update = () => {
      const vp = visualViewport;
      if (!vp) return;
      const editing = document.activeElement?.matches('input,textarea,[contenteditable="true"]');
      if (!editing) full = innerHeight;
      setKeyboard(
        matchMedia('(max-width:760px)').matches &&
          !!editing &&
          vp.scale === 1 &&
          full - vp.height > 120,
      );
    };
    const abort = new AbortController();
    for (const name of ['resize', 'focusin', 'focusout'])
      window.addEventListener(name, update, { signal: abort.signal });
    visualViewport?.addEventListener('resize', update, {
      signal: abort.signal,
    });
    return () => abort.abort();
  }, []);
  return keyboard;
}

export function WorkspaceLayout({
  view,
  running,
  guide,
  lock,
  privacy,
  children,
}: {
  view: Route['view'];
  running: number;
  guide: () => void;
  lock: () => void;
  privacy: () => void;
  children: ReactNode;
}) {
  const { collapsed, toggleCollapsed } = useSidebar();
  const keyboard = useMobileKeyboard();
  useEffect(() => {
    document.body.classList.toggle('files-view', view === 'files');
    return () => document.body.classList.remove('files-view');
  }, [view]);
  const viewId = view === 'archive' || view === 'board' ? 'board' : `${view}-view`;
  useLayoutEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const element = document.getElementById(viewId);
    const animation = element?.animate(
      [
        { opacity: 0, transform: 'translateY(4px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 160, easing: 'ease-out' },
    );
    return () => animation?.cancel();
  }, [view, viewId]);

  return (
    <>
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          const target = document.getElementById(viewId) ?? document.getElementById('error-banner');
          target?.focus({ preventScroll: true });
          target?.scrollIntoView({ block: 'start' });
        }}
      >
        Skip to content
      </a>
      <main
        id="main"
        className={`${collapsed ? 'sidebar-collapsed ' : ''}${keyboard ? 'mobile-keyboard' : ''}`}
      >
        <WorkspaceNav
          collapsed={collapsed}
          running={running}
          view={view}
          guide={guide}
          lock={lock}
          toggleCollapsed={toggleCollapsed}
        />
        <div className="workspace-content">
          {children}
          <footer className="board-footer">
            <p>Plan your week. Pick your day.</p>
            <button className="subtle-button" onClick={privacy}>
              Privacy notice
            </button>
          </footer>
        </div>
      </main>
    </>
  );
}
