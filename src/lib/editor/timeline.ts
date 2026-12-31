import type { Clip } from './types';

/** Shorter than this is too small to see or to click. */
export const MIN_CLIP = 0.1;

export const clipLength = (clip: Clip) => clip.end - clip.start;

export const totalLength = (clips: Clip[]) => clips.reduce((sum, c) => sum + clipLength(c), 0);

/** Where a clip begins in the finished video. */
export const clipOffset = (clips: Clip[], index: number) => totalLength(clips.slice(0, index));

/** The clip playing at `time` in the finished video, and where in its own file. */
export function locate(clips: Clip[], time: number): { index: number; fileTime: number } | null {
  if (clips.length === 0) return null;
  let offset = 0;
  for (const [index, clip] of clips.entries()) {
    const length = clipLength(clip);
    if (time < offset + length || index === clips.length - 1) {
      const inside = Math.min(Math.max(time - offset, 0), length);
      return { index, fileTime: clip.start + inside };
    }
    offset += length;
  }
  return null;
}

/** Cuts the clip at `time` in two; null if that is too near its edge. */
export function splitAt(clips: Clip[], time: number, newKey: string): Clip[] | null {
  const at = locate(clips, time);
  if (!at) return null;
  const clip = clips[at.index];
  if (at.fileTime - clip.start < MIN_CLIP || clip.end - at.fileTime < MIN_CLIP) return null;
  return [
    ...clips.slice(0, at.index),
    { ...clip, end: at.fileTime },
    { ...clip, key: newKey, start: at.fileTime },
    ...clips.slice(at.index + 1),
  ];
}

export function moveClip(clips: Clip[], from: number, to: number): Clip[] {
  const next = [...clips];
  const [clip] = next.splice(from, 1);
  next.splice(to, 0, clip);
  return next;
}

export function trimClip(
  clips: Clip[],
  index: number,
  edge: 'start' | 'end',
  value: number,
  fileLength: number,
): Clip[] {
  return clips.map((clip, i) => {
    if (i !== index) return clip;
    return edge === 'start'
      ? { ...clip, start: Math.min(Math.max(value, 0), clip.end - MIN_CLIP) }
      : { ...clip, end: Math.max(Math.min(value, fileLength), clip.start + MIN_CLIP) };
  });
}

export function formatTime(seconds: number): string {
  const tenths = Math.floor(seconds * 10 + 0.001);
  const p = (n: number) => String(n).padStart(2, '0');
  const s = Math.floor(tenths / 10);
  const hours = Math.floor(s / 3600);
  return `${hours ? `${hours}:` : ''}${p(Math.floor(s / 60) % 60)}:${p(s % 60)}.${tenths % 10}`;
}
