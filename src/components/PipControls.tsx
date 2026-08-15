import { useState } from 'react';
import { useSwitcherStore } from '../store/useSwitcherStore';
import type { PipPosition } from '../store/useSwitcherStore';

const POSITIONS: { value: PipPosition; label: string }[] = [
  { value: 'top-left', label: 'Top Left' },
  { value: 'top-right', label: 'Top Right' },
  { value: 'bottom-left', label: 'Bottom Left' },
  { value: 'bottom-right', label: 'Bottom Right' },
];

export function PipControls() {
  const pip = useSwitcherStore((s) => s.pip);
  const setPipEnabled = useSwitcherStore((s) => s.setPipEnabled);
  const setPipOpacity = useSwitcherStore((s) => s.setPipOpacity);
  const setPipSizeRatio = useSwitcherStore((s) => s.setPipSizeRatio);
  const setPipPosition = useSwitcherStore((s) => s.setPipPosition);
  const [open, setOpen] = useState(false);

  return (
    <div className="livestream-controls">
      <button
        className={`livestream-controls__toggle${pip.enabled ? ' livestream-controls__toggle--live' : ''}`}
        onClick={() => setOpen((v) => !v)}
      >
        <span className={`livestream-controls__dot${pip.enabled ? ' livestream-controls__dot--live' : ''}`} />
        Picture-in-Picture
      </button>

      {open && (
        <div className="livestream-controls__panel">
          <label>
            <input
              type="checkbox"
              checked={pip.enabled}
              onChange={(e) => setPipEnabled(e.target.checked)}
              style={{ marginRight: 6 }}
            />
            Enabled {pip.sourceId ? '' : '(pick a source with the PiP button on a tile)'}
          </label>

          <label>
            Opacity ({Math.round(pip.opacity * 100)}%)
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.05}
              value={pip.opacity}
              onChange={(e) => setPipOpacity(Number(e.target.value))}
            />
          </label>

          <label>
            Size ({Math.round(pip.sizeRatio * 100)}% of width)
            <input
              type="range"
              min={0.12}
              max={0.5}
              step={0.02}
              value={pip.sizeRatio}
              onChange={(e) => setPipSizeRatio(Number(e.target.value))}
            />
          </label>

          <label>
            Position
            <select value={pip.position} onChange={(e) => setPipPosition(e.target.value as PipPosition)}>
              {POSITIONS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </div>
  );
}
