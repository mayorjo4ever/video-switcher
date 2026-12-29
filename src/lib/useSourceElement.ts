import { useEffect, useRef } from 'react';
import { useSwitcherStore } from '../store/useSwitcherStore';
import { acquireSourceStream } from './acquireSourceStream';
import { stopStream } from './localSources';

interface HeldSource {
  el: HTMLVideoElement;
  stream: MediaStream;
  ownedByUs: boolean;
}

const FIRST_FRAME_TIMEOUT_MS = 3000;

function release(held: HeldSource | null): void {
  if (!held) return;
  held.el.srcObject = null;
  if (held.ownedByUs) stopStream(held.stream);
}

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

    const swapTo = (next: HeldSource | null) => {
      applyRef.current(next?.el ?? null);
      release(heldRef.current);
      heldRef.current = next;
    };

    const source = useSwitcherStore.getState().sources.find((s) => s.id === sourceId);
    if (!source) {
      swapTo(null);
      return;
    }

    (async () => {
      let next: HeldSource | null = null;
      try {
        const { stream, ownedByUs } = await acquireSourceStream(source);
        if (stream) {
          const el = document.createElement('video');
          el.muted = true;
          el.playsInline = true;
          el.srcObject = stream;
          next = { el, stream, ownedByUs };
          if (!cancelled) {
            el.play().catch(() => {});
            await waitForFirstFrame(el);
          }
        }
      } catch (err) {
        console.warn(`Could not open video source "${source.label}":`, err);
      }
      if (cancelled) release(next);
      else swapTo(next);
    })();

    return () => {
      cancelled = true;
    };
  }, [sourceId, epoch]);
}
