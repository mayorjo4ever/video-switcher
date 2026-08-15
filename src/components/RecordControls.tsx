import { useRef, useState } from 'react';
import { OutputRecorder } from '../lib/recorder';
import type { Compositor } from '../lib/compositor';

interface RecordControlsProps {
  compositor: Compositor | null;
}

export function RecordControls({ compositor }: RecordControlsProps) {
  const recorderRef = useRef<OutputRecorder | null>(null);
  const [isRecording, setIsRecording] = useState(false);

  const start = () => {
    if (!compositor) return;
    const stream = compositor.captureOutputStream(30);
    const recorder = new OutputRecorder();
    recorder.start(stream);
    recorderRef.current = recorder;
    setIsRecording(true);
  };

  const stop = async () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    const blob = await recorder.stop();
    setIsRecording(false);

    // Hand off to the main process to save via a native "Save As" dialog.
    // (IPC channel + main-process handler to be wired up next.)
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `recording-${Date.now()}.webm`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="record-controls">
      {!isRecording ? (
        <button className="record-controls__start" onClick={start} disabled={!compositor}>
          ● Start Recording
        </button>
      ) : (
        <button className="record-controls__stop" onClick={stop}>
          ■ Stop Recording
        </button>
      )}
    </div>
  );
}
