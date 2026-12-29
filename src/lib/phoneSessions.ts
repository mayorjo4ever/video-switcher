import { useSwitcherStore } from '../store/useSwitcherStore';
import {
  NetworkReceiver,
  type NetworkConnectionStatus,
  type WebRTCDiagnostics,
} from './networkReceiver';
import { registerNetworkStream, unregisterNetworkStream } from './networkStreamRegistry';

/**
 * Paired phones live here, outside any React component, so a phone keeps
 * streaming after the pairing window closes. A phone goes away only when it
 * is removed from the shelf or the person disconnects on the phone itself.
 */
const phones = new Map<string, NetworkReceiver>();
let phoneCounter = 0;

export interface PairingAttempt {
  info: Promise<{ ip: string | null; port: number; code: string }>;
  /** Call when the pairing window closes. Keeps the phone if it connected. */
  detach: () => void;
}

export function startPhonePairing(handlers: {
  onStatus: (status: NetworkConnectionStatus) => void;
  onDiagnostics: (diag: WebRTCDiagnostics) => void;
}): PairingAttempt {
  const receiver = new NetworkReceiver();
  let id: string | null = null;
  let label = '';
  let epoch = 0;
  let hasAudio = false;
  let uiStatus: ((status: NetworkConnectionStatus) => void) | null = handlers.onStatus;

  const publish = (connected: boolean) => {
    if (!id) return;
    const store = useSwitcherStore.getState();
    store.upsertSource({ id, kind: 'network', label, connected, epoch });
    if (hasAudio) {
      store.upsertAudioSource({ id, kind: 'network', label: `${label} mic`, connected, epoch });
    }
  };

  receiver.onDiagnostics(handlers.onDiagnostics);
  receiver.onStatusChange((status) => {
    uiStatus?.(status);
    if (epoch > 0 && status !== 'idle') publish(status === 'connected');
  });

  receiver.onStreamReady((stream) => {
    if (!id) return;
    if (!label) label = `Phone ${++phoneCounter}`;
    epoch++;
    hasAudio = stream.getAudioTracks().length > 0;
    phones.set(id, receiver);
    registerNetworkStream(id, stream);
    publish(true);

    // First connection: if nothing is on air yet, put the phone on air so
    // the person sees it working without another click.
    if (epoch === 1) {
      const store = useSwitcherStore.getState();
      if (!store.activeSourceId) store.setActiveSource(id);
      if (!store.activeAudioSourceId && hasAudio) store.setActiveAudioSource(id);
    }
  });

  receiver.onPhoneLeft(() => {
    if (id) removePhone(id);
  });

  const info = receiver.startPairing().then((session) => {
    id = `phone-${session.code}`;
    return session;
  });

  return {
    info,
    detach: () => {
      uiStatus = null;
      receiver.onDiagnostics(null);
      if (!receiver.hasConnected) receiver.stop();
    },
  };
}

export function removePhone(id: string): void {
  phones.get(id)?.stop();
  phones.delete(id);
  unregisterNetworkStream(id);
  const store = useSwitcherStore.getState();
  store.removeSource(id);
  store.removeAudioSource(id);
}
