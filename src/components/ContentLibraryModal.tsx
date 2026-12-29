import { useMemo, useState } from 'react';
import { useSwitcherStore } from '../store/useSwitcherStore';
import { useContentLibrary } from '../lib/contentLibrary/useContentLibrary';
import { searchHymns, generateHymnSequence } from '../lib/contentLibrary/hymnLibrary';
import {
  parseReference,
  lookupVerses,
  searchBibleText,
  versesToSlides,
} from '../lib/contentLibrary/bibleLibrary';
import type { Hymn, OverlaySlide } from '../lib/contentLibrary/types';

interface ContentLibraryModalProps {
  onClose: () => void;
}

type Tab = 'hymns' | 'bible';

export function ContentLibraryModal({ onClose }: ContentLibraryModalProps) {
  const [tab, setTab] = useState<Tab>('hymns');
  const {
    hymns,
    bible,
    hymnError,
    bibleError,
    loadingHymns,
    loadingBible,
    importHymns,
    importBible,
  } = useContentLibrary();

  const setOverlay = useSwitcherStore((s) => s.setOverlay);
  const addOverlayPreset = useSwitcherStore((s) => s.addOverlayPreset);

  // --- Hymns ---
  const [hymnQuery, setHymnQuery] = useState('');
  const [selectedHymn, setSelectedHymn] = useState<Hymn | null>(null);
  const [slideIndex, setSlideIndex] = useState(0);

  const hymnResults = useMemo(
    () => (hymnQuery ? searchHymns(hymns, hymnQuery).slice(0, 30) : hymns.slice(0, 30)),
    [hymns, hymnQuery],
  );
  const sequence = useMemo(
    () => (selectedHymn ? generateHymnSequence(selectedHymn) : []),
    [selectedHymn],
  );

  const showSlide = (slide: OverlaySlide) => {
    setOverlay({ visible: true, layout: 'text', lines: slide.lines, reference: slide.reference });
  };

  const pickHymn = (hymn: Hymn) => {
    setSelectedHymn(hymn);
    setSlideIndex(0);
    const slides = generateHymnSequence(hymn);
    if (slides[0]) showSlide(slides[0]);
  };

  const stepSlide = (delta: number) => {
    const next = slideIndex + delta;
    if (next < 0 || next >= sequence.length) return;
    setSlideIndex(next);
    showSlide(sequence[next]);
  };

  // --- Bible ---
  const [bibleQuery, setBibleQuery] = useState('');
  const parsedRef = useMemo(() => parseReference(bibleQuery), [bibleQuery]);
  const refMatches = useMemo(
    () => (parsedRef ? lookupVerses(bible, parsedRef) : []),
    [bible, parsedRef],
  );
  const textMatches = useMemo(
    () => (!parsedRef && bibleQuery.length > 2 ? searchBibleText(bible, bibleQuery) : []),
    [bible, bibleQuery, parsedRef],
  );

  const showVerses = (verses: typeof refMatches) => {
    const slides = versesToSlides(verses);
    if (slides[0]) showSlide(slides[0]);
  };

  const currentSlide = sequence[slideIndex];

  return (
    <div className="pairing-modal__backdrop" onClick={onClose}>
      <div className="library-modal" onClick={(e) => e.stopPropagation()}>
        <div className="pairing-modal__header">
          <h2>Browse Hymns &amp; Bible</h2>
          <button className="pairing-modal__close" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="library-modal__tabs">
          <button
            className={`library-modal__tab${tab === 'hymns' ? ' library-modal__tab--active' : ''}`}
            onClick={() => setTab('hymns')}
          >
            Hymns ({hymns.length})
          </button>
          <button
            className={`library-modal__tab${tab === 'bible' ? ' library-modal__tab--active' : ''}`}
            onClick={() => setTab('bible')}
          >
            Bible ({bible.length})
          </button>
        </div>

        {tab === 'hymns' && (
          <div className="library-modal__body">
            {hymns.length === 0 ? (
              <div className="library-modal__empty">
                <p>No hymn library loaded yet.</p>
                <button onClick={importHymns} disabled={loadingHymns}>
                  {loadingHymns ? 'Loading…' : 'Import hymn JSON'}
                </button>
                {hymnError && <p className="library-modal__error">{hymnError}</p>}
              </div>
            ) : (
              <>
                <input
                  className="library-modal__search"
                  placeholder="Search by number, title, or lyrics…"
                  value={hymnQuery}
                  onChange={(e) => setHymnQuery(e.target.value)}
                />
                <div className="library-modal__columns">
                  <ul className="library-modal__results">
                    {hymnResults.map((hymn) => (
                      <li key={hymn.id}>
                        <button
                          className={`library-modal__result${selectedHymn?.id === hymn.id ? ' library-modal__result--active' : ''}`}
                          onClick={() => pickHymn(hymn)}
                        >
                          {hymn.number ? `#${hymn.number} ` : ''}
                          {hymn.title}
                        </button>
                      </li>
                    ))}
                  </ul>

                  {selectedHymn && (
                    <div className="library-modal__preview">
                      <div className="library-modal__preview-text">
                        {currentSlide?.lines.map((line, i) => <p key={i}>{line}</p>)}
                      </div>
                      <div className="library-modal__preview-ref">{currentSlide?.reference}</div>
                      <div className="library-modal__preview-nav">
                        <button onClick={() => stepSlide(-1)} disabled={slideIndex === 0}>
                          ← Prev
                        </button>
                        <span>
                          {slideIndex + 1} / {sequence.length}
                        </span>
                        <button
                          onClick={() => stepSlide(1)}
                          disabled={slideIndex === sequence.length - 1}
                        >
                          Next →
                        </button>
                      </div>
                      <button
                        className="library-modal__save"
                        onClick={() =>
                          currentSlide &&
                          addOverlayPreset({
                            id: `hymn-${selectedHymn.id}-${slideIndex}-${Date.now()}`,
                            lines: currentSlide.lines,
                            reference: currentSlide.reference,
                          })
                        }
                      >
                        Save as reusable text card
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'bible' && (
          <div className="library-modal__body">
            {bible.length === 0 ? (
              <div className="library-modal__empty">
                <p>No Bible library loaded yet.</p>
                <button onClick={importBible} disabled={loadingBible}>
                  {loadingBible ? 'Loading…' : 'Import Bible JSON'}
                </button>
                {bibleError && <p className="library-modal__error">{bibleError}</p>}
              </div>
            ) : (
              <>
                <input
                  className="library-modal__search"
                  placeholder="John 14:14, Rev 3:14, or search text…"
                  value={bibleQuery}
                  onChange={(e) => setBibleQuery(e.target.value)}
                />
                {parsedRef && refMatches.length > 0 && (
                  <div className="library-modal__preview">
                    <div className="library-modal__preview-text">
                      {refMatches.map((v) => (
                        <p key={v.verse}>
                          {refMatches.length > 1 ? `${v.verse} ` : ''}
                          {v.text}
                        </p>
                      ))}
                    </div>
                    <button className="library-modal__save" onClick={() => showVerses(refMatches)}>
                      Show on output
                    </button>
                  </div>
                )}
                {parsedRef && refMatches.length === 0 && (
                  <p className="library-modal__empty-note">No match for that reference.</p>
                )}
                {!parsedRef && textMatches.length > 0 && (
                  <ul className="library-modal__results">
                    {textMatches.map((v, i) => (
                      <li key={i}>
                        <button className="library-modal__result" onClick={() => showVerses([v])}>
                          <strong>
                            {v.book} {v.chapter}:{v.verse}
                          </strong>{' '}
                          {v.text}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
