// Outcome battery for one page configuration (scripted clock).
// node battery.mjs <base> "<query>" "<label>" [on]      ("on": the lizard's own controller is running)
import { open, sleep } from "./harness.mjs";
const [base, query = "", label = query || "default", ctrlArg] = process.argv.slice(2);
const CTRL = ctrlArg === "on";
const p = await open(base + "/index.html?manual=1" + (query ? "&" + query : ""));
await sleep(600);
const r = await p.ev(`(() => {
  const d = window.__demo, S = d.S, gl = document.getElementById("gl");
  const adv = (sec) => d.advance(sec);
  const v = () => +S.vital.toFixed(3);
  const pe = (type, x, y, pt = "mouse") => gl.dispatchEvent(new PointerEvent(type, { pointerId: pt === "mouse" ? 1 : 7, pointerType: pt, clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: true }));
  ${CTRL ? `document.querySelector('#controller [data-ctrl="on"]').click(); adv(3.6);` : ``}
  const fresh = () => { document.querySelector("#resetBtn").click(); adv(3.5); S.lastActivity = d.clock(); };
  const W = {
    blast1: () => { pe("pointerdown", 720, 414); pe("pointerup", 720, 414); adv(6); },
    blast2: () => { pe("pointerdown", 720, 414); pe("pointerup", 720, 414); adv(0.6); pe("pointerdown", 600, 250); pe("pointerup", 600, 250); adv(10); },
    trenchBlast: () => { pe("pointermove", 560, 330); d.advance(1/60); for (let i = 1; i <= 15; i++) { pe("pointermove", 560 + i * 24, 330 + i * 10); d.advance(1/60); } pe("pointerleave", 560, 330); adv(3); pe("pointerdown", 720, 414); pe("pointerup", 720, 414); adv(10); },
    scrib30: () => { for (let i = 0; i < 30; i++) { pe("pointermove", 600 + Math.random() * 300, 250 + Math.random() * 350); d.advance(1/60); } adv(10); },
    touch: () => { pe("pointerdown", 700, 400, "touch"); for (let i = 1; i <= 20; i++) { pe("pointermove", 700 + i * 9, 400 + i * 4, "touch"); d.advance(1/60); } pe("pointerup", 880, 480, "touch"); adv(0.3); pe("pointerdown", 720, 414, "touch"); pe("pointerup", 720, 414, "touch"); adv(10); },
  };
  const out = { label: ${JSON.stringify(label)}, ctrl: S.ctrl };
  const sorted = (a) => a.slice().sort((x, y) => x - y);
  for (const [name, fn] of Object.entries(W)) {
    const fin = [], fin10 = []; let deaths = 0;
    for (let i = 0; i < 12; i++) {
      fresh(); let last = S.stepsSinceSeed; fn();
      if (S.stepsSinceSeed < last) deaths++;            // the counter was reset: wiped out, overgrown or stunted
      fin.push(v()); adv(10); fin10.push(v());          // once at the wound's standard check time, once 10 s later
    }
    out[name] = { healed: sorted(fin).filter((x) => x >= 0.93).length + "/12", min: sorted(fin)[0], med: sorted(fin)[6],
                  healed10sLater: sorted(fin10).filter((x) => x >= 0.93).length + "/12", min10sLater: sorted(fin10)[0], deaths };
  }
  out.err = window.__err;
  return out; })()`);
if (r.EVAL_ERROR) { console.log(label, JSON.stringify(r)); } else console.log(label.padEnd(18), "controller " + (r.ctrl ? "on " : "off"), Object.entries(r).filter(([k]) => !["label", "err", "ctrl"].includes(k)).map(([k, x]) => typeof x === "object" ? `${k}: healed ${x.healed}, 10 s later ${x.healed10sLater} (min ${x.min10sLater}), restarts ${x.deaths}` : `${k}: ${JSON.stringify(x)}`).join(" | "), "| err", r.err);
if (p.logs.length) console.log("logs:", p.logs.slice(0, 3));
p.close(); process.exit(0);
