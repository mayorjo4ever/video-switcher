import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { protocol } from 'electron';
import type { EditorVideo, ExportClip } from '../lib/editor/types';
import { runFfmpeg } from './ffmpeg';

const SCHEME = 'switcher-video';

interface Source extends EditorVideo {
  path: string;
  fps: number;
  hasAudio: boolean;
  /** Which of the two common ways of storing colour the file uses. */
  colour: 'auto' | 'bt709' | 'bt601';
  /** A copy the player can show, when it can't show the file itself. */
  preview?: Promise<string>;
}

/** Call before the app is ready. */
export function registerVideoScheme() {
  protocol.registerSchemesAsPrivileged([
    { scheme: SCHEME, privileges: { standard: true, secure: true, stream: true } },
  ]);
}

const MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/mp4',
  '.webm': 'video/webm',
  '.mkv': 'video/webm',
};

async function serveFile(filePath: string, range: string | null): Promise<Response> {
  const { size } = await fsp.stat(filePath);
  const match = range?.match(/^bytes=(\d+)-(\d*)$/);
  const start = match ? Number(match[1]) : 0;
  const end = match?.[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start >= size) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  const headers: Record<string, string> = {
    'Content-Type': MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': String(end - start + 1),
    'Accept-Ranges': 'bytes',
  };
  if (match) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  const body = Readable.toWeb(fs.createReadStream(filePath, { start, end }));
  return new Response(body as unknown as BodyInit, { status: match ? 206 : 200, headers });
}

