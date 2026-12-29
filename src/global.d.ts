import type { PairingBridge, RecordingBridge, LivestreamBridge, LibraryBridge, WindowCaptureBridge, AppearanceBridge } from './preload';

declare global {
  interface Window {
    pairing: PairingBridge;
    recording: RecordingBridge;
    livestream: LivestreamBridge;
    library: LibraryBridge;
    windowCapture: WindowCaptureBridge;
    appearance: AppearanceBridge;
  }
}

export {};
