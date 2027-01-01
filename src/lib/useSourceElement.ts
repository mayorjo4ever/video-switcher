import { useEffect, useRef } from 'react';
import { useSwitcherStore } from '../store/useSwitcherStore';
import { subscribeToFeed } from './sourceFeeds';

interface HeldSource {
  el: HTMLVideoElement | null;
  unsubscribe: () => void;
}

const FIRST_FRAME_TIMEOUT_MS = 3000;

/** Resolves once the element has a frame to draw, or after a timeout. */
function waitForFirstFrame(el: HTMLVideoElement): Promise<void> {
  if (el.readyState >= 2) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, FIRST_FRAME_TIMEOUT_MS);
    el.addEventListener(
      'loadeddata',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

/**
 * Opens a source and hands `apply` a <video> playing it. The previous source
 * stays up until the new one has a picture, so a cut never passes through a
 * black or "NO SIGNAL" frame.
 *
 * Re-runs only for a different source, or the same phone back on a new
 * stream - not on every change to the sources array, which would re-open the
 * camera each time the window list is polled.
 */
export function useSourceElement(
  sourceId: string | null,
  apply: (el: HTMLVideoElement | null) => void,
): void {
  const heldRef = useRef<HeldSource | null>(null);
  const applyRef = useRef(apply);
  applyRef.current = apply;

  const epoch = useSwitcherStore((s) => s.sources.find((v) => v.id === sourceId)?.epoch ?? 0);

  useEffect(() => {
    let cancelled = false;
    let latest: MediaStream | null = null;

    const swapTo = (next: HeldSource) => {
      const previous = heldRef.current;
      heldRef.current = next;
      applyRef.current(next.el);
      if (previous?.el) previous.el.srcObject = null;
      if (previous && previous.unsubscribe !== next.unsubscribe) previous.unsubscribe();
    };

    const source = useSwitcherStore.getState().sources.find((s) => s.id === sourceId);
    if (!source) {
      swapTo({ el: null, unsubscribe: () => {} });
      return;
    }

    const unsubscribe = subscribeToFeed(source, async (stream) => {
      if (cancelled) return;
      latest = stream;
      let el: HTMLVideoElement | null = null;
      if (stream) {
        el = document.createElement('video');
        el.muted = true;
        el.playsInline = true;
        el.srcObject = stream;
        el.play().catch(() => {});
        await waitForFirstFrame(el);
        if (cancelled || latest !== stream) {
          el.srcObject = null;
          return;
        }
      }
      swapTo({ el, unsubscribe });
    });

    return () => {
      cancelled = true;
      // If it is on screen it stays open until the next source replaces it.
      if (heldRef.current?.unsubscribe !== unsubscribe) unsubscribe();
    };
  }, [sourceId, epoch]);
}
