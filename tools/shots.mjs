// Real screenshots of the shipped page in headless Chrome (DOM overlay included).
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const base = process.argv[2], dir = fileURLToPath(new URL("./shots", import.meta.url));   // usage: node shots.mjs http://127.0.0.1:8765
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function session(w, h, dpr, fn) {
  const profile = mkdtempSync(join(tmpdir(), "nca-perf-"));
  const chrome = spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--window-size=1440,900", "--hide-scrollbars", "--force-device-scale-factor=1", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const port = await new Promise((res, rej) => { let buf = ""; chrome.stderr.on("data", (d) => { buf += d; const m = buf.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//); if (m) res(+m[1]); }); setTimeout(() => rej(new Error("no chrome")), 15000); });
  const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const cdp = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.result.exceptionDetails) return { EVAL_ERROR: (r.result.exceptionDetails.exception?.description || "").slice(0, 300) }; return r.result.result.value; };
  await cdp("Page.enable"); await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dpr, mobile: false });
  const shot = async (name) => { const r = await cdp("Page.captureScreenshot", { format: "png"}); writeFileSync(join(dir, name + ".png"), Buffer.from(r.result.data, "base64")); };
  await fn({ ev, shot, cdp });
  ws.close(); chrome.kill("SIGKILL");
}
await session(1440, 900, 2, async ({ ev, shot, cdp }) => {
  await cdp("Page.navigate", { url: base + "/index.html?debug=1" });
  await sleep(900); await shot("01_loading_0.9s");              // still starting up or just seeded
  await sleep(1500); await shot("02_growing_2.4s");
  await sleep(3500); await shot("03_grown_6s");
  // a slow drag through the torso: cursor ring + trench
  await ev(`(() => { const c = document.getElementById("gl"); let i = 0; window.__drag = setInterval(() => { const f = i++ / 40; c.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, pointerType: "mouse", clientX: 520 + 420 * f, clientY: 330 + 150 * f, bubbles: true })); }, 16); return 1; })()`);
  await sleep(520); await shot("04_trench_mid-drag");
  await sleep(700); await ev("clearInterval(window.__drag)"); await shot("05_trench_healing_0.7s_after");
  await sleep(1500);
  await ev(`(() => { const c = document.getElementById("gl"); for (const t of ["pointerdown", "pointerup"]) c.dispatchEvent(new PointerEvent(t, { pointerId: 1, pointerType: "mouse", clientX: 720, clientY: 414, bubbles: true })); return 1; })()`);
  await sleep(140); await shot("06_blast_ring_0.14s");
  await sleep(2500); await shot("07_after_blast_2.6s");
  // "No channels" toggle: regrow, then the demo amputation
  await ev(`document.querySelector('#childhood [data-child="none"]').click()`);
  await sleep(3550); await shot("08_no_channels_amputation");
  await sleep(4000); await shot("09_no_channels_4s_later");
  // transplant
  await ev(`document.querySelector('#childhood [data-child="random"]').click()`); await sleep(4600);
  await ev(`document.getElementById("transplantBtn").click()`); await sleep(450); await shot("10_transplant_0.45s");
  await sleep(1150); await shot("11_transplant_1.6s");
  await sleep(1300); await shot("12_transplant_2.9s");
  await sleep(3200); await shot("13_transplant_ended_0.7s_ago");
  await ev(`document.getElementById("helpBtn").click()`); await sleep(500); await shot("14_help_card");
  console.log("err:", JSON.stringify(await ev("window.__err")));
});
await session(390, 844, 3, async ({ ev, shot, cdp }) => {
  await cdp("Page.navigate", { url: base + "/index.html" }); await sleep(5500); await shot("20_phone_portrait");
});
await session(844, 390, 3, async ({ ev, shot, cdp }) => {
  await cdp("Page.navigate", { url: base + "/index.html" }); await sleep(5500); await shot("21_phone_landscape");
});
process.exit(0);
