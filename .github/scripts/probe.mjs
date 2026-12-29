import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
const [label, exe, ...args] = process.argv.slice(2);
const port = 9444;
const app = spawn(exe, [...args, `--remote-debugging-port=${port}`], { stdio: 'inherit' });
let page;
for (let i = 0; i < 40 && !page; i++) {
  await sleep(1000);
  try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((p) => p.type === 'page' && !p.url.startsWith('devtools')); } catch {}
}
if (!page) console.log(`PROBE ${label}: no page`);
else {
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  for (let n = 1; n <= 4; n++) {
    await sleep(2500);
    const r = await new Promise((res) => {
      ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === n) res(d); };
      ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { awaitPromise: true, returnByValue: true,
        expression: `(async()=>{const t=performance.now();const a=await window.windowCapture.listSources();return JSON.stringify({ms:Math.round(performance.now()-t),a})})()` } }));
    });
    console.log(`PROBE ${label} #${n}:`, r.result?.result?.value ?? JSON.stringify(r));
  }
}
spawnSync('taskkill', ['/pid', String(app.pid), '/t', '/f']);
process.exit(0);
