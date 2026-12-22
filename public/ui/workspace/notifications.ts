import { useEffect, useRef, useState } from 'react';
import { isUnlocked, offlineRequest } from '../../offline.js';
import type { Board, Task } from '../../types.js';
import { getSnapshot, refresh } from '../store';

export function useDesktopReminders(
  board: Board | null,
  edit: (task: Task) => void,
  notify: (text: string) => void,
) {
  const [notifications, setNotifications] = useState(() => {
    try {
      return localStorage.getItem('taskpath-notifications') !== 'off';
    } catch {
      return true;
    }
  });
  const alive = useRef(true),
    notificationBusy = useRef(false),
    desktopNotifications = useRef(new Set<Notification>());

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      for (const notification of desktopNotifications.current) {
        notification.onclick = null;
        notification.close();
      }
      desktopNotifications.current.clear();
    };
  }, []);

  const enabled =
    notifications && 'Notification' in window && Notification.permission === 'granted';
  useEffect(() => {
    if (!board) return;
    const upcoming = board.tasks.filter(
      (t) =>
        !t.archivedAt &&
        t.reminderAt &&
        !t.reminderDismissedAt &&
        t.status !== 'done' &&
        t.reminderAt > board.serverTime,
    );
    const timer = upcoming.length
      ? setTimeout(
          () => void refresh(),
          Math.max(
            500,
            Math.min(
              60000,
              Math.min(...upcoming.map((t) => Date.parse(t.reminderAt!))) -
                Date.parse(board.serverTime) +
                100,
            ),
          ),
        )
      : undefined;
    if (board.reminders.length && enabled && !notificationBusy.current) {
      notificationBusy.current = true;
      void (async () => {
        try {
          const { tasks } = await offlineRequest('/api/reminders/claim', 'POST', {});
          if (!alive.current || !isUnlocked() || !tasks.length) return;
          const task = tasks.length === 1 ? tasks[0] : null;
          const n = new Notification('Taskpath reminder', {
            body: 'You have a reminder in Taskpath.',
            tag: task ? 'taskpath-reminder-' + task.reminderToken : 'taskpath-reminders',
            icon: document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]')?.href,
          });
          desktopNotifications.current.add(n);
          n.onclose = () => desktopNotifications.current.delete(n);
          const taskId = task?.id;
          n.onclick = () => {
            window.focus();
            n.close();
            const current = getSnapshot().board?.tasks.find((t) => t.id === taskId);
            if (alive.current && isUnlocked() && current && !document.querySelector('#task-dialog'))
              edit(current);
          };
        } catch {
        } finally {
          notificationBusy.current = false;
        }
      })();
    }
    return () => clearTimeout(timer);
  }, [board, enabled]);

  async function toggleNotifications() {
    if (!('Notification' in window) || !isSecureContext) {
      notify('Desktop notifications are unavailable. In-app reminders still work.');
      return;
    }
    let next = false;
    if (!enabled) {
      const permission =
        Notification.permission === 'default'
          ? await Notification.requestPermission()
          : Notification.permission;
      next = permission === 'granted';
    }
    if (!alive.current) return;
    setNotifications(next);
    try {
      localStorage.setItem('taskpath-notifications', next ? 'on' : 'off');
    } catch {}
    notify(next ? 'Desktop notifications enabled.' : 'Using in-app reminders.');
  }

  return { enabled, toggleNotifications };
}
