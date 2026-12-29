import { create } from 'zustand';

export type Appearance = 'dark' | 'light';

const APPEARANCE_KEY = 'switcher.appearance.v1';

interface AppearanceState {
  appearance: Appearance;
  setAppearance: (appearance: Appearance) => void;
}

function apply(appearance: Appearance) {
  document.documentElement.dataset.appearance = appearance;
  window.appearance.set(appearance);
}

/** Light or dark look of the app itself. The overlay "theme" in
 * useSwitcherStore is separate: that one styles text on the video. */
export const useAppearance = create<AppearanceState>((set) => ({
  appearance: localStorage.getItem(APPEARANCE_KEY) === 'light' ? 'light' : 'dark',
  setAppearance: (appearance) => {
    localStorage.setItem(APPEARANCE_KEY, appearance);
    apply(appearance);
    set({ appearance });
  },
}));

/** Applies the remembered choice. Call before the first render so the app
 * doesn't flash the other look. */
export function initAppearance() {
  apply(useAppearance.getState().appearance);
}
