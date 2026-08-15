const streams = new Map<string, MediaStream>();

export function registerNetworkStream(id: string, stream: MediaStream): void {
  streams.set(id, stream);
}

export function getNetworkStream(id: string): MediaStream | null {
  return streams.get(id) ?? null;
}

export function unregisterNetworkStream(id: string): void {
  streams.delete(id);
}
