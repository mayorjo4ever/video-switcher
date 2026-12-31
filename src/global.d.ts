import type { PairingBridge, RecordingBridge, LivestreamBridge, LibraryBridge, WindowCaptureBridge, AppearanceBridge, EditorBridge } from './preload';

declare global {
  interface Window {
    pairing: PairingBridge;
    recording: RecordingBridge;
    livestream: LivestreamBridge;
    library: LibraryBridge;
    windowCapture: WindowCaptureBridge;
    appearance: AppearanceBridge;
    editor: EditorBridge;
  }
}

export {};
