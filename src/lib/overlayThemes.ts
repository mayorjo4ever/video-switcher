/** The shape drawn behind the words. Each one has its own caption box and its
 * own title frame - see overlayRenderer.ts. */
export type OverlayFrame = 'card' | 'panel' | 'scrim' | 'ornate' | 'bubble';

export interface OverlayStyle {
  frame: OverlayFrame;
  fontFamily: string;
  fontSizePx: number;
  fontWeight: number;
  color: string;
  /** Start and end color of the gradient behind the words. */
  background: [string, string];
  /** Lines, stripes and the reference label. */
  accent: string;
  /** Words on top of an accent-colored shape. */
  onAccent: string;
}

export interface OverlayTheme {
  id: string;
  name: string;
  /** CSS background of the theme's picker chip. */
  swatch: string;
  style: OverlayStyle;
}

// Both fonts ship with the app (imported in renderer.tsx), so the output looks
// the same on every PC.
const SANS = '"Montserrat Variable", "Segoe UI", sans-serif';
const SERIF = '"Playfair Display Variable", Georgia, serif';

export const OVERLAY_THEMES: OverlayTheme[] = [
  {
    id: 'classic',
    name: 'Classic',
    swatch: 'linear-gradient(135deg, #1c2740 55%, #f5c451 55%)',
    style: {
      frame: 'card',
      fontFamily: SANS,
      fontSizePx: 38,
      fontWeight: 600,
      color: '#ffffff',
      background: ['rgba(28,39,64,0.90)', 'rgba(10,14,26,0.94)'],
      accent: '#f5c451',
      onAccent: '#141b2d',
    },
  },
  {
    id: 'lower-third',
    name: 'Lower Third',
    swatch: 'linear-gradient(135deg, #0b1a33 55%, #2186f0 55%)',
    style: {
      frame: 'panel',
      fontFamily: SANS,
      fontSizePx: 36,
      fontWeight: 600,
      color: '#ffffff',
      background: ['rgba(9,22,46,0.95)', 'rgba(17,40,80,0.90)'],
      accent: '#1a73d9',
      onAccent: '#ffffff',
    },
  },
  {
    id: 'minimal',
    name: 'Minimal',
    swatch: 'linear-gradient(180deg, #f4f4f4 40%, #55585e)',
    style: {
      frame: 'scrim',
      fontFamily: SANS,
      fontSizePx: 40,
      fontWeight: 600,
      color: '#ffffff',
      background: ['rgba(0,0,0,0)', 'rgba(0,0,0,0.82)'],
      accent: '#ffffff',
      onAccent: '#000000',
    },
  },
  {
    id: 'gold-elegant',
    name: 'Gold Elegant',
    swatch: 'linear-gradient(135deg, #2a1a0e 55%, #d9b25f 55%)',
    style: {
      frame: 'ornate',
      fontFamily: SERIF,
      fontSizePx: 41,
      fontWeight: 600,
      color: '#fbf1d9',
      background: ['rgba(46,29,16,0.93)', 'rgba(20,12,6,0.95)'],
      accent: '#d9b25f',
      onAccent: '#2a1a0e',
    },
  },
  {
    id: 'bold-modern',
    name: 'Bold Modern',
    swatch: 'linear-gradient(135deg, #5b21b6, #c026d3)',
    style: {
      frame: 'bubble',
      fontFamily: SANS,
      fontSizePx: 41,
      fontWeight: 800,
      color: '#ffffff',
      background: ['rgba(76,29,149,0.95)', 'rgba(170,34,190,0.93)'],
      accent: '#ffffff',
      onAccent: '#5b21b6',
    },
  },
];

export const DEFAULT_THEME_ID = OVERLAY_THEMES[0].id;

export function getThemeById(id: string): OverlayTheme {
  return OVERLAY_THEMES.find((t) => t.id === id) ?? OVERLAY_THEMES[0];
}
