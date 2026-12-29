import type { OverlayState } from '../store/useSwitcherStore';
import { DEFAULT_THEME_ID, getThemeById, type OverlayStyle } from './overlayThemes';

const SHOW_HIDE_MS = 380;
const REPLACE_MS = 240;
const SLIDE_PX = 28;

/** Space kept free at the sides of the picture. */
const MARGIN = 56;
/** Gap between a floating caption or title and the bottom of the picture. */
const BOTTOM_GAP = 48;
const REFERENCE_SIZE = 22;
/** Long texts get smaller, down to this, before they take over the picture. */
const MIN_TEXT_SCALE = 0.62;
const MAX_TEXT_HEIGHT_RATIO = 0.4;

type Ctx = CanvasRenderingContext2D;

interface TextBlock {
  lines: string[];
  font: string;
  sizePx: number;
  lineHeight: number;
  width: number;
  height: number;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const EMPTY_BLOCK: TextBlock = {
  lines: [],
  font: '',
  sizePx: 0,
  lineHeight: 0,
  width: 0,
  height: 0,
};

/**
 * Draws the overlay texts (captions and title frames). Each text is painted
 * once onto its own canvas and then only copied into every output frame, so
 * shadows and gradients cost nothing while it is on air. Showing and hiding
 * slides and fades; changing the text or theme crossfades.
 */
export class OverlayRenderer {
  private overlay: OverlayState = { visible: false, lines: [] };
  private style: OverlayStyle = getThemeById(DEFAULT_THEME_ID).style;

  private current: HTMLCanvasElement | null = null;
  private previous: HTMLCanvasElement | null = null;
  private changedAt = -Infinity;
  private updateId = 0;

  constructor(
    private width: number,
    private height: number,
  ) {}

  setOverlay(overlay: OverlayState): void {
    this.overlay = overlay;
    void this.update();
  }

  setStyle(style: OverlayStyle): void {
    this.style = style;
    void this.update();
  }

  draw(out: Ctx): void {
    const { current, previous } = this;
    if (!current && !previous) return;

    const replacing = current !== null && previous !== null;
    const elapsed = performance.now() - this.changedAt;
    const progress = Math.min(1, elapsed / (replacing ? REPLACE_MS : SHOW_HIDE_MS));
    const eased = 1 - (1 - progress) ** 3;
    if (progress === 1) this.previous = null;

    const paint = (image: HTMLCanvasElement, amount: number) => {
      if (amount <= 0) return;
      out.save();
      out.globalAlpha = amount;
      out.drawImage(image, 0, replacing ? 0 : (1 - amount) * SLIDE_PX);
      out.restore();
    };
    if (previous) paint(previous, 1 - eased);
    if (current) paint(current, eased);
  }

  private async update(): Promise<void> {
    const id = ++this.updateId;
    const { overlay, style } = this;
    const words = [overlay.reference ?? '', ...overlay.lines].join(' ').trim();
    const visible = overlay.visible && words !== '';
    if (!visible && !this.current) return;

    if (visible) {
      // A canvas does not wait for fonts: painting too early would put the
      // wrong one on air. Passing the words loads the accented letters too.
      await Promise.allSettled(
        [500, 600, 700, 800].map((weight) =>
          document.fonts.load(`${weight} 40px ${style.fontFamily}`, words + words.toUpperCase()),
        ),
      );
      if (id !== this.updateId) return; // something newer came in meanwhile
    }

    this.previous = this.current;
    this.current = visible ? this.render(overlay, style) : null;
    this.changedAt = performance.now();
  }

  private render(overlay: OverlayState, style: OverlayStyle): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = this.width;
    canvas.height = this.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not get 2D context for the overlay');
    ctx.textBaseline = 'alphabetic';
    if (overlay.layout === 'title') drawTitle(ctx, style, overlay);
    else drawCaption(ctx, style, overlay);
    return canvas;
  }
}

