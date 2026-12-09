// Unattended behaviour for one page configuration: node idletest.mjs <base> "<query>" "<label>"
import { open, sleep } from "./harness.mjs";
const [base, query = "", label = query || "default"] = process.argv.slice(2);
const p = await open(base + "/index.html?manual=1" + (query ? "&" + query : ""));
await sleep(600);
const r = await p.ev(`(() => {
  const d = window.__demo, S = d.S, adv = (sec) => d.advance(sec), v = () => +S.vital.toFixed(3), toastEl = document.getElementById("toast");
  document.querySelector("#resetBtn").click(); adv(3.5); toastEl.classList.remove("show"); S.lastActivity = d.clock() - 15;
  let mn = 9, mx = 0, resets = 0, last = S.stepsSinceSeed; const events = [], t0 = d.clock(); let lastAt = S.lastAttract;
  for (let j = 0; j < 480; j++) {
    adv(0.5); mn = Math.min(mn, v()); mx = Math.max(mx, v());
    if (S.lastAttract !== lastAt) { lastAt = S.lastAttract; events.push([Math.round(d.clock() - t0), toastEl.classList.contains("show") ? "R" : "B"]); }
    if (S.stepsSinceSeed < last) resets++; last = S.stepsSinceSeed;
  }
  return { label: ${JSON.stringify(label)}, minutes: 4, minVital: +mn.toFixed(2), maxVital: +mx.toFixed(2), resets, events: events.length, sample: events.slice(0, 40).map((e) => e[0] + e[1]).join(" "), final: v(), org: S.org, err: window.__err }; })()`);
console.log(JSON.stringify(r));
p.close(); process.exit(0);
