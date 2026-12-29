import { useEffect, useRef, useState } from 'react';
import { useSwitcherStore } from '../store/useSwitcherStore';
import { getLocalAudioStream, stopStream } from '../lib/localSources';
import { getNetworkStream } from '../lib/networkStreamRegistry';
import { AudioEngine } from '../lib/audioEngine';
import type { Compositor } from '../lib/compositor';

/**
 * Wires the AudioEngine into the store + compositor. Kept as a hook (rather
 * than living inside OutputPreview) since audio source switching is
 * independent of which camera is active.
 */
export function useAudioEngine(compositor: Compositor | null): AudioEngine | null {
  const [engine, setEngine] = useState<AudioEngine | null>(null);
  const ownedStreamRef = useRef<MediaStream | null>(null);

  const activeAudioSourceId = useSwitcherStore((s) => s.activeAudioSourceId);
  // Changes when a phone reconnects with a new stream under the same id.
  const activeEpoch = useSwitcherStore(
    (s) => s.audioSources.find((a) => a.id === s.activeAudioSourceId)?.epoch ?? 0,
  );
  const audioMuted = useSwitcherStore((s) => s.audioMuted);
  const setAudioLevel = useSwitcherStore((s) => s.setAudioLevel);

  // Create the engine once.
  useEffect(() => {
    const audioEngine = new AudioEngine();
    audioEngine.onLevelChange((level) => setAudioLevel(level));
    setEngine(audioEngine);
    return () => audioEngine.dispose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (engine) compositor?.setAudioTrack(engine.getOutputTrack());
  }, [engine, compositor]);

  // Swap inputs when the selected audio source changes.
  useEffect(() => {
    if (!engine) return;
    const source = useSwitcherStore
      .getState()
      .audioSources.find((s) => s.id === activeAudioSourceId);
    let cancelled = false;

    const use = (stream: MediaStream | null, owned: boolean) => {
      engine.setStream(stream);
      stopStream(ownedStreamRef.current);
      ownedStreamRef.current = owned ? stream : null;
    };

    if (!source) {
      use(null, false);
    } else if (source.kind === 'local') {
      getLocalAudioStream(source.id).then(
        (stream) => {
          if (cancelled) stopStream(stream);
          else use(stream, true);
        },
        (err) => {
          console.warn(`Could not open microphone "${source.label}":`, err);
          if (!cancelled) use(null, false);
        },
      );
    } else {
      // Phone mic stream - owned by phoneSessions, borrowed here.
      use(getNetworkStream(source.id), false);
    }

    return () => {
      cancelled = true;
    };
  }, [activeAudioSourceId, activeEpoch, engine]);

  // Keep mute state in sync.
  useEffect(() => {
    engine?.setMuted(audioMuted);
  }, [audioMuted, engine]);

  return engine;
}
