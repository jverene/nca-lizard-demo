import { open, sleep } from "./harness.mjs";
const p = await open(process.argv[2] + "/index.html?manual=1");
await sleep(600);
const r = await p.ev(`(() => {
  const d = window.__demo, S = d.S, adv = (sec) => d.advance(sec), v = () => +S.vital.toFixed(3), rows = [];
  for (let k = 0; k < 3; k++) {
    document.querySelector("#resetBtn").click(); document.querySelector('#childhood [data-child="none"]').click(); adv(3.3); adv(0.4);
    const a = [v()]; for (const s of [3, 9, 18, 30, 30]) { adv(s); a.push(v()); } rows.push("amputated, then +3s +12s +30s +60s +90s: " + a.join(" "));
  }
  return { rows, err: window.__err }; })()`);
console.log(r.rows ? r.rows.join("\n") : JSON.stringify(r)); console.log("err:", r.err);
p.close(); process.exit(0);
