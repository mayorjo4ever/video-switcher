import { useState } from 'react';
import { useSwitcherStore } from '../store/useSwitcherStore';
import type { LayerPosition, LayerStyle } from '../store/useSwitcherStore';

function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <label>
      {props.label} ({Math.round(props.value * 100)}%)
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={0.01}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
    </label>
  );
}

/** Look of the source shown over the live video (Bible verses, lyrics). */
export function LayerControls() {
  const layer = useSwitcherStore((s) => s.layer);
  const style = useSwitcherStore((s) => s.layerStyle);
  const setLayerEnabled = useSwitcherStore((s) => s.setLayerEnabled);
  const setLayerStyle = useSwitcherStore((s) => s.setLayerStyle);
  const [open, setOpen] = useState(false);

  return (
    <div className="livestream-controls">
      <button
        className={`livestream-controls__toggle${layer.enabled ? ' livestream-controls__toggle--live' : ''}`}
        onClick={() => setOpen((v) => !v)}
      >
        <span
          className={`livestream-controls__dot${layer.enabled ? ' livestream-controls__dot--live' : ''}`}
        />
        Show Over Video
      </button>

      {open && (
        <div className="livestream-controls__panel layer-controls__panel">
          <label>
            <input
              type="checkbox"
              checked={layer.enabled}
              disabled={!layer.sourceId}
              onChange={(e) => setLayerEnabled(e.target.checked)}
              style={{ marginRight: 6 }}
            />
            Showing {layer.sourceId ? '' : '(press Over on a source first)'}
          </label>

          <label>
            What to show
            <select
              value={style.mode}
              onChange={(e) => {
                const mode = e.target.value as LayerStyle['mode'];
                // A solid whole window would hide the camera completely.
                setLayerStyle({ mode, opacity: mode === 'whole' ? 0.6 : 1 });
              }}
            >
              <option value="words">Words only, clear background</option>
              <option value="whole">Whole window, faded</option>
            </select>
          </label>

          <Slider
            label="Opacity"
            min={0.2}
            max={1}
            value={style.opacity}
            onChange={(opacity) => setLayerStyle({ opacity })}
          />

          {style.mode === 'words' && (
            <>
              <Slider
                label="Shade behind words"
                min={0}
                max={1}
                value={style.shade}
                onChange={(shade) => setLayerStyle({ shade })}
              />
              <Slider
                label="Remove background"
                min={0.04}
                max={0.45}
                value={style.cutoff}
                onChange={(cutoff) => setLayerStyle({ cutoff })}
              />
            </>
          )}

          <Slider
            label="Size"
            min={0.4}
            max={1}
            value={style.sizeRatio}
            onChange={(sizeRatio) => setLayerStyle({ sizeRatio })}
          />

          <label>
            Position
            <select
              value={style.position}
              disabled={style.sizeRatio === 1}
              onChange={(e) => setLayerStyle({ position: e.target.value as LayerPosition })}
            >
              <option value="top">Top</option>
              <option value="middle">Middle</option>
              <option value="bottom">Bottom</option>
            </select>
          </label>

          <Slider
            label="Cut off top (title bar)"
            min={0}
            max={0.15}
            value={style.trimTop}
            onChange={(trimTop) => setLayerStyle({ trimTop })}
          />
        </div>
      )}
    </div>
  );
}
