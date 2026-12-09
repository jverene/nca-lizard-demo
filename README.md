# Live demo: a living NCA lizard

A single static page for the poster: a lizard that is a real neural cellular
automaton from the paper, simulated live on the GPU. Visitors wound it, swap its
"childhood", and inject a sibling's controller.

```
live_demo/
  index.html         the page (engine, shaders, UI, everything)
  nca-weights.js     generated: the paper's trained networks, exported by the script below
  sw.js              service worker: after the first visit the page loads with no network
  export_weights.py  regenerates nca-weights.js from the paper's checkpoints
```

No build step, no dependencies, no runtime network calls.

**Try it:** `python3 -m http.server 8000` in this folder, then open
`http://localhost:8000/`. (The offline cache needs http or https, so `file://`
will not do.)

**Deploy:** copy the four files into any static folder on the site (for example
`static/demo/`). Then fill in two constants at the top of the script in
`index.html`: `PAPER_URL` (the paper link shown in the "?" card) and `QR_SRC`
(path to a QR image, or a data URL). Bump the cache name in `sw.js` whenever you
ship a new version.

## How it runs

The engine is the personal-site lizard, reused: WebGL2, GLSL ES 3.00, the network
weights baked into the shader as constant arrays, the state in ping-ponged float
textures. Each step is one draw of a 96x96 grid; the display is one more draw.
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
| **Weird childhood**: "Random channels" / "No channels" | Two sibling networks from P1 pair seed 3: the K=3 parent trained with random modulator inputs, and its paired K=0 parent. Toggling regrows the lizard and amputates the same half for both | Robustness comes from training with global signal channels, not from a run-time controller |
| **Transplant sibling controller** | Recipient `s1` (defence study, K=3) receives donor `s0`'s tonic constant, then a challenge wound | Transferred controllers can be lethal: in the transfer matrix donor `s0` kills recipient `s1` (survival 0.000, final Hamming 0.249); in the single-donor probe it was lethal for 2 of 5 siblings |

The toast on transplant ("one transplanted controller killed 2 of the 5 siblings
it was tried on") is that Table 3 result. The lizard you see collapsing is the
actual lethal pair from the transfer matrix.

## What is real and what is illustrated

**Real:** all three networks and the tonic constant are the paper's checkpoints,
running their own dynamics. Regeneration in free play, the transplant collapse,
and the lizard's growth from a single cell are unmodified.

**Illustrated** (each marked `ILLUSTRATION` in the code):

- `FRAGILE_HEAL` (config block) and `uHeal` / `vigor` in the step shader. The
  real robust/fragile gap is statistical: in any single run both networks look
  fine. So once the "No channels" organism is grown, cells it has lost regrow at
  0.6% of the paper's rate, which keeps large wounds open while thin scratches
  still close. `1.0` restores the exact paper dynamics.
- The demo amputation (`CUT_RECT`, `amputate()`): the same half is cut from both
  childhoods so the comparison is fair at a glance.
- The transplant choreography: `TX_WOUND` / `TX_WOUND_AT` (in the paper, transfers
  are scored under a damage regime, so a wound is applied here too), the pacing
  (`TX_HZ`, `TX_END`), and putting the visitor's own lizard back afterwards.
- Cosmetic only: the tonic tint, the wave, and the "sick" desaturation (`DISP_FS`,
  `uTonic` / `uWave` / `uSick`).
- Housekeeping: `attractBlast()` (self-wounding when nobody is playing), the
  `DEAD_VITAL` / `BLOB_VITAL` watchdogs that regrow from a seed, and the idle reset.

The footnote line ("Interactive illustration: quantitative results in the paper")
is on screen at all times, and the "?" card says the same.

**Not shown:** the closed-loop controller's own benefit (the aligned-metric result
in the paper's appendix). There is no honest way to make it visible in a single
run, so the demo leaves it out rather than fake it.

## Regenerating the weights

From the repository root, with its virtualenv:

```
.venv/bin/python live_demo/export_weights.py                 # check + write
.venv/bin/python live_demo/export_weights.py --check-only    # check only
```

The organism choice (`ORGANISMS`, `PAIR`, `DONOR`) is at the top of the script.
Pair 3 sits on the paper's median corrected-protocol gap, so the demo shows a
typical pair rather than the most dramatic one. Pair 1 is deliberately avoided:
its K=0 parent never grows from the seed at all.

## Developer switches

| URL flag | Effect |
|---|---|
| `?debug=1` | Small HUD: fps, steps/s, vital sign, organism |
| `?manual=1` | No animation loop. Drive time yourself: `__demo.advance(seconds)` |
| `?tick=1` | Timer-driven loop instead of `requestAnimationFrame` |
| `?verify=1` | GPU check against `verify_ref.json` (from `--browser-ref PATH`) |
| `?tex=1` | Weights as textures instead of shader constants (the automatic fallback) |
| `?dpr=`, `?maxsteps=`, `?dtcap=` | Override the resolution cap and the loop's stall limits |

## Measured

Chrome, Apple M3, headless with the real GPU, cold profile each time:

- First frame 0.26 to 0.5 s after navigation; the three background lizards are ready by 3.5 s.
- 60.0 fps, 60 sim steps/s, 99th-percentile frame time 16.8 ms. Same result during a
  transplant (120 steps/s), during frantic scribbling, and from a phone at 390x844 @3x up to
  a capped 1440p desktop. One frame costs about 1.6 ms of a 16.7 ms budget at 2x.
- With the network cut, a repeat visit loads from cache in 0.19 s.

## Notes for reading the page

- Two worlds of ping-pong textures: `live` is the lizard on screen; `bg` grows the
  "home" states (each organism's settled lizard) a few steps per frame so startup
  does not wait on them. `ensureHome()` finishes one on demand.
- `readVital()` counts living cells against the home state. Everything the page
  decides (sick look, watchdogs, camera, attract mode) reads that one number.
- The paper's hard regime, survival metric, and transfer protocol live in the
  repository, not here. This folder only borrows the trained weights.
