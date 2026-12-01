// Evaluates an expression in the running Belfry WebView2 over CDP and prints
// console messages for a few seconds. Start the app with:
//   $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9223'; npx tauri dev
// Usage: node scripts/webview-eval.mjs "<expression>" [listenMs]

const port = 9223;
const expr = process.argv[2] ?? "document.title";
const listenMs = Number(process.argv[3] ?? 0);

const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const target = list.find((t) => t.type === "page");
if (!target) throw new Error("no page target");
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0;
const pending = new Map();
ws.addEventListener("message", (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) return pending.get(m.id)(m), pending.delete(m.id);
  if (m.method === "Runtime.consoleAPICalled") {
    const age = ((Date.now() - m.params.timestamp) / 1000).toFixed(1);
    console.log(`[console.${m.params.type} ${age}s ago]`, m.params.args.map((a) => a.value ?? a.description).join(" "));
  }
  if (m.method === "Runtime.exceptionThrown") console.log("[exception]", m.params.exceptionDetails.exception?.description);
});
const send = (method, params = {}) =>
  new Promise((res) => {
    pending.set(++id, res);
    ws.send(JSON.stringify({ id, method, params }));
  });
await send("Runtime.enable");
const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
console.log(JSON.stringify(r.result?.result?.value ?? r.result?.exceptionDetails ?? r, null, 2));
await new Promise((r) => setTimeout(r, listenMs));
ws.close();
process.exit(0);
