import { create } from 'zustand';
import { DEFAULT_THEME_ID } from '../lib/overlayThemes';

export type SourceKind = 'local' | 'network' | 'window';

export type PipPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface PipState {
  enabled: boolean;
  sourceId: string | null;
  opacity: number; // 0-1, "faded" per the stated requirement
  sizeRatio: number; // fraction of canvas width the PiP box occupies
  position: PipPosition;
}

export type LayerPosition = 'top' | 'middle' | 'bottom';

/** How the source shown over the live video looks. */
export interface LayerStyle {
  /** 'words' drops the dark background and keeps the bright text; 'whole'
   * shows the full window, faded. */
  mode: 'words' | 'whole';
  opacity: number; // 0-1
  shade: number; // 0-1, how dark the camera gets right behind the words
  cutoff: number; // 0-1, brightness up to which the background is removed
  sizeRatio: number; // 1 = fills the output
  position: LayerPosition; // only matters when sizeRatio < 1
  trimTop: number; // fraction cut off the top, to hide a window's title bar
}

const DEFAULT_LAYER_STYLE: LayerStyle = {
  mode: 'words',
  opacity: 1,
  shade: 0.7,
  cutoff: 0.06,
  sizeRatio: 1,
  position: 'bottom',
  trimTop: 0,
};

export interface VideoSource {
  id: string; // deviceId for local, peerId/url for network
  kind: SourceKind;
  label: string;
  connected: boolean;
  /** Goes up each time a phone (re)connects with a new stream under the same
   * id, so consumers know to pick the new stream up. */
  epoch?: number;
}

/** Mirrors VideoSource but kept as its own type - audio is selected and
 * switched independently of video (e.g. camera's mic vs. a USB mic/mixer). */
export interface AudioSource {
  id: string;
  kind: SourceKind;
  label: string;
  connected: boolean;
  epoch?: number;
}

/** 'text' is a caption box (verses, lyrics). 'title' is a full-width frame
 * along the bottom: `reference` is the title and `lines` the information
 * under it. */
export type OverlayLayout = 'text' | 'title';

export interface OverlayState {
  layout?: OverlayLayout;
  visible: boolean;
  lines: string[]; // current lines of text to render (e.g. hymn/verse line-split)
  reference?: string; // e.g. "John 14:14" or "Hymn 203 - Verse 2"
}

/** A saved, reusable overlay text card - click it in the overlay row to push
 * it live. This is what OBH Presenter's hymn/Bible picker will populate. */
export interface OverlayPreset {
  id: string;
  layout?: OverlayLayout;
  reference?: string;
  lines: string[];
}

interface SwitcherState {
  sources: VideoSource[];
  activeSourceId: string | null;

  audioSources: AudioSource[];
  activeAudioSourceId: string | null;
  /** Live input level 0-1, driven by an analyser node - powers the meter UI. */
  audioLevel: number;
  audioMuted: boolean;

  overlay: OverlayState;
  overlayPresets: OverlayPreset[];
  activeOverlayPresetId: string | null;
  activeThemeId: string;

  pip: PipState;

  /** The source shown over the whole live picture, e.g. Bible verses. It
   * stays open while hidden so it comes back at once. */
  layer: { enabled: boolean; sourceId: string | null };
  layerStyle: LayerStyle;

  setSources: (sources: VideoSource[]) => void;
  upsertSource: (source: VideoSource) => void;
  removeSource: (id: string) => void;
  setActiveSource: (id: string | null) => void;

  setAudioSources: (sources: AudioSource[]) => void;
  upsertAudioSource: (source: AudioSource) => void;
  removeAudioSource: (id: string) => void;
  setActiveAudioSource: (id: string | null) => void;
  setAudioLevel: (level: number) => void;
  setAudioMuted: (muted: boolean) => void;

  setOverlay: (overlay: Partial<OverlayState>) => void;
  clearOverlay: () => void;

  addOverlayPreset: (preset: OverlayPreset) => void;
  removeOverlayPreset: (id: string) => void;
  /** Saves an edited card; if it is on air the output changes with it. */
  updateOverlayPreset: (preset: OverlayPreset) => void;
  /** Clicking an already-active preset hides it; clicking another shows it
   * and replaces whatever was showing (like clicking a different clip in a
   * playout row). */
  toggleOverlayPreset: (id: string) => void;

  setActiveThemeId: (id: string) => void;

