import type { Hymn, HymnVerse, OverlaySlide } from './types';
import { splitIntoScreens } from './lineSplitter';

/**
 * The exact shape of Isaac's 506-hymn JSON export isn't available in this
 * sandbox, so this parser accepts common field-name variants for the shape
 * described (title, piano key, scripture reference, chapters containing
 * numbered verses + a CHORUS section). If it doesn't match his real file,
 * the mismatched fields will show up as empty in search results - send a
 * sample record and this can be tightened to the exact keys.
 */
export function parseHymnLibrary(raw: unknown): Hymn[] {
  if (!Array.isArray(raw)) {
    throw new Error('Expected the hymn file to contain a JSON array of hymns.');
  }

  return raw.map((entry, index) => parseHymnEntry(entry, index));
}

function parseHymnEntry(entry: any, index: number): Hymn {
  const title = entry.title ?? entry.Title ?? entry.name ?? `Untitled Hymn ${index + 1}`;
  const number = entry.number ?? entry.hymnNumber ?? entry.hymn_number ?? undefined;
  const pianoKey = entry.pianoKey ?? entry.piano_key ?? entry.key ?? undefined;
  const scriptureReference =
    entry.scriptureReference ?? entry.scripture_reference ?? entry.scripture ?? undefined;

  const rawChapters: any[] = entry.chapters ?? entry.verses ?? [];
  const verses: HymnVerse[] = [];
  let chorus: string[] | undefined;

  rawChapters.forEach((chapter, chapterIndex) => {
    const isChorus =
      chapter.isChorus === true ||
      String(chapter.number ?? chapter.label ?? '').toUpperCase().includes('CHORUS');

    const lines: string[] = Array.isArray(chapter.lines)
      ? chapter.lines
      : typeof chapter.text === 'string'
        ? chapter.text.split('\n').filter(Boolean)
        : [];

    if (isChorus) {
      chorus = lines;
    } else {
      verses.push({
        number: String(chapter.number ?? chapter.label ?? chapterIndex + 1),
        lines,
      });
    }
  });

  return {
    id: String(entry.id ?? number ?? `hymn-${index}`),
    number: typeof number === 'number' ? number : Number(number) || undefined,
    title,
    pianoKey,
    scriptureReference,
    verses,
    chorus,
  };
}

/** Matches on hymn number, title, or any lyric line - per the stated
 * requirement that search isn't title-only. */
export function searchHymns(hymns: Hymn[], query: string): Hymn[] {
  const q = query.trim().toLowerCase();
  if (!q) return hymns;

  return hymns.filter((hymn) => {
    if (hymn.number !== undefined && String(hymn.number) === q) return true;
    if (hymn.title.toLowerCase().includes(q)) return true;
    const allLines = [
      ...hymn.verses.flatMap((v) => v.lines),
      ...(hymn.chorus ?? []),
    ];
    return allLines.some((line) => line.toLowerCase().includes(q));
  });
}

/**
 * Verse-Chorus-Verse auto-sequencing: V1, Chorus, V2, Chorus, ... with a
 * trailing Chorus after the last verse if one exists. Each verse/chorus is
 * further split into ~2-line screens. Manual jumping to any slide is just
 * indexing into the returned array - the caller owns that navigation.
 */
export function generateHymnSequence(hymn: Hymn): OverlaySlide[] {
  const slides: OverlaySlide[] = [];
  const label = hymn.number ? `Hymn ${hymn.number}` : hymn.title;

  hymn.verses.forEach((verse) => {
    splitIntoScreens(verse.lines).forEach((screen) => {
      slides.push({ lines: screen, reference: `${label} - Verse ${verse.number}` });
    });
    if (hymn.chorus && hymn.chorus.length > 0) {
      splitIntoScreens(hymn.chorus).forEach((screen) => {
        slides.push({ lines: screen, reference: `${label} - Chorus` });
      });
    }
  });

  return slides;
}
