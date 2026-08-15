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
  const engineRef = useRef<AudioEngine | null>(null);
  const [engine, setEngine] = useState<AudioEngine | null>(null);
  const currentStreamRef = useRef<MediaStream | null>(null);
  const currentStreamOwnedRef = useRef(false);

  const activeAudioSourceId = useSwitcherStore((s) => s.activeAudioSourceId);
  const audioSources = useSwitcherStore((s) => s.audioSources);
  const audioMuted = useSwitcherStore((s) => s.audioMuted);
  const setAudioLevel = useSwitcherStore((s) => s.setAudioLevel);

  // Create the engine once.
  useEffect(() => {
    const audioEngine = new AudioEngine();
    audioEngine.onLevelChange((level) => setAudioLevel(level));
    engineRef.current = audioEngine;
    setEngine(audioEngine);
    return () => audioEngine.dispose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap streams when the selected audio source changes.
  useEffect(() => {
    const source = audioSources.find((s) => s.id === activeAudioSourceId);
    const engine = engineRef.current;
    if (!engine) return;

    if (!source) {
      if (currentStreamOwnedRef.current) stopStream(currentStreamRef.current);
      currentStreamRef.current = null;
      engine.setStream(null);
      compositor?.setActiveAudioTrack(null);
      return;
    }

    let cancelled = false;

    (async () => {
      let newStream: MediaStream | null = null;
      let ownedByUs = false;

      if (source.kind === 'local') {
        newStream = await getLocalAudioStream(source.id);
        ownedByUs = true;
      } else {
        // Phone mic stream - owned by NetworkReceiver's lifecycle, borrowed here.
        newStream = getNetworkStream(source.id);
      }

      if (!newStream) return;

      if (cancelled) {
        if (ownedByUs) stopStream(newStream);
        return;
      }

      if (currentStreamOwnedRef.current) stopStream(currentStreamRef.current);
      currentStreamRef.current = newStream;
      currentStreamOwnedRef.current = ownedByUs;
      engine.setStream(newStream);
      compositor?.setActiveAudioTrack(engine.getOutputTrack());
    })();

    return () => {
      cancelled = true;
    };
  }, [activeAudioSourceId, audioSources, compositor]);

  // Keep mute state in sync.
  useEffect(() => {
    engineRef.current?.setMuted(audioMuted);
  }, [audioMuted]);

  return engine;
}
