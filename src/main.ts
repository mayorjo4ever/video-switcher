import { app, BrowserWindow, ipcMain, dialog, nativeTheme, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import started from 'electron-squirrel-startup';
import { SignalingServer, type SignalMessage } from './main/signalingServer';
import { RecordingManager, timestamp, videosFolder } from './main/recordingManager';
import { VideoEditor, registerVideoScheme } from './main/videoEditor';
import { killAllFfmpeg } from './main/ffmpeg';
import type { ExportClip } from './lib/editor/types';
import { LivestreamManager } from './main/livestreamManager';
import { listAllWindows, listOpenWindows, restoreWindow } from './main/windowList';

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (started) {
  app.quit();
}

// On Windows, Chromium also stops painting a window that another window
// covers. Keep the output live - see backgroundThrottling below.
//
// The second one makes WebRTC offer this PC's real network address instead of
// a hidden ".local" name, which Android phones often cannot look up.
app.commandLine.appendSwitch(
  'disable-features',
  'CalculateNativeWinOcclusion,WebRtcHideLocalIpsWithMdns',
);

registerVideoScheme();

const signalingServer = SignalingServer.getInstance();
const livestreamManager = new LivestreamManager();
const recordingManager = new RecordingManager();
const videoEditor = new VideoEditor();
let mainWindow: BrowserWindow | null = null;

const createWindow = () => {
  // Create the browser window.
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      // The output canvas is drawn in this window. By default Chromium stops
      // drawing once the window is covered or minimised, which would freeze
      // the recording and livestream whenever another window is in front.
      backgroundThrottling: false,
    },
  });

  // and load the index.html of the app.
  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }

  // Closing the window would cut a recording or an export short, so ask first.
  const win = mainWindow;
  win.on('close', (event) => {
    if (videoEditor.isExporting) {
      const choice = dialog.showMessageBoxSync(win, {
        type: 'warning',
        message: 'Your edited video is still being saved.',
        buttons: ['Keep saving', 'Stop and close'],
        defaultId: 0,
        cancelId: 0,
      });
      if (choice === 0) {
        event.preventDefault();
        return;
      }
      videoEditor.cancelExport();
    }
    if (!recordingManager.isRecording) return;
    event.preventDefault();
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      message: 'A recording is still running.',
      buttons: ['Keep recording', 'Save and close'],
      defaultId: 0,
      cancelId: 0,
    });
    if (choice === 1) recordingManager.stop().finally(() => win.destroy());
  });
};

// --- Pairing / signaling IPC -------------------------------------------
// The renderer owns the actual WebRTC receiver (RTCPeerConnection only
// exists in a browser context); this process just relays SDP/ICE messages
// between that receiver and the phone's WebSocket connection.

ipcMain.handle('pairing:start', async () => {
  await signalingServer.start();
  const code = signalingServer.createSession((msg: SignalMessage) => {
    mainWindow?.webContents.send('pairing:signal', code, msg);
  });
  return {
    ip: SignalingServer.getLocalIp(),
    port: signalingServer.getPort(),
    code,
  };
});

ipcMain.on('pairing:send', (_event, code: string, msg: SignalMessage) => {
  signalingServer.sendToSender(code, msg);
});

ipcMain.on('pairing:stop', (_event, code: string) => {
  signalingServer.closeSession(code);
});

// --- Recording IPC -------------------------------------------------------
// The renderer sends the recording here piece by piece and it goes straight
// to disk, so a long service doesn't fill up memory and a crash doesn't lose
// what was already recorded.

ipcMain.handle('recording:start', () => recordingManager.start());

ipcMain.handle('recording:chunk', (_event, chunk: ArrayBuffer) =>
  recordingManager.write(Buffer.from(chunk)),
);

ipcMain.handle('recording:stop', () => recordingManager.stop());

ipcMain.on('recording:reveal', () => {
  if (recordingManager.lastSavedPath) shell.showItemInFolder(recordingManager.lastSavedPath);
});

// --- Video editor IPC ------------------------------------------------------
// The renderer decides which parts of which videos to keep; reading the files
// and making the finished one happens here.

async function openVideos(paths: string[]) {
  const videos = [];
  const failed: string[] = [];
  for (const filePath of paths) {
    try {
      videos.push(await videoEditor.open(filePath));
    } catch (err) {
      console.warn('[editor] Could not open', filePath, err);
      failed.push(path.basename(filePath));
    }
  }
  return { videos, failed };
}

