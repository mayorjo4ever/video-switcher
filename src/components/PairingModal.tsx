import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { NetworkConnectionStatus, WebRTCDiagnostics } from '../lib/networkReceiver';
import { startPhonePairing } from '../lib/phoneSessions';

interface PairingModalProps {
  onClose: () => void;
}

const STATUS_LABEL: Record<NetworkConnectionStatus, string> = {
  idle: 'Idle',
  'waiting-for-phone': 'Waiting for phone to scan…',
  negotiating: 'Connecting…',
  connected: 'Connected. You can close this window.',
  reconnecting: 'Connection dropped, waiting for the phone…',
  error: 'Connection error',
};

export function PairingModal({ onClose }: PairingModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<NetworkConnectionStatus>('idle');
  const [diag, setDiag] = useState<WebRTCDiagnostics | null>(null);
  const [sessionInfo, setSessionInfo] = useState<{ ip: string | null; port: number; code: string } | null>(
    null,
  );
  const [startError, setStartError] = useState<string | null>(null);

  useEffect(() => {
    let closed = false;
    const attempt = startPhonePairing({ onStatus: setStatus, onDiagnostics: setDiag });

    attempt.info
      .then(async (session) => {
        const dataUrl = await QRCode.toDataURL(JSON.stringify(session), { margin: 1, width: 260 });
        if (closed) return;
        setSessionInfo(session);
        setQrDataUrl(dataUrl);
      })
      .catch((err) => {
        if (!closed) setStartError(err instanceof Error ? err.message : String(err));
      });

    // Closing this window only cancels a pairing that never connected; a
    // connected phone keeps streaming.
    return () => {
      closed = true;
      attempt.detach();
    };
  }, []);

  return (
    <div className="pairing-modal__backdrop" onClick={onClose}>
      <div className="pairing-modal" onClick={(e) => e.stopPropagation()}>
        <div className="pairing-modal__header">
          <h2>Add Phone as Source</h2>
          <button className="pairing-modal__close" onClick={onClose}>
            ×
          </button>
        </div>

        <p className="pairing-modal__hint">
          Open the companion app on your phone and scan this code to stream its camera here.
        </p>

        <div className="pairing-modal__qr">
          {qrDataUrl ? (
            <img src={qrDataUrl} alt="Pairing QR code" width={220} height={220} />
          ) : (
            <div className="pairing-modal__qr-loading">Generating code…</div>
          )}
        </div>

        <div className="pairing-modal__status">
          <span
            className={`pairing-modal__dot${status === 'connected' ? ' pairing-modal__dot--live' : ''}`}
          />
          {STATUS_LABEL[status]}
        </div>

        {sessionInfo && (
          <p className="pairing-modal__debug">
            {sessionInfo.ip ?? 'No IP detected'}:{sessionInfo.port} · code {sessionInfo.code}
          </p>
        )}

        {startError && <p className="pairing-modal__error">Could not start pairing: {startError}</p>}

        {sessionInfo && !sessionInfo.ip && (
          <p className="pairing-modal__error">
            Could not detect a local network IP address on this PC - the phone won't be able to
            reach it. Make sure this PC is connected to Wi-Fi or Ethernet (not just a VPN-only
            connection), then close and reopen this dialog.
          </p>
        )}

        {diag && status !== 'connected' && (
          <div className="pairing-modal__diag">
            <div>ICE: {diag.iceConnectionState} · gathering: {diag.iceGatheringState}</div>
            <div>signaling: {diag.signalingState}</div>
            <div>
              candidates local {diag.localCandidateCount} / remote {diag.remoteCandidateCount}
            </div>
            {diag.lastError && <div className="pairing-modal__error">{diag.lastError}</div>}
          </div>
        )}

        {status === 'connected' && (
          <button className="pairing-modal__done" onClick={onClose}>
            Done
          </button>
        )}
      </div>
    </div>
  );
}
