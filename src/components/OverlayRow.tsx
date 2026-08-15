import { useState } from 'react';
import { useSwitcherStore } from '../store/useSwitcherStore';
import { ShelfRow } from './ShelfRow';
import { ThemePicker } from './ThemePicker';
import { ContentLibraryModal } from './ContentLibraryModal';

/**
 * Row of saved overlay text cards - click one to push it live on the
 * output, click again to hide it. The "+ New" tile opens a small inline
 * form. "Browse Hymns & Bible" opens the searchable hymn/Bible picker,
 * which can push directly to the output or save a slide as a reusable
 * card here.
 */
export function OverlayRow() {
  const overlayPresets = useSwitcherStore((s) => s.overlayPresets);
  const activeOverlayPresetId = useSwitcherStore((s) => s.activeOverlayPresetId);
  const toggleOverlayPreset = useSwitcherStore((s) => s.toggleOverlayPreset);
  const addOverlayPreset = useSwitcherStore((s) => s.addOverlayPreset);
  const removeOverlayPreset = useSwitcherStore((s) => s.removeOverlayPreset);

  const [isAdding, setIsAdding] = useState(false);
  const [draftReference, setDraftReference] = useState('');
  const [draftText, setDraftText] = useState('');
  const [libraryOpen, setLibraryOpen] = useState(false);

  const saveDraft = () => {
    const lines = draftText.split('\n').filter(Boolean);
    if (lines.length === 0) return;
    addOverlayPreset({
      id: `preset-${Date.now()}`,
      reference: draftReference || undefined,
      lines,
    });
    setDraftReference('');
    setDraftText('');
    setIsAdding(false);
  };

  return (
    <>
      <ShelfRow
        title="Text Overlays"
        actions={
          <>
            <button className="shelf-row__action" onClick={() => setLibraryOpen(true)}>
              Browse Hymns &amp; Bible
            </button>
            <ThemePicker />
          </>
        }
      >
      {overlayPresets.length === 0 && !isAdding && (
        <div className="shelf-tile shelf-tile--empty">No overlay texts yet</div>
      )}

      {overlayPresets.map((preset) => {
        const isActive = preset.id === activeOverlayPresetId;
        return (
          <div
            key={preset.id}
            className={`shelf-tile shelf-tile--overlay${isActive ? ' shelf-tile--active' : ''}`}
          >
            {isActive && <span className="shelf-tile__badge">ON AIR</span>}
            <button
              className="shelf-tile__remove"
              onClick={(e) => {
                e.stopPropagation();
                removeOverlayPreset(preset.id);
              }}
              title="Delete"
            >
              ×
            </button>
            <button className="shelf-tile__body" onClick={() => toggleOverlayPreset(preset.id)}>
              {preset.reference && <span className="shelf-tile__ref">{preset.reference}</span>}
              <span className="shelf-tile__label shelf-tile__label--overlay">
                {preset.lines.join(' / ')}
              </span>
            </button>
          </div>
        );
      })}

      {isAdding ? (
        <div className="shelf-tile shelf-tile--add-form">
          <input
            placeholder="Reference (optional)"
            value={draftReference}
            onChange={(e) => setDraftReference(e.target.value)}
          />
          <textarea
            placeholder="Text, one line per row"
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            rows={3}
          />
          <div className="shelf-tile__add-form-actions">
            <button onClick={saveDraft}>Save</button>
            <button onClick={() => setIsAdding(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <button className="shelf-tile shelf-tile--new" onClick={() => setIsAdding(true)}>
          <span className="shelf-tile__icon" aria-hidden>+</span>
          <span className="shelf-tile__label">New text</span>
        </button>
      )}
      </ShelfRow>

      {libraryOpen && <ContentLibraryModal onClose={() => setLibraryOpen(false)} />}
    </>
  );
}
