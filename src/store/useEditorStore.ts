import { create } from 'zustand';
import type { OpenedVideos } from '../preload';
import type { Clip, EditorVideo } from '../lib/editor/types';
import { clipOffset, locate, moveClip, splitAt, trimClip } from '../lib/editor/timeline';

/** `original` is the file itself, `copy` a stand-in the player can show. */
type Preview = 'original' | 'preparing' | 'copy' | 'none';

interface EditorState {
  open: boolean;
  videos: Record<string, EditorVideo & { preview: Preview }>;
  /** In the order they play. */
  clips: Clip[];
  /** Earlier versions of `clips`, for Undo. */
  history: Clip[][];
  /** The playhead: which clip it is in, and where in that clip's own file. */
  current: string | null;
  fileTime: number;
  /** Goes up when the player has to jump, as opposed to just playing on. */
  seeks: number;
  message: string | null;
  /** From 0 to 1 while saving. */
  progress: number | null;
  savedPath: string | null;

  setOpen: (open: boolean) => void;
  addVideos: () => Promise<void>;
  addLastRecording: () => Promise<void>;
  preparePreview: (id: string) => Promise<void>;
  /** The player reached this point by itself. */
  playedTo: (key: string, fileTime: number) => void;
  goTo: (key: string, fileTime: number) => void;
  /** `time` is counted in the finished video. */
  seek: (time: number) => void;
  /** Remembers the clips as they are now. Call before a change. */
  remember: () => void;
  undo: () => void;
  split: () => void;
  trim: (edge: 'start' | 'end', value: number) => void;
  move: (from: number, to: number) => void;
  remove: () => void;
  save: () => Promise<void>;
}

/** Electron puts its own words in front of errors from the main process. */
function readable(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  return text.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

export const useEditorStore = create<EditorState>((set, get) => {
  const add = async (opening: Promise<OpenedVideos>) => {
    try {
      const { videos, failed } = await opening;
      const { clips, current } = get();
      const added = videos.map((v) => ({
        key: crypto.randomUUID(),
        videoId: v.id,
        start: 0,
        end: v.duration,
      }));
      if (added.length) {
        get().remember();
        set((s) => ({
          clips: [...clips, ...added],
          videos: {
            ...Object.fromEntries(videos.map((v) => [v.id, { ...v, preview: 'original' as const }])),
            ...s.videos,
          },
        }));
        if (!current) get().goTo(added[0].key, 0);
      }
      set({ message: failed.length ? `Could not open ${failed.join(', ')}.` : null });
    } catch (err) {
      set({ message: readable(err) });
    }
  };

  const currentIndex = () => get().clips.findIndex((c) => c.key === get().current);

  return {
    open: false,
    videos: {},
    clips: [],
    history: [],
    current: null,
    fileTime: 0,
    seeks: 0,
    message: null,
    progress: null,
    savedPath: null,

    setOpen: (open) => set({ open }),

    addVideos: () => add(window.editor.addVideos()),

    addLastRecording: () => {
      set({ open: true });
      return add(window.editor.addLastRecording());
    },

    preparePreview: async (id) => {
      const setPreview = (preview: Preview) =>
        set((s) => ({ videos: { ...s.videos, [id]: { ...s.videos[id], preview } } }));
      const { preview } = get().videos[id];
      if (preview === 'preparing' || preview === 'none') return;
      if (preview === 'copy') {
        setPreview('none');
        return;
      }
      setPreview('preparing');
      try {
        await window.editor.makePreview(id);
        setPreview('copy');
        set((s) => ({ seeks: s.seeks + 1 }));
      } catch {
        setPreview('none');
      }
    },

    playedTo: (key, fileTime) => set({ current: key, fileTime }),

    goTo: (key, fileTime) => set((s) => ({ current: key, fileTime, seeks: s.seeks + 1 })),

    seek: (time) => {
      const at = locate(get().clips, time);
      if (at) get().goTo(get().clips[at.index].key, at.fileTime);
    },

    remember: () => set((s) => ({ history: [...s.history.slice(-99), s.clips], message: null })),

    undo: () => {
      const { history, clips, current, fileTime } = get();
      if (!history.length) return;
      const before = history[history.length - 1];
      const index = clips.findIndex((c) => c.key === current);
      const time = index < 0 ? 0 : clipOffset(clips, index) + fileTime - clips[index].start;
      set({ clips: before, history: history.slice(0, -1), message: null });
      if (before.length) get().seek(time);
      else set({ current: null, fileTime: 0 });
    },

    split: () => {
      const { clips, fileTime } = get();
      const index = currentIndex();
      if (index < 0) return;
      const time = clipOffset(clips, index) + fileTime - clips[index].start;
      const key = crypto.randomUUID();
      const next = splitAt(clips, time, key);
      if (!next) {
        set({ message: 'Move to a point inside the clip first, then split it.' });
        return;
      }
      get().remember();
      set({ clips: next, current: key });
    },

    trim: (edge, value) => {
      const { clips, videos } = get();
      const index = currentIndex();
      if (index < 0) return;
      const next = trimClip(clips, index, edge, value, videos[clips[index].videoId].duration);
      set({ clips: next });
      get().goTo(next[index].key, next[index][edge]);
    },

    move: (from, to) => {
      const { clips } = get();
      if (from === to || to < 0 || to >= clips.length) return;
      get().remember();
      set({ clips: moveClip(clips, from, to) });
    },

    remove: () => {
      const index = currentIndex();
      if (index < 0) return;
      get().remember();
      const clips = get().clips.filter((_, i) => i !== index);
      set({ clips });
      const next = clips[Math.min(index, clips.length - 1)];
      if (next) get().goTo(next.key, next.start);
      else set({ current: null, fileTime: 0 });
    },

    save: async () => {
      if (get().progress !== null) return;
      set({ progress: 0, message: null, savedPath: null });
      const stopListening = window.editor.onProgress((progress) => set({ progress }));
      try {
        const clips = get().clips.map(({ videoId, start, end }) => ({ videoId, start, end }));
        set({ savedPath: await window.editor.exportVideo(clips) });
      } catch (err) {
        const reason = readable(err);
        set({
          message:
            reason === 'Cancelled' ? 'Saving was cancelled.' : `Could not save the video. ${reason}`,
        });
      } finally {
        stopListening();
        set({ progress: null });
      }
    },
  };
});
