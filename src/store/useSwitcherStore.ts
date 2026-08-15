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

export interface VideoSource {
  id: string; // deviceId for local, peerId/url for network
  kind: SourceKind;
  label: string;
  connected: boolean;
}

/** Mirrors VideoSource but kept as its own type - audio is selected and
 * switched independently of video (e.g. camera's mic vs. a USB mic/mixer). */
export interface AudioSource {
  id: string;
  kind: SourceKind;
  label: string;
  connected: boolean;
}

export interface OverlayState {
  visible: boolean;
  lines: string[]; // current lines of text to render (e.g. hymn/verse line-split)
  reference?: string; // e.g. "John 14:14" or "Hymn 203 - Verse 2"
}

/** A saved, reusable overlay text card - click it in the overlay row to push
 * it live. This is what OBH Presenter's hymn/Bible picker will populate. */
export interface OverlayPreset {
  id: string;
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
}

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
  overlayPresets: [],
  activeOverlayPresetId: null,
  activeThemeId: DEFAULT_THEME_ID,

  pip: {
    enabled: false,
    sourceId: null,
    opacity: 0.75,
    sizeRatio: 0.28,
    position: 'bottom-right',
  },

  setSources: (sources) => set({ sources }),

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
        existing.connected === source.connected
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
    })),

  setActiveSource: (id) => set({ activeSourceId: id }),

  setAudioSources: (audioSources) => set({ audioSources }),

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
        existing.connected === source.connected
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
    set((state) => ({ overlay: { ...state.overlay, ...overlay } })),

  clearOverlay: () =>
    set((state) => ({
      overlay: { ...state.overlay, visible: false, lines: [] },
      activeOverlayPresetId: null,
    })),

  addOverlayPreset: (preset) =>
    set((state) => ({ overlayPresets: [...state.overlayPresets, preset] })),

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
      overlay: { visible: true, lines: preset.lines, reference: preset.reference },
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
}));
