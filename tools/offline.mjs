// Offline test: visit once (service worker installs), reload under its control, then cut the network and load again.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const base = process.argv[2];
const profile = mkdtempSync(join(tmpdir(), "nca-perf-"));
const chrome = spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--window-size=1440,900", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const port = await new Promise((res, rej) => { let buf = ""; chrome.stderr.on("data", (d) => { buf += d; const m = buf.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//); if (m) res(+m[1]); }); setTimeout(() => rej(new Error("no chrome")), 15000); });
const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pending = new Map(); const served = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else if (m.method === "Network.responseReceived") served.push([m.params.response.url.split("/").slice(-1)[0], m.params.response.fromServiceWorker]); };
const cdp = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.result.exceptionDetails) return { EVAL_ERROR: (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text).slice(0, 600) }; return r.result.result.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const state = () => evaluate(`(() => { const d = window.__demo; return { demo: !!d, err: window.__err, controlled: !!navigator.serviceWorker.controller, onLine: navigator.onLine,
  baked: window.__baked || null, marks: Object.fromEntries(performance.getEntriesByType("mark").filter((m) => m.name === "nca:first-loop" || m.name === "nca:compiled").map((m) => [m.name.replace("nca:", ""), Math.round(m.startTime)])) }; })()`);
await cdp("Page.enable"); await cdp("Runtime.enable"); await cdp("Network.enable");
const out = {};
await cdp("Page.navigate", { url: base + "/index.html?visit=1" });
for (let i = 0; i < 100; i++) { if (await evaluate("!!(navigator.serviceWorker.controller || window.__err)")) break; await sleep(100); }
out.firstVisit = Object.assign(await state(), { cache: await evaluate("caches.keys().then((k) => Promise.all(k.map((n) => caches.open(n).then((c) => c.keys().then((q) => q.map((x) => x.url.split('/').slice(-1)[0])))))).then((a) => a.flat())") });
await cdp("Page.navigate", { url: base + "/index.html?visit=2" });     // controlled by the worker now
await sleep(2500);
out.secondVisitOnline = await state();
await cdp("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
await cdp("Page.navigate", { url: base + "/index.html?visit=3&offline=1" });   // the network is gone; only the cache can answer
await sleep(3000);
out.offline = await state();
out.offlineSteps = await evaluate("window.__demo ? window.__demo.S.stepsSinceSeed : null");
await sleep(1500);
out.offlineStepsLater = await evaluate("window.__demo ? window.__demo.S.stepsSinceSeed : null");   // the lizard keeps living with no network
await cdp("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
out.served = served;
console.log(JSON.stringify(out, null, 1));
ws.close(); chrome.kill("SIGKILL"); try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch {}; process.exit(0);   // do not leave the browser profile behind