  setPipSource: (sourceId: string | null) => void;
  setPipEnabled: (enabled: boolean) => void;
  setPipOpacity: (opacity: number) => void;
  setPipSizeRatio: (ratio: number) => void;
  setPipPosition: (position: PipPosition) => void;
  /** Clicking the PiP toggle on an already-PiP'd source turns it off;
   * clicking another source's toggle switches PiP to that one instead. */
  togglePipSource: (sourceId: string) => void;

  setLayerEnabled: (enabled: boolean) => void;
  setLayerStyle: (style: Partial<LayerStyle>) => void;
  /** Shows a source over the live video, or hides it if it is showing. */
  toggleLayerSource: (sourceId: string) => void;
}

const SAVED_OVERLAYS_KEY = 'switcher.overlays.v1';

/** Text cards and the chosen theme are kept between runs of the app. */
function loadSavedOverlays(): { presets: OverlayPreset[]; themeId: string } {
  try {
    const data = JSON.parse(localStorage.getItem(SAVED_OVERLAYS_KEY) ?? '{}');
    return {
      presets: Array.isArray(data.presets) ? data.presets : [],
      themeId: typeof data.themeId === 'string' ? data.themeId : DEFAULT_THEME_ID,
    };
  } catch {
    return { presets: [], themeId: DEFAULT_THEME_ID };
  }
}

const SAVED_LAYER_STYLE_KEY = 'switcher.layerStyle.v1';

function loadSavedLayerStyle(): LayerStyle {
  try {
    const data = JSON.parse(localStorage.getItem(SAVED_LAYER_STYLE_KEY) ?? '{}');
    return { ...DEFAULT_LAYER_STYLE, ...data };
  } catch {
    return DEFAULT_LAYER_STYLE;
  }
}

function overlayFromPreset(preset: OverlayPreset): OverlayState {
  return {
    visible: true,
    layout: preset.layout,
    lines: preset.lines,
    reference: preset.reference,
  };
}

const saved = loadSavedOverlays();

