import type { SignalMessage } from './signalTypes';

export type NetworkConnectionStatus =
  | 'idle'
  | 'waiting-for-phone'
  | 'negotiating'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface WebRTCDiagnostics {
  iceConnectionState: RTCIceConnectionState;
  iceGatheringState: RTCIceGatheringState;
  signalingState: RTCSignalingState;
  localCandidateCount: number;
  remoteCandidateCount: number;
  lastError: string | null;
}

const ICE_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];
const PREVIOUS_CLOSE_DELAY_MS = 5000;

/**
 * One instance per paired phone, for as long as that phone stays paired.
 * The phone is always the offering side (it's the one with media to send),
 * so this class waits for an offer, answers it, and surfaces the resulting
 * MediaStream.
 *
 * A phone may send a new offer at any time - that is how it comes back after
 * a Wi-Fi drop. Each offer gets a fresh RTCPeerConnection, and the previous
 * one is only closed once the new one is delivering video.
 */
export class NetworkReceiver {
  private pc: RTCPeerConnection | null = null;
  /** The connection whose stream was last handed out via onStreamReady. */
  private livePc: RTCPeerConnection | null = null;
  private code: string | null = null;
  private stopped = false;
  private unsubscribeSignal: (() => void) | null = null;
  private onStatus: ((status: NetworkConnectionStatus) => void) | null = null;
  private onStream: ((stream: MediaStream) => void) | null = null;
  private onLeft: (() => void) | null = null;
  private onDiag: ((diag: WebRTCDiagnostics) => void) | null = null;
  private localCandidateCount = 0;
  private remoteCandidateCount = 0;
  private lastError: string | null = null;

  onStatusChange(cb: ((status: NetworkConnectionStatus) => void) | null): void {
    this.onStatus = cb;
  }

  /** Called on the first connection and again after every reconnection. */
  onStreamReady(cb: (stream: MediaStream) => void): void {
    this.onStream = cb;
  }

  /** The person pressed Disconnect on the phone (not a dropped connection). */
  onPhoneLeft(cb: () => void): void {
    this.onLeft = cb;
  }

  onDiagnostics(cb: ((diag: WebRTCDiagnostics) => void) | null): void {
    this.onDiag = cb;
  }

  get hasConnected(): boolean {
    return this.livePc !== null;
  }

  async startPairing(): Promise<{ ip: string | null; port: number; code: string }> {
    const session = await window.pairing.start();
    if (this.stopped) {
      // Cancelled while the server was still starting up.
      window.pairing.stop(session.code);
      return session;
    }
    this.code = session.code;
    this.unsubscribeSignal = window.pairing.onSignal((code, msg) => {
      if (code !== this.code) return;
      this.handleSignal(msg);
    });
    this.setStatus('waiting-for-phone');
    return session;
  }

  stop(): void {
    this.stopped = true;
    if (this.code) window.pairing.stop(this.code);
    this.code = null;
    this.unsubscribeSignal?.();
    this.unsubscribeSignal = null;
    this.pc?.close();
    this.livePc?.close();
    this.pc = null;
    this.livePc = null;
    this.setStatus('idle');
  }

  private createPeerConnection(): RTCPeerConnection {
    // An earlier offer that never got as far as delivering video.
    if (this.pc && this.pc !== this.livePc) this.pc.close();

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.pc = pc;
    let stream: MediaStream | null = null;

    pc.onicecandidate = (event) => {
      if (!event.candidate || !this.code || this.pc !== pc) return;
      this.localCandidateCount++;
      this.emitDiagnostics();
      window.pairing.send(this.code, { type: 'candidate', candidate: event.candidate.toJSON() });
    };

    pc.ontrack = (event) => {
      if (event.streams[0]) stream = event.streams[0];
    };

    pc.oniceconnectionstatechange = () => this.emitDiagnostics();
    pc.onicegatheringstatechange = () => this.emitDiagnostics();
    pc.onsignalingstatechange = () => this.emitDiagnostics();

    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return; // superseded by a newer offer
      if (pc.connectionState === 'connected') {
        this.lastError = null;
        this.setStatus('connected');
        if (this.livePc !== pc && stream) {
          const previous = this.livePc;
          this.livePc = pc;
          this.onStream?.(stream);
          // Closing it blanks its picture, so leave it up until the output has
          // had time to move to the new stream (see useSourceElement).
          if (previous) setTimeout(() => previous.close(), PREVIOUS_CLOSE_DELAY_MS);
        }
      } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
        // Often recovers by itself; if not, the phone sends a new offer.
        this.setStatus('reconnecting');
      }
    };

    return pc;
  }

  private async handleSignal(msg: SignalMessage): Promise<void> {
    if (!this.code) return;

    switch (msg.type) {
      case 'joined':
        if (this.livePc?.connectionState !== 'connected') this.setStatus('negotiating');
        break;

      case 'offer': {
        if (!msg.sdp) {
          this.reportError(new Error('Received an offer with no SDP'));
          break;
        }
        const pc = this.createPeerConnection();
        try {
          await pc.setRemoteDescription({ type: 'offer', sdp: msg.sdp });
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (this.pc === pc && this.code) {
            window.pairing.send(this.code, { type: 'answer', sdp: answer.sdp ?? '' });
          }
        } catch (err) {
          if (this.pc === pc) this.reportError(err);
        }
        break;
      }

      case 'candidate':
        if (!msg.candidate || !this.pc) break;
        try {
          this.remoteCandidateCount++;
          this.emitDiagnostics();
          await this.pc.addIceCandidate(msg.candidate);
        } catch (err) {
          // One unusable network path out of several is not a failure.
          console.warn('Ignoring ICE candidate:', err);
        }
        break;

      case 'leave':
        this.onLeft?.();
        break;

      case 'peer-left':
        // Only the signaling socket closed. Video flows over a separate
        // connection, so while that one is up there is nothing to react to.
        if (this.pc?.connectionState === 'connected') break;
        this.setStatus(this.hasConnected ? 'reconnecting' : 'waiting-for-phone');
        break;

      case 'error':
        this.reportError(new Error(msg.message ?? 'Unknown signaling error'));
        break;
    }
  }

  private reportError(err: unknown): void {
    console.warn('WebRTC receiver error:', err);
    this.lastError = err instanceof Error ? err.message : String(err);
    this.setStatus('error');
    this.emitDiagnostics();
  }

  private emitDiagnostics(): void {
    if (!this.pc || !this.onDiag) return;
    this.onDiag({
      iceConnectionState: this.pc.iceConnectionState,
      iceGatheringState: this.pc.iceGatheringState,
      signalingState: this.pc.signalingState,
      localCandidateCount: this.localCandidateCount,
      remoteCandidateCount: this.remoteCandidateCount,
      lastError: this.lastError,
    });
  }

  private setStatus(status: NetworkConnectionStatus): void {
    this.onStatus?.(status);
  }
}
