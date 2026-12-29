import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { networkInterfaces } from 'node:os';
import { randomInt } from 'node:crypto';
import { exec } from 'node:child_process';
import { platform } from 'node:os';
import type { SignalMessage } from '../lib/signalTypes';

export type { SignalMessage };

interface PairingSession {
  code: string;
  senderSocket: WebSocket | null;
  onRelayToRenderer: ((msg: SignalMessage) => void) | null;
}

export class SignalingServer {
  private static instance: SignalingServer | null = null;
  private httpServer: ReturnType<typeof createServer> | null = null;
  private wss: WebSocketServer | null = null;
  private sessions = new Map<string, PairingSession>();
  private port = 8080;

  private constructor() {}

  public static getInstance(): SignalingServer {
    if (!SignalingServer.instance) {
      SignalingServer.instance = new SignalingServer();
    }
    return SignalingServer.instance;
  }

  private async ensureWindowsFirewallRule(port: number): Promise<void> {
    if (platform() !== 'win32') return;

    const ruleName = `ElectronSwitcher_Signaling_${port}`;
    const psCommand = `
      if (-not (Get-NetFirewallRule -DisplayName "${ruleName}" -ErrorAction SilentlyContinue)) {
        New-NetFirewallRule -DisplayName "${ruleName}" -Direction Inbound -Action Allow -Protocol TCP -LocalPort ${port} -Profile Any
      }
    `;

    return new Promise((resolve) => {
      exec(`powershell -Command "${psCommand}"`, (error) => {
        if (error) {
          console.warn(`[Firewall Check] ⚠️ Rule creation skipped or requires Admin:`, error.message);
        } else {
          console.log(`[Firewall Check] ✅ Rule verified for port ${port}`);
        }
        resolve();
      });
    });
  }

  private startPromise: Promise<number> | null = null;

  async start(preferredPort: number = 8080, maxAttempts = 10): Promise<number> {
    if (this.httpServer && this.httpServer.listening) {
      console.log(`[SignalingServer] 🔄 Server already active on ws://0.0.0.0:${this.port}`);
      return this.port;
    }

    // If a start() is already in flight (e.g. two pairing:start IPC calls
    // racing before either has finished binding), share that same attempt
    // instead of each independently creating and binding their own
    // httpServer - previously that could leave two live servers on two
    // different ports with only one of them reachable from the QR code.
    if (this.startPromise) {
      return this.startPromise;
    }

    this.startPromise = this.doStart(preferredPort, maxAttempts).finally(() => {
      this.startPromise = null;
    });

    return this.startPromise;
  }

  private async doStart(preferredPort: number, maxAttempts: number): Promise<number> {
    await this.ensureWindowsFirewallRule(preferredPort);

    const boundPort = await this.tryListen(preferredPort, maxAttempts);

    // If we ended up on a fallback port (not the original preferred one),
    // make sure Windows Firewall allows that specific port too - the rule
    // above only covers preferredPort.
    if (boundPort !== preferredPort) {
      await this.ensureWindowsFirewallRule(boundPort);
    }

    return boundPort;
  }