// --- Captions (verses, lyrics) ---------------------------------------------

function drawCaption(ctx: Ctx, s: OverlayStyle, overlay: OverlayState): void {
  const { width, height } = ctx.canvas;
  const align = s.frame === 'panel' ? 'left' : 'center';
  const padX = 44;
  const text = fitText(
    ctx,
    overlay.lines,
    s,
    s.fontWeight,
    s.fontSizePx,
    width - (MARGIN + padX) * 2,
    height * MAX_TEXT_HEIGHT_RATIO,
  );
  const reference = overlay.reference?.toUpperCase() ?? '';
  setReferenceFont(ctx, s);
  const referenceWidth = reference ? ctx.measureText(reference).width : 0;
  ctx.letterSpacing = '0px';

  // 'panel' and 'bubble' carry the reference on a tag on the top edge.
  const tagged = s.frame === 'panel' || s.frame === 'bubble';
  const padY = s.frame === 'ornate' ? 34 : 26;
  const referenceRow = reference && !tagged ? 42 : 0;
  // Half of the bubble's tag hangs into the box.
  const tagInset = reference && s.frame === 'bubble' ? 12 : 0;

  const w = Math.max(text.width, referenceWidth + 110) + padX * 2;
  const h = padY * 2 + referenceRow + tagInset + text.height;
  const box: Box = {
    x: align === 'left' ? MARGIN : (width - w) / 2,
    y: height - BOTTOM_GAP - h,
    w,
    h,
  };

  if (s.frame === 'scrim') drawScrim(ctx, s, box.y);
  else drawBox(ctx, s, box, reference && s.frame === 'panel' ? [0, 8, 8, 8] : undefined);

  const textX = align === 'left' ? box.x + padX : width / 2;
  if (reference) {
    if (tagged) drawTag(ctx, s, box, reference, referenceWidth);
    else drawReference(ctx, s, reference, referenceWidth, box.y + padY);
  }
  ctx.textAlign = align;
  ctx.fillStyle = s.color;
  drawText(ctx, text, textX, box.y + padY + referenceRow + tagInset, softShadow(s));
}

/** The reference centered above the words, with a short line on each side. */
function drawReference(ctx: Ctx, s: OverlayStyle, text: string, width: number, top: number): void {
  const centerX = ctx.canvas.width / 2;
  const middle = top + REFERENCE_SIZE / 2;
  setReferenceFont(ctx, s);
  ctx.textAlign = 'center';
  ctx.fillStyle = s.accent;
  withShadow(ctx, softShadow(s), () => ctx.fillText(text, centerX, baseline(middle, REFERENCE_SIZE)));
  ctx.letterSpacing = '0px';
  for (const side of [-1, 1]) {
    const near = centerX + side * (width / 2 + 16);
    const far = near + side * 38;
    ctx.fillStyle = fade(ctx, near, far, s.accent);
    ctx.fillRect(Math.min(near, far), middle - 1, 38, 2);
  }
}

/** The reference on a small colored label attached to the top of the box. */
function drawTag(ctx: Ctx, s: OverlayStyle, box: Box, text: string, textWidth: number): void {
  const h = 42;
  const w = textWidth + 48;
  const bubble = s.frame === 'bubble';
  const x = bubble ? (ctx.canvas.width - w) / 2 : box.x;
  const y = bubble ? box.y - h / 2 : box.y - h;
  ctx.fillStyle = s.accent;
  withShadow(ctx, bubble ? 'rgba(0,0,0,0.35)' : null, () => {
    roundRect(ctx, { x, y, w, h }, bubble ? h / 2 : [8, 8, 0, 0]);
    ctx.fill();
  });
  setReferenceFont(ctx, s);
  ctx.textAlign = 'left';
  ctx.fillStyle = s.onAccent;
  ctx.fillText(text, x + 24, baseline(y + h / 2, REFERENCE_SIZE));
  ctx.letterSpacing = '0px';
}

