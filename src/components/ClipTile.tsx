import { useEffect, useState } from 'react';

const DRAG_TYPE = 'application/x-switcher-clip';

interface ClipTileProps {
  index: number;
  name: string;
  videoId: string;
  start: number;
  length: string;
  active: boolean;
  onPick: () => void;
  /** Another clip, now at position `from`, was dropped on this one. */
  onDrop: (from: number) => void;
}

export function ClipTile(props: ClipTileProps) {
  const { index, name, videoId, start, length, active, onPick, onDrop } = props;
  const [picture, setPicture] = useState<string | null>(null);

  // Waits a moment, so dragging a trim handle doesn't ask for dozens.
  useEffect(() => {
    let stale = false;
    const timer = setTimeout(async () => {
      const image = await window.editor.thumbnail(videoId, start).catch((): null => null);
      if (!stale) setPicture(image);
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [videoId, start]);

  return (
    <button
      className={`editor__clip${active ? ' editor__clip--active' : ''}`}
      title={name}
      draggable
      onClick={onPick}
      onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, String(index))}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(DRAG_TYPE)) e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDrop(Number(e.dataTransfer.getData(DRAG_TYPE)));
      }}
    >
      <span
        className="editor__picture"
        style={picture ? { backgroundImage: `url(${picture})` } : undefined}
      />
      <span className="editor__clip-name">{index + 1}. {name}</span>
      <span className="editor__time">{length}</span>
    </button>
  );
}
