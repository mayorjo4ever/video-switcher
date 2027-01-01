import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSwitcherStore, type VideoSource } from '../store/useSwitcherStore';
import { subscribeToFeed } from '../lib/sourceFeeds';

const GAP = 8;
const MIN_TILE_WIDTH = 150;
const SIGNAL_CHECK_MS = 500;
/** A camera or phone that sends no new picture for this long has no signal. */
const SIGNAL_LOST_MS = 3000;

type Signal = 'opening' | 'ok' | 'none';

/** The widest 16:9 tile with which everything fits without scrolling. */
function bestTileWidth(count: number, width: number, height: number): number {
  let best = 0;
  for (let columns = 1; columns <= count; columns++) {
    const rows = Math.ceil(count / columns);
    const byWidth = (width - GAP * (columns - 1)) / columns;
    const byHeight = ((height - GAP * (rows - 1)) / rows) * (16 / 9);
    best = Math.max(best, Math.min(byWidth, byHeight));
  }
  return Math.floor(Math.min(width, Math.max(best, MIN_TILE_WIDTH)));
}

/** Shows a source in `videoRef` and watches whether pictures keep coming. */
function useSourceSignal(
  source: VideoSource,
  videoRef: React.RefObject<HTMLVideoElement | null>,
): Signal {
  const [signal, setSignal] = useState<Signal>('opening');
  const { id, kind, epoch } = source;

  useEffect(() => {
    const video = videoRef.current;
    const opened = useSwitcherStore.getState().sources.find((s) => s.id === id);
    if (!video || !opened) return;
    let stream: MediaStream | null | undefined;
    let frames = 0;
    let lastFrameAt = 0;

    const check = () => {
      if (stream === undefined) return;
      const now = performance.now();
      const total = video.getVideoPlaybackQuality().totalVideoFrames;
      if (total !== frames) {
        frames = total;
        lastFrameAt = now;
      }
      const fresh = now - lastFrameAt < SIGNAL_LOST_MS;
      if (!stream) setSignal('none');
      // A window that isn't changing may send nothing new, and that is fine.
      else if (video.readyState >= 2 && (kind === 'window' || fresh)) setSignal('ok');
      else if (!fresh) setSignal('none');
    };

    const unsubscribe = subscribeToFeed(opened, (next) => {
      stream = next;
      video.srcObject = next;
      lastFrameAt = performance.now(); // give it time to send the first one
      if (next) video.play().catch(() => {});
      check();
    });
    const timer = setInterval(check, SIGNAL_CHECK_MS);
    return () => {
      clearInterval(timer);
      unsubscribe();
      video.srcObject = null;
    };
  }, [id, kind, epoch, videoRef]);

  return source.connected ? signal : 'none';
}

function SourceTile({ source }: { source: VideoSource }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const signal = useSourceSignal(source, videoRef);
  const isLive = useSwitcherStore((s) => s.activeSourceId === source.id);
  const isPip = useSwitcherStore((s) => s.pip.enabled && s.pip.sourceId === source.id);
  const isOver = useSwitcherStore((s) => s.layer.enabled && s.layer.sourceId === source.id);
  const setActiveSource = useSwitcherStore((s) => s.setActiveSource);

  return (
    <button
      className={`source-grid__tile${isLive ? ' source-grid__tile--live' : ''}`}
      title={isLive ? `${source.label} is live` : `Put ${source.label} on the live video`}
      aria-pressed={isLive}
      onClick={() => setActiveSource(source.id)}
    >
      <video ref={videoRef} className="source-grid__video" muted playsInline />
      {signal !== 'ok' && (
        <span className="source-grid__message">
          {signal === 'none' ? 'NO SIGNAL' : 'Opening…'}
        </span>
      )}
      <span className="source-grid__name">{source.label}</span>
      <span className="source-grid__badges">
        {isPip && <span className="source-grid__badge">PiP</span>}
        {isOver && <span className="source-grid__badge">OVER</span>}
        {isLive && <span className="source-grid__badge source-grid__badge--live">LIVE</span>}
      </span>
    </button>
  );
}

/** Every video source at once, to see which one to put on the live video. */
export function SourceGrid() {
  const sources = useSwitcherStore((s) => s.sources);
  const gridRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const measure = () => setSize({ width: grid.clientWidth, height: grid.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    return () => observer.disconnect();
  }, []);

  const tileWidth = bestTileWidth(sources.length, size.width, size.height);

  return (
    <div
      ref={gridRef}
      className="source-grid"
      aria-label="All video sources"
      style={
        sources.length > 0
          ? { gridTemplateColumns: `repeat(auto-fit, ${tileWidth}px)` }
          : undefined
      }
    >
      {sources.length === 0 && (
        <p className="source-grid__empty">
          No video sources yet. Add a phone or a window below, or plug in a camera.
        </p>
      )}
      {sources.map((source) => (
        <SourceTile key={source.id} source={source} />
      ))}
    </div>
  );
}
