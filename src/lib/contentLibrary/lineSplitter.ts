/**
 * Splits a block of lines into screens of at most `linesPerScreen` lines
 * each, preserving line order. Matches the "auto-split long verses into
 * ~2-line screens" behavior wanted for OBH Presenter and reused here since
 * this overlay sits in a much smaller on-screen box than a full projector.
 */
export function splitIntoScreens(lines: string[], linesPerScreen = 2): string[][] {
  if (lines.length === 0) return [];
  const screens: string[][] = [];
  for (let i = 0; i < lines.length; i += linesPerScreen) {
    screens.push(lines.slice(i, i + linesPerScreen));
  }
  return screens;
}
