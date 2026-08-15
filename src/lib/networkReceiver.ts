import type { SignalMessage } from './signalTypes';

export type NetworkConnectionStatus =
  | 'idle'
  | 'waiting-for-phone'
  | 'negotiating'
  | 'connected'
  | 'disconnected'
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

/**
 * One instance per active pairing session. The phone is always the
 * offering side (it's the one with media to send), so this class just
 * waits for an offer, answers it, and surfaces the resulting MediaStream.
 */
export class NetworkReceiver {
  private pc: RTCPeerConnection | null = null;
  private code: string | null = null;
  private unsubscribeSignal: (() => void) | null = null;
  private onStatus: ((status: NetworkConnectionStatus) => void) | null = null;
  private onStream: ((stream: MediaStream) => void) | null = null;
  private onGone: (() => void) | null = null;
  private onDiag: ((diag: WebRTCDiagnostics) => void) | null = null;
  private localCandidateCount = 0;
  private remoteCandidateCount = 0;

  onStatusChange(cb: (status: NetworkConnectionStatus) => void): void {
    this.onStatus = cb;
  }

  onStreamReady(cb: (stream: MediaStream) => void): void {
    this.onStream = cb;
  }

  onSessionEnded(cb: () => void): void {
    this.onGone = cb;
  }

  onDiagnostics(cb: (diag: WebRTCDiagnostics) => void): void {
    this.onDiag = cb;
  }

  async startPairing(): Promise<{ ip: string | null; port: number; code: string }> {
    const session = await window.pairing.start();
    this.code = session.code;
    this.setStatus('waiting-for-phone');

    this.pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

    this.pc.onicecandidate = (event) => {
      if (event.candidate && this.code) {
        this.localCandidateCount++;
        this.emitDiagnostics();
        window.pairing.send(this.code, {
          type: 'candidate',
          candidate: event.candidate.toJSON(),
        });
      }
    };

    this.pc.ontrack = (event) => {
      if (event.streams[0]) {
        this.setStatus('connected');
        this.onStream?.(event.streams[0]);
      }
    };

    this.pc.oniceconnectionstatechange = () => this.emitDiagnostics();
    this.pc.onicegatheringstatechange = () => this.emitDiagnostics();
    this.pc.onsignalingstatechange = () => this.emitDiagnostics();

    this.pc.onconnectionstatechange = () => {
      const state = this.pc?.connectionState;
      if (state === 'disconnected' || state === 'failed' || state === 'closed') {
        this.setStatus('disconnected');
        this.onGone?.();
      }
    };

    this.unsubscribeSignal = window.pairing.onSignal((code, msg) => {
      if (code !== this.code) return;
      this.handleSignal(msg);
    });

    this.emitDiagnostics();
    return session;
  }

  stop(): void {
    if (this.code) window.pairing.stop(this.code);
    this.unsubscribeSignal?.();
    this.unsubscribeSignal = null;
    this.pc?.close();
    this.pc = null;
    this.code = null;
    this.setStatus('idle');
  }

  private async handleSignal(msg: SignalMessage): Promise<void> {
    if (!this.pc || !this.code) return;

    switch (msg.type) {
      case 'joined':
        this.setStatus('negotiating');
        break;

      case 'offer':
        if (!msg.sdp) {
          this.reportError(new Error('Received an offer with no SDP'));
          break;
        }
        try {
          await this.pc.setRemoteDescription(
            new RTCSessionDescription({ type: 'offer', sdp: msg.sdp }),
          );
          const answer = await this.pc.createAnswer();
          await this.pc.setLocalDescription(answer);
          window.pairing.send(this.code, { type: 'answer', sdp: answer.sdp ?? '' });
        } catch (err) {
          this.reportError(err);
        }
        break;

      case 'candidate':
        if (!msg.candidate) break;
        try {
          this.remoteCandidateCount++;
          this.emitDiagnostics();
          await this.pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
        } catch (err) {
          this.reportError(err);
        }
        break;

      case 'peer-left':
        this.setStatus('disconnected');
        this.onGone?.();
        break;

      case 'error':
        this.reportError(new Error(msg.message ?? 'Unknown signaling error'));
        break;
    }
  }

  private reportError(err: unknown): void {
    console.warn('WebRTC receiver error:', err);
    this.setStatus('error');
    this.lastError = err instanceof Error ? err.message : String(err);
    this.emitDiagnostics();
  }

  private lastError: string | null = null;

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