/** Reads what FFmpeg prints about a file. The bundled FFmpeg has no ffprobe. */
export function parseProbe(log: string) {
  const video = log
    .split('\n')
    // Cover art in a music file is also listed as a video stream.
    .find((l) => /Stream #0:\d+.*: Video:/.test(l) && !l.includes('attached pic'));
  const size = video?.match(/, (\d{2,5})x(\d{2,5})/);
  if (!video || !size) return null;
  let [width, height] = [Number(size[1]), Number(size[2])];
  // Some older cameras store a squeezed picture.
  const pixel = video.match(/SAR (\d+):(\d+)/);
  if (pixel && Number(pixel[1]) && Number(pixel[2])) {
    width = Math.round((width * Number(pixel[1])) / Number(pixel[2]));
  }
  const rotation = Number(log.match(/rotation of (-?[\d.]+) degrees/)?.[1] ?? 0);
  if (Math.abs(rotation) % 180 === 90) [width, height] = [height, width];
  const length = log.match(/Duration: (\d+):(\d+):([\d.]+)/);
  return {
    width,
    height,
    fps: Number(video.match(/([\d.]+) fps/)?.[1] ?? 0),
    // Files that don't say are HD or SD colour depending on their size.
    colour: (/bt709|bt601|smpte170m|bt470bg|bt2020/.test(video)
      ? 'auto'
      : Math.max(width, height) >= 1280
        ? 'bt709'
        : 'bt601') as Source['colour'],
    hasAudio: /Stream #0:\d+.*: Audio:/.test(log),
    duration: length ? Number(length[1]) * 3600 + Number(length[2]) * 60 + Number(length[3]) : 0,
  };
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** The first clip decides the shape, the sharpest clip decides the size. */
export function outputFormat(sources: Pick<Source, 'width' | 'height' | 'fps'>[]) {
  const { width, height } = sources[0];
  const shortSide = Math.max(...sources.map((s) => Math.min(s.width, s.height)));
  const scale = Math.min(
    Math.min(shortSide, 1080) / Math.min(width, height),
    1920 / Math.max(width, height),
  );
  // Phones and live recordings can report odd rates; anything unlikely is 30.
  const rates = sources.map((s) => s.fps).filter((f) => f >= 23 && f <= 61);
  return {
    width: even(width * scale),
    height: even(height * scale),
    fps: rates.length ? Math.max(...rates) : 30,
  };
}

export class VideoEditor {
  private sources = new Map<string, Source>();
  private exporting: AbortController | null = null;
  private tempDir: string | null = null;
  lastExportPath: string | null = null;

  get isExporting(): boolean {
    return this.exporting !== null;
  }

  /** Call once the app is ready. Only videos the user opened are served. */
  serveVideos() {
    protocol.handle(SCHEME, async (request) => {
      const url = new URL(request.url);
      const source = this.sources.get(url.hostname);
      if (!source) return new Response(null, { status: 404 });
      try {
        const file = url.pathname === '/preview' ? await source.preview : source.path;
        if (!file) return new Response(null, { status: 404 });
        return await serveFile(file, request.headers.get('range'));
      } catch {
        return new Response(null, { status: 404 });
      }
    });
  }

  async open(filePath: string): Promise<EditorVideo> {
    const known = [...this.sources.values()].find((s) => s.path === filePath);
    if (known) return this.describe(known);

    // Copies nothing; this is only for the details FFmpeg prints on the way.
    const log = await runFfmpeg(['-i', filePath, '-c', 'copy', '-t', '0', '-f', 'null', '-']);
    const info = parseProbe(log);
    if (!info) throw new Error('Not a video');
    if (!info.duration) {
      // A recording cut off by a crash has no length written in it.
      await runFfmpeg(['-i', filePath, '-map', '0:v:0', '-c', 'copy', '-f', 'null', '-'], {
        onProgress: (t) => {
          info.duration = t;
        },
      });
    }
    if (!info.duration) throw new Error('The video is empty');
    const source: Source = {
      id: crypto.randomUUID(),
      name: path.basename(filePath),
      path: filePath,
      ...info,
    };
    this.sources.set(source.id, source);
    return this.describe(source);
  }

  private describe({ id, name, duration, width, height }: Source): EditorVideo {
    return { id, name, duration, width, height };
  }

  private source(id: string): Source {
    const source = this.sources.get(id);
    if (!source) throw new Error('That video is no longer open');
    return source;
  }

  private async temp(): Promise<string> {
    this.tempDir ??= await fsp.mkdtemp(path.join(os.tmpdir(), 'video-switcher-'));
    return this.tempDir;
  }

  /** Makes a small copy for videos the player can't show, e.g. AVI or HEVC. */
  async makePreview(id: string): Promise<void> {
    const source = this.source(id);
    source.preview ??= (async () => {
      const file = path.join(await this.temp(), `${id}.mp4`);
      await runFfmpeg(
        [
          '-y', '-i', source.path,
          '-map', '0:v:0', '-map', '0:a:0?',
          '-vf', "scale='min(960,iw)':-2,fps=30,format=yuv420p",
          '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28', '-g', '30',
          '-c:a', 'aac', '-ac', '2', '-movflags', '+faststart',
          file,
        ],
        { background: true },
      );
      return file;
    })();
    source.preview.catch(() => {
      source.preview = undefined;
    });
    await source.preview;
  }

  /** A small picture of one moment, as a data URL. */
  async thumbnail(id: string, time: number): Promise<string> {
    const source = this.source(id);
    const file = path.join(await this.temp(), `${crypto.randomUUID()}.jpg`);
    await runFfmpeg([
      '-ss', String(Math.max(0, Math.min(time, source.duration - 0.2))),
      '-i', source.path, '-map', '0:v:0', '-frames:v', '1', '-vf', 'scale=-2:120', file,
    ]);
    const data = await fsp.readFile(file, 'base64');
    await fsp.unlink(file);
    return `data:image/jpeg;base64,${data}`;
  }

  isOpenVideo(filePath: string): boolean {
    const same = (p: string) =>
      process.platform === 'linux' ? path.resolve(p) : path.resolve(p).toLowerCase();
    return [...this.sources.values()].some((s) => same(s.path) === same(filePath));
  }

  /**
   * Makes one MP4 from the clips. Every clip is first turned into the same
   * size, frame rate and sound format, one at a time so a long list of clips
   * doesn't fill up memory, and the results are then joined without another
   * loss of quality. Their sound stays uncompressed until the join, because
   * joining compressed sound leaves small gaps.
   */
  async export(
    clips: ExportClip[],
    outPath: string,
    onProgress: (fraction: number) => void,
  ): Promise<void> {
    if (this.exporting) throw new Error('Another video is still being saved');
    if (!clips.length) throw new Error('There is nothing to save');
    const controller = new AbortController();
    this.exporting = controller;
    const { signal } = controller;
    const unfinished = `${outPath}.part`;
    let dir: string | null = null;
    try {
      const used = clips.map((c) => this.source(c.videoId));
      const format = outputFormat(used);
      const total = clips.reduce((sum, c) => sum + c.end - c.start, 0);
      dir = await fsp.mkdtemp(path.join(await this.temp(), 'export-'));

      // Joining is quick, so it gets the last few percent.
      let done = 0;
      const names: string[] = [];
      for (const [i, clip] of clips.entries()) {
        const length = clip.end - clip.start;
        const name = `${i}.mkv`;
        await runFfmpeg(this.clipArgs(used[i], clip, format, path.join(dir, name)), {
          background: true,
          signal,
          onProgress: (t) => onProgress(((done + Math.min(t, length)) / total) * 0.95),
        });
        done += length;
        names.push(name);
      }

      await fsp.writeFile(path.join(dir, 'list.txt'), names.map((n) => `file '${n}'`).join('\n'));
      await runFfmpeg(
        [
          '-y', '-f', 'concat', '-i', 'list.txt',
          '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
          '-movflags', '+faststart', '-f', 'mp4', unfinished,
        ],
        {
          background: true,
          signal,
          cwd: dir,
          onProgress: (t) => onProgress(0.95 + Math.min(t / total, 1) * 0.05),
        },
      );
      await fsp.rename(unfinished, outPath);
      this.lastExportPath = outPath;
    } finally {
      this.exporting = null;
      await fsp.rm(unfinished, { force: true }).catch(() => {});
      if (dir) await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }

  private clipArgs(
    source: Source,
    clip: ExportClip,
    { width, height, fps }: ReturnType<typeof outputFormat>,
    file: string,
  ): string[] {
    const length = (clip.end - clip.start).toFixed(3);
    const fit = Math.min(width / source.width, height / source.height);
    return [
      '-y',
      '-ss', clip.start.toFixed(3), '-t', length, '-i', source.path,
      // Silence for a clip without sound, so that the next one stays in time.
      ...(source.hasAudio ? [] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']),
      '-map', '0:v:0', '-map', source.hasAudio ? '0:a:0' : '1:a:0',
      '-vf',
      [
        `scale=${even(source.width * fit)}:${even(source.height * fit)}` +
          `:in_color_matrix=${source.colour}:out_color_matrix=bt709:out_range=tv`,
        `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`,
        'setsar=1',
        'setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709',
        `fps=${fps}:start_time=0`,
        // Picture and sound rarely end together; hold the last picture.
        'tpad=stop=-1:stop_mode=clone',
        'format=yuv420p',
      ].join(','),
      '-af', 'aresample=48000:async=1:first_pts=0,apad',
      '-t', length,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
      '-c:a', 'pcm_s16le', '-ac', '2',
      file,
    ];
  }

  cancelExport() {
    this.exporting?.abort();
  }

  /** Removes the preview copies. Call when the app quits. */
  cleanUp() {
    if (this.tempDir) fs.rmSync(this.tempDir, { recursive: true, force: true, maxRetries: 3 });
  }
}
