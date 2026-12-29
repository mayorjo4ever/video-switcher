import path from 'node:path';
import { app } from 'electron';

const binary = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';

/**
 * Deliberately not `import ffmpegPath from 'ffmpeg-static'`: that package
 * works its path out from its own location, and once Vite has bundled it into
 * .vite/build it points at a file that isn't there.
 *
 * When packaged, the binary ships via extraResource (see forge.config.ts).
 */
export const ffmpegPath = app.isPackaged
  ? path.join(process.resourcesPath, binary)
  : path.join(app.getAppPath(), 'node_modules', 'ffmpeg-static', binary);
