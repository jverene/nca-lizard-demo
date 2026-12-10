# Living NCA lizard: a poster demo

A single static page for the poster of *Channel-Aware Training, Not Closed-Loop
Control, Drives Robust Regeneration in Neural Cellular Automata*. A lizard that
is a real neural cellular automaton grows from one cell; visitors wound it, change
its "childhood", and inject a sibling's controller.

This repository is the site. There is no build step, no dependency, and no network
call at runtime.

```
index.html         the page: engine, shaders, interface
nca-weights.js     the paper's trained networks, written by export_weights.py
sw.js              service worker: after the first visit the page loads with no network
export_weights.py  regenerates nca-weights.js from the paper's checkpoints
tools/             headless-Chrome checks used while building the page
```

## Try it

```
python3 -m http.server 8000        # in this folder
```

then open `http://localhost:8000/`. The offline cache needs http or https, so
opening the file directly will not do.

## Host it

On GitHub Pages: Settings, Pages, "Deploy from a branch", branch `main`, folder
`/ (root)`. `.nojekyll` is already in the repository. Every reference in the page
is relative, so it works at any path, including `https://<account>.github.io/<repository>/`.

Before printing a QR code, fill two constants at the top of the script in
`index.html`: `PAPER_URL` (the paper link in the "?" card) and `QR_SRC` (a QR image
for the paper, as a path or a data URL).

## How it runs

The engine is the personal-site lizard, reused: WebGL2, GLSL ES 3.00, the network
weights baked into the shader as constant arrays, the state in ping-ponged float
textures. Each step is two draws on a 96x96 grid; the display is one more draw.
The paper's networks needed three additions to the site's lizard:

- `uMod`: the K=3 modulator inputs, appended to every cell's perception vector.
- `uFireScale`: CAX's cell dropout scales a firing cell's update by 1/(1-rate).
- A second pass (`MASK_FS`) for the alive mask, which in CAX looks at the state
  before *and* after the update. The site's single-pass mask did not match.

`export_weights.py` checks the exported arrays against `src.nca.GrowingNCA` on one
deterministic step before writing anything, and the page's `?verify=1` mode checks
the GPU against a NumPy mirror of both shader passes over nine steps with scripted
damage. Both agree to about 5e-5.

## The three modes and the paper

| On screen | What it is | Paper finding |
|---|---|---|
| **Free play**: move over the lizard to carve, click to blast | The default organism regrows, whatever you do to it | Networks trained with channel exercise regenerate after damage |
| **Weird childhood**: "Random channels" / "No channels" | Two sibling networks from P1 pair seed 3: the K=3 parent trained with random modulator inputs, and its paired K=0 parent. Toggling regrows the lizard, then cuts the same half away for both; the removed half lingers a moment as a pink ghost and a message says whether it grows back | Robustness comes from training with global signal channels, not from a run-time controller |
| **Transplant sibling controller** | Recipient `s1` (defence study, K=3) receives donor `s0`'s tonic constant, then a challenge wound | Transferred controllers can be lethal: in the transfer matrix donor `s0` kills recipient `s1` (survival 0.000, final Hamming 0.249); in the single-donor probe it was lethal for 2 of 5 siblings |

