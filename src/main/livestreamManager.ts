import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import path from 'node:path';
import { app } from 'electron';
import ffmpegPathDev from 'ffmpeg-static';

// In dev, ffmpeg-static's resolved node_modules path is correct as-is.
// Once packaged, that binary ships via extraResource (see forge.config.ts)
// since Vite bundles JS only and never copies node_modules - so it lands
// directly in process.resourcesPath instead, under its own basename.
const ffmpegPath = app.isPackaged
  ? path.join(process.resourcesPath, path.basename(ffmpegPathDev ?? 'ffmpeg'))
  : ffmpegPathDev;

export type LivestreamStatus = 'idle' | 'starting' | 'live' | 'stopped' | 'error';

export interface LivestreamStatusMessage {
  status: LivestreamStatus;
  message?: string;
}

/**
 * The renderer's MediaRecorder produces a continuous sequence of WebM
 * chunks (VP9/Opus) over the composited canvas output. RTMP destinations
 * (YouTube, Facebook, etc.) expect FLV-wrapped H.264/AAC, so this pipes
 * that WebM stream into FFmpeg's stdin and lets FFmpeg transcode + push
 * to the RTMP URL - the same trick OBS/browser-based streamers use.
 */
export class LivestreamManager {
  private ffmpeg: ChildProcessWithoutNullStreams | null = null;
  private onStatus: ((msg: LivestreamStatusMessage) => void) | null = null;

  onStatusChange(cb: (msg: LivestreamStatusMessage) => void): void {
    this.onStatus = cb;
  }

  start(rtmpUrl: string): void {
    if (this.ffmpeg) {
      this.emit({ status: 'error', message: 'A stream is already running' });
      return;
    }
    if (!ffmpegPath) {
      this.emit({ status: 'error', message: 'FFmpeg binary not found' });
      return;
    }

    this.emit({ status: 'starting' });

    const args = [
      '-i', 'pipe:0',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-tune', 'zerolatency',
      '-b:v', '3000k',
      '-maxrate', '3000k',
      '-bufsize', '6000k',
      '-pix_fmt', 'yuv420p',
      '-g', '60',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-ar', '44100',
      '-f', 'flv',
      rtmpUrl,
    ];

    const ffmpeg = spawn(ffmpegPath, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    this.ffmpeg = ffmpeg;

    let sawKeyframeProgress = false;

    ffmpeg.stderr.on('data', (data: Buffer) => {
      const text = data.toString();
      // FFmpeg logs encoding progress to stderr - "frame=" shows up once
      // it's actually encoding, which is our signal that we're really live.
      if (!sawKeyframeProgress && text.includes('frame=')) {
        sawKeyframeProgress = true;
        this.emit({ status: 'live' });
      }
      if (text.toLowerCase().includes('error')) {
        console.warn('[ffmpeg]', text.trim());
      }
    });

    ffmpeg.on('error', (err) => {
      this.emit({ status: 'error', message: err.message });
      this.ffmpeg = null;
    });

    ffmpeg.on('exit', (code) => {
      if (code !== 0 && code !== null) {
        this.emit({ status: 'error', message: `FFmpeg exited with code ${code}` });
      } else {
        this.emit({ status: 'stopped' });
      }
      this.ffmpeg = null;
    });
  }

  write(chunk: Buffer): void {
    if (this.ffmpeg?.stdin.writable) {
      this.ffmpeg.stdin.write(chunk);
    }
  }

  stop(): void {
    if (!this.ffmpeg) return;
    this.ffmpeg.stdin.end();
    // Give FFmpeg a moment to flush and exit cleanly before force-killing.
    const proc = this.ffmpeg;
    setTimeout(() => {
      if (proc.exitCode === null) proc.kill('SIGKILL');
    }, 3000);
  }

  private emit(msg: LivestreamStatusMessage): void {
    this.onStatus?.(msg);
  }
}
