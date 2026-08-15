import { useEffect, useState } from 'react';
import { useSwitcherStore } from '../store/useSwitcherStore';
import {
  listLocalAudioSources,
  primeDevicePermissions,
  watchDeviceChanges,
} from '../lib/localSources';
import { ShelfRow } from './ShelfRow';
import { WaveformMeter } from './WaveformMeter';
import type { AudioEngine } from '../lib/audioEngine';

interface AudioSourceRowProps {
  engine: AudioEngine | null;
}

export function AudioSourceRow({ engine }: AudioSourceRowProps) {
  const audioSources = useSwitcherStore((s) => s.audioSources);
  const setAudioSources = useSwitcherStore((s) => s.setAudioSources);
  const activeAudioSourceId = useSwitcherStore((s) => s.activeAudioSourceId);
  const setActiveAudioSource = useSwitcherStore((s) => s.setActiveAudioSource);
  const audioMuted = useSwitcherStore((s) => s.audioMuted);
  const setAudioMuted = useSwitcherStore((s) => s.setAudioMuted);
  const [permissionNeeded, setPermissionNeeded] = useState(true);

  const refreshSources = async () => {
    const local = await listLocalAudioSources();
    // Devicechange events only concern local mic/interface devices - a
    // paired phone's mic is managed separately by PairingModal, keep it.
    const network = useSwitcherStore.getState().audioSources.filter((s) => s.kind === 'network');
    setAudioSources([...local, ...network]);
  };

  const requestAccess = async () => {
    await primeDevicePermissions();
    setPermissionNeeded(false);
    await refreshSources();
  };

  useEffect(() => {
    refreshSources();
    const unwatch = watchDeviceChanges(refreshSources);
    return unwatch;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <ShelfRow
      title="Audio Sources"
      actions={
        permissionNeeded ? (
          <button className="shelf-row__action" onClick={requestAccess}>
            Enable mic access
          </button>
        ) : (
          <button
            className={`shelf-row__action${audioMuted ? ' shelf-row__action--warn' : ''}`}
            onClick={() => setAudioMuted(!audioMuted)}
          >
            {audioMuted ? 'Unmute' : 'Mute'}
          </button>
        )
      }
    >
      {audioSources.length === 0 && (
        <div className="shelf-tile shelf-tile--empty">No microphones detected</div>
      )}
      {audioSources.map((source) => {
        const isActive = source.id === activeAudioSourceId;
        return (
          <button
            key={source.id}
            className={`shelf-tile shelf-tile--audio${isActive ? ' shelf-tile--active' : ''}`}
            onClick={() => setActiveAudioSource(source.id)}
          >
            {isActive && (
              <span className={`shelf-tile__badge${audioMuted ? ' shelf-tile__badge--muted' : ''}`}>
                {audioMuted ? 'MUTED' : 'LIVE'}
              </span>
            )}
            <span className="shelf-tile__icon" aria-hidden>
              {source.kind === 'network' ? '📱' : '🎙️'}
            </span>
            <span className="shelf-tile__label">{source.label}</span>
            {isActive && <WaveformMeter engine={engine} width={100} height={28} />}
          </button>
        );
      })}
    </ShelfRow>
  );
}
