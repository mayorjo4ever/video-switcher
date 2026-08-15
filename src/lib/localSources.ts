import type { AudioSource, VideoSource } from '../store/useSwitcherStore';

/**
 * USB webcams, USB capture cards, and built-in cameras all surface to the OS
 * as standard `videoinput` devices - there's no separate "USB" API needed.
 * We just enumerate every videoinput and let the user pick.
 */
export async function listLocalVideoSources(): Promise<VideoSource[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((d) => d.kind === 'videoinput')
    .map((d) => ({
      id: d.deviceId,
      kind: 'local' as const,
      label: d.label || 'Camera (permission needed for name)',
      connected: true,
    }));
}

/**
 * Same idea as video: built-in mics, USB mics, USB audio interfaces, and a
 * camera's own onboard mic all surface as standard `audioinput` devices.
 * Kept as a separate list/selection from video on purpose - the mic you
 * want (e.g. a mixer or lapel mic) is very often not on the same device
 * as the camera you're using.
 */
export async function listLocalAudioSources(): Promise<AudioSource[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((d) => d.kind === 'audioinput')
    .map((d) => ({
      id: d.deviceId,
      kind: 'local' as const,
      label: d.label || 'Microphone (permission needed for name)',
      connected: true,
    }));
}

/**
 * Device labels are blank until permission has been granted at least once
 * in this session. Call this before the first enumerate so the pickers show
 * real names instead of "Camera 1", "Microphone 1", etc.
 */
export async function primeDevicePermissions(): Promise<void> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    stream.getTracks().forEach((t) => t.stop());
  } catch (err) {
    console.warn('Camera/mic permission not granted yet:', err);
  }
}

/** Video-only stream for a given source - deliberately no audio track here. */
export async function getLocalVideoStream(deviceId: string): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    video: { deviceId: { exact: deviceId } },
  });
}

/** Audio-only stream for a given mic/audio-interface source. */
export async function getLocalAudioStream(deviceId: string): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: { exact: deviceId },
      echoCancellation: true,
      noiseSuppression: true,
    },
  });
}

export function stopStream(stream: MediaStream | null | undefined): void {
  stream?.getTracks().forEach((t) => t.stop());
}

/**
 * Watches for USB devices being plugged/unplugged and re-runs the callback
 * with a fresh device list each time.
 */
export function watchDeviceChanges(onChange: () => void): () => void {
  navigator.mediaDevices.addEventListener('devicechange', onChange);
  return () => navigator.mediaDevices.removeEventListener('devicechange', onChange);
}
