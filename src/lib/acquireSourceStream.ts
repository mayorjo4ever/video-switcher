import type { VideoSource } from '../store/useSwitcherStore';
import { getLocalVideoStream } from './localSources';
import { getNetworkStream } from './networkStreamRegistry';
import { getWindowCaptureStream } from './windowCaptureSource';
import { getWindowRawId } from './windowSourceRegistry';

/** Video sources for captured windows are stored with an id prefix
 * ("window-auto-" / "window-manual-") to keep them distinct in the store;
 * strip it to recover the raw desktopCapturer source id getUserMedia needs.
 * Auto-detected windows are looked up in the registry instead, since their
 * raw id can change between polls while the store id stays stable. */
export function toRawWindowSourceId(sourceId: string): string {
  return sourceId.replace(/^window-(auto|manual)-/, '');
}

export interface AcquiredStream {
  stream: MediaStream | null;
  /** Whether this component is responsible for stopping the stream's
   * tracks when done with it - false for network streams, which are owned
   * by NetworkReceiver's own lifecycle instead. */
  ownedByUs: boolean;
}

export async function acquireSourceStream(source: VideoSource): Promise<AcquiredStream> {
  if (source.kind === 'local') {
    return { stream: await getLocalVideoStream(source.id), ownedByUs: true };
  }
  if (source.kind === 'window') {
    const rawId = source.id.startsWith('window-auto-')
      ? getWindowRawId(source.id)
      : toRawWindowSourceId(source.id);
    if (!rawId) return { stream: null, ownedByUs: false };
    return { stream: await getWindowCaptureStream(rawId), ownedByUs: true };
  }
  // Network (phone) streams are owned by NetworkReceiver's own lifecycle.
  return { stream: getNetworkStream(source.id), ownedByUs: false };
}
