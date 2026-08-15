export interface HymnVerse {
  number: string; // "1", "2", ... or "Chorus" itself if not split out separately
  lines: string[];
}

export interface Hymn {
  id: string;
  number?: number; // hymnal number, if present - used for "hymn 203" style search
  title: string;
  pianoKey?: string;
  scriptureReference?: string;
  verses: HymnVerse[];
  chorus?: string[]; // lines of the chorus, sung between verses
}

export interface BibleVerse {
  book: string;
  chapter: number;
  verse: number;
  text: string;
}

/** One screen's worth of overlay content, already split to a short,
 * legible length - this is what gets pushed into OverlayState.lines. */
export interface OverlaySlide {
  lines: string[];
  reference: string; // e.g. "Hymn 203 - Verse 2" or "John 14:14"
}
