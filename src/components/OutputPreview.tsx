import { useEffect, useRef } from 'react';
import { useSwitcherStore } from '../store/useSwitcherStore';
import { useSourceElement } from '../lib/useSourceElement';
import { Compositor } from '../lib/compositor';
import { getThemeById } from '../lib/overlayThemes';

interface OutputPreviewProps {
  onCompositorReady: (compositor: Compositor) => void;
}

export function OutputPreview({ onCompositorReady }: OutputPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const compositorRef = useRef<Compositor | null>(null);

  const activeSourceId = useSwitcherStore((s) => s.activeSourceId);
  const overlay = useSwitcherStore((s) => s.overlay);
  const activeThemeId = useSwitcherStore((s) => s.activeThemeId);
  const pip = useSwitcherStore((s) => s.pip);
  const layer = useSwitcherStore((s) => s.layer);
  const layerStyle = useSwitcherStore((s) => s.layerStyle);
  // A source laid over itself would only show everything twice.
  const layerVisible = layer.enabled && layer.sourceId !== activeSourceId;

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

  // Apply the selected overlay theme's visual style (font, frame, colors).
  useEffect(() => {
    compositorRef.current?.setOverlayStyle(getThemeById(activeThemeId).style);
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

  useEffect(() => {
    compositorRef.current?.setLayerStyle(layerVisible ? layerStyle : null);
  }, [layerVisible, layerStyle]);

  useSourceElement(activeSourceId, (el) => compositorRef.current?.setActiveVideoElement(el));
  useSourceElement(pip.sourceId, (el) => compositorRef.current?.setPipVideoElement(el));
  useSourceElement(layer.sourceId, (el) => compositorRef.current?.setLayerVideoElement(el));

  return (
    <div className="output-preview">
      {/* Visible composited program output. */}
      <canvas ref={canvasRef} width={1280} height={720} className="output-preview__canvas" />
    </div>
  );
}
