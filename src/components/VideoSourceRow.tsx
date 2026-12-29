import { useEffect, useState } from 'react';
import { useSwitcherStore } from '../store/useSwitcherStore';
import {
  listLocalVideoSources,
  primeDevicePermissions,
  watchDeviceChanges,
} from '../lib/localSources';
import { removePhone } from '../lib/phoneSessions';
import { ShelfRow } from './ShelfRow';
import { PairingModal } from './PairingModal';
import { WindowPickerModal } from './WindowPickerModal';
import { PipControls } from './PipControls';
import { LayerControls } from './LayerControls';

export function VideoSourceRow() {
  const sources = useSwitcherStore((s) => s.sources);
  const setSources = useSwitcherStore((s) => s.setSources);
  const activeSourceId = useSwitcherStore((s) => s.activeSourceId);
  const setActiveSource = useSwitcherStore((s) => s.setActiveSource);
  const pip = useSwitcherStore((s) => s.pip);
  const togglePipSource = useSwitcherStore((s) => s.togglePipSource);
  const layer = useSwitcherStore((s) => s.layer);
  const toggleLayerSource = useSwitcherStore((s) => s.toggleLayerSource);
  const [permissionNeeded, setPermissionNeeded] = useState(true);
  const [pairingOpen, setPairingOpen] = useState(false);
  const [windowPickerOpen, setWindowPickerOpen] = useState(false);

  const refreshSources = async () => {
    const local = await listLocalVideoSources();
    // Devicechange events only concern local USB/webcam devices - the
    // paired phone source and captured app windows are managed separately
    // (PairingModal / useAppWindowSources), so keep them.
    const preserved = useSwitcherStore
      .getState()
      .sources.filter((s) => s.kind === 'network' || s.kind === 'window');
    setSources([...local, ...preserved]);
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

  const iconFor = (kind: string) => {
    if (kind === 'network') return '📱';
    if (kind === 'window') return '🪟';
    return '🎥';
  };

  return (
    <>
      <ShelfRow
        title="Video Sources"
        actions={
          <>
            <LayerControls />
            <PipControls />
            {permissionNeeded && (
              <button className="shelf-row__action" onClick={requestAccess}>
                Enable camera access
              </button>
            )}
          </>
        }
      >
        {sources.length === 0 && <div className="shelf-tile shelf-tile--empty">No cameras detected</div>}
        {sources.map((source) => {
          const isActive = source.id === activeSourceId;
          const isPip = pip.enabled && pip.sourceId === source.id;
          const isLayer = layer.enabled && layer.sourceId === source.id;
          return (
            <div
              key={source.id}
              role="button"
              tabIndex={0}
              className={`shelf-tile shelf-tile--video${isActive ? ' shelf-tile--active' : ''}`}
              onClick={() => setActiveSource(source.id)}
              onKeyDown={(e) =>
                e.key === 'Enter' && e.target === e.currentTarget && setActiveSource(source.id)
              }
            >
              {isActive && <span className="shelf-tile__badge">LIVE</span>}
              <button
                className={`shelf-tile__pip-toggle${isPip ? ' shelf-tile__pip-toggle--active' : ''}`}
                title={isPip ? 'Remove from Picture-in-Picture' : 'Show as Picture-in-Picture'}
                onClick={(e) => {
                  e.stopPropagation();
                  togglePipSource(source.id);
                }}
              >
                PiP
              </button>
              <button
                className={`shelf-tile__pip-toggle shelf-tile__layer-toggle${isLayer ? ' shelf-tile__pip-toggle--active' : ''}`}
                title={isLayer ? 'Take off the live video' : 'Show over the live video'}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleLayerSource(source.id);
                }}
              >
                Over
              </button>
              <span className="shelf-tile__icon" aria-hidden>
                {iconFor(source.kind)}
              </span>
              <span className="shelf-tile__label">{source.label}</span>
              {source.kind === 'network' && (
                <>
                  {!source.connected && <span className="shelf-tile__warning">Reconnecting…</span>}
                  <button
                    className="shelf-tile__disconnect"
                    title="Disconnect this phone"
                    onClick={(e) => {
                      e.stopPropagation();
                      removePhone(source.id);
                    }}
                  >
                    Disconnect
                  </button>
                </>
              )}
            </div>
          );
        })}
        <button className="shelf-tile shelf-tile--add" onClick={() => setPairingOpen(true)}>
          <span className="shelf-tile__icon" aria-hidden>
            +
          </span>
          <span className="shelf-tile__label">Add Phone</span>
        </button>
        <button className="shelf-tile shelf-tile--add" onClick={() => setWindowPickerOpen(true)}>
          <span className="shelf-tile__icon" aria-hidden>
            🪟
          </span>
          <span className="shelf-tile__label">Add Window</span>
        </button>
      </ShelfRow>

      {pairingOpen && <PairingModal onClose={() => setPairingOpen(false)} />}
      {windowPickerOpen && <WindowPickerModal onClose={() => setWindowPickerOpen(false)} />}
    </>
  );
}
