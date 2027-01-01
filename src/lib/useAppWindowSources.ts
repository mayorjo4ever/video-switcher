import { useEffect } from 'react';
import { useSwitcherStore } from '../store/useSwitcherStore';
import { registerWindowRawId, unregisterWindowRawId, slugifyWindowName } from './windowSourceRegistry';

const POLL_INTERVAL_MS = 3000;

/** Substrings (case-insensitive) that identify OBH Presenter's window by
 * its title bar. Its stated public branding is "Only Believe — Hymns and
 * Bible" - matching loosely in case the exact title differs slightly. */
const AUTO_MATCH_PATTERNS = ['only believe', 'obh presenter', 'obhpresenter'];

function isAutoMatch(windowName: string): boolean {
  const lower = windowName.toLowerCase();
  return AUTO_MATCH_PATTERNS.some((pattern) => lower.includes(pattern));
}

/**
 * Periodically checks the OS's open window list and auto-adds any window
 * that looks like OBH Presenter as a video source (kind: 'window'), so it
 * shows up in the Video Sources row without the user manually picking it.
 * Removes the entry again if that window closes. Manually-added windows
 * (via the picker) are never added or removed here, only marked as connected
 * or not; the two are told apart by id prefix.
 *
 * The store id is derived from the window's title (slugified) rather than
 * the raw desktopCapturer id, and kept stable across polls even if the OS
 * hands back a different raw id for the same window from poll to poll -
 * the raw id is tracked separately in windowSourceRegistry and looked up
 * only when a stream actually needs to be acquired. This avoids treating
 * an unchanged window as a "new" source every 3 seconds, which was
 * dropping and re-acquiring the capture stream (visible as a blink) and
 * could silently orphan the active selection if the id ever shifted.
 */
export function useAppWindowSources(): void {
  const upsertSource = useSwitcherStore((s) => s.upsertSource);
  const removeSource = useSwitcherStore((s) => s.removeSource);

  useEffect(() => {
    let cancelled = false;
    let knownAutoIds = new Set<string>();

    const poll = async () => {
      if (cancelled) return;
      let windows: { id: string; name: string }[] = [];
      try {
        windows = await window.windowCapture.listSources();
      } catch {
        return;
      }

      // A window the person picked stays in the list when it is closed or
      // minimised, so note whether there is anything to show. Only the middle
      // part of a window id stays the same.
      const openHandles = new Set(windows.map((w) => w.id.split(':')[1]));
      useSwitcherStore
        .getState()
        .sources.filter((s) => s.id.startsWith('window-manual-'))
        .forEach((s) => upsertSource({ ...s, connected: openHandles.has(s.id.split(':')[1]) }));

      const matched = windows.filter((w) => isAutoMatch(w.name));
      const matchedIds = new Set(matched.map((w) => `window-auto-${slugifyWindowName(w.name)}`));

      matched.forEach((w) => {
        const stableId = `window-auto-${slugifyWindowName(w.name)}`;
        registerWindowRawId(stableId, w.id);
        // upsertSource itself no-ops on unchanged content, so calling this
        // every poll is safe - it won't create needless store churn for a
        // window that's just sitting there unchanged.
        upsertSource({ id: stableId, kind: 'window', label: w.name, connected: true });
      });

      // Remove auto-added entries whose window is no longer open.
      knownAutoIds.forEach((id) => {
        if (!matchedIds.has(id)) {
          unregisterWindowRawId(id);
          removeSource(id);
        }
      });
      knownAutoIds = matchedIds;
    };

    poll();
    const interval = setInterval(poll, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