// --- Title frames ------------------------------------------------------------

function drawTitle(ctx: Ctx, s: OverlayStyle, overlay: OverlayState): void {
  const floating = s.frame === 'panel' || s.frame === 'bubble';
  const maxWidth = ctx.canvas.width - (MARGIN + 40) * 2;
  const titleWeight = s.frame === 'ornate' ? 700 : 800;
  let title = EMPTY_BLOCK;
  if (overlay.reference) {
    // Prefer one smaller line over breaking the title, but if it has to be
    // broken anyway, two larger lines read better.
    title = fitText(ctx, [overlay.reference], s, titleWeight, 50, maxWidth, 66);
    if (title.lines.length > 1) {
      title = fitText(ctx, [overlay.reference], s, titleWeight, 42, maxWidth, 110);
    }
  }
  const info = overlay.lines.length
    ? fitText(ctx, overlay.lines, s, floating ? 600 : 500, 27, maxWidth, 150)
    : EMPTY_BLOCK;
  if (floating) drawFloatingTitle(ctx, s, title, info);
  else drawTitleBar(ctx, s, title, info);
}

/** Title on one plate, information on a second one attached under it. */
function drawFloatingTitle(ctx: Ctx, s: OverlayStyle, title: TextBlock, info: TextBlock): void {
  const padX = 36;
  const bubble = s.frame === 'bubble';
  const titleH = title.height + 30;
  const infoH = info.lines.length ? info.height + 22 : 0;
  const top = ctx.canvas.height - BOTTOM_GAP - titleH - infoH;
  const titleBox: Box = {
    x: MARGIN,
    y: top,
    w: Math.max(title.width + padX * 2, bubble ? 0 : info.width + padX * 2, 420),
    h: titleH,
  };
  if (infoH) {
    // The bubble's information plate starts behind the title plate.
    const tuck = bubble ? 24 : 0;
    const infoBox: Box = {
      x: MARGIN + (bubble ? 28 : 0),
      y: top + titleH - tuck,
      w: bubble ? info.width + padX * 2 : titleBox.w,
      h: infoH + tuck,
    };
    ctx.fillStyle = s.accent;
    withShadow(ctx, 'rgba(0,0,0,0.4)', () => {
      roundRect(ctx, infoBox, bubble ? 20 : [0, 0, 8, 8]);
      ctx.fill();
    });
  }
  drawBox(ctx, s, titleBox, bubble || !infoH ? undefined : [8, 8, 0, 0]);

  ctx.textAlign = 'left';
  ctx.fillStyle = s.color;
  drawText(ctx, title, MARGIN + padX, top + 15, null);
  ctx.fillStyle = s.onAccent;
  drawText(ctx, info, MARGIN + padX + (bubble ? 28 : 0), top + titleH + 11, null);
}

