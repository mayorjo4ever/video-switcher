/** A video file opened in the editor. */
export interface EditorVideo {
  id: string;
  name: string;
  /** Seconds. */
  duration: number;
  width: number;
  height: number;
}

/** A stretch of a video, in seconds from the start of that video. */
export interface ExportClip {
  videoId: string;
  start: number;
  end: number;
}

export interface Clip extends ExportClip {
  key: string;
}
