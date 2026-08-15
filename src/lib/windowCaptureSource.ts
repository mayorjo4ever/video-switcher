/**
 * Electron's Chromium supports capturing a specific window (identified by
 * a desktopCapturer source id) through getUserMedia's legacy
 * chromeMediaSource constraint - this is the same mechanism OBS-style
 * "Window Capture" sources use under the hood.
 */
export async function getWindowCaptureStream(sourceId: string): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      mandatory: {
        chromeMediaSource: 'desktop',
        chromeMediaSourceId: sourceId,
      },
    },
  } as unknown as MediaStreamConstraints);
}
