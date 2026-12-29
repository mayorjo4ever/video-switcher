/** H.264 first: it can go into an MP4 as it is, and Windows can usually
 * encode it on the graphics chip. The others are fallbacks. */
const MIME_TYPES = [
  'video/webm;codecs=h264,opus',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
];

/**
 * Records the compositor's output stream. Each piece is handed to the main
 * process, which writes it to disk straight away.
 */
export class OutputRecorder {
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  /** Keeps the pieces in order; rejects if one could not be written. */
  private writes: Promise<void> = Promise.resolve();

  /** `onFailure` fires if recording breaks by itself (disk full, encoder). */
  async start(stream: MediaStream, onFailure: (err: Error) => void): Promise<void> {
    const mimeType = MIME_TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
    // Opens the file; nothing is recorded if that fails.
    await window.recording.start();
    this.stream = stream;
    this.recorder = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data.size === 0) return;
      this.writes = this.writes.then(async () =>
        window.recording.sendChunk(await e.data.arrayBuffer()),
      );
      this.writes.catch((err) => onFailure(err));
    };
    recorder.onerror = (e) => onFailure((e as ErrorEvent).error ?? new Error('Recording failed'));
    recorder.start(1000);
  }

  /** Resolves with the path of the saved file. */
  async stop(): Promise<string> {
    const recorder = this.recorder;
    if (recorder && recorder.state !== 'inactive') {
      await new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
        recorder.stop();
      });
    }
    this.recorder = null;
    // Only the canvas capture is ours to stop; the audio track is shared.
    this.stream?.getVideoTracks().forEach((t) => t.stop());
    this.stream = null;
    // Even after a failed write, save what did reach the disk.
    await this.writes.catch(() => {});
    return window.recording.stop();
  }
}
