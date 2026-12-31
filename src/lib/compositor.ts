import type { LayerStyle, OverlayState } from '../store/useSwitcherStore';
import { LayerRenderer } from './layerRenderer';
import { OverlayRenderer } from './overlayRenderer';
import type { OverlayStyle } from './overlayThemes';

export type PipPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface PipStyle {
  opacity: number; // 0-1, "faded" so it doesn't fight the primary source
  sizeRatio: number; // fraction of canvas width the PiP box occupies
  position: PipPosition;
  marginPx: number;
  borderColor: string;
  borderWidthPx: number;
}

export const DEFAULT_PIP_STYLE: PipStyle = {
  opacity: 0.75,
  sizeRatio: 0.28,
  position: 'bottom-right',
  marginPx: 24,
  borderColor: 'rgba(255,255,255,0.35)',
  borderWidthPx: 2,
};
/** Both <video> and <img> work identically with canvas.drawImage - an MJPEG
 * phone source renders as an <img> (the browser handles the multipart
 * stream natively), while local/window sources use <video>. */
export type MediaElement = HTMLVideoElement | HTMLImageElement;

function isElementReady(el: MediaElement): boolean {
  return el instanceof HTMLVideoElement ? el.readyState >= 2 : el.complete && el.naturalWidth > 0;
}

function elementWidth(el: MediaElement): number {
  return el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth;
}

function elementHeight(el: MediaElement): number {
  return el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight;
}

/**
 * Owns the output <canvas>, draws the active source's video frame each
 * animation frame, then draws overlay text on top, and exposes
 * canvas.captureStream() for recording / RTMP piping.
 *
 * Swapping the active source is just swapping which element this reads
 * from - the output stream never restarts, matching how a hardware
 * switcher cuts between inputs without dropping the program feed.
 */
export class Compositor {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rafId: number | null = null;
  private activeVideoEl: MediaElement | null = null;
  private audioTrack: MediaStreamTrack | null = null;
  private pipVideoEl: MediaElement | null = null;
  private pipStyle: PipStyle = DEFAULT_PIP_STYLE;
  private pipEnabled = false;
  private layerVideoEl: HTMLVideoElement | null = null;
  private layerStyle: LayerStyle | null = null; // null = hidden
  private layerRenderer: LayerRenderer;
  private overlayRenderer: OverlayRenderer;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not get 2D context for compositor canvas');
    this.ctx = ctx;
    this.layerRenderer = new LayerRenderer(canvas.width, canvas.height);
    this.overlayRenderer = new OverlayRenderer(canvas.width, canvas.height);
  }

  setActiveVideoElement(videoEl: MediaElement | null): void {
    this.activeVideoEl = videoEl;
  }

  /** The track that rides along with the composited video - the constant
   * AudioEngine.getOutputTrack(), whichever mic is selected. */
  setAudioTrack(track: MediaStreamTrack): void {
    this.audioTrack = track;
  }

  /** The secondary element drawn as a small, faded inset box on top
   * of the primary frame - e.g. OBH Presenter's projected output shown as
   * a corner PiP over a camera feed. Pass null to clear it. */
  setPipVideoElement(videoEl: MediaElement | null): void {
    this.pipVideoEl = videoEl;
  }

  setPipEnabled(enabled: boolean): void {
    this.pipEnabled = enabled;
  }

  setPipStyle(style: Partial<PipStyle>): void {
    this.pipStyle = { ...this.pipStyle, ...style };
  }

  /** The element drawn over the whole picture, e.g. the verse screen. */
  setLayerVideoElement(videoEl: HTMLVideoElement | null): void {
    this.layerVideoEl = videoEl;
  }

  /** Pass null to hide the layer. */
  setLayerStyle(style: LayerStyle | null): void {
    this.layerStyle = style;
  }

  setOverlay(overlay: OverlayState): void {
    this.overlayRenderer.setOverlay(overlay);
  }

  setOverlayStyle(style: OverlayStyle): void {
    this.overlayRenderer.setStyle(style);
  }

  start(): void {
    if (this.rafId !== null) return;
    const draw = () => {
      this.drawFrame();
      this.rafId = requestAnimationFrame(draw);
    };
    this.rafId = requestAnimationFrame(draw);
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  /**
   * The composited output - feed this to MediaRecorder or an FFmpeg pipe.
   * canvas.captureStream() only ever produces a video track, so the
   * audio track (from AudioEngine) is added in here explicitly - otherwise
   * every recording/stream comes out silent regardless of camera/mic.
   */
  captureOutputStream(fps = 30): MediaStream {
    const stream = this.canvas.captureStream(fps);
    if (this.audioTrack) {
      stream.addTrack(this.audioTrack);
    }
    return stream;
  }

  private drawFrame(): void {
    const { ctx, canvas } = this;
    const video = this.activeVideoEl;

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (video && isElementReady(video)) {
      // Fit inside the output without stretching - a phone held upright gets
      // black bars at the sides.
      const w = elementWidth(video);
      const h = elementHeight(video);
      const scale = Math.min(canvas.width / w, canvas.height / h);
      ctx.drawImage(
        video,
        (canvas.width - w * scale) / 2,
        (canvas.height - h * scale) / 2,
        w * scale,
        h * scale,
      );
    } else {
      this.drawNoSignal();
    }

    const layerEl = this.layerVideoEl;
    if (this.layerStyle && layerEl && isElementReady(layerEl)) {
      this.layerRenderer.draw(ctx, layerEl, this.layerStyle);
    }

    if (this.pipEnabled && this.pipVideoEl && isElementReady(this.pipVideoEl)) {
      this.drawPip();
    }

    this.overlayRenderer.draw(ctx);
  }

  private drawPip(): void {
    const { ctx, canvas } = this;
    const s = this.pipStyle;
    const video = this.pipVideoEl!;

    const boxWidth = canvas.width * s.sizeRatio;
    const videoAspect = elementWidth(video) / elementHeight(video) || 16 / 9;
    const boxHeight = boxWidth / videoAspect;

    let x: number;
    let y: number;
    switch (s.position) {
      case 'top-left':
        x = s.marginPx;
        y = s.marginPx;
        break;
      case 'top-right':
        x = canvas.width - boxWidth - s.marginPx;
        y = s.marginPx;
        break;
      case 'bottom-left':
        x = s.marginPx;
        y = canvas.height - boxHeight - s.marginPx;
        break;
      case 'bottom-right':
      default:
        x = canvas.width - boxWidth - s.marginPx;
        y = canvas.height - boxHeight - s.marginPx;
        break;
    }

    ctx.save();
    ctx.globalAlpha = s.opacity;
    ctx.drawImage(video, x, y, boxWidth, boxHeight);
    ctx.restore();

    if (s.borderWidthPx > 0) {
      ctx.strokeStyle = s.borderColor;
      ctx.lineWidth = s.borderWidthPx;
      ctx.strokeRect(x, y, boxWidth, boxHeight);
    }
  }

  private drawNoSignal(): void {
    const { ctx, canvas } = this;
    ctx.fillStyle = '#666666';
    ctx.font = '24px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('NO SIGNAL', canvas.width / 2, canvas.height / 2);
  }
}
