import type { LayerStyle } from '../store/useSwitcherStore';

/** Brightness above which a pixel is fully part of the words. Low enough that
 * colored text (gold, sky blue) still comes out solid. */
const SOLID_ABOVE_CUTOFF = 0.5;

/** Always cut off each side: a captured window can have a thin bright border. */
const EDGE_TRIM = 0.005;

function makeCanvas(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not get 2D context for the layer');
  return ctx;
}

function paint(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  operation: GlobalCompositeOperation,
  filter = 'none',
): void {
  ctx.globalCompositeOperation = operation;
  ctx.filter = filter;
  ctx.drawImage(image, 0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.filter = 'none';
}

function fill(
  ctx: CanvasRenderingContext2D,
  operation: GlobalCompositeOperation,
  color: string,
): void {
  ctx.globalCompositeOperation = operation;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}

/**
 * Draws a second source over the whole picture. In 'words' mode the dark
 * background of that source disappears and only its bright parts (the words)
 * stay, with a soft shade behind them so they can be read over a bright
 * camera picture. Nothing bright in the source means nothing is drawn, so
 * blanking the verse screen clears the output by itself.
 */
export class LayerRenderer {
  private words: CanvasRenderingContext2D;
  /** White = camera shows, black = words cover it, gray = shaded camera. */
  private hole: CanvasRenderingContext2D;
  /** Works out the shade. Small, as it is only ever shown blurred. */
  private shade: CanvasRenderingContext2D;

  private preparedFor: { source: HTMLVideoElement; frame: number; style: LayerStyle } | null = null;

  constructor(width: number, height: number) {
    this.words = makeCanvas(width, height);
    this.hole = makeCanvas(width, height);
    this.shade = makeCanvas(Math.round(width / 8), Math.round(height / 8));
  }

  draw(out: CanvasRenderingContext2D, source: HTMLVideoElement, style: LayerStyle): void {
    out.save();
    if (style.mode === 'whole') {
      out.globalAlpha = style.opacity;
      this.place(out, source, style);
      out.restore();
      return;
    }

    // The output is redrawn more often than the source sends a new picture.
    const frame = source.getVideoPlaybackQuality().totalVideoFrames;
    const last = this.preparedFor;
    if (last?.source !== source || last.frame !== frame || last.style !== style) {
      this.prepareWords(source, style);
      this.preparedFor = { source, frame, style };
    }

    out.globalAlpha = style.opacity;
    out.globalCompositeOperation = 'multiply';
    out.drawImage(this.hole.canvas, 0, 0);
    out.globalCompositeOperation = 'lighter';
    out.drawImage(this.words.canvas, 0, 0);
    out.restore();
  }

  /** Draws the source at its size and position, without stretching it. */
  private place(ctx: CanvasRenderingContext2D, source: HTMLVideoElement, style: LayerStyle): void {
    const { width, height } = ctx.canvas;
    const cropX = source.videoWidth * EDGE_TRIM;
    const cropWidth = source.videoWidth - cropX * 2;
    const cropTop = source.videoHeight * Math.max(style.trimTop, EDGE_TRIM);
    const cropHeight = source.videoHeight * (1 - EDGE_TRIM) - cropTop;
    const scale = Math.min(width / cropWidth, height / cropHeight) * style.sizeRatio;
    const w = cropWidth * scale;
    const h = cropHeight * scale;
    const x = (width - w) / 2;
    const y =
      style.position === 'top' ? 0 : style.position === 'bottom' ? height - h : (height - h) / 2;
    ctx.drawImage(source, cropX, cropTop, cropWidth, cropHeight, x, y, w, h);
  }

  private prepareWords(source: HTMLVideoElement, style: LayerStyle): void {
    const { words, hole, shade } = this;
    fill(words, 'source-over', '#000');
    this.place(words, source, style);

    // Stretch the brightness range so that `cutoff` and below becomes black
    // and `cutoff + SOLID_ABOVE_CUTOFF` and above becomes white.
    const low = style.cutoff;
    const high = low + SOLID_ABOVE_CUTOFF;
    const mask = `grayscale(1) brightness(${1 / (low + high)}) contrast(${(high + low) / (high - low)})`;
    paint(hole, words.canvas, 'copy', `${mask} invert(1)`);

    // Clear the background's own color out of the words.
    paint(words, hole.canvas, 'multiply', 'invert(1)');

    // Blur over solid black, as blurring fades the canvas edges.
    fill(shade, 'source-over', '#000');
    paint(shade, hole.canvas, 'source-over', 'invert(1) blur(6px) brightness(5)');
    fill(shade, 'difference', '#fff'); // invert
    hole.globalAlpha = style.shade;
    paint(hole, shade.canvas, 'multiply');
    hole.globalAlpha = 1;
  }
}