  /**
   * Attempts to bind preferredPort; on EADDRINUSE, retries on the next
   * port up rather than failing outright - previously this always
   * rejected on any port conflict (the "is it already listening" check in
   * the error handler was dead code, since listen() hadn't succeeded yet
   * at the point the error fires), which broke pairing entirely on any
   * machine where 8080 - a very commonly-used dev port - was already
   * taken by something else.
   */
  private tryListen(port: number, attemptsLeft: number): Promise<number> {
    return new Promise((resolve, reject) => {
      const httpServer = createServer((req: IncomingMessage, res: ServerResponse) => {
        const clientIp = req.socket.remoteAddress || 'Unknown IP';
        console.log(`[SignalingServer] 🌐 HTTP Health Check ping from Phone Browser (${clientIp})`);

        res.writeHead(200, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' });
        res.end('Signaling Server active and reachable!');
      });

      const wss = new WebSocketServer({ server: httpServer });

      const onError = (err: any) => {
        httpServer.removeListener('error', onError);

        if (err.code === 'EADDRINUSE') {
          console.warn(`[SignalingServer] ⚠️ Port ${port} is already in use.`);
          if (attemptsLeft <= 1) {
            reject(new Error(`No available port found for signaling server (tried up to ${port})`));
            return;
          }
          this.tryListen(port + 1, attemptsLeft - 1).then(resolve, reject);
          return;
        }

        console.error(`[SignalingServer] ❌ Server Startup Error:`, err);
        reject(err);
      };

      httpServer.on('error', onError);

      wss.on('connection', (socket: WebSocket, req: IncomingMessage) => {
        const clientIp = req.socket.remoteAddress || 'Unknown IP';
        console.log(`[SignalingServer] 📥 Connection attempt from Phone IP: ${clientIp}`);

        let joinedCode: string | null = null;

        socket.on('message', (raw) => {
          let msg: SignalMessage;
          try {
            msg = JSON.parse(raw.toString());
          } catch {
            console.error(`[SignalingServer] ❌ Invalid JSON received from ${clientIp}`);
            return;
          }

          console.log(`[SignalingServer] 💬 Message [${msg.type}] received from ${clientIp}`);

          if (msg.type === 'join') {
            const session = this.sessions.get(msg.code ?? '');
            if (!session) {
              console.warn(`[SignalingServer] ❌ Rejecting Phone: Pairing code "${msg.code}" is invalid or expired.`);
              socket.send(JSON.stringify({ type: 'error', message: 'Unknown or expired pairing code' }));
              socket.close();
              return;
            }

            joinedCode = msg.code ?? null;
            session.senderSocket = socket;

            console.log(`[SignalingServer] ✅ Phone Paired Successfully to Session: ${msg.code}`);
            session.onRelayToRenderer?.({ type: 'joined' });
            socket.send(JSON.stringify({ type: 'joined' }));
            return;
          }

          if (!joinedCode) return;
          const session = this.sessions.get(joinedCode);
          session?.onRelayToRenderer?.(msg);
        });

        socket.on('error', (err) => {
          console.error(`[SignalingServer] ❌ Socket error (${clientIp}):`, err.message);
        });

        socket.on('close', () => {
          console.log(`[SignalingServer] 🔌 Client ${clientIp} disconnected`);
          if (!joinedCode) return;

          const session = this.sessions.get(joinedCode);
          // Skip if the phone already reconnected on a newer socket.
          if (session && session.senderSocket === socket) {
            session.senderSocket = null;
            session.onRelayToRenderer?.({ type: 'peer-left' });
          }
        });
      });

      httpServer.listen(port, '0.0.0.0', () => {
        httpServer.removeListener('error', onError);
        this.httpServer = httpServer;
        this.wss = wss;
        this.port = port;
        console.log(`[SignalingServer] 🚀 Server running on http://0.0.0.0:${this.port} & ws://0.0.0.0:${this.port}`);
        console.log(`[SignalingServer] 📡 Reachable local IP: ${SignalingServer.getLocalIp()}`);
        console.log(`[SignalingServer] 🔍 Waiting for mobile phone connection...`);
        resolve(this.port);
      });
    });
  }

  createSession(onRelayToRenderer: (msg: SignalMessage) => void): string {
    const code = String(randomInt(100000, 999999));
    this.sessions.set(code, { code, senderSocket: null, onRelayToRenderer });
    console.log(`[SignalingServer] 🔑 New Session Created. Pairing Code: ${code}`);
    return code;
  }

  sendToSender(code: string, msg: SignalMessage): void {
    const session = this.sessions.get(code);
    if (session?.senderSocket?.readyState === WebSocket.OPEN) {
      console.log(`[SignalingServer] 📤 Relaying message [${msg.type}] to Phone`);
      session.senderSocket.send(JSON.stringify(msg));
    }
  }

  closeSession(code: string): void {
    const session = this.sessions.get(code);
    this.sendToSender(code, { type: 'peer-left' });
    session?.senderSocket?.close();
    this.sessions.delete(code);
    console.log(`[SignalingServer] 🗑️ Session Closed: ${code}`);
  }

  getPort(): number {
    return this.port;
  }

  async stop(): Promise<void> {
    if (this.httpServer) {
      return new Promise((resolve) => {
        this.httpServer?.close(() => {
          console.log('[SignalingServer] 🛑 Server closed successfully.');
          this.httpServer = null;
          this.wss = null;
          resolve();
        });
      });
    }
  }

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