import type { LayerStyle, OverlayState } from '../store/useSwitcherStore';
import { LayerRenderer } from './layerRenderer';

export type OverlayBoxStyle = 'rounded' | 'bar' | 'none';
export type OverlayPosition = 'bottom' | 'top';
export type OverlayTextAlign = 'center' | 'left';

export interface OverlayStyle {
  fontFamily: string;
  fontSizePx: number;
  fontWeight: string; // e.g. '400', '700'
  color: string;
  backgroundColor: string; // box behind text, e.g. "rgba(0,0,0,0.55)"
  paddingPx: number;
  bottomMarginPx: number;
  lineSpacingPx: number;
  maxWidthRatio: number; // fraction of canvas width text box may occupy

  boxStyle: OverlayBoxStyle; // 'rounded' pill/box, 'bar' full-width strip, 'none' no background
  borderRadiusPx: number; // used when boxStyle === 'rounded'
  position: OverlayPosition;
  textAlign: OverlayTextAlign;
  accentColor?: string; // left stripe for 'bar' style, underline for others
  referenceColor: string;
  uppercaseReference: boolean;
  textShadow: boolean; // used mainly when boxStyle === 'none' so text stays legible
}

export const DEFAULT_OVERLAY_STYLE: OverlayStyle = {
  fontFamily: '"Segoe UI", -apple-system, sans-serif',
  fontSizePx: 42,
  fontWeight: '600',
  color: '#ffffff',
  backgroundColor: 'rgba(0,0,0,0.55)',
  paddingPx: 20,
  bottomMarginPx: 60,
  lineSpacingPx: 10,
  maxWidthRatio: 0.85,
  boxStyle: 'rounded',
  borderRadiusPx: 10,
  position: 'bottom',
  textAlign: 'center',
  referenceColor: 'rgba(255,255,255,0.75)',
  uppercaseReference: false,
  textShadow: false,
};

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
  private overlay: OverlayState = { visible: false, lines: [] };
  private style: OverlayStyle = DEFAULT_OVERLAY_STYLE;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not get 2D context for compositor canvas');
    this.ctx = ctx;
    this.layerRenderer = new LayerRenderer(canvas.width, canvas.height);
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
    this.overlay = overlay;
  }

  setStyle(style: Partial<OverlayStyle>): void {
    this.style = { ...this.style, ...style };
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

    if (this.overlay.visible && this.overlay.layout === 'title') {
      this.drawTitleFrame();
    } else if (this.overlay.visible && this.overlay.lines.length > 0) {
      this.drawOverlayText();
    }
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

  private drawOverlayText(): void {
    const { ctx, canvas } = this;
    const s = this.style;
    ctx.font = `${s.fontWeight} ${s.fontSizePx}px ${s.fontFamily}`;
    ctx.textBaseline = 'middle';

    const lineHeight = s.fontSizePx + s.lineSpacingPx;
    const maxTextWidth = canvas.width * s.maxWidthRatio;
    const lines = this.wrap(this.overlay.lines, maxTextWidth);
    const textBlockHeight = lines.length * lineHeight;
    const isBar = s.boxStyle === 'bar';

    const widestLine = Math.max(...lines.map((line) => ctx.measureText(line).width));
    const boxWidth = isBar
      ? canvas.width
      : Math.min(widestLine + s.paddingPx * 2, maxTextWidth + s.paddingPx * 2);
    const boxHeight = textBlockHeight + s.paddingPx * 2;
    const boxX = isBar ? 0 : (canvas.width - boxWidth) / 2;
    const boxY =
      s.position === 'top'
        ? s.bottomMarginPx
        : canvas.height - s.bottomMarginPx - boxHeight;

    // Background box.
    if (s.boxStyle === 'rounded') {
      this.roundedRect(boxX, boxY, boxWidth, boxHeight, s.borderRadiusPx);
      ctx.fillStyle = s.backgroundColor;
      ctx.fill();
    } else if (s.boxStyle === 'bar') {
      ctx.fillStyle = s.backgroundColor;
      ctx.fillRect(boxX, boxY, boxWidth, boxHeight);
      if (s.accentColor) {
        ctx.fillStyle = s.accentColor;
        ctx.fillRect(boxX, boxY, 6, boxHeight);
      }
    }
    // boxStyle 'none' - skip background, rely on textShadow for legibility.

    if (s.boxStyle === 'none' && s.textShadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 2;
    }

    const textX =
      s.textAlign === 'left'
        ? boxX + s.paddingPx + (isBar ? 16 : 0)
        : canvas.width / 2;
    ctx.textAlign = s.textAlign === 'left' ? 'left' : 'center';
    ctx.fillStyle = s.color;

    lines.forEach((line, i) => {
      const y = boxY + s.paddingPx + i * lineHeight + lineHeight / 2;
      ctx.fillText(line, textX, y, maxTextWidth);
    });

    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    if (this.overlay.reference) {
      const refText = s.uppercaseReference
        ? this.overlay.reference.toUpperCase()
        : this.overlay.reference;
      ctx.font = `${s.fontWeight} ${Math.round(s.fontSizePx * 0.42)}px ${s.fontFamily}`;
      ctx.fillStyle = s.referenceColor;
      const refY = s.position === 'top' ? boxY + boxHeight + 18 : boxY - 18;
      ctx.fillText(refText, textX, refY, maxTextWidth);
    }
  }

  /** Full-width frame along the bottom edge: a large title with smaller
   * information lines under it, in the selected theme's colors. */
  private drawTitleFrame(): void {
    const { ctx, canvas } = this;
    const s = this.style;
    const accent = s.accentColor ?? s.referenceColor;
    const marginX = 48;
    const paddingY = 22;
    const maxWidth = canvas.width - marginX * 2;
    const titleFont = `700 44px ${s.fontFamily}`;
    const infoFont = `400 27px ${s.fontFamily}`;
    const titleLineHeight = 54;
    const infoLineHeight = 36;

    ctx.font = titleFont;
    const title = this.wrap(this.overlay.reference ? [this.overlay.reference] : [], maxWidth);
    ctx.font = infoFont;
    const info = this.wrap(this.overlay.lines, maxWidth);

    const height = paddingY * 2 + title.length * titleLineHeight + info.length * infoLineHeight;
    const top = canvas.height - height;

    // Themes without a box still need one here - the frame is the point.
    ctx.fillStyle = s.boxStyle === 'none' ? 'rgba(0,0,0,0.6)' : s.backgroundColor;
    ctx.fillRect(0, top, canvas.width, height);
    ctx.fillStyle = accent;
    ctx.fillRect(0, top, canvas.width, 5);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    let y = top + paddingY;

    ctx.font = titleFont;
    ctx.fillStyle = s.color;
    for (const line of title) {
      ctx.fillText(line, marginX, y + titleLineHeight / 2, maxWidth);
      y += titleLineHeight;
    }
    ctx.font = infoFont;
    ctx.globalAlpha = 0.88;
    for (const line of info) {
      ctx.fillText(line, marginX, y + infoLineHeight / 2, maxWidth);
      y += infoLineHeight;
    }
    ctx.globalAlpha = 1;
  }

  /** Breaks lines wider than maxWidth at spaces, using the current font. */
  private wrap(lines: string[], maxWidth: number): string[] {
    const out: string[] = [];
    for (const line of lines) {
      let current = '';
      for (const word of line.split(' ')) {
        const candidate = current ? `${current} ${word}` : word;
        if (current && this.ctx.measureText(candidate).width > maxWidth) {
          out.push(current);
          current = word;
        } else {
          current = candidate;
        }
      }
      out.push(current);
    }
    return out;
  }

  private roundedRect(x: number, y: number, w: number, h: number, r: number): void {
    const { ctx } = this;
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }
}
