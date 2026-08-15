/**
 * Owns the currently active audio input stream. Kept separate from video
 * on purpose - source switching and level metering both need to happen
 * independently of whatever camera is live.
 */
export class AudioEngine {
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private currentStream: MediaStream | null = null;
  private levelRafId: number | null = null;
  private onLevel: ((level: number) => void) | null = null;
  private muted = false;
  private waveformBuffer: Uint8Array | null = null;

  onLevelChange(cb: (level: number) => void): void {
    this.onLevel = cb;
  }

  setStream(stream: MediaStream | null): void {
    this.teardown();
    this.currentStream = stream;
    if (!stream) return;

    stream.getAudioTracks().forEach((t) => (t.enabled = !this.muted));

    this.audioContext = new AudioContext();
    this.analyser = this.audioContext.createAnalyser();
    this.analyser.fftSize = 512;
    this.sourceNode = this.audioContext.createMediaStreamSource(stream);
    this.sourceNode.connect(this.analyser);

    this.startLevelLoop();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.currentStream?.getAudioTracks().forEach((t) => (t.enabled = !muted));
  }

  /** The live audio track to attach to the composited output stream. */
  getOutputTrack(): MediaStreamTrack | null {
    return this.currentStream?.getAudioTracks()[0] ?? null;
  }

  private startLevelLoop(): void {
    if (!this.analyser) return;
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.waveformBuffer = data;

    const tick = () => {
      if (!this.analyser) return;
      this.analyser.getByteTimeDomainData(data);
      // RMS of the waveform, normalized to roughly 0-1.
      let sumSquares = 0;
      for (let i = 0; i < data.length; i++) {
        const centered = (data[i] - 128) / 128;
        sumSquares += centered * centered;
      }
      const rms = Math.sqrt(sumSquares / data.length);
      this.onLevel?.(Math.min(1, rms * 4));
      this.levelRafId = requestAnimationFrame(tick);
    };
    this.levelRafId = requestAnimationFrame(tick);
  }

  /**
   * Latest raw waveform samples (0-255, 128 = silence). Read directly by
   * a canvas-drawing component on its own rAF loop rather than routed
   * through the Zustand store, since that would mean a store update on
   * every animation frame.
   */
  getWaveformData(): Uint8Array | null {
    return this.waveformBuffer;
  }

  private teardown(): void {
    if (this.levelRafId !== null) {
      cancelAnimationFrame(this.levelRafId);
      this.levelRafId = null;
    }
    this.sourceNode?.disconnect();
    this.sourceNode = null;
    this.analyser = null;
    this.waveformBuffer = null;
    this.audioContext?.close().catch(() => {});
    this.audioContext = null;
    // Note: does NOT stop currentStream's tracks - caller owns stream lifecycle
    // (same convention as stopStream() in localSources.ts).
    this.currentStream = null;
  }

  dispose(): void {
    this.teardown();
    this.onLevel = null;
  }
}
