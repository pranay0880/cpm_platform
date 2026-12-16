'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { checkProjectVersion } from '@/app/(app)/projects/[code]/live-actions';

/** How often an open board or backlog checks for changes made by other people. */
const CHECK_MS = 30_000;
/** Fired by the notification bell when new notifications arrive, to check straight away. */
export const NOTIFICATIONS_EVENT = 'pmp:new-notifications';

/** True while reloading would get in the way: dragging a card, typing, or a dialog is open. */
function isBusy(dragging: boolean): boolean {
  if (dragging || document.querySelector('dialog[open]')) {
    return true;
  }
  const active = document.activeElement;
  return active instanceof HTMLElement && active.matches('input, textarea, select, [contenteditable="true"]');
}

/**
 * Keeps a project's board or backlog up to date with other people's changes, without a manual reload.
 * Every 30 s while the tab is visible (and when it becomes visible again, or a notification arrives)
 * it asks for the project's change marker, and refreshes the page data only when it changed.
 * Renders nothing.
 */
export function LiveRefresh({
  projectCode,
  version,
}: {
  /** The project to watch, or null for every project (the cross-project backlog). */
  projectCode: string | null;
  version: string | null;
}) {
  const router = useRouter();
  const known = useRef(version);

  // Each server render (including after your own changes) brings the current marker.
  useEffect(() => {
    known.current = version;
  }, [version]);

  useEffect(() => {
    let dragging = false;
    let checking = false;

    const check = async () => {
      if (checking || document.visibilityState !== 'visible') {
        return;
      }
      checking = true;
      try {
        const latest = await checkProjectVersion(projectCode);
        // When busy, leave the marker alone so the next check tries again.
        if (latest !== null && latest !== known.current && !isBusy(dragging)) {
          known.current = latest;
          router.refresh();
        }
      } catch {
        // Offline or signed out: try again at the next check.
      } finally {
        checking = false;
      }
    };

    const onDragStart = () => {
      dragging = true;
    };
    const onDragEnd = () => {
      dragging = false;
    };

    const timer = setInterval(check, CHECK_MS);
    document.addEventListener('visibilitychange', check);
    window.addEventListener(NOTIFICATIONS_EVENT, check);
    document.addEventListener('dragstart', onDragStart);
    document.addEventListener('dragend', onDragEnd);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener(NOTIFICATIONS_EVENT, check);
      document.removeEventListener('dragstart', onDragStart);
      document.removeEventListener('dragend', onDragEnd);
    };
  }, [projectCode, router]);

  return null;
}