/** Frame across the whole bottom edge. */
function drawTitleBar(ctx: Ctx, s: OverlayStyle, title: TextBlock, info: TextBlock): void {
  const { width, height } = ctx.canvas;
  const ornate = s.frame === 'ornate';
  const scrim = s.frame === 'scrim';
  const padTop = ornate ? 36 : 28;
  const gap = title.lines.length && info.lines.length ? (ornate ? 26 : 8) : 0;
  const textH = title.height + gap + info.height;
  const bar: Box = { x: 0, y: height - padTop - textH - 28, w: width, h: padTop + textH + 28 };
  const textTop = bar.y + padTop;

  if (scrim) {
    drawScrim(ctx, s, bar.y);
  } else {
    ctx.fillStyle = verticalGradient(ctx, s, bar);
    withShadow(ctx, 'rgba(0,0,0,0.45)', () => ctx.fillRect(0, bar.y, width, bar.h));
  }

  if (ornate) {
    ctx.fillStyle = s.accent;
    ctx.fillRect(0, bar.y, width, 3);
    ctx.globalAlpha = 0.5;
    ctx.fillRect(0, bar.y + 9, width, 1);
    ctx.globalAlpha = 1;
    if (gap) drawDivider(ctx, s, width / 2, textTop + title.height + gap / 2, 150);
  } else {
    if (!scrim) {
      ctx.fillStyle = fade(ctx, 0, width, s.accent);
      ctx.fillRect(0, bar.y, width, 4);
    }
    ctx.fillStyle = s.accent;
    roundRect(ctx, { x: MARGIN, y: textTop + 4, w: 6, h: textH - 8 }, 3);
    ctx.fill();
  }

  ctx.textAlign = ornate ? 'center' : 'left';
  const x = ornate ? width / 2 : MARGIN + 28;
  ctx.fillStyle = s.color;
  drawText(ctx, title, x, textTop, softShadow(s));
  ctx.fillStyle = ornate ? s.accent : s.color;
  ctx.globalAlpha = ornate ? 1 : 0.88;
  drawText(ctx, info, x, textTop + title.height + gap, softShadow(s));
  ctx.globalAlpha = 1;
}

// --- Shapes --------------------------------------------------------------------

function drawBox(ctx: Ctx, s: OverlayStyle, box: Box, corners?: number[]): void {
  const radius = corners ?? { card: 18, panel: 8, ornate: 6, bubble: 26, scrim: 0 }[s.frame];
  const sideways = s.frame === 'panel' || s.frame === 'bubble';
  ctx.fillStyle = sideways ? sidewaysGradient(ctx, s, box) : verticalGradient(ctx, s, box);
  withShadow(ctx, 'rgba(0,0,0,0.45)', () => {
    roundRect(ctx, box, radius);
    ctx.fill();
  });

  if (s.frame === 'panel') {
    ctx.save();
    roundRect(ctx, box, radius);
    ctx.clip();
    ctx.fillStyle = s.accent;
    ctx.fillRect(box.x, box.y, 10, box.h);
    ctx.restore();
  } else if (s.frame === 'ornate') {
    ctx.strokeStyle = s.accent;
    ctx.lineWidth = 2;
    roundRect(ctx, inset(box, 1), radius);
    ctx.stroke();
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1;
    roundRect(ctx, inset(box, 9.5), 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, inset(box, 0.75), radius);
    ctx.stroke();
  }
}

/** Darkens the bottom of the picture, with no visible edge. */
function drawScrim(ctx: Ctx, s: OverlayStyle, textTop: number): void {
  const { width, height } = ctx.canvas;
  const top = textTop - 90;
  const gradient = ctx.createLinearGradient(0, top, 0, height);
  gradient.addColorStop(0, s.background[0]);
  gradient.addColorStop(1, s.background[1]);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, top, width, height - top);
}

/** A thin line with a small diamond in the middle. */
function drawDivider(ctx: Ctx, s: OverlayStyle, x: number, y: number, reach: number): void {
  for (const side of [-1, 1]) {
    const near = x + side * 14;
    ctx.fillStyle = fade(ctx, near, x + side * reach, s.accent);
    ctx.fillRect(Math.min(near, x + side * reach), y - 0.75, reach - 14, 1.5);
  }
  ctx.fillStyle = s.accent;
  ctx.beginPath();
  ctx.moveTo(x, y - 6);
  ctx.lineTo(x + 6, y);
  ctx.lineTo(x, y + 6);
  ctx.lineTo(x - 6, y);
  ctx.closePath();
  ctx.fill();
}

function roundRect(ctx: Ctx, { x, y, w, h }: Box, radius: number | number[]): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
}

function inset({ x, y, w, h }: Box, by: number): Box {
  return { x: x + by, y: y + by, w: w - by * 2, h: h - by * 2 };
}

