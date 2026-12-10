// Wall-clock behaviour in the real animation loop (no scripted clock): transplant, controller toggle, big blast button, scribble.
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
let id = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const cdp = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.result.exceptionDetails) return { EVAL_ERROR: (r.result.exceptionDetails.exception?.description || "").slice(0, 500) }; return r.result.result.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await cdp("Page.enable"); await cdp("Runtime.enable");
await cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
await cdp("Page.navigate", { url: base + "/index.html" });
for (let i = 0; i < 100; i++) { if (await ev("!!(window.__demo && Object.keys(window.__demo.home).length === 1)")) break; await sleep(100); }
await sleep(1500);
const sample = () => ev(`(() => { const d = window.__demo, S = d.S, t = document.getElementById("toast"); return { t: +d.clock().toFixed(1), mode: S.mode, org: S.org, steps: S.stepsSinceSeed, vital: +S.vital.toFixed(2), dis: document.getElementById("transplantBtn").disabled, toast: t.classList.contains("show") ? t.textContent.slice(0, 22) : "", seg: document.getElementById("controller").dataset.state, ctrl: S.ctrl }; })()`);
const out = { start: await sample() };
await ev(`document.getElementById("transplantBtn").click()`);
out.transplant = [];
for (let i = 0; i < 11; i++) { await sleep(500); out.transplant.push(await sample()); }
await ev(`document.querySelector('#controller [data-ctrl="on"]').click()`);
out.controllerOn = [];
for (let i = 0; i < 6; i++) { await sleep(500); out.controllerOn.push(await sample()); }
await ev(`document.getElementById("bigBlastBtn").click()`);
out.bigBlast = [];
for (let i = 0; i < 6; i++) { await sleep(500); out.bigBlast.push(await sample()); }
await ev(`(() => { const c = document.getElementById("gl"); let i = 0; window.__scrib = setInterval(() => { c.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, pointerType: "mouse", clientX: 620 + Math.random() * 220, clientY: 300 + Math.random() * 260, bubbles: true })); }, 16); return 1; })()`);
out.scribble = [];
for (let i = 0; i < 6; i++) { await sleep(500); out.scribble.push(await sample()); }
await ev("clearInterval(window.__scrib)");
out.afterScribble = [];
for (let i = 0; i < 8; i++) { await sleep(500); out.afterScribble.push(await sample()); }
out.err = await ev("window.__err");
const row = (s) => `${String(s.t).padStart(6)}s ${s.org}/${s.mode} st ${String(s.steps).padStart(4)} v ${s.vital} ${s.dis ? "btn-off" : "btn-on "} ${s.seg} ${s.toast ? "TOAST:" + s.toast : ""}`;
console.log("start:        " + row(out.start));
console.log("-- transplant --"); out.transplant.forEach((s) => console.log(row(s)));
console.log("-- 'Controller on' (a live switch: nothing else happens) --"); out.controllerOn.forEach((s) => console.log(row(s)));
console.log("-- 'Test big blast' --"); out.bigBlast.forEach((s) => console.log(row(s)));
console.log("-- scribble, controller on --"); out.scribble.forEach((s) => console.log(row(s)));
console.log("-- after --"); out.afterScribble.forEach((s) => console.log(row(s)));
console.log("err: " + JSON.stringify(out.err));
ws.close(); chrome.kill("SIGKILL"); try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch {}; process.exit(0);   // do not leave the browser profile behind
