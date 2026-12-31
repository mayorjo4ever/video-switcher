// See the Electron documentation for details on how to use preload scripts:
// https://www.electronjs.org/docs/latest/tutorial/process-model#preload-scripts
import { contextBridge, ipcRenderer } from 'electron';
import type { SignalMessage } from './lib/signalTypes';
import type { EditorVideo, ExportClip } from './lib/editor/types';

export interface PairingSession {
  ip: string | null;
  port: number;
  code: string;
}

export interface PairingBridge {
  start: () => Promise<PairingSession>;
  send: (code: string, msg: SignalMessage) => void;
  stop: (code: string) => void;
  onSignal: (cb: (code: string, msg: SignalMessage) => void) => () => void;
}

const pairingBridge: PairingBridge = {
  start: () => ipcRenderer.invoke('pairing:start'),

  send: (code, msg) => ipcRenderer.send('pairing:send', code, msg),

  stop: (code) => ipcRenderer.send('pairing:stop', code),

  onSignal: (cb) => {
    const listener = (_event: unknown, code: string, msg: SignalMessage) => cb(code, msg);
    ipcRenderer.on('pairing:signal', listener);
    return () => ipcRenderer.removeListener('pairing:signal', listener);
  },
};

contextBridge.exposeInMainWorld('pairing', pairingBridge);

export interface RecordingBridge {
  start: () => Promise<void>;
  sendChunk: (chunk: ArrayBuffer) => Promise<void>;
  /** Finishes the file and resolves with where it was saved. */
  stop: () => Promise<string>;
  revealLast: () => void;
}

const recordingBridge: RecordingBridge = {
  start: () => ipcRenderer.invoke('recording:start'),
  sendChunk: (chunk) => ipcRenderer.invoke('recording:chunk', chunk),
  stop: () => ipcRenderer.invoke('recording:stop'),
  revealLast: () => ipcRenderer.send('recording:reveal'),
};

contextBridge.exposeInMainWorld('recording', recordingBridge);

export interface OpenedVideos {
  videos: EditorVideo[];
  /** Names of the files that could not be opened. */
  failed: string[];
}

export interface EditorBridge {
  /** Lets the user pick videos from the computer. */
  addVideos: () => Promise<OpenedVideos>;
  addLastRecording: () => Promise<OpenedVideos>;
  /** Makes a copy the player can show, served at `/preview`. */
  makePreview: (id: string) => Promise<void>;
  thumbnail: (id: string, time: number) => Promise<string>;
  /** Asks where to save; resolves with the path, or null if the user backs out. */
  exportVideo: (clips: ExportClip[]) => Promise<string | null>;
  cancelExport: () => void;
  onProgress: (cb: (fraction: number) => void) => () => void;
  revealExport: () => void;
}

const editorBridge: EditorBridge = {
  addVideos: () => ipcRenderer.invoke('editor:add-videos'),
  addLastRecording: () => ipcRenderer.invoke('editor:add-last-recording'),
  makePreview: (id) => ipcRenderer.invoke('editor:make-preview', id),
  thumbnail: (id, time) => ipcRenderer.invoke('editor:thumbnail', id, time),
  exportVideo: (clips) => ipcRenderer.invoke('editor:export', clips),
  cancelExport: () => ipcRenderer.send('editor:cancel-export'),
  onProgress: (cb) => {
    const listener = (_event: unknown, fraction: number) => cb(fraction);
    ipcRenderer.on('editor:progress', listener);
    return () => ipcRenderer.removeListener('editor:progress', listener);
  },
  revealExport: () => ipcRenderer.send('editor:reveal'),
};

contextBridge.exposeInMainWorld('editor', editorBridge);

export type LivestreamStatus = 'idle' | 'starting' | 'live' | 'stopped' | 'error';

export interface LivestreamStatusMessage {
  status: LivestreamStatus;
  message?: string;
}

export interface LivestreamBridge {
  start: (rtmpUrl: string) => void;
  sendChunk: (chunk: ArrayBuffer) => void;
  stop: () => void;
  onStatus: (cb: (msg: LivestreamStatusMessage) => void) => () => void;
}

const livestreamBridge: LivestreamBridge = {
  start: (rtmpUrl) => ipcRenderer.send('livestream:start', rtmpUrl),

  sendChunk: (chunk) => ipcRenderer.send('livestream:chunk', chunk),

  stop: () => ipcRenderer.send('livestream:stop'),

  onStatus: (cb) => {
    const listener = (_event: unknown, msg: LivestreamStatusMessage) => cb(msg);
    ipcRenderer.on('livestream:status', listener);
    return () => ipcRenderer.removeListener('livestream:status', listener);
  },
};

contextBridge.exposeInMainWorld('livestream', livestreamBridge);

export interface PickedFile {
  path: string;
  content: string;
}

export interface LibraryBridge {
  pickFile: (dialogTitle: string) => Promise<PickedFile | null>;
  readFile: (filePath: string) => Promise<PickedFile | null>;
}

const libraryBridge: LibraryBridge = {
  pickFile: (dialogTitle) => ipcRenderer.invoke('library:pick-file', dialogTitle),
  readFile: (filePath) => ipcRenderer.invoke('library:read-file', filePath),
};

contextBridge.exposeInMainWorld('library', libraryBridge);

export interface WindowCaptureSource {
  id: string;
  name: string;
  /** Has to be opened with restore() before it can be captured. */
  minimised?: boolean;
}

export interface WindowCaptureBridge {
  listSources: () => Promise<WindowCaptureSource[]>;
  /** Slower, but includes minimised windows. */
  listAll: () => Promise<WindowCaptureSource[]>;
  restore: (id: string) => Promise<void>;
}

const windowCaptureBridge: WindowCaptureBridge = {
  listSources: () => ipcRenderer.invoke('window-capture:list'),
  listAll: () => ipcRenderer.invoke('window-capture:list-all'),
  restore: (id) => ipcRenderer.invoke('window-capture:restore', id),
};

contextBridge.exposeInMainWorld('windowCapture', windowCaptureBridge);

export interface AppearanceBridge {
  /** Makes the window's title bar and menus match the app. */
  set: (appearance: 'dark' | 'light') => void;
}

const appearanceBridge: AppearanceBridge = {
  set: (appearance) => ipcRenderer.send('appearance:set', appearance),
};

contextBridge.exposeInMainWorld('appearance', appearanceBridge);
