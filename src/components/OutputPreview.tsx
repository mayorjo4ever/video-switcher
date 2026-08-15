import { useEffect, useRef } from 'react';
import { useSwitcherStore } from '../store/useSwitcherStore';
import { stopStream } from '../lib/localSources';
import { acquireSourceStream } from '../lib/acquireSourceStream';
import { Compositor } from '../lib/compositor';
import { getThemeById } from '../lib/overlayThemes';

interface OutputPreviewProps {
  onCompositorReady: (compositor: Compositor) => void;
}

export function OutputPreview({ onCompositorReady }: OutputPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const pipVideoRef = useRef<HTMLVideoElement>(null);
  const compositorRef = useRef<Compositor | null>(null);

  const currentStreamRef = useRef<MediaStream | null>(null);
  const currentStreamOwnedRef = useRef(false);
  const pipStreamRef = useRef<MediaStream | null>(null);
  const pipStreamOwnedRef = useRef(false);

  const activeSourceId = useSwitcherStore((s) => s.activeSourceId);
  const overlay = useSwitcherStore((s) => s.overlay);
  const activeThemeId = useSwitcherStore((s) => s.activeThemeId);
  const pip = useSwitcherStore((s) => s.pip);

  // Set up compositor once.
  useEffect(() => {
    if (!canvasRef.current) return;
    const compositor = new Compositor(canvasRef.current);
    compositor.start();
    compositorRef.current = compositor;
    onCompositorReady(compositor);
    return () => compositor.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep overlay text in sync with the store.
  useEffect(() => {
    compositorRef.current?.setOverlay(overlay);
  }, [overlay]);

  // Apply the selected overlay theme's visual style (font, box, position, etc).
  useEffect(() => {
    compositorRef.current?.setStyle(getThemeById(activeThemeId).style);
  }, [activeThemeId]);

  // Keep the PiP box's look (opacity/size/position) and on/off state in
  // sync with the store - separate from which source feeds it.
  useEffect(() => {
    compositorRef.current?.setPipEnabled(pip.enabled);
    compositorRef.current?.setPipStyle({
      opacity: pip.opacity,
      sizeRatio: pip.sizeRatio,
      position: pip.position,
    });
  }, [pip.enabled, pip.opacity, pip.sizeRatio, pip.position]);

  // Swap the active source's stream into the hidden <video> the compositor
  // reads from. Deliberately depends only on activeSourceId, not the full
  // sources array - that array gets a new reference on every store update
  // (e.g. the window-capture poll refreshing every few seconds) even when
  // nothing relevant changed, which was tearing down and re-acquiring the
  // stream on every poll and showing up as a visible blink.
  useEffect(() => {
    const activeSource = useSwitcherStore.getState().sources.find((s) => s.id === activeSourceId);
    if (!activeSource || !videoRef.current) {
      compositorRef.current?.setActiveVideoElement(null);
      return;
    }

    let cancelled = false;

    (async () => {
      const { stream: newStream, ownedByUs } = await acquireSourceStream(activeSource);
      if (!newStream) return;

      if (cancelled) {
        if (ownedByUs) stopStream(newStream);
        return;
      }

      if (currentStreamOwnedRef.current) stopStream(currentStreamRef.current);
      currentStreamRef.current = newStream;
      currentStreamOwnedRef.current = ownedByUs;

      if (videoRef.current) {
        videoRef.current.srcObject = newStream;
        await videoRef.current.play().catch(() => {});
        compositorRef.current?.setActiveVideoElement(videoRef.current);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeSourceId]);

  // Same pattern as the primary source, for the PiP box's source. Only
  // depends on pip.sourceId - not the sources array - for the same
  // blink-avoidance reason as above.
  useEffect(() => {
    const pipSourceId = pip.sourceId;
    if (!pipSourceId) {
      compositorRef.current?.setPipVideoElement(null);
      return;
    }

    const pipSource = useSwitcherStore.getState().sources.find((s) => s.id === pipSourceId);
    if (!pipSource) {
      compositorRef.current?.setPipVideoElement(null);
      return;
    }

    if (!pipVideoRef.current) {
      compositorRef.current?.setPipVideoElement(null);
      return;
    }

    let cancelled = false;

    (async () => {
      const { stream: newStream, ownedByUs } = await acquireSourceStream(pipSource);
      if (!newStream) return;

      if (cancelled) {
        if (ownedByUs) stopStream(newStream);
        return;
      }

      if (pipStreamOwnedRef.current) stopStream(pipStreamRef.current);
      pipStreamRef.current = newStream;
      pipStreamOwnedRef.current = ownedByUs;

      if (pipVideoRef.current) {
        pipVideoRef.current.srcObject = newStream;
        await pipVideoRef.current.play().catch(() => {});
        compositorRef.current?.setPipVideoElement(pipVideoRef.current);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pip.sourceId]);

  return (
    <div className="output-preview">
      {/* Hidden source videos - the compositor draws frames from these. */}
      <video ref={videoRef} muted style={{ display: 'none' }} />
      <video ref={pipVideoRef} muted style={{ display: 'none' }} />
      {/* Visible composited program output. */}
      <canvas ref={canvasRef} width={1280} height={720} className="output-preview__canvas" />
    </div>
  );
}
