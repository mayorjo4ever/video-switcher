import type { BibleVerse, OverlaySlide } from './types';
import { splitIntoScreens } from './lineSplitter';

/**
 * Same caveat as hymnLibrary.ts: the exact export shape of Isaac's Bible
 * data (currently SQL, per pgtranscript) isn't available in this sandbox.
 * This expects a JSON array of verse rows with flexible key names - if his
 * real export differs, send a sample row and this can be tightened.
 */
export function parseBibleLibrary(raw: unknown): BibleVerse[] {
  if (!Array.isArray(raw)) {
    throw new Error('Expected the Bible file to contain a JSON array of verses.');
  }

  return raw.map((entry: any) => ({
    book: String(entry.book ?? entry.Book ?? entry.book_name ?? ''),
    chapter: Number(entry.chapter ?? entry.Chapter ?? entry.ch ?? 0),
    verse: Number(entry.verse ?? entry.Verse ?? entry.v ?? 0),
    text: String(entry.text ?? entry.Text ?? entry.verse_text ?? entry.content ?? ''),
  }));
}

export interface ParsedReference {
  book: string;
  chapter: number;
  verseStart: number;
  verseEnd: number;
}

/**
 * Parses references like "John 14:14", "Rev 3:14", "1 John 4:7-9", live as
 * the user types - per the stated requirement. Book names are matched
 * fuzzily against the loaded library (startsWith) rather than a fixed
 * alias table, since the actual naming convention in Isaac's data isn't
 * known here.
 */
export function parseReference(input: string): ParsedReference | null {
  const match = input
    .trim()
    .match(/^((?:[1-3]\s?)?[A-Za-z][A-Za-z .]*?)\s+(\d+):(\d+)(?:-(\d+))?$/);
  if (!match) return null;

  const [, book, chapter, verseStart, verseEnd] = match;
  return {
    book: book.trim(),
    chapter: Number(chapter),
    verseStart: Number(verseStart),
    verseEnd: verseEnd ? Number(verseEnd) : Number(verseStart),
  };
}

export function lookupVerses(bible: BibleVerse[], ref: ParsedReference): BibleVerse[] {
  const bookLower = ref.book.toLowerCase();
  return bible
    .filter(
      (v) =>
        v.book.toLowerCase().startsWith(bookLower) &&
        v.chapter === ref.chapter &&
        v.verse >= ref.verseStart &&
        v.verse <= ref.verseEnd,
    )
    .sort((a, b) => a.verse - b.verse);
}

/** Bible search by book/reference text isn't the only use case - also
 * support free-text search across verse content, same spirit as hymn search. */
export function searchBibleText(bible: BibleVerse[], query: string, limit = 30): BibleVerse[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const results: BibleVerse[] = [];
  for (const verse of bible) {
    if (verse.text.toLowerCase().includes(q)) {
      results.push(verse);
      if (results.length >= limit) break;
    }
  }
  return results;
}

export function versesToSlides(verses: BibleVerse[]): OverlaySlide[] {
  if (verses.length === 0) return [];
  const book = verses[0].book;
  const chapter = verses[0].chapter;
  const isRange = verses.length > 1;
  const refLabel = isRange
    ? `${book} ${chapter}:${verses[0].verse}-${verses[verses.length - 1].verse}`
    : `${book} ${chapter}:${verses[0].verse}`;

  // Each verse's text becomes its own line, then the whole block is split
  // into ~2-line screens like hymn verses are.
  const lines = verses.map((v) => (isRange ? `${v.verse} ${v.text}` : v.text));
  return splitIntoScreens(lines).map((screen) => ({ lines: screen, reference: refLabel }));
}
