// Opens the packaged app and drives it over the DevTools protocol: the window
// must render, pairing must start, and a short recording must end up as an MP4
// (which proves the bundled FFmpeg runs).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, statSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const [exe, screenshot] = process.argv.slice(2);
if (!existsSync(exe)) throw new Error(`Not found: ${exe}`);

const port = 9333;
const app = spawn(exe, [`--remote-debugging-port=${port}`], { stdio: 'inherit' });

async function findPage() {
  for (let i = 0; i < 60; i++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = pages.find((p) => p.type === 'page' && p.url.startsWith('file:'));
      if (page) return page;
    } catch {
      // Not up yet.
    }
    await sleep(1000);
  }
  throw new Error('The app window did not open');
}

try {
  const page = await findPage();
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('Could not connect to the app window'));
  });

  let nextId = 0;
  const waiting = new Map();
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    waiting.get(msg.id)?.(msg);
    waiting.delete(msg.id);
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => reject(new Error(`${method} timed out`)), 90_000);
      waiting.set(id, (msg) => {
        clearTimeout(timer);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const run = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) {
      throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    }
    return result.value;
  };

  await sleep(3000);
  const text = await run('document.getElementById("root").innerText');
  if (!text?.trim()) throw new Error('The window opened but is blank');
  console.log('Window text:', text.replace(/\s+/g, ' ').slice(0, 300));

  const { data } = await send('Page.captureScreenshot');
  writeFileSync(screenshot, Buffer.from(data, 'base64'));

  const pairing = await run('window.pairing.start()');
  if (!pairing.code) throw new Error('Pairing did not start');
  const health = await fetch(`http://127.0.0.1:${pairing.port}`);
  if (!health.ok) throw new Error('The pairing server does not answer');
  console.log('Pairing server answers on port', pairing.port);

  const saved = await run(`(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 640; canvas.height = 360;
    const ctx = canvas.getContext('2d');
    let n = 0;
    const timer = setInterval(() => {
      ctx.fillStyle = 'hsl(' + (n++ * 5) % 360 + ' 80% 50%)';
      ctx.fillRect(0, 0, 640, 360);
    }, 33);
    const audio = new AudioContext();
    const tone = audio.createOscillator();
    const out = audio.createMediaStreamDestination();
    tone.connect(out); tone.start();
    const stream = new MediaStream([
      ...canvas.captureStream(30).getTracks(),
      ...out.stream.getTracks(),
    ]);
    const type = ['video/webm;codecs=h264,opus', 'video/webm;codecs=vp9,opus', 'video/webm']
      .find((t) => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(stream, { mimeType: type });
    let writes = Promise.resolve();
    recorder.ondataavailable = (e) => {
      writes = writes.then(async () => window.recording.sendChunk(await e.data.arrayBuffer()));
    };
    await window.recording.start();
    recorder.start(500);
    await new Promise((r) => setTimeout(r, 3000));
    await new Promise((r) => { recorder.onstop = r; recorder.stop(); });
    clearInterval(timer);
    await writes;
    return window.recording.stop();
  })()`);
  if (!saved.endsWith('.mp4')) throw new Error(`FFmpeg did not run: saved ${saved}`);
  if (statSync(saved).size < 1000) throw new Error('The recording is empty');
  console.log('Recorded', saved, statSync(saved).size, 'bytes');
  ws.close();
} finally {
  spawnSync('taskkill', ['/pid', String(app.pid), '/t', '/f']);
}
// The app's own handles would otherwise keep this script open.
process.exit(0);