function verticalGradient(ctx: Ctx, s: OverlayStyle, box: Box): CanvasGradient {
  const gradient = ctx.createLinearGradient(0, box.y, 0, box.y + box.h);
  gradient.addColorStop(0, s.background[0]);
  gradient.addColorStop(1, s.background[1]);
  return gradient;
}

function sidewaysGradient(ctx: Ctx, s: OverlayStyle, box: Box): CanvasGradient {
  const gradient = ctx.createLinearGradient(box.x, 0, box.x + box.w, 0);
  gradient.addColorStop(0, s.background[0]);
  gradient.addColorStop(1, s.background[1]);
  return gradient;
}

/** From `color` (a #rrggbb value) at x0 to nothing at x1. */
function fade(ctx: Ctx, x0: number, x1: number, color: string): CanvasGradient {
  const gradient = ctx.createLinearGradient(x0, 0, x1, 0);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, `${color}00`);
  return gradient;
}

function withShadow(ctx: Ctx, color: string | null, paint: () => void): void {
  if (color) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 5;
  }
  paint();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}

/** Words without a box behind them need help over a bright picture. */
function softShadow(s: OverlayStyle): string | null {
  return s.frame === 'scrim' ? 'rgba(0,0,0,0.9)' : null;
}

// --- Text ------------------------------------------------------------------------

function setReferenceFont(ctx: Ctx, s: OverlayStyle): void {
  ctx.font = `700 ${REFERENCE_SIZE}px ${s.fontFamily}`;
  ctx.letterSpacing = '2px';
}

/** Where to put the baseline so that text looks centered on `middle`. */
function baseline(middle: number, sizePx: number): number {
  return middle + sizePx * 0.35;
}

function drawText(ctx: Ctx, block: TextBlock, x: number, top: number, shadow: string | null): void {
  ctx.font = block.font;
  withShadow(ctx, shadow, () => {
    block.lines.forEach((line, i) => {
      const middle = top + (i + 0.5) * block.lineHeight;
      ctx.fillText(line, x, baseline(middle, block.sizePx), block.width);
    });
  });
}

/** Wraps the text, making it smaller until it is at most maxHeight tall. */
function fitText(
  ctx: Ctx,
  source: string[],
  s: OverlayStyle,
  weight: number,
  sizePx: number,
  maxWidth: number,
  maxHeight: number,
): TextBlock {
  for (let scale = 1; ; scale -= 0.06) {
    const size = Math.round(sizePx * scale);
    const lineHeight = Math.round(size * 1.3);
    const font = `${weight} ${size}px ${s.fontFamily}`;
    ctx.font = font;
    const lines = source.flatMap((line) => wrap(ctx, line, maxWidth));
    const height = lines.length * lineHeight;
    if (height <= maxHeight || scale - 0.06 < MIN_TEXT_SCALE) {
      const widest = Math.max(...lines.map((line) => ctx.measureText(line).width));
      return { lines, font, sizePx: size, lineHeight, width: Math.min(widest, maxWidth), height };
    }
  }
}

/** Breaks a line that is too wide into lines of about the same length, so no
 * single word is left alone on the last one. */
function wrap(ctx: Ctx, line: string, maxWidth: number): string[] {
  const best = wrapAt(ctx, line, maxWidth);
  if (best.length === 1) return best;
  let low = maxWidth / 2;
  let high = maxWidth;
  while (high - low > 4) {
    const middle = (low + high) / 2;
    const lines = wrapAt(ctx, line, middle);
    const fits = lines.every((l) => ctx.measureText(l).width <= middle);
    if (fits && lines.length === best.length) high = middle;
    else low = middle;
  }
  return wrapAt(ctx, line, high);
}

function wrapAt(ctx: Ctx, line: string, maxWidth: number): string[] {
  const out: string[] = [];
  let current = '';
  for (const word of line.split(' ')) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && ctx.measureText(candidate).width > maxWidth) {
      out.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  out.push(current);
  return out;
}
