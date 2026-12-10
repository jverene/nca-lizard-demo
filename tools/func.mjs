// Functional suite for the live demo, scripted clock (?manual=1), run in headless Chrome.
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
let id = 0; const pending = new Map(); const logs = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else if (m.method === "Runtime.exceptionThrown") logs.push("EXC " + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 400)); };
const cdp = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const pageEval = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.result.exceptionDetails) return { EVAL_ERROR: (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text).slice(0, 900) }; return r.result.result.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const scoped = (body) => pageEval("(() => { " + LIB + "\nreturn (" + body + ");\n})()");
const LIB = `
  const d = window.__demo, S = d.S, $ = (s) => document.querySelector(s);
  const toastEl = document.getElementById("toast");
  const click = (s) => $(s).click();
  const adv = (sec) => { for (let e = 0; e < sec - 1e-9; e += 1) d.advance(Math.min(1, sec - e)); };
  const v = () => +S.vital.toFixed(3);
  const toast = () => toastEl.classList.contains("show") ? toastEl.textContent : "";
  const untoast = () => toastEl.classList.remove("show");
  const pe = (type, x, y, pt = "mouse") => document.getElementById("gl").dispatchEvent(new PointerEvent(type, { pointerId: pt === "mouse" ? 1 : 7, pointerType: pt, clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: true }));
  const key = (k) => dispatchEvent(new KeyboardEvent("keydown", { key: k }));
  // world (48, 48) sits at css (720, 414) in this viewport
`;
await cdp("Page.enable"); await cdp("Runtime.enable");
await cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
const out = {};
// ---------- 1. GPU check against the export reference ----------
await cdp("Page.navigate", { url: base + "/index.html?verify=1&manual=1" });
await sleep(3500);
out.verify = await pageEval("window.__verify ? Object.fromEntries(Object.entries(window.__verify).map(([k, v]) => [k, v.pass ? 'pass' : 'FAIL'])) : { err: window.__err }");
// ---------- functional scenarios on the scripted clock ----------
await cdp("Page.navigate", { url: base + "/index.html?manual=1" });
await sleep(2500);
out.ready = await scoped(`({ err: window.__err, home: Object.keys(d.home), healthy: d.healthy, steps: S.stepsSinceSeed, seedDot: !!document.getElementById("seedDot"), ctrl: S.ctrl, seg: $("#controller").dataset.state })`);
out.controllerAndBlast = await scoped(`(() => {
  const one = (on) => {
    click('#controller [data-ctrl="' + (on ? "on" : "off") + '"]');
    const a = { st: S.stepsSinceSeed, ctrl: S.ctrl, seg: $("#controller").dataset.state, toast: toast() };   // a live switch: the step counter does not move
    const g0 = S.ghostT0; adv(6); const idle6s = { st: S.stepsSinceSeed, autoBlast: S.ghostT0 > 0 && S.ghostT0 !== g0 };   // and nothing fires on its own
    click("#bigBlastBtn");
    const b = { st: S.stepsSinceSeed, ghost: S.ghostT0 > 0, toast: toast(), mod: d.mod().map((x) => +x.toFixed(4)) };
    adv(0.15); const justAfter = v(); adv(1); const healed1s = v(); adv(3);
    return { start: a, idle6s, blast: b, justAfter, healed1s, later: v() };
  };
  const off = one(false); const on = one(true); return { off, on }; })()`);
