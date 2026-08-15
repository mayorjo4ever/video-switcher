import { WebSocketServer, WebSocket } from 'ws';
import { networkInterfaces } from 'node:os';
import { randomInt } from 'node:crypto';
import type { SignalMessage } from '../lib/signalTypes';

export type { SignalMessage };

interface PairingSession {
  code: string;
  senderSocket: WebSocket | null;
  onRelayToRenderer: ((msg: SignalMessage) => void) | null;
}

/**
 * Runs a small local WebSocket server the mobile app connects to after
 * scanning the pairing QR code. Only relays signaling messages (SDP/ICE) -
 * the actual video/audio never touches this server, that's the whole point
 * of WebRTC's peer-to-peer connection once negotiation completes.
 */
export class SignalingServer {
  private wss: WebSocketServer | null = null;
  private sessions = new Map<string, PairingSession>();
  private port = 0;

  async start(): Promise<number> {
    if (this.wss) return this.port;

    return new Promise((resolve, reject) => {
      // host is explicit on purpose: leaving it unset can, on some Windows
      // configurations, bind IPv6-only - which then instantly refuses
      // IPv4 connection attempts (like the phone's) even though the
      // server looks like it's running fine from the desktop's side.
      // (Confirmed root cause of a real connectivity failure previously.)
      const wss = new WebSocketServer({ port: 0, host: '0.0.0.0' }, () => {
        const address = wss.address();
        this.port = typeof address === 'object' && address ? address.port : 0;
        resolve(this.port);
      });

      wss.on('error', reject);

      wss.on('connection', (socket) => {
        let joinedCode: string | null = null;

        socket.on('message', (raw) => {
          let msg: SignalMessage;
          try {
            msg = JSON.parse(raw.toString());
          } catch {
            return;
          }

          if (msg.type === 'join') {
            const session = this.sessions.get(msg.code);
            if (!session) {
              socket.send(JSON.stringify({ type: 'error', message: 'Unknown pairing code' }));
              socket.close();
              return;
            }
            joinedCode = msg.code;
            session.senderSocket = socket;
            // Two separate audiences need to know about this join: the
            // desktop renderer (status display) via onRelayToRenderer,
            // and the phone itself - which is waiting on this exact ack
            // before it creates and sends its WebRTC offer. Missing the
            // second one was a real, confirmed bug previously - the phone
            // would sit idle forever with a working local camera preview
            // but never actually negotiate anything.
            session.onRelayToRenderer?.({ type: 'joined' });
            socket.send(JSON.stringify({ type: 'joined' }));
            return;
          }

          if (!joinedCode) return;
          const session = this.sessions.get(joinedCode);
          session?.onRelayToRenderer?.(msg);
        });

        socket.on('close', () => {
          if (!joinedCode) return;
          const session = this.sessions.get(joinedCode);
          if (session) {
            session.senderSocket = null;
            session.onRelayToRenderer?.({ type: 'peer-left' });
          }
        });
      });

      this.wss = wss;
    });
  }

  createSession(onRelayToRenderer: (msg: SignalMessage) => void): string {
    const code = String(randomInt(100000, 999999));
    this.sessions.set(code, { code, senderSocket: null, onRelayToRenderer });
    return code;
  }

  sendToSender(code: string, msg: SignalMessage): void {
    const session = this.sessions.get(code);
    if (session?.senderSocket?.readyState === WebSocket.OPEN) {
      session.senderSocket.send(JSON.stringify(msg));
    }
  }

  closeSession(code: string): void {
    const session = this.sessions.get(code);
    session?.senderSocket?.close();
    this.sessions.delete(code);
  }

  getPort(): number {
    return this.port;
  }

  /**
   * Picks a local IPv4 address the phone can actually reach. Naively
   * taking the first non-internal IPv4 is unreliable on Windows, which
   * commonly enumerates several virtual adapters (VPN, VirtualBox, VMware,
   * Hyper-V, WSL) before the real Wi-Fi/Ethernet one - those produce a
   * technically-valid but unreachable IP. This filters out known-virtual
   * adapter names and prefers ones that look like real Wi-Fi/Ethernet.
   */
  static getLocalIp(): string | null {
    const nets = networkInterfaces();
    const virtualNamePattern = /virtualbox|vmware|hyper-v|vethernet|wsl|loopback|bluetooth|docker/i;
    const preferredNamePattern = /wi-?fi|wlan|ethernet|^en\d|^eth\d/i;

    const candidates: { name: string; address: string }[] = [];
    for (const name of Object.keys(nets)) {
      for (const net of nets[name] ?? []) {
        if (net.family === 'IPv4' && !net.internal) {
          candidates.push({ name, address: net.address });
        }
      }
    }

    const real = candidates.filter((c) => !virtualNamePattern.test(c.name));
    const preferred = real.find((c) => preferredNamePattern.test(c.name));
    if (preferred) return preferred.address;
    if (real.length > 0) return real[0].address;
    if (candidates.length > 0) return candidates[0].address;
    return null;
  }
}
