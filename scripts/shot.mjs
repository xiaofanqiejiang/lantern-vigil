// Takes real-time screenshots of the running vigil through the Chrome DevTools
// Protocol (headless --screenshot freezes on the open event stream).
//
//   node scripts/shot.mjs <out-dir> [delaySeconds...]
//   e.g. node scripts/shot.mjs %TEMP% 3 9 14
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const outDir = process.argv[2] ?? tmpdir();
const delays = process.argv.slice(3).map(Number).filter((n) => n >= 0);
if (delays.length === 0) delays.push(4);
const PORT = process.env.LANTERN_PORT || '7788';
const DEBUG_PORT = 9333;

const browsers = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];
const exe = browsers.find((b) => existsSync(b));
if (!exe) {
  console.error('No Chrome or Edge found.');
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), 'lv-cdp-'));
const chrome = spawn(exe, [
  '--headless=new',
  '--hide-scrollbars',
  '--autoplay-policy=no-user-gesture-required',
  `--remote-debugging-port=${DEBUG_PORT}`,
  `--user-data-dir=${profile}`,
  '--window-size=1440,900',
  'about:blank',
]);

try {
  let target;
  for (let i = 0; i < 40 && !target; i++) {
    await sleep(250);
    try {
      const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json();
      target = list.find((t) => t.type === 'page');
    } catch {}
  }
  if (!target) throw new Error('Chrome did not start');

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    }
  };
  const send = (method, params = {}) =>
    new Promise((r) => {
      const n = ++id;
      pending.set(n, r);
      ws.send(JSON.stringify({ id: n, method, params }));
    });

  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/#skip` });

  const start = Date.now();
  for (const d of delays) {
    await sleep(Math.max(0, start + d * 1000 - Date.now()));
    const res = await send('Page.captureScreenshot', { format: 'png' });
    const file = join(outDir, `lantern-${d}s.png`);
    writeFileSync(file, Buffer.from(res.result.data, 'base64'));
    console.log(file);
  }
  ws.close();
} finally {
  chrome.kill();
}