out.transplant = await scoped(`(() => { const rows = []; for (let i = 0; i < 6; i++) { click("#resetBtn"); adv(3.5); click("#transplantBtn"); const t0 = { org: S.org, mode: S.mode, dis: $("#transplantBtn").disabled, toast: toast() }; adv(1.2); const v1 = v(); adv(1.5); const v2 = v(); adv(1.6); const ended = { mode: S.mode, org: S.org, dis: $("#transplantBtn").disabled, toast: toast() }; adv(3); rows.push({ t0: t0.org + "/" + t0.mode + "/disabled=" + t0.dis, v_at_1p2s: v1, v_at_2p7s: v2, ended, after: v() }); } return rows; })()`);
out.scribble = await scoped(`(() => { click("#resetBtn"); adv(3.5); const before = v(); for (let i = 0; i < 90; i++) { pe("pointermove", 600 + Math.random() * 300, 250 + Math.random() * 350); d.advance(1 / 60); } const after = v(); adv(2.5); const mid = { v: v(), toast: toast() }; adv(4); return { before, rightAfter: after, mid, later: { v: v(), st: S.stepsSinceSeed } }; })()`);
out.trenchAndBlast = await scoped(`(() => { click("#resetBtn"); adv(3.5); pe("pointermove", 560, 330); d.advance(1 / 60); const tr = []; for (let i = 1; i <= 15; i++) { pe("pointermove", 560 + i * 24, 330 + i * 10); d.advance(1 / 60); } pe("pointerleave", 560, 330); d.advance(0.05); tr.push({ afterTrench: v(), lesion: +d.lesion().toFixed(2) }); adv(3); tr.push({ healed3s: v() }); pe("pointerdown", 720, 414); pe("pointerup", 720, 414); d.advance(0.25); tr.push({ afterBlast: v() }); adv(3); tr.push({ healed3s: v() }); return tr; })()`);
out.touch = await scoped(`(() => { click("#resetBtn"); adv(3.5); const r = { before: v() }; pe("pointerdown", 700, 400, "touch"); for (let i = 1; i <= 20; i++) { pe("pointermove", 700 + i * 9, 400 + i * 4, "touch"); d.advance(1 / 60); } adv(0.25); r.carved = v(); pe("pointerup", 880, 480, "touch"); adv(2.5); r.healed = v(); pe("pointerdown", 720, 414, "touch"); pe("pointerup", 720, 414, "touch"); d.advance(0.25); r.afterTap = v(); adv(3); r.healed2 = v(); return r; })()`);
out.keysAndHelp = await scoped(`(() => { const o = {}; click("#resetBtn"); const c0 = S.ctrl; key("c"); o.kc = "ctrl " + c0 + " -> " + S.ctrl; key("b"); o.kb = "blast fired=" + (S.ghostT0 > 0); key("t"); o.kt = S.mode + "/disabled=" + $("#transplantBtn").disabled + "/" + $("#bigBlastBtn").disabled; key("r"); o.kr = S.mode + "/steps=" + S.stepsSinceSeed + "/disabled=" + ($("#transplantBtn").disabled || $("#bigBlastBtn").disabled); click("#helpBtn"); o.help = S.helpOpen + "/" + !$("#help").hidden + "/" + $("#help").classList.contains("show") + "/focus=" + document.activeElement.id; const c1 = S.ctrl; key("c"); o.keyWhileHelp = "ctrl unchanged=" + (S.ctrl === c1); key("Escape"); o.afterEsc = S.helpOpen + "/focus=" + document.activeElement.id; adv(1); return o; })()`);
out.idle = await scoped(`(() => { click('#controller [data-ctrl="on"]'); untoast(); const rows = []; let resets = 0, last = S.stepsSinceSeed; for (let j = 0; j < 46; j++) { adv(2.5); if (S.stepsSinceSeed < last) resets++; last = S.stepsSinceSeed; if (j % 8 === 7 || !S.ctrl) rows.push({ t: Math.round(d.clock()), st: S.stepsSinceSeed, v: v(), ctrl: S.ctrl, seg: $("#controller").dataset.state }); } return { resets, rows, err: window.__err }; })()`);
out.idleAttract = await scoped(`(() => { click("#resetBtn"); S.lastActivity = d.clock() - 15; untoast(); let mn = 9, mx = 0, resets = 0, last = S.stepsSinceSeed; const toasts = new Set(); for (let j = 0; j < 28; j++) { adv(2.5); mn = Math.min(mn, v()); mx = Math.max(mx, v()); if (S.stepsSinceSeed < last) resets++; last = S.stepsSinceSeed; if (toast()) toasts.add(toast()); } return { minVital: +mn.toFixed(2), maxVital: +mx.toFixed(2), resets, toasts: [...toasts], v: v(), cx: +S.cx.toFixed(1), cy: +S.cy.toFixed(1) }; })()`);
out.endErr = await pageEval("window.__err");
out.logs = logs;
console.log(JSON.stringify(out, null, 1));
ws.close(); chrome.kill("SIGKILL"); try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch {}; process.exit(0);   // do not leave the browser profile behind
