const rawIds = new Map<string, string>();

export function registerWindowRawId(stableId: string, rawId: string): void {
  rawIds.set(stableId, rawId);
}

export function getWindowRawId(stableId: string): string | null {
  return rawIds.get(stableId) ?? null;
}

export function unregisterWindowRawId(stableId: string): void {
  rawIds.delete(stableId);
}

/** Turns a window title into a stable, id-safe key so the same physical
 * window keeps the same source id across polls even if the OS hands back
 * a different raw desktopCapturer id for it from one poll to the next. */
export function slugifyWindowName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
