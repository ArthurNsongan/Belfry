// Drives headless Chrome over CDP against `npm run dev` (browser IPC mock):
// summons a swarm, takes screenshots of each phase and measures FPS.
// Usage: node scripts/swarm-check.mjs [chromePath] [title]
// No dependencies: uses Node's global WebSocket and fetch.

import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const chrome = process.argv[2] ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const title = process.argv[3] ?? "TEAM MEETING 3PM";
const url = `http://localhost:1420/?fps&summon=${encodeURIComponent(title)}`;
const outDir = "screenshots";
const port = 9333;
mkdirSync(outDir, { recursive: true });

const proc = spawn(chrome, [
  "--headless=new",
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${mkdtempSync(join(tmpdir(), "belfry-cdp-"))}`,
  "--window-size=1920,1080",
  "--hide-scrollbars",
  "--autoplay-policy=no-user-gesture-required",
  "about:blank",
]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200);
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    target = list.find((t) => t.type === "page");
  } catch {}
}
if (!target) throw new Error("Chrome did not start");

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let nextId = 1;
const pending = new Map();
ws.addEventListener("message", (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, (m) => (m.error ? reject(new Error(m.error.message)) : resolve(m.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expr) =>
  (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result.value;
const shot = async (name) => {
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, name), Buffer.from(data, "base64"));
  console.log("saved", name);
};

await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url });
await sleep(1500);
await shot("1-converging.png");
await sleep(3500);
await shot("2-formed.png");

const fps = await evaluate(`new Promise((res) => {
  let n = 0; const t0 = performance.now();
  const f = (t) => { n++; if (t - t0 < 2000) requestAnimationFrame(f); else res(n * 1000 / (t - t0)); };
  requestAnimationFrame(f);
})`);
const bats = await evaluate(`document.querySelector('.fps')?.textContent`);
const coverage = await evaluate(`(() => {
  const c = document.querySelector('.swarm-canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let opaque = 0, see = 0; for (let i = 3; i < d.length; i += 4) { if (d[i] === 255) opaque++; else if (d[i] < 200) see++; }
  const n = d.length / 4; return { opaquePct: (100 * opaque / n).toFixed(2), seeThroughPct: (100 * see / n).toFixed(3) };
})()`);
console.log("curtain coverage:", coverage);
console.log(`rAF rate while formed: ${fps.toFixed(1)} fps (overlay: ${bats})`);

const clicked = await evaluate(`(() => { const b = [...document.querySelectorAll('.spectral-btn')].find(b => b.textContent === 'Done'); b?.click(); return !!b; })()`);
console.log("clicked Done:", clicked);
await sleep(700);
await shot("3-dispersing.png");
await sleep(3500);
await shot("4-back-in-notch.png");
console.log("swarm state:", await evaluate(`(() => { const s = window.__swarm; if (!s) return null;
  let vis = 0, far = 0; for (let i = 0; i < s.n; i++) { if (s.alpha[i] > 0.02) { vis++; if (Math.hypot(s.x[i]-s.notch.x, s.y[i]-s.notch.y) > 120) far++; } }
  return { phase: s.phase, phaseTime: s.phaseTime.toFixed(2), visible: vis, far }; })()`));
const left = await evaluate(`document.querySelector('.swarm-buttons') === null && document.querySelector('.swarm-box') === null`);
console.log("swarm cleaned up:", left);

ws.close();
proc.kill();
process.exit(0);
