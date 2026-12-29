/**
 * Owns the audio side of the output. All inputs are routed through one
 * AudioContext into a single output track that exists for the life of the
 * app, so switching microphones (or a phone reconnecting) in the middle of a
 * recording or livestream changes what is heard without replacing the track
 * the recorder is attached to.
 */
export class AudioEngine {
  private audioContext = new AudioContext();
  private gain = this.audioContext.createGain();
  private analyser = this.audioContext.createAnalyser();
  private destination = this.audioContext.createMediaStreamDestination();
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private keepAliveEl: HTMLAudioElement | null = null;
  private levelRafId: number | null = null;
  private onLevel: ((level: number) => void) | null = null;
  private waveformBuffer: Uint8Array<ArrayBuffer> | null = null;

  constructor() {
    this.analyser.fftSize = 512;
    this.gain.connect(this.analyser);
    this.gain.connect(this.destination);
  }

  onLevelChange(cb: (level: number) => void): void {
    this.onLevel = cb;
  }

  /** Does not take ownership: the caller stops the stream's tracks. */
  setStream(stream: MediaStream | null): void {
    this.disconnectSource();
    if (!stream || stream.getAudioTracks().length === 0) return;

    this.audioContext.resume().catch(() => {});

    // Chromium only pulls audio from a WebRTC stream while a media element
    // is playing it; without this a phone's mic is silent in Web Audio.
    this.keepAliveEl = new Audio();
    this.keepAliveEl.muted = true;
    this.keepAliveEl.srcObject = stream;
    this.keepAliveEl.play().catch(() => {});

    this.sourceNode = this.audioContext.createMediaStreamSource(stream);
    this.sourceNode.connect(this.gain);
    this.startLevelLoop();
  }

  setMuted(muted: boolean): void {
    this.gain.gain.value = muted ? 0 : 1;
  }

  /** The one audio track of the output stream. Silent when no input is set. */
  getOutputTrack(): MediaStreamTrack {
    return this.destination.stream.getAudioTracks()[0];
  }

  private startLevelLoop(): void {
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.waveformBuffer = data;

    const tick = () => {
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

  private disconnectSource(): void {
    if (this.levelRafId !== null) {
      cancelAnimationFrame(this.levelRafId);
      this.levelRafId = null;
    }
    this.sourceNode?.disconnect();
    this.sourceNode = null;
    if (this.keepAliveEl) this.keepAliveEl.srcObject = null;
    this.keepAliveEl = null;
    this.waveformBuffer = null;
  }

  dispose(): void {
    this.disconnectSource();
    this.onLevel = null;
    this.audioContext.close().catch(() => {});
  }
}
