import { execFile } from 'node:child_process';
import { desktopCapturer, type BrowserWindow } from 'electron';

export interface WindowInfo {
  id: string;
  name: string;
  minimised?: boolean;
}

// Asks Windows itself for every titled window. Tool windows and "cloaked"
// ones (suspended store apps, other virtual desktops) are left out because
// they can't be captured.
const WIN32 = `
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class Win {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int size);
  public static List<string> List() {
    var found = new List<string>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h) || (GetWindowLong(h, -20) & 0x80) != 0) return true;
      int cloaked;
      if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
      var title = new StringBuilder(512);
      if (GetWindowText(h, title, 512) == 0 || title.ToString() == "Program Manager") return true;
      found.Add(h.ToInt64() + "|" + (IsIconic(h) ? 1 : 0) + "|" + title);
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
'@
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
`;

function powershell(command: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', WIN32 + command],
      { windowsHide: true, timeout: 15_000, encoding: 'utf8' },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
  });
}

/** "window:1234:0" -> "1234". The last part varies, so compare only this. */
function handleOf(id: string): string {
  return id.split(':')[1] ?? '';
}

/** The windows that can be captured right now. Quick enough to poll. */
export async function listOpenWindows(own: BrowserWindow | null): Promise<WindowInfo[]> {
  const sources = await desktopCapturer.getSources({
    types: ['window'],
    thumbnailSize: { width: 0, height: 0 },
  });
  // Capturing the switcher in itself only gives an endless mirror.
  const ownHandle = own ? handleOf(own.getMediaSourceId()) : null;
  return sources
    .filter((s) => handleOf(s.id) !== ownHandle)
    .map((s) => ({ id: s.id, name: s.name }));
}

/**
 * Also includes minimised windows, which Chromium leaves out on Windows
 * without a word. Takes a second or so, so only for the picker.
 */
export async function listAllWindows(own: BrowserWindow | null): Promise<WindowInfo[]> {
  const open = await listOpenWindows(own);
  if (process.platform !== 'win32') return open;

  let output: string;
  try {
    output = await powershell('[Win]::List()');
  } catch (err) {
    console.warn('[windows] Could not list minimised windows:', err);
    return open;
  }

  const known = new Set(open.map((w) => handleOf(w.id)));
  if (own) known.add(handleOf(own.getMediaSourceId()));
  const others = output.split(/\r?\n/).flatMap((line) => {
    const match = /^(\d+)\|([01])\|(.+)$/.exec(line);
    if (!match || known.has(match[1])) return [];
    return [{ id: `window:${match[1]}:0`, name: match[3], minimised: match[2] === '1' }];
  });
  return [...open, ...others];
}

/** A minimised window has no picture to capture, so open it again first. */
export async function restoreWindow(id: string): Promise<void> {
  const handle = handleOf(id);
  if (process.platform !== 'win32' || !/^\d+$/.test(handle)) return;
  // 4 = show at its normal size without taking the keyboard focus.
  await powershell(
    `$h = [IntPtr]${handle}; if ([Win]::IsIconic($h)) { [void][Win]::ShowWindow($h, 4) }`,
  );
}
