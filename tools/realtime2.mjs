// Wall-clock healing timeline for the robust lizard in the real animation loop.
import { open, sleep } from "./harness.mjs";
const p = await open(process.argv[2] + "/index.html");
const ev = p.ev;
for (let i = 0; i < 100; i++) { if (await ev("!!(window.__demo && Object.keys(window.__demo.home).length === 3 && window.__demo.S.stepsSinceSeed > 200)")) break; await sleep(100); }
const sample = () => ev(`(() => { const d = window.__demo, S = d.S, t = document.getElementById("toast"); return [+S.vital.toFixed(2), t.classList.contains("show") ? t.textContent.slice(0, 11) : "", S.stepsSinceSeed]; })()`);
const run = async (label, setup, secs) => {
  await ev(setup); const row = [];
  for (let i = 0; i < secs; i++) { await sleep(500); const s = await sample(); row.push(s[0] + (s[1] ? "" : "")); }
  const toasts = new Set(); const s = await sample(); if (s[1]) toasts.add(s[1]);
  console.log(label.padEnd(26), "vital every 0.5 s:", row.join(" "));
};
const scribble = (x0, y0, x1, y1, n, ms) => `(() => { const c = document.getElementById("gl"); let i = 0; const id = setInterval(() => { const f = i / ${n}; c.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, pointerType: "mouse", clientX: ${x0} + (${x1} - ${x0}) * f, clientY: ${y0} + (${y1} - ${y0}) * f, bubbles: true })); if (i++ >= ${n}) { clearInterval(id); c.dispatchEvent(new PointerEvent("pointerleave", { pointerId: 1, pointerType: "mouse", clientX: 5, clientY: 5, bubbles: true })); } }, ${ms}); return 1; })()`;
const blast = (x, y) => `(() => { const c = document.getElementById("gl"); for (const type of ["pointerdown", "pointerup"]) c.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: "mouse", clientX: ${x}, clientY: ${y}, bubbles: true })); return 1; })()`;
console.log("start:", JSON.stringify(await sample()));
await run("trench (0.5 s drag)", scribble(560, 330, 920, 480, 30, 16), 20);
await run("blast x1", blast(720, 414), 16);
await run("blast x2 (1 s apart)", blast(720, 414) + "; setTimeout(() => {" + blast(600, 250) + "}, 1000)", 24);
await run("transplant, then 5 s", `document.getElementById("transplantBtn").click()`, 10);
console.log("err:", JSON.stringify(await ev("window.__err")), "| logs:", JSON.stringify(p.logs));
p.close(); process.exit(0);