The toast on transplant ("one transplanted controller killed 2 of the 5 siblings
it was tried on") is that Table 3 result. The lizard you see collapsing is the
actual lethal pair from the transfer matrix.

## What is real and what is illustrated

**Real:** all three networks and the tonic constant are the paper's checkpoints,
running their own dynamics. Regeneration in free play, the transplant collapse,
and the lizard's growth from a single cell are unmodified.

**Illustrated:**

- The fragile organism's regeneration. `FRAGILE_HEAL` (config block) and `uHeal` /
  `vigor` in the step shader. The real robust/fragile gap is statistical: in any
  single run both networks look fine. So once the "No channels" organism is grown,
  cells it has lost regrow at 0.06% of the paper's rate. An amputated half stays
  open for about half a minute and is back within about a minute and a half.
  `1.0` restores the exact paper dynamics.
- The demo amputation (`CUT_RECT`, `amputate()`): the same half is cut from both
  childhoods so the comparison is fair at a glance.
- The transplant choreography: `TX_WOUND` / `TX_WOUND_AT` (in the paper, transfers
  are scored under a damage regime, so a wound is applied here too), the pacing
  (`TX_HZ`, `TX_END`), and putting the visitor's own lizard back afterwards.
- Cosmetic only: the tonic tint, the wave, and the "sick" desaturation (`DISP_FS`,
  `uTonic` / `uWave` / `uSick`).

The footnote line ("Interactive illustration: quantitative results in the paper")
is on screen at all times, and the "?" card says the same.

**Not shown:** the closed-loop controller's own benefit (the aligned-metric result
in the paper's appendix). There is no honest way to make it visible in a single
run, so the demo leaves it out rather than fake it.

## What the page does on its own

- **Attract mode.** After 14 s without input the robust lizard wounds itself every
  7 s to show regeneration to passers-by. If the last blast has not healed, it
  regrows from a seed instead of blasting again.
- **Watchdogs**, all of which regrow from a single seed with a one-line message:
  wiped out (under 20% of its tissue for 1.6 s, or no living cell at all), overgrown
  (over 190% for 4 s), and regrew small (the robust organism under 60% for 6 s; the
  real network sometimes heals into a runt).
- **Idle reset.** After 90 s without input the page returns to a clean "Random
  channels" lizard for the next visitor.

## Damage model

The cursor carves a trench whose radius follows its speed (up to 6 cells). A click
or tap blasts a disc of radius 7 whose core stays clear for 0.1 s. Both were chosen
from outcome trials, not for looks: the first blast (radius 9, core clear for
0.45 s) left most lizards as dwarfs. See "Measured".

## Regenerating the weights

The export reads the paper repository's checkpoints with that repository's own
model class, so it needs the paper repository and its virtualenv:

```
/path/to/neuromodulation/.venv/bin/python export_weights.py              # check, then write
/path/to/neuromodulation/.venv/bin/python export_weights.py --check-only
```

It looks for the paper repository at `../neuromodulation`; set
`NEUROMODULATION_REPO` to point somewhere else. The organism choice
(`ORGANISMS`, `PAIR`, `DONOR`) is at the top of the script. Pair 3 sits on the
paper's median corrected-protocol gap, so the demo shows a typical pair rather
than the most dramatic one. Pair 1 is deliberately avoided: its K=0 parent never
grows from the seed at all.

## Developer switches

| URL flag | Effect |
|---|---|
| `?debug=1` | Small HUD: fps, steps/s, vital sign, organism |
| `?manual=1` | No animation loop. Drive time yourself: `__demo.advance(seconds)` |
| `?tick=1` | Timer-driven loop instead of `requestAnimationFrame` |
| `?verify=1` | GPU check against `verify_ref.json` (from `export_weights.py --browser-ref PATH`) |
| `?tex=1` | Weights as textures instead of shader constants (the automatic fallback) |
| `?dpr=`, `?maxsteps=`, `?dtcap=` | Override the resolution cap and the loop's stall limits |
| `?blast=`, `?hold=`, `?lmax=`, `?l0=` | Override blast radius, blast hold, and the trench's radius limits |

`performance.getEntriesByType("mark")` lists the startup timeline (`nca:script`,
`nca:linked`, `nca:compiled`, `nca:first-loop`, `nca:home`).

## Measured

Chrome, Apple M3, headless with the real GPU, fresh profile each time:

- First frame 0.33 to 0.39 s after navigation; the three background lizards are ready by 3.4 s.
- 60 fps, 60 sim steps/s, 99th-percentile frame time 16.8 ms. Same during a
  transplant (120 steps/s), during frantic scribbling, and from a phone at 390x844 @3x
  up to a capped 1440p desktop. One frame costs about 1.6 ms of a 16.7 ms budget at 2x.
- With the network cut, a repeat visit loads from cache in 0.12 s.

Healing outcomes for the robust lizard, twelve scripted trials per wound, counting
a lizard healed when it is back to at least 93% of its full size:

| Wound | radius 9, 0.45 s hold | radius 7, 0.1 s hold (shipped) |
|---|---|---|
| one blast | 1/12 | 12/12 |
| two blasts | 3/12 | 12/12 |
| dragged trench, then a blast | 5/12 | 12/12 |
| thirty quick strokes | 11/12 | 12/12 and 11/12 on two runs |
| touch drag, then a tap | 2/12 | 12/12 |

Unattended for four minutes with self-wounding every 7 s, the lizard healed each
time; the only restarts were the two scheduled idle resets.

## Tools

`tools/` holds the checks used while building the page. They need Node 22 or newer
and Google Chrome (set `CHROME` to use another binary). Serve this folder, for
example on port 8765, then run from `tools/`:

| Script | What it measures |
|---|---|
| `node perf.mjs http://127.0.0.1:8765/index.html?debug=1 8 idle` | Startup marks and frame pacing; last two arguments: `idle`, `transplant`, or `scribble`, then width, height, DPR |
| `node offline.mjs http://127.0.0.1:8765` | First visit, second visit, then a load with the network cut |
| `node realtime.mjs http://127.0.0.1:8765` | Wall-clock vital sign through transplant, toggle, and scribble |
| `node realtime2.mjs` | Wall-clock healing timeline for trench and blasts |
| `node battery.mjs http://127.0.0.1:8765 "" "label"` | Healing outcomes, twelve trials per wound; the second argument is a URL query, for example `"hold=0.45&blast=9"` |
| `node idletest.mjs http://127.0.0.1:8765 "" "label"` | Four minutes unattended |
| `node func.mjs http://127.0.0.1:8765` | Functional suite on the scripted clock, including `?verify=1` |
| `node fragile.mjs http://127.0.0.1:8765` | How long the fragile lizard's amputation stays open |
| `node stepcost.mjs http://127.0.0.1:8765/index.html?manual=1` | GPU cost per step and per frame |
| `node shots.mjs http://127.0.0.1:8765` | Screenshots of the main states into `tools/shots/` |

`func.mjs` needs `verify_ref.json` in this folder, written by
`export_weights.py --browser-ref verify_ref.json`.

## Notes for reading the page

- Two worlds of ping-pong textures: `live` is the lizard on screen; `bg` grows the
  "home" states (each organism's settled lizard) a few steps per frame so startup
  does not wait on them. `ensureHome()` finishes one on demand.
- `readVital()` counts living cells against the home state. Everything the page
  decides (sick look, watchdogs, camera, attract mode) reads that one number.
- The paper's hard regime, survival metric, and transfer protocol live in the
  paper's repository, not here. This one only borrows the trained weights.