export const useSwitcherStore = create<SwitcherState>((set, get) => ({
  sources: [],
  activeSourceId: null,

  audioSources: [],
  activeAudioSourceId: null,
  audioLevel: 0,
  audioMuted: false,

  overlay: {
    visible: false,
    lines: [],
  },
  overlayPresets: saved.presets,
  activeOverlayPresetId: null,
  activeThemeId: saved.themeId,

  pip: {
    enabled: false,
    sourceId: null,
    opacity: 0.75,
    sizeRatio: 0.28,
    position: 'bottom-right',
  },

  layer: { enabled: false, sourceId: null },
  layerStyle: loadSavedLayerStyle(),

  setSources: (sources) =>
    set((state) => ({
      sources,
      // An unplugged camera must not stay marked LIVE with a frozen frame.
      activeSourceId: sources.some((s) => s.id === state.activeSourceId)
        ? state.activeSourceId
        : null,
    })),

  upsertSource: (source) =>
    set((state) => {
      const existingIndex = state.sources.findIndex((s) => s.id === source.id);
      if (existingIndex === -1) {
        return { sources: [...state.sources, source] };
      }
      const existing = state.sources[existingIndex];
      if (
        existing.kind === source.kind &&
        existing.label === source.label &&
        existing.connected === source.connected &&
        existing.epoch === source.epoch
      ) {
        return state; // no-op: nothing actually changed, don't create a new array
      }
      const next = [...state.sources];
      next[existingIndex] = source;
      return { sources: next };
    }),

  removeSource: (id) =>
    set((state) => ({
      sources: state.sources.filter((s) => s.id !== id),
      activeSourceId: state.activeSourceId === id ? null : state.activeSourceId,
      pip: state.pip.sourceId === id ? { ...state.pip, enabled: false, sourceId: null } : state.pip,
      layer: state.layer.sourceId === id ? { enabled: false, sourceId: null } : state.layer,
    })),

  setActiveSource: (id) => set({ activeSourceId: id }),

  setAudioSources: (audioSources) =>
    set((state) => ({
      audioSources,
      activeAudioSourceId: audioSources.some((s) => s.id === state.activeAudioSourceId)
        ? state.activeAudioSourceId
        : null,
    })),

  upsertAudioSource: (source) =>
    set((state) => {
      const existingIndex = state.audioSources.findIndex((s) => s.id === source.id);
      if (existingIndex === -1) {
        return { audioSources: [...state.audioSources, source] };
      }
      const existing = state.audioSources[existingIndex];
      if (
        existing.kind === source.kind &&
        existing.label === source.label &&
        existing.connected === source.connected &&
        existing.epoch === source.epoch
      ) {
        return state;
      }
      const next = [...state.audioSources];
      next[existingIndex] = source;
      return { audioSources: next };
    }),

  removeAudioSource: (id) =>
    set((state) => ({
      audioSources: state.audioSources.filter((s) => s.id !== id),
      activeAudioSourceId: state.activeAudioSourceId === id ? null : state.activeAudioSourceId,
    })),

  setActiveAudioSource: (id) => set({ activeAudioSourceId: id }),

  setAudioLevel: (audioLevel) => set({ audioLevel }),

  setAudioMuted: (audioMuted) => set({ audioMuted }),

  setOverlay: (overlay) =>
    set((state) => ({
      overlay: { ...state.overlay, ...overlay },
      activeOverlayPresetId: null, // no longer showing a saved card
    })),

  clearOverlay: () =>
    set((state) => ({
      overlay: { ...state.overlay, visible: false, lines: [] },
      activeOverlayPresetId: null,
    })),

  addOverlayPreset: (preset) =>
    set((state) => ({ overlayPresets: [...state.overlayPresets, preset] })),

  updateOverlayPreset: (preset) =>
    set((state) => ({
      overlayPresets: state.overlayPresets.map((p) => (p.id === preset.id ? preset : p)),
      overlay:
        state.activeOverlayPresetId === preset.id ? overlayFromPreset(preset) : state.overlay,
    })),

  removeOverlayPreset: (id) =>
    set((state) => {
      const wasActive = state.activeOverlayPresetId === id;
      return {
        overlayPresets: state.overlayPresets.filter((p) => p.id !== id),
        activeOverlayPresetId: wasActive ? null : state.activeOverlayPresetId,
        overlay: wasActive
          ? { ...state.overlay, visible: false, lines: [] }
          : state.overlay,
      };
    }),

  toggleOverlayPreset: (id) => {
    const state = get();
    const alreadyActive = state.activeOverlayPresetId === id;

    if (alreadyActive) {
      set({
        activeOverlayPresetId: null,
        overlay: { ...state.overlay, visible: false },
      });
      return;
    }

    const preset = state.overlayPresets.find((p) => p.id === id);
    if (!preset) return;

    set({
      activeOverlayPresetId: id,
      overlay: overlayFromPreset(preset),
    });
  },

  setActiveThemeId: (id) => set({ activeThemeId: id }),

  setPipSource: (sourceId) =>
    set((state) => ({ pip: { ...state.pip, sourceId, enabled: sourceId !== null } })),

  setPipEnabled: (enabled) => set((state) => ({ pip: { ...state.pip, enabled } })),

  setPipOpacity: (opacity) => set((state) => ({ pip: { ...state.pip, opacity } })),

  setPipSizeRatio: (sizeRatio) => set((state) => ({ pip: { ...state.pip, sizeRatio } })),

  setPipPosition: (position) => set((state) => ({ pip: { ...state.pip, position } })),

  togglePipSource: (sourceId) => {
    const state = get();
    if (state.pip.sourceId === sourceId && state.pip.enabled) {
      set({ pip: { ...state.pip, enabled: false, sourceId: null } });
    } else {
      set({ pip: { ...state.pip, enabled: true, sourceId } });
    }
  },

  setLayerEnabled: (enabled) => set((state) => ({ layer: { ...state.layer, enabled } })),

  setLayerStyle: (style) => set((state) => ({ layerStyle: { ...state.layerStyle, ...style } })),

  toggleLayerSource: (sourceId) =>
    set(({ layer }) => ({
      layer: { sourceId, enabled: !(layer.enabled && layer.sourceId === sourceId) },
    })),
}));

useSwitcherStore.subscribe((state, prev) => {
  if (state.overlayPresets === prev.overlayPresets && state.activeThemeId === prev.activeThemeId) {
    return;
  }
  localStorage.setItem(
    SAVED_OVERLAYS_KEY,
    JSON.stringify({ presets: state.overlayPresets, themeId: state.activeThemeId }),
  );
});

useSwitcherStore.subscribe((state, prev) => {
  if (state.layerStyle === prev.layerStyle) return;
  localStorage.setItem(SAVED_LAYER_STYLE_KEY, JSON.stringify(state.layerStyle));
});
