import type { OverlayStyle } from './compositor';
import { DEFAULT_OVERLAY_STYLE } from './compositor';

export interface OverlayTheme {
  id: string;
  name: string;
  /** Small color swatch shown on the theme's picker chip. */
  swatch: string;
  style: OverlayStyle;
}

export const OVERLAY_THEMES: OverlayTheme[] = [
  {
    id: 'classic',
    name: 'Classic',
    swatch: '#2b2b2b',
    style: DEFAULT_OVERLAY_STYLE,
  },
  {
    id: 'lower-third',
    name: 'Lower Third',
    swatch: '#1565c0',
    style: {
      ...DEFAULT_OVERLAY_STYLE,
      fontSizePx: 36,
      fontWeight: '700',
      color: '#ffffff',
      backgroundColor: 'rgba(10,20,40,0.82)',
      boxStyle: 'bar',
      textAlign: 'left',
      accentColor: '#1e88e5',
      bottomMarginPx: 90,
      paddingPx: 18,
      referenceColor: 'rgba(255,255,255,0.7)',
      uppercaseReference: true,
    },
  },
  {
    id: 'minimal',
    name: 'Minimal',
    swatch: '#eeeeee',
    style: {
      ...DEFAULT_OVERLAY_STYLE,
      fontSizePx: 40,
      fontWeight: '500',
      color: '#ffffff',
      boxStyle: 'none',
      textShadow: true,
      bottomMarginPx: 70,
      referenceColor: 'rgba(255,255,255,0.8)',
    },
  },
  {
    id: 'gold-elegant',
    name: 'Gold Elegant',
    swatch: '#caa24a',
    style: {
      ...DEFAULT_OVERLAY_STYLE,
      fontFamily: 'Georgia, "Times New Roman", serif',
      fontSizePx: 40,
      fontWeight: '600',
      color: '#f6e7c1',
      backgroundColor: 'rgba(30,20,10,0.72)',
      boxStyle: 'rounded',
      borderRadiusPx: 4,
      referenceColor: '#caa24a',
      uppercaseReference: true,
      bottomMarginPx: 65,
    },
  },
  {
    id: 'bold-modern',
    name: 'Bold Modern',
    swatch: '#7c3aed',
    style: {
      ...DEFAULT_OVERLAY_STYLE,
      fontFamily: '"Segoe UI", -apple-system, sans-serif',
      fontSizePx: 44,
      fontWeight: '800',
      color: '#ffffff',
      backgroundColor: 'rgba(124,58,237,0.88)',
      boxStyle: 'rounded',
      borderRadiusPx: 24,
      referenceColor: 'rgba(255,255,255,0.85)',
      bottomMarginPx: 65,
    },
  },
];

export const DEFAULT_THEME_ID = OVERLAY_THEMES[0].id;

export function getThemeById(id: string): OverlayTheme {
  return OVERLAY_THEMES.find((t) => t.id === id) ?? OVERLAY_THEMES[0];
}
