// Per-step and per-frame GPU cost (synchronised with a 1-pixel readback) for both weight paths.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const url = process.argv[2];
const profile = mkdtempSync(join(tmpdir(), "nca-perf-"));
const chrome = spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--window-size=1440,900", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const port = await new Promise((res, rej) => { let buf = ""; chrome.stderr.on("data", (d) => { buf += d; const m = buf.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//); if (m) res(+m[1]); }); setTimeout(() => rej(new Error("no chrome: " + buf.slice(0, 300))), 15000); });
const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const cdp = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600)); return r.result.result.value; };
await cdp("Page.enable");
await cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
await cdp("Page.navigate", { url });
for (let i = 0; ; i++) { if (await evaluate("!!window.__demo && Object.keys(window.__demo.home).length === 1")) break; if (i > 300) throw new Error("not ready"); await new Promise((r) => setTimeout(r, 50)); }
const r = await evaluate(`(() => {
  const d = window.__demo, gl = document.getElementById("gl").getContext("webgl2");
  const save = d.snap();                                  // do not disturb the live state
  const px = new Uint8Array(4), pf = new Float32Array(4);
  const syncDraw = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const out = { baked: window.__baked, marks: Object.fromEntries(performance.getEntriesByType("mark").map((m) => [m.name.replace("nca:", ""), Math.round(m.startTime)])) };
  for (const k of Object.keys(d.org)) {
    d.put(d.home[k]);
    for (let i = 0; i < 10; i++) d.stepOrg(d.org[k]); d.flush();
    const t0 = performance.now(); for (let i = 0; i < 120; i++) d.stepOrg(d.org[k]); d.flush();
    out["step_" + k] = +((performance.now() - t0) / 120).toFixed(3);
  }
  d.put(save);
  for (let i = 0; i < 5; i++) { d.draw(performance.now() / 1000); syncDraw(); }
  const t1 = performance.now(); for (let i = 0; i < 60; i++) { d.draw(performance.now() / 1000); syncDraw(); }
  out.drawMs = +((performance.now() - t1) / 60).toFixed(3);
  out.canvas = [gl.canvas.width, gl.canvas.height]; out.homeMs = Math.round(performance.getEntriesByType("mark").find((m) => m.name === "nca:home").startTime);
  out.glErr = gl.getError();
  return out; })()`);
console.log(JSON.stringify(r));
ws.close(); chrome.kill("SIGKILL"); try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch {}; process.exit(0);   // do not leave the browser profile behind
