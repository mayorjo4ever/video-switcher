import { useEffect, useState } from 'react';
import { useSwitcherStore } from '../store/useSwitcherStore';

interface WindowPickerModalProps {
  onClose: () => void;
}

export function WindowPickerModal({ onClose }: WindowPickerModalProps) {
  const [windows, setWindows] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const upsertSource = useSwitcherStore((s) => s.upsertSource);

  useEffect(() => {
    window.windowCapture
      .listSources()
      .then(setWindows)
      .finally(() => setLoading(false));
  }, []);

  const pick = (win: { id: string; name: string }) => {
    upsertSource({
      id: `window-manual-${win.id}`,
      kind: 'window',
      label: win.name,
      connected: true,
    });
    onClose();
  };

  return (
    <div className="pairing-modal__backdrop" onClick={onClose}>
      <div className="pairing-modal" onClick={(e) => e.stopPropagation()}>
        <div className="pairing-modal__header">
          <h2>Add App Window as Source</h2>
          <button className="pairing-modal__close" onClick={onClose}>
            ×
          </button>
        </div>

        <p className="pairing-modal__hint">
          Pick any open window to capture as a video source - useful for OBH Presenter or any other app.
        </p>

        {loading && <p className="library-modal__empty-note">Loading windows…</p>}
        {!loading && windows.length === 0 && (
          <p className="library-modal__empty-note">No windows found.</p>
        )}

        <ul className="library-modal__results" style={{ width: '100%', maxHeight: 280 }}>
          {windows.map((win) => (
            <li key={win.id}>
              <button className="library-modal__result" onClick={() => pick(win)}>
                {win.name}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