ipcMain.handle('editor:add-videos', async () => {
  if (!mainWindow) return { videos: [], failed: [] };
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Add videos',
    defaultPath: await videosFolder(),
    filters: [
      {
        name: 'Videos',
        extensions: ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', 'wmv', 'mpg', 'mpeg', 'ts', 'mts', '3gp', 'flv'],
      },
      { name: 'All files', extensions: ['*'] },
    ],
    properties: ['openFile', 'multiSelections'],
  });
  return openVideos(result.canceled ? [] : result.filePaths);
});

ipcMain.handle('editor:add-last-recording', () =>
  openVideos(recordingManager.lastSavedPath ? [recordingManager.lastSavedPath] : []),
);

ipcMain.handle('editor:make-preview', (_event, id: string) => videoEditor.makePreview(id));

ipcMain.handle('editor:thumbnail', (_event, id: string, time: number) =>
  videoEditor.thumbnail(id, time),
);

ipcMain.handle('editor:export', async (event, clips: ExportClip[]) => {
  if (!mainWindow) return null;
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Save the finished video',
    defaultPath: path.join(await videosFolder(), `Edited ${timestamp()}.mp4`),
    filters: [{ name: 'MP4 video', extensions: ['mp4'] }],
  });
  if (result.canceled || !result.filePath) return null;
  const outPath = /\.mp4$/i.test(result.filePath) ? result.filePath : `${result.filePath}.mp4`;
  if (videoEditor.isOpenVideo(outPath)) {
    throw new Error('That name belongs to a video open in the editor. Please choose another name.');
  }
  await videoEditor.export(clips, outPath, (fraction) => {
    if (!event.sender.isDestroyed()) event.sender.send('editor:progress', fraction);
  });
  return outPath;
});

ipcMain.on('editor:cancel-export', () => videoEditor.cancelExport());

ipcMain.on('editor:reveal', () => {
  if (videoEditor.lastExportPath) shell.showItemInFolder(videoEditor.lastExportPath);
});

app.on('will-quit', () => {
  killAllFfmpeg();
  videoEditor.cleanUp();
});

// --- Livestream (RTMP) IPC ----------------------------------------------
// The renderer records the composited canvas output via MediaRecorder and
// streams WebM chunks here over IPC; this process pipes them into FFmpeg,
// which transcodes to FLV/H.264/AAC and pushes to the RTMP destination.

livestreamManager.onStatusChange((msg) => {
  mainWindow?.webContents.send('livestream:status', msg);
});

ipcMain.on('livestream:start', (_event, rtmpUrl: string) => {
  livestreamManager.start(rtmpUrl);
});

ipcMain.on('livestream:chunk', (_event, chunk: ArrayBuffer) => {
  livestreamManager.write(Buffer.from(chunk));
});

ipcMain.on('livestream:stop', () => {
  livestreamManager.stop();
});

// --- Content library file import ----------------------------------------
// Lets the user pick their real hymn/Bible JSON export from disk. Reading
// happens here since the renderer has no direct filesystem access.

ipcMain.handle('library:pick-file', async (_event, dialogTitle: string) => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: dialogTitle,
    filters: [{ name: 'JSON', extensions: ['json'] }],
    properties: ['openFile'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;

  const filePath = result.filePaths[0];
  const content = fs.readFileSync(filePath, 'utf-8');
  return { path: filePath, content };
});

ipcMain.handle('library:read-file', async (_event, filePath: string) => {
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    return { path: filePath, content };
  } catch {
    return null;
  }
});

// --- Window capture -------------------------------------------------------
// Lets the switcher treat any open application window (e.g. OBH Presenter's
// projected output) as a video source, the same way OBS's "Window Capture"
// works. The renderer polls this periodically to auto-detect matching
// windows opening/closing, and to let the user pick any other window
// manually.

ipcMain.handle('window-capture:list', () => listOpenWindows(mainWindow));

ipcMain.handle('window-capture:list-all', () => listAllWindows(mainWindow));

ipcMain.handle('window-capture:restore', (_event, id: string) => restoreWindow(id));

// --- Light / dark mode -----------------------------------------------------
// The renderer remembers the choice; this makes the title bar and menus match.

ipcMain.on('appearance:set', (_event, appearance: unknown) => {
  nativeTheme.themeSource = appearance === 'light' ? 'light' : 'dark';
});

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.on('ready', () => {
  videoEditor.serveVideos();
  createWindow();
});

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  // On OS X it's common to re-create a window in the app when the
  // dock icon is clicked and there are no other windows open.
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and import them here.
