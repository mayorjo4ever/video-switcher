import { useEffect, useState } from 'react';
import type { WindowCaptureSource } from '../preload';
import { useSwitcherStore } from '../store/useSwitcherStore';

interface WindowPickerModalProps {
  onClose: () => void;
}

export function WindowPickerModal({ onClose }: WindowPickerModalProps) {
  const [windows, setWindows] = useState<WindowCaptureSource[]>([]);
  const [loading, setLoading] = useState(true);
  const upsertSource = useSwitcherStore((s) => s.upsertSource);

  // Keep the list fresh, so a window opened after this one still shows up.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let closed = false;
    const load = async () => {
      try {
        const found = await window.windowCapture.listAll();
        if (!closed) setWindows(found);
      } catch {
        // Keep the last list and try again.
      }
      if (closed) return;
      setLoading(false);
      timer = setTimeout(load, 3000);
    };
    // Show the open ones at once; the full list takes a moment longer.
    window.windowCapture
      .listSources()
      .then((open) => {
        if (!closed && open.length > 0) {
          setWindows((all) => (all.length > 0 ? all : open));
          setLoading(false);
        }
      })
      .catch(() => {})
      .finally(load);
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, []);

  const pick = async (win: WindowCaptureSource) => {
    if (win.minimised) await window.windowCapture.restore(win.id).catch(() => {});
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
          Pick any open window to capture as a video source - useful for OBH Presenter or any other app. Keep the window open:
          you can put other windows in front of it, but a minimised window has no picture.
        </p>

        {loading && <p className="library-modal__empty-note">Loading windows…</p>}
        {!loading && windows.length === 0 && (
          <p className="library-modal__empty-note">No other windows are open. Open the app you want to show, and it will appear here.</p>
        )}

        <ul className="library-modal__results" style={{ width: '100%', maxHeight: 280 }}>
          {windows.map((win) => (
            <li key={win.id}>
              <button className="library-modal__result" onClick={() => pick(win)}>
                {win.name}
                {win.minimised && ' (minimised, opens when you pick it)'}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
