export class LivestreamSender {
  private recorder: MediaRecorder | null = null;

  start(stream: MediaStream, rtmpUrl: string, mimeType = 'video/webm;codecs=vp9,opus'): void {
    window.livestream.start(rtmpUrl);

    this.recorder = new MediaRecorder(stream, { mimeType });
    this.recorder.ondataavailable = async (event) => {
      if (event.data.size === 0) return;
      const buffer = await event.data.arrayBuffer();
      window.livestream.sendChunk(buffer);
    };
    // Small timeslice - lower latency to the RTMP destination since each
    // chunk gets pushed to FFmpeg as soon as it's produced instead of
    // waiting for a long buffer to fill.
    this.recorder.start(500);
  }

  stop(): void {
    if (this.recorder?.state !== 'inactive') {
      this.recorder?.stop();
    }
    this.recorder = null;
    window.livestream.stop();
  }

  get isLive(): boolean {
    return this.recorder?.state === 'recording';
  }
}
