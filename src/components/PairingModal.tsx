import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { useSwitcherStore } from '../store/useSwitcherStore';
import {
  NetworkReceiver,
  type NetworkConnectionStatus,
  type WebRTCDiagnostics,
} from '../lib/networkReceiver';
import { registerNetworkStream, unregisterNetworkStream } from '../lib/networkStreamRegistry';

interface PairingModalProps {
  onClose: () => void;
}

const STATUS_LABEL: Record<NetworkConnectionStatus, string> = {
  idle: 'Idle',
  'waiting-for-phone': 'Waiting for phone to scan…',
  negotiating: 'Connecting…',
  connected: 'Connected',
  disconnected: 'Disconnected',
  error: 'Connection error',
};

export function PairingModal({ onClose }: PairingModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<NetworkConnectionStatus>('idle');
  const [diag, setDiag] = useState<WebRTCDiagnostics | null>(null);
  const [sessionInfo, setSessionInfo] = useState<{ ip: string | null; port: number; code: string } | null>(
    null,
  );
  const receiverRef = useRef<NetworkReceiver | null>(null);
  const sourceIdRef = useRef<string | null>(null);

  const upsertSource = useSwitcherStore((s) => s.upsertSource);
  const upsertAudioSource = useSwitcherStore((s) => s.upsertAudioSource);
  const removeSource = useSwitcherStore((s) => s.removeSource);
  const removeAudioSource = useSwitcherStore((s) => s.removeAudioSource);

  useEffect(() => {
    const receiver = new NetworkReceiver();
    receiverRef.current = receiver;
    receiver.onStatusChange(setStatus);
    receiver.onDiagnostics(setDiag);

    receiver.onStreamReady((stream) => {
      const id = sourceIdRef.current;
      if (!id) return;
      registerNetworkStream(id, stream);
      upsertSource({ id, kind: 'network', label: 'Phone (Wi-Fi)', connected: true });
      if (stream.getAudioTracks().length > 0) {
        upsertAudioSource({ id, kind: 'network', label: 'Phone Mic (Wi-Fi)', connected: true });
      }
    });

    receiver.onSessionEnded(() => {
      const id = sourceIdRef.current;
      if (!id) return;
      unregisterNetworkStream(id);
      removeSource(id);
      removeAudioSource(id);
    });

    (async () => {
      const session = await receiver.startPairing();
      sourceIdRef.current = `phone-${session.code}`;
      setSessionInfo(session);
      const payload = JSON.stringify(session);
      const dataUrl = await QRCode.toDataURL(payload, { margin: 1, width: 260 });
      setQrDataUrl(dataUrl);
    })();

    return () => {
      receiver.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
