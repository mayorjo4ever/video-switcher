import { useState } from 'react';
import { VideoSourceRow } from './components/VideoSourceRow';
import { AudioSourceRow } from './components/AudioSourceRow';
import { OverlayRow } from './components/OverlayRow';
import { OutputPreview } from './components/OutputPreview';
import { RecordControls } from './components/RecordControls';
import { LivestreamControls } from './components/LivestreamControls';
import { VideoEditor } from './components/VideoEditor';
import { useEditorStore } from './store/useEditorStore';
import { AppearanceToggle } from './components/AppearanceToggle';
import { useAudioEngine } from './lib/useAudioEngine';
import { useAppWindowSources } from './lib/useAppWindowSources';
import type { Compositor } from './lib/compositor';

export default function App() {
  const [compositor, setCompositor] = useState<Compositor | null>(null);
  const editorOpen = useEditorStore((s) => s.open);
  const openEditor = useEditorStore((s) => s.setOpen);

  // Feeds the active mic's audio track into the compositor's output stream,
  // independent of whichever camera/video source is currently live, and
  // exposes the engine so the audio row can draw a live waveform.
  const audioEngine = useAudioEngine(compositor);

  // Auto-detects OBH Presenter's window (by title) and registers it as a
  // video source, so its projected hymn/Bible output can be captured just
  // like a camera - no manual pairing needed for that specific app.
  useAppWindowSources();

  return (
    <div className="app">
      <header className="app__header">
        <h1>Video Switcher &amp; Recorder</h1>
        <div className="app__header-actions">
          <AppearanceToggle />
          <button className="livestream-controls__toggle" onClick={() => openEditor(true)}>
            ✂ Edit videos
          </button>
          <LivestreamControls compositor={compositor} />
          <RecordControls compositor={compositor} />
        </div>
      </header>

      <div className="app__stage">
        <OutputPreview onCompositorReady={setCompositor} />
      </div>

      <div className="app__shelf">
        <VideoSourceRow />
        <AudioSourceRow engine={audioEngine} />
        <OverlayRow />
      </div>

      {/* On top of the switcher, which keeps running underneath. */}
      {editorOpen && <VideoEditor />}
    </div>
  );
}
