import type { PairingBridge, RecordingBridge, LivestreamBridge, LibraryBridge, WindowCaptureBridge } from './preload';

declare global {
  interface Window {
    pairing: PairingBridge;
    recording: RecordingBridge;
    livestream: LivestreamBridge;
    library: LibraryBridge;
    windowCapture: WindowCaptureBridge;
  }
}

export {};
