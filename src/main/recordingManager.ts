import fs from 'node:fs/promises';
import path from 'node:path';
import { app } from 'electron';
import { runFfmpeg } from './ffmpeg';

export function timestamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
}

/** Where recordings and edited videos are kept. */
export async function videosFolder(): Promise<string> {
  const dir = path.join(app.getPath('videos'), 'Video Switcher');
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

/**
 * Writes the recording to Videos/Video Switcher as it arrives. The live file
 * is WebM, which stays playable if the app dies half way. On stop it is
 * repackaged as MP4 without re-encoding the video, which also adds the
 * length and seeking information a live WebM lacks.
 */
export class RecordingManager {
  private file: fs.FileHandle | null = null;
  private rawPath = '';
  private stopping: Promise<string> | null = null;
  lastSavedPath: string | null = null;

  get isRecording(): boolean {
    return this.file !== null || this.stopping !== null;
  }

  async start(): Promise<void> {
    if (this.isRecording) throw new Error('A recording is already running');
    const dir = await videosFolder();
    this.rawPath = path.join(dir, `Recording ${timestamp()}.webm`);
    this.file = await fs.open(this.rawPath, 'wx');
  }

  async write(chunk: Buffer): Promise<void> {
    await this.file?.appendFile(chunk);
  }

  /** Safe to call twice: both callers get the same result. */
  stop(): Promise<string> {
    if (!this.stopping) {
      this.stopping = this.finish().finally(() => {
        this.stopping = null;
      });
    }
    return this.stopping;
  }

  private async finish(): Promise<string> {
    if (!this.file) {
      if (this.lastSavedPath) return this.lastSavedPath;
      throw new Error('No recording is running');
    }
    const file = this.file;
    this.file = null;
    await file.close();

    const mp4Path = this.rawPath.replace(/\.webm$/, '.mp4');
    try {
      await runFfmpeg([
        '-y', '-i', this.rawPath,
        '-c:v', 'copy',
        '-c:a', 'aac', '-b:a', '160k',
        '-movflags', '+faststart',
        mp4Path,
      ]);
      await fs.unlink(this.rawPath);
      this.lastSavedPath = mp4Path;
    } catch (err) {
      // The WebM is complete and playable, so keep that instead.
      console.warn('[recording] Could not convert to MP4:', err);
      await fs.unlink(mp4Path).catch(() => {});
      this.lastSavedPath = this.rawPath;
    }
    return this.lastSavedPath;
  }
}
