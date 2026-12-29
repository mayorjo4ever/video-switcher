import { useState } from 'react';
import { useSwitcherStore, type OverlayLayout, type OverlayPreset } from '../store/useSwitcherStore';
import { ShelfRow } from './ShelfRow';
import { ThemePicker } from './ThemePicker';
import { ContentLibraryModal } from './ContentLibraryModal';

/**
 * Row of saved overlay text cards - click one to push it live on the
 * output, click again to hide it. "Title frame" makes a full-width bar with
 * a title and information lines; "Text" makes a caption box. Both open a
 * small inline form, which also edits existing cards. "Browse Hymns & Bible" opens the searchable hymn/Bible picker,
 * which can push directly to the output or save a slide as a reusable
 * card here.
 */
export function OverlayRow() {
  const overlayPresets = useSwitcherStore((s) => s.overlayPresets);
  const activeOverlayPresetId = useSwitcherStore((s) => s.activeOverlayPresetId);
  const toggleOverlayPreset = useSwitcherStore((s) => s.toggleOverlayPreset);
  const addOverlayPreset = useSwitcherStore((s) => s.addOverlayPreset);
  const removeOverlayPreset = useSwitcherStore((s) => s.removeOverlayPreset);

  const updateOverlayPreset = useSwitcherStore((s) => s.updateOverlayPreset);

  /** Which kind of card the form is open for; null when it is closed. */
  const [formLayout, setFormLayout] = useState<OverlayLayout | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftReference, setDraftReference] = useState('');
  const [draftText, setDraftText] = useState('');
  const [libraryOpen, setLibraryOpen] = useState(false);

  const isTitle = formLayout === 'title';

  const openForm = (layout: OverlayLayout, preset?: OverlayPreset) => {
    setFormLayout(layout);
    setEditingId(preset?.id ?? null);
    setDraftReference(preset?.reference ?? '');
    setDraftText(preset?.lines.join('\n') ?? '');
  };

  const saveDraft = () => {
    if (!formLayout) return;
    const reference = draftReference.trim();
    const lines = draftText.split('\n').filter((l) => l.trim());
    if (isTitle ? !reference : lines.length === 0) return;
    const preset: OverlayPreset = {
      id: editingId ?? `preset-${Date.now()}`,
      layout: formLayout,
      reference: reference || undefined,
      lines,
    };
    if (editingId) updateOverlayPreset(preset);
    else addOverlayPreset(preset);
    setFormLayout(null);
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
      {overlayPresets.length === 0 && !formLayout && (
        <div className="shelf-tile shelf-tile--empty">No overlay texts yet</div>
      )}

      {overlayPresets.map((preset) => {
        const isActive = preset.id === activeOverlayPresetId;
        return (
          <div
            key={preset.id}
            className={`shelf-tile shelf-tile--overlay${isActive ? ' shelf-tile--active' : ''}`}
          >
            {isActive && <span className="shelf-tile__badge shelf-tile__badge--left">ON AIR</span>}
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
            <button
              className="shelf-tile__remove shelf-tile__edit"
              onClick={() => openForm(preset.layout ?? 'text', preset)}
              title="Edit"
            >
              ✎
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

      {formLayout ? (
        <div className="shelf-tile shelf-tile--add-form">
          <input
            autoFocus
            placeholder={isTitle ? 'Title' : 'Reference (optional)'}
            value={draftReference}
            onChange={(e) => setDraftReference(e.target.value)}
          />
          <textarea
            placeholder={isTitle ? 'Information, one line per row (optional)' : 'Text, one line per row'}
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            rows={3}
          />
          <div className="shelf-tile__add-form-actions">
            <button onClick={saveDraft}>Save</button>
            <button onClick={() => setFormLayout(null)}>Cancel</button>
          </div>
        </div>
      ) : (
        <>
          <button className="shelf-tile shelf-tile--new" onClick={() => openForm('title')}>
            <span className="shelf-tile__icon" aria-hidden>+</span>
            <span className="shelf-tile__label">Title frame</span>
          </button>
          <button className="shelf-tile shelf-tile--new" onClick={() => openForm('text')}>
            <span className="shelf-tile__icon" aria-hidden>+</span>
            <span className="shelf-tile__label">Text</span>
          </button>
        </>
      )}
      </ShelfRow>

      {libraryOpen && <ContentLibraryModal onClose={() => setLibraryOpen(false)} />}
    </>
  );
}
