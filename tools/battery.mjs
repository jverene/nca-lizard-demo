// Outcome battery for one page configuration (scripted clock).  node battery.mjs <base> "<query>" "<label>"
import { open, sleep } from "./harness.mjs";
const [base, query = "", label = query || "default"] = process.argv.slice(2);
const p = await open(base + "/index.html?manual=1" + (query ? "&" + query : ""));
await sleep(600);
const r = await p.ev(`(() => {
  const d = window.__demo, S = d.S, gl = document.getElementById("gl");
  const adv = (sec) => d.advance(sec);
  const v = () => +S.vital.toFixed(3);
  const pe = (type, x, y, pt = "mouse") => gl.dispatchEvent(new PointerEvent(type, { pointerId: pt === "mouse" ? 1 : 7, pointerType: pt, clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: true }));
  let reborn = 0;                                     // counted through the step counter going backwards once grown
  const fresh = () => { document.querySelector("#resetBtn").click(); adv(3.5); S.lastActivity = d.clock(); };
  const W = {
    blast1: () => { pe("pointerdown", 720, 414); pe("pointerup", 720, 414); adv(6); },
    blast2: () => { pe("pointerdown", 720, 414); pe("pointerup", 720, 414); adv(0.6); pe("pointerdown", 600, 250); pe("pointerup", 600, 250); adv(10); },
    trenchBlast: () => { pe("pointermove", 560, 330); d.advance(1/60); for (let i = 1; i <= 15; i++) { pe("pointermove", 560 + i * 24, 330 + i * 10); d.advance(1/60); } pe("pointerleave", 560, 330); adv(3); pe("pointerdown", 720, 414); pe("pointerup", 720, 414); adv(10); },
    scrib30: () => { for (let i = 0; i < 30; i++) { pe("pointermove", 600 + Math.random() * 300, 250 + Math.random() * 350); d.advance(1/60); } adv(10); },
    touch: () => { pe("pointerdown", 700, 400, "touch"); for (let i = 1; i <= 20; i++) { pe("pointermove", 700 + i * 9, 400 + i * 4, "touch"); d.advance(1/60); } pe("pointerup", 880, 480, "touch"); adv(0.3); pe("pointerdown", 720, 414, "touch"); pe("pointerup", 720, 414, "touch"); adv(10); },
  };
  const out = { label: ${JSON.stringify(label)} };
  for (const [name, fn] of Object.entries(W)) {
    const fin = []; let deaths = 0;
    for (let i = 0; i < 12; i++) {
      fresh(); let last = S.stepsSinceSeed, died = false; fn();
      if (S.stepsSinceSeed < last) { died = true; }          // the counter was reset: wiped out, overgrown or stunted
      fin.push(v()); if (died) deaths++;
    }
    fin.sort((a, b) => a - b);
    out[name] = { healed: fin.filter((x) => x >= 0.93).length + "/12", min: fin[0], med: fin[6], deaths };
  }
  out.err = window.__err;
  return out; })()`);
if (r.EVAL_ERROR) { console.log(label, JSON.stringify(r)); } else console.log(label.padEnd(22), Object.entries(r).filter(([k]) => !["label", "err"].includes(k)).map(([k, x]) => typeof x === "object" ? `${k}: healed ${x.healed} min ${x.min} med ${x.med} deaths ${x.deaths}` : `${k}: ${JSON.stringify(x)}`).join(" | "), "| err", r.err);
if (p.logs.length) console.log("logs:", p.logs.slice(0, 3));
p.close(); process.exit(0);
