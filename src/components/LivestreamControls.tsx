import { useEffect, useRef, useState } from 'react';
import { LivestreamSender } from '../lib/livestreamSender';
import type { LivestreamStatus } from '../preload';
import type { Compositor } from '../lib/compositor';

interface LivestreamControlsProps {
  compositor: Compositor | null;
}

const STATUS_LABEL: Record<LivestreamStatus, string> = {
  idle: 'Not live',
  starting: 'Connecting…',
  live: 'LIVE',
  stopped: 'Stopped',
  error: 'Error',
};

export function LivestreamControls({ compositor }: LivestreamControlsProps) {
  const senderRef = useRef<LivestreamSender | null>(null);
  const [status, setStatus] = useState<LivestreamStatus>('idle');
  const [statusMessage, setStatusMessage] = useState<string | undefined>();
  const [serverUrl, setServerUrl] = useState('');
  const [streamKey, setStreamKey] = useState('');
  const [panelOpen, setPanelOpen] = useState(false);

  useEffect(() => {
    const unsubscribe = window.livestream.onStatus((msg) => {
      setStatus(msg.status);
      setStatusMessage(msg.message);
    });
    return unsubscribe;
  }, []);

  const goLive = () => {
    if (!compositor || !serverUrl || !streamKey) return;
    const rtmpUrl = `${serverUrl.replace(/\/$/, '')}/${streamKey}`;
    const sender = new LivestreamSender();
    senderRef.current = sender;
    sender.start(compositor.captureOutputStream(30), rtmpUrl);
  };

  const endStream = () => {
    senderRef.current?.stop();
    senderRef.current = null;
  };

  const isLive = status === 'live' || status === 'starting';

  return (
    <div className="livestream-controls">
      <button
        className={`livestream-controls__toggle${isLive ? ' livestream-controls__toggle--live' : ''}`}
        onClick={() => setPanelOpen((v) => !v)}
      >
        <span
          className={`livestream-controls__dot${status === 'live' ? ' livestream-controls__dot--live' : ''}`}
        />
        {STATUS_LABEL[status]}
      </button>

      {panelOpen && (
        <div className="livestream-controls__panel">
          <label>
            Server URL
            <input
              placeholder="rtmp://a.rtmp.youtube.com/live2"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              disabled={isLive}
            />
          </label>
          <label>
            Stream Key
            <input
              placeholder="Stream key"
              type="password"
              value={streamKey}
              onChange={(e) => setStreamKey(e.target.value)}
              disabled={isLive}
            />
          </label>

          {statusMessage && <p className="livestream-controls__message">{statusMessage}</p>}

          {!isLive ? (
            <button
              className="livestream-controls__go-live"
              onClick={goLive}
              disabled={!compositor || !serverUrl || !streamKey}
            >
              Go Live
            </button>
          ) : (
            <button className="livestream-controls__end" onClick={endStream}>
              End Stream
            </button>
          )}
        </div>
      )}
    </div>
  );
}
