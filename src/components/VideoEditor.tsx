import { useCallback, useEffect, useRef, useState } from 'react';
import { useEditorStore } from '../store/useEditorStore';
import { clipLength, clipOffset, formatTime, totalLength } from '../lib/editor/timeline';
import { ClipTile } from './ClipTile';

export function VideoEditor() {
  const s = useEditorStore();
  const { clips, videos, current, fileTime, seeks } = s;
  const [playing, setPlaying] = useState(false);
  const players = useRef(new Map<string, HTMLVideoElement>());

  const index = clips.findIndex((c) => c.key === current);
  const clip = index < 0 ? null : clips[index];
  const video = clip && videos[clip.videoId];
  const total = totalLength(clips);
  const time = clip ? clipOffset(clips, index) + fileTime - clip.start : 0;
  const usedVideos = [...new Set(clips.map((c) => c.videoId))];

  // Jump when asked to, e.g. by the slider or a click on a clip.
  useEffect(() => {
    const { clips, current, fileTime } = useEditorStore.getState();
    const id = clips.find((c) => c.key === current)?.videoId;
    const player = id && players.current.get(id);
    if (player) player.currentTime = fileTime;
  }, [seeks]);

  // Plays clip after clip, following the player and stepping over the cuts.
  useEffect(() => {
    if (!playing) return;
    let active: HTMLVideoElement | null = null;
    let frame = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const { clips, current, fileTime, goTo, playedTo } = useEditorStore.getState();
      const i = clips.findIndex((c) => c.key === current);
      const player = i < 0 ? null : players.current.get(clips[i].videoId);
      if (!player) {
        setPlaying(false);
        return;
      }
      if (active !== player) {
        active?.pause();
        active = player;
      }
      if (player.seeking || player.readyState < 2) return;
      if (player.currentTime >= clips[i].end - 0.02 || player.ended) {
        const next = clips[i + 1];
        if (!next) {
          goTo(clips[i].key, clips[i].end);
          setPlaying(false);
        } else if (next.videoId === clips[i].videoId && Math.abs(next.start - clips[i].end) < 0.01) {
          playedTo(next.key, next.start); // only a split, so play straight on
        } else {
          goTo(next.key, next.start);
        }
        return;
      }
      if (player.paused) player.play().catch(() => setPlaying(false));
      if (Math.abs(player.currentTime - fileTime) > 0.05) playedTo(current, player.currentTime);
    };
    tick();
    return () => {
      cancelAnimationFrame(frame);
      active?.pause();
    };
  }, [playing]);

  const togglePlay = useCallback(() => {
    const { clips, current, fileTime, seek } = useEditorStore.getState();
    const last = clips[clips.length - 1];
    if (!last) return;
    if (current === last.key && fileTime >= last.end - 0.05) seek(0);
    setPlaying((p) => !p);
  }, []);

  /** Moves the playhead within the finished video. */
  const step = (seconds: number) => s.seek(Math.min(Math.max(time + seconds, 0), total));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const undo = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z';
      if (!undo && (e.ctrlKey || e.metaKey || e.altKey)) return;
      if (undo) s.undo();
      else if (e.key === ' ') togglePlay();
      else if (e.key === 'ArrowLeft') step(e.shiftKey ? -0.1 : -1);
      else if (e.key === 'ArrowRight') step(e.shiftKey ? 0.1 : 1);
      else if (e.key === 'Delete') s.remove();
      else if (e.key.toLowerCase() === 's') s.split();
      else if (e.key === 'Escape') s.setOpen(false);
      else return;
      e.preventDefault(); // else Space also presses the focused button
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const trimTo = (edge: 'start' | 'end') => {
    s.remember();
    s.trim(edge, fileTime);
  };
  const percent = (seconds: number) => `${(seconds / (video?.duration || 1)) * 100}%`;

  return (
    <div className="editor" role="dialog" aria-label="Edit videos">
      <header className="editor__header">
        <h2>Edit videos</h2>
        <div className="editor__actions">
          {s.message && <span className="editor__message">{s.message}</span>}
          {s.savedPath && (
            <button title={s.savedPath} onClick={() => window.editor.revealExport()}>
              Saved · Show in folder
            </button>
          )}
          <button onClick={s.undo} disabled={!s.history.length}>↶ Undo</button>
          <button onClick={s.addVideos}>+ Add videos</button>
          {s.progress === null ? (
            <button className="editor__save" onClick={s.save} disabled={!clips.length}>
              Save video
            </button>
          ) : (
            <>
              <progress value={s.progress} />
              <span>Saving {Math.floor(s.progress * 100)}%</span>
              <button onClick={() => window.editor.cancelExport()}>Cancel</button>
            </>
          )}
          <button onClick={() => s.setOpen(false)}>Back to switcher</button>
        </div>
      </header>

      <div className="editor__stage">
        {usedVideos.map((id) => {
          const { preview } = videos[id];
          return (
            <video
              key={id}
              ref={(el) => {
                if (el) players.current.set(id, el);
                else players.current.delete(id);
              }}
              src={`switcher-video://${id}/${preview === 'copy' ? 'preview' : 'original'}`}
              preload="auto"
              style={{ visibility: clip?.videoId === id ? 'visible' : 'hidden' }}
              onLoadedData={(e) => {
                // Sound but no picture: the player doesn't know the format.
                if (!e.currentTarget.videoWidth) s.preparePreview(id);
              }}
              onError={() => s.preparePreview(id)}
            />
          );
        })}
        {!clip && (
          <div className="editor__empty">
            <p>Add one or more videos to cut them, put them in order and join them into one.</p>
            <button className="editor__save" onClick={s.addVideos}>+ Add videos</button>
          </div>
        )}
        {video?.preview === 'preparing' && (
          <p className="editor__notice">Preparing this video so you can watch it here…</p>
        )}
        {video?.preview === 'none' && (
          <p className="editor__notice">This video can't be shown here, but it can still be saved.</p>
        )}
      </div>

      {clip && video && (
        <div className="editor__controls">
          <div className="editor__row">
            <button onClick={togglePlay}>{playing ? '❚❚ Pause' : '▶ Play'}</button>
            <button onClick={() => step(-5)}>−5 s</button>
            <button onClick={() => step(-0.1)}>−0.1 s</button>
            <button onClick={() => step(0.1)}>+0.1 s</button>
            <button onClick={() => step(5)}>+5 s</button>
            <input
              className="editor__seek"
              type="range"
              aria-label="Position in the finished video"
              min={0}
              max={total}
              step={0.01}
              value={time}
              onChange={(e) => s.seek(Number(e.target.value))}
            />
            <span className="editor__time">{formatTime(time)} / {formatTime(total)}</span>
          </div>

          <div className="editor__clips">
            {clips.map((c, i) => (
              <ClipTile
                key={c.key}
                index={i}
                name={videos[c.videoId].name}
                videoId={c.videoId}
                start={c.start}
                length={formatTime(clipLength(c))}
                active={i === index}
                onPick={() => s.goTo(c.key, c.start)}
                onDrop={(from) => s.move(from, i)}
              />
            ))}
          </div>

          <div className="editor__row">
            <button onClick={s.split} title="Cuts the clip in two at this point (S)">✂ Split here</button>
            <button onClick={() => trimTo('start')} title="Drops everything in this clip before this point">
              Start clip here
            </button>
            <button onClick={() => trimTo('end')} title="Drops everything in this clip after this point">
              End clip here
            </button>
            <button onClick={s.remove} title="Delete">🗑 Remove clip</button>
            <button onClick={() => s.move(index, index - 1)} disabled={index === 0}>◀ Move earlier</button>
            <button onClick={() => s.move(index, index + 1)} disabled={index === clips.length - 1}>
              Move later ▶
            </button>
            <span className="editor__hint">
              To take out a middle part, split at both ends of it, click it and remove it.
            </span>
          </div>

          <div className="editor__row">
            <span className="editor__time">{formatTime(clip.start)}</span>
            {/* The whole file, with the part that is kept in green. */}
            <div className="editor__trim">
              <div
                className="editor__kept"
                style={{ left: percent(clip.start), width: percent(clipLength(clip)) }}
              />
              <div className="editor__playhead" style={{ left: percent(fileTime) }} />
              {(['start', 'end'] as const).map((edge) => (
                <input
                  key={edge}
                  type="range"
                  aria-label={edge === 'start' ? 'Start of this clip' : 'End of this clip'}
                  min={0}
                  max={video.duration}
                  step={0.01}
                  value={clip[edge]}
                  onPointerDown={s.remember}
                  onChange={(e) => s.trim(edge, Number(e.target.value))}
                />
              ))}
            </div>
            <span className="editor__time">{formatTime(clip.end)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
