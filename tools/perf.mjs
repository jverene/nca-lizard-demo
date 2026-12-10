// Frame-pacing measurement of the live demo in headless Chrome (real engine, no test flags).
// usage: node perf.mjs <url> [seconds] [scenario]
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [url, secsArg = "8", scenario = "idle", wArg = "1440", hArg = "900", dprArg = "2"] = process.argv.slice(2);
const secs = parseFloat(secsArg), W = +wArg, H = +hArg, DPR = +dprArg;
const profile = process.env.NCA_PERF_PROFILE || mkdtempSync(join(tmpdir(), "nca-perf-"));   // reuse a dir to measure a warm shader cache
const chrome = spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check",
   "--window-size=1440,900", "--hide-scrollbars", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const port = await new Promise((res, rej) => {
  let buf = ""; const t0 = Date.now();
  chrome.stderr.on("data", (d) => { buf += d; const m = buf.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//); if (m) res(+m[1]); });
  chrome.on("exit", (c) => rej(new Error("chrome exited " + c)));
  setTimeout(() => rej(new Error("chrome did not start: " + buf.slice(0, 400))), 15000);
});
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = targets.find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const cdp = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expression) => {
  const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500));
  return r.result.result.value;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = { url, viewport: [W, H, DPR], scenario };
try {
  await cdp("Page.enable"); await cdp("Runtime.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: DPR, mobile: false });
  const navT0 = Date.now();
  await cdp("Page.navigate", { url });
  for (;;) { if (await evaluate("!!window.__demo || !!window.__err")) break; if (Date.now() - navT0 > 20000) throw new Error("page never became ready"); await sleep(40); }
  out.readyMs = Date.now() - navT0;                      // navigation -> script ran its first statement past setup
  out.timeline = await evaluate(`(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const marks = Object.fromEntries(performance.getEntriesByType("mark").filter((m) => m.name.startsWith("nca:")).map((m) => [m.name, Math.round(m.startTime)]));
    const res = performance.getEntriesByType("resource").filter((r) => /nca-weights|sw\.js/.test(r.name)).map((r) => [r.name.split("/").pop(), Math.round(r.startTime), Math.round(r.responseEnd), r.transferSize]);
    const paint = Object.fromEntries(performance.getEntriesByType("paint").map((m) => [m.name, Math.round(m.startTime)])); return { marks, paint, weights: res }; })()`);
  await sleep(3200);
  out.env = await evaluate(`(() => { const gl = document.getElementById("gl").getContext("webgl2"); const e = gl.getExtension("WEBGL_debug_renderer_info");
    return { renderer: e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), canvas: [gl.canvas.width, gl.canvas.height],
             err: window.__err, dpr: devicePixelRatio, vis: document.visibilityState }; })()`);
  // frame recorder + CPU cost of the page's own loop (wrapped, not replaced)
  await evaluate(`(() => { window.__ft = []; window.__cost = [];
    const d = window.__demo; let last = performance.now();
    (function f(t) { window.__ft.push(t); requestAnimationFrame(f); })(); return 1; })()`);
  if (scenario === "transplant") { await sleep(300); await evaluate(`document.getElementById("transplantBtn").click()`); }
  if (scenario === "scribble") {
    await evaluate(`(() => { const c = document.getElementById("gl"); let i = 0; window.__scrib = setInterval(() => {
      const x = 600 + 180 * Math.cos(i * 0.9), y = 420 + 140 * Math.sin(i * 1.3);
      if (i++ % 2) c.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, pointerType: "mouse", clientX: x, clientY: y, bubbles: true }));
      else c.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, pointerType: "mouse", clientX: x + 40, clientY: y + 30, bubbles: true })); }, 16); return 1; })()`);
  }
  const m0 = await evaluate("window.__demo.S.stepsSinceSeed");
  const t0 = await evaluate("performance.now()");
  await sleep(secs * 1000);
  const fin = await evaluate(`(() => { const S = window.__demo.S; return { steps: S.stepsSinceSeed, vital: +S.vital.toFixed(2), frames: window.__ft.length,
      hud: document.getElementById("dbg").textContent, err: window.__err, stop: performance.now() }; })()`);
  if (scenario === "scribble") await evaluate("clearInterval(window.__scrib)");
  out.stepsPerSec = +((fin.steps - m0) / secs).toFixed(1);
  out.vital = fin.vital; out.err = fin.err || out.env.err;
  out.marksEnd = await evaluate("Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('nca:')).map((m) => [m.name.replace('nca:', ''), Math.round(m.startTime)]))");
  const ft = await evaluate("window.__ft");
  const inWindow = ft.filter((t) => t <= fin.stop);      // only frames inside the measured window: the harness reads the page after it
  const iv = inWindow.slice(3).map((t, i) => t - inWindow[i + 2]);   // the first timestamps after installation are not wall-clock
  out.longFrames = iv.map((x, i) => [Math.round((inWindow[i + 3] - t0) / 100) / 10, Math.round(x)]).filter((q) => q[1] > 20);   // [seconds into the window, ms]
  iv.sort((a, b) => a - b);
  const q = (p) => +iv[Math.min(iv.length - 1, Math.floor(p * iv.length))].toFixed(2);
  out.frames = inWindow.length; out.fps = +(iv.filter((x) => x > 0.5).length / ((fin.stop - t0) / 1000)).toFixed(1);   // per second of the window actually measured
  out.frameMs = { median: q(0.5), p95: q(0.95), p99: q(0.99), max: +iv[iv.length - 1].toFixed(1) };
  out.over = { "20ms": iv.filter((x) => x > 20).length, "34ms": iv.filter((x) => x > 34).length, "100ms": iv.filter((x) => x > 100).length };
} catch (e) { out.error = String(e && e.message || e); }
ws.close(); chrome.kill("SIGKILL");
if (!process.env.NCA_PERF_PROFILE) try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch {};   // a reused profile (warm shader cache) is kept
console.log(JSON.stringify(out));
process.exit(0);
