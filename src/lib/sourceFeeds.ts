import { useSwitcherStore, type VideoSource } from '../store/useSwitcherStore';
import { acquireSourceStream } from './acquireSourceStream';
import { stopStream } from './localSources';

const RETRY_MS = 3000;

type FeedListener = (stream: MediaStream | null) => void;

/**
 * One open camera, window or phone, shared by everything that shows it. The
 * live picture and the grid use the same stream, so a source is opened once
 * and the two can't disagree about whether it has a signal.
 *
 * A source that can't be opened, or stops, is tried again until it is back.
 */
class Feed {
  /** undefined while the first attempt is still running. */
  private stream: MediaStream | null | undefined;
  private ownedByUs = false;
  private closed = false;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private listeners = new Set<FeedListener>();

  constructor(private source: VideoSource) {
    this.open();
  }

  add(listener: FeedListener): void {
    this.listeners.add(listener);
    const { stream } = this;
    if (stream === undefined) return;
    // Later, so the caller has its unsubscribe function by then.
    queueMicrotask(() => {
      if (this.stream === stream && this.listeners.has(listener)) listener(stream);
    });
  }

  /** Returns whether anyone is still using the feed. */
  remove(listener: FeedListener): boolean {
    this.listeners.delete(listener);
    return this.listeners.size > 0;
  }

  close(): void {
    this.closed = true;
    clearTimeout(this.retryTimer);
    if (this.ownedByUs) stopStream(this.stream);
  }

  private async open(): Promise<void> {
    const current = useSwitcherStore.getState().sources.find((s) => s.id === this.source.id);
    if (current?.connected === false && current.kind === 'window') {
      this.fail();
      return;
    }
    try {
      const { stream, ownedByUs } = await acquireSourceStream(this.source);
      if (this.closed) {
        if (ownedByUs) stopStream(stream);
        return;
      }
      if (!stream) {
        this.fail();
        return;
      }
      this.ownedByUs = ownedByUs;
      // Fires when the camera or window goes away, not when we stop it.
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (!this.closed && this.stream === stream) this.fail();
      });
      this.publish(stream);
    } catch (err) {
      if (this.closed) return;
      if (this.stream === undefined) {
        console.warn(`Could not open video source "${this.source.label}":`, err);
      }
      this.fail();
    }
  }

  private fail(): void {
    if (this.stream !== null) this.publish(null);
    this.retryTimer = setTimeout(() => this.open(), RETRY_MS);
  }

  private publish(stream: MediaStream | null): void {
    this.stream = stream;
    [...this.listeners].forEach((listener) => listener(stream));
  }
}

const feeds = new Map<string, Feed>();

/**
 * Calls `listener` with the source's stream, or null while it has none, now
 * and each time that changes. The source is closed once nobody listens.
 */
export function subscribeToFeed(source: VideoSource, listener: FeedListener): () => void {
  // A phone that reconnects has a new stream under the same id.
  const key = `${source.id}#${source.epoch ?? 0}`;
  let feed = feeds.get(key);
  if (!feed) {
    feed = new Feed(source);
    feeds.set(key, feed);
  }
  const shared = feed;
  shared.add(listener);

  let subscribed = true;
  return () => {
    if (!subscribed) return;
    subscribed = false;
    if (shared.remove(listener)) return;
    shared.close();
    feeds.delete(key);
  };
}
