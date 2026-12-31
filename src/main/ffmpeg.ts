import { spawn, type ChildProcess } from 'node:child_process';
import os from 'node:os';
import { ffmpegPath } from './ffmpegPath';

interface FfmpegOptions {
  /** Called with how much video, in seconds, has been written so far. */
  onProgress?: (seconds: number) => void;
  /** Lets the live output have the processor first. */
  background?: boolean;
  signal?: AbortSignal;
  /** The folder that relative file names are in. */
  cwd?: string;
}

const running = new Set<ChildProcess>();

/** Stops everything still running, for when the app quits. */
export function killAllFfmpeg() {
  for (const proc of running) proc.kill('SIGKILL');
}

/** Runs FFmpeg and resolves with what it printed. */
export function runFfmpeg(args: string[], options: FfmpegOptions = {}): Promise<string> {
  const { onProgress, background, signal, cwd } = options;
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Cancelled'));
      return;
    }
    const proc = spawn(ffmpegPath, ['-hide_banner', '-nostdin', ...args], {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
      cwd,
    });
    running.add(proc);
    if (background && proc.pid) {
      try {
        os.setPriority(proc.pid, os.constants.priority.PRIORITY_BELOW_NORMAL);
      } catch {
        // Only a courtesy; it works at normal priority too.
      }
    }
    const abort = () => proc.kill('SIGKILL');
    signal?.addEventListener('abort', abort);

    let log = '';
    proc.stderr.on('data', (d: Buffer) => {
      const text = d.toString();
      log = (log + text).slice(-20_000);
      const times = onProgress && [...text.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].pop();
      if (times) onProgress(Number(times[1]) * 3600 + Number(times[2]) * 60 + Number(times[3]));
    });
    const done = () => {
      running.delete(proc);
      signal?.removeEventListener('abort', abort);
    };
    proc.on('error', (err) => {
      done();
      reject(err);
    });
    // 'close' and not 'exit', so the last of the log has arrived.
    proc.on('close', (code) => {
      done();
      if (signal?.aborted) reject(new Error('Cancelled'));
      else if (code === 0) resolve(log);
      else reject(new Error(`FFmpeg exited with code ${code}: ${log.slice(-2000)}`));
    });
  });
}
