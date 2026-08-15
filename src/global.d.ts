import type { PairingBridge, LivestreamBridge, LibraryBridge, WindowCaptureBridge } from './preload';

declare global {
  interface Window {
    pairing: PairingBridge;
    livestream: LivestreamBridge;
    library: LibraryBridge;
    windowCapture: WindowCaptureBridge;
  }
}

export {};
