import { useEffect, useRef, useState } from 'react';
import { OutputRecorder } from '../lib/recorder';
import { useEditorStore } from '../store/useEditorStore';
import type { Compositor } from '../lib/compositor';

interface RecordControlsProps {
  compositor: Compositor | null;
}

type RecordState = 'idle' | 'starting' | 'recording' | 'saving';

function formatElapsed(seconds: number): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(seconds / 3600))}:${p(Math.floor(seconds / 60) % 60)}:${p(seconds % 60)}`;
}

export function RecordControls({ compositor }: RecordControlsProps) {
  const recorderRef = useRef<OutputRecorder | null>(null);
  const [state, setState] = useState<RecordState>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (state !== 'recording') return;
    const startedAt = Date.now();
    setElapsed(0);
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 500);
    return () => clearInterval(timer);
  }, [state]);

  const stop = async () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    recorderRef.current = null; // a second click or failure must not stop twice
    setState('saving');
    try {
      setSavedPath(await recorder.stop());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    setState('idle');
  };

  const start = async () => {
    if (!compositor) return;
    setState('starting');
    setSavedPath(null);
    setError(null);
    const recorder = new OutputRecorder();
    recorderRef.current = recorder;
    try {
      await recorder.start(compositor.captureOutputStream(30), (err) => {
        setError(`Recording stopped: ${err.message}`);
        stop();
      });
      setState('recording');
    } catch (err) {
      recorderRef.current = null;
      setError(err instanceof Error ? err.message : String(err));
      setState('idle');
    }
  };

  return (
    <div className="record-controls">
      {error && <span className="record-controls__error">{error}</span>}
      {savedPath && (
        <>
          <button
            className="record-controls__saved"
            title={savedPath}
            onClick={() => window.recording.revealLast()}
          >
            Saved · Show in folder
          </button>
          <button onClick={() => useEditorStore.getState().addLastRecording()}>✂ Edit it</button>
        </>
      )}
      {state === 'recording' ? (
        <button className="record-controls__stop" onClick={stop}>
          ■ Stop Recording · {formatElapsed(elapsed)}
        </button>
      ) : (
        <button
          className="record-controls__start"
          onClick={start}
          disabled={!compositor || state !== 'idle'}
        >
          {state === 'saving' ? 'Saving…' : '● Start Recording'}
        </button>
      )}
    </div>
  );
}
