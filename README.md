# Living NCA lizard: a poster demo

A single static page for the poster of *Channel-Aware Training, Not Closed-Loop
Control, Drives Robust Regeneration in Neural Cellular Automata*. A lizard that
is a real neural cellular automaton grows from one cell; visitors wound it,
switch its own evolved controller on and off, test a big blast, and transplant
a sibling's controller into it.

This repository is the site. There is no build step, no dependency, and no network
call at runtime.

```
index.html         the page: engine, shaders, interface
nca-weights.js     one trained network and two controller constants, written by export_weights.py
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

One organism is on screen the whole time: defence-study parent s2, a K=3 network
trained with its three modulator channels present.

| On screen | What it is | Paper finding |
|---|---|---|
| **Free play**: move over the lizard to carve, click to blast | s2 regrowing, whatever you do to it, controller off (or on, if you switched it on) | A channel-trained parent regenerates after damage |
| **Controller off / on** | A live switch on the lizard in front of you: off pins modulation to zero, on injects its own evolved controller's tonic constant. Nothing else happens until you wound it | The paper's closed-loop test. On four of the five parents the controller effect is absent or noise-level; on s2 it is slightly worse (final Hamming 0.018 to 0.021 without it, 0.022 to 0.026 with it) |
| **Test big blast** | One blast in the middle of the body, when you press it. Every press starts from the same fresh grown lizard, so the test can be repeated | It grows back the same with the controller off or on |
| **Transplant sibling controller** | s3's controller tonic, injected into the same lizard, then a challenge wound | Donor s3 kills recipient s2 in the paper's transfer matrix, in both controller replicas (survival 0.00) |

The transplant toast ("lethal to this lizard in every run") is that matrix cell:
survival 0.00 in replica e1 and in replica e2.

## What is real and what is illustrated

**Real:** the network and both tonic constants are the paper's checkpoints, and
everything the lizard does on screen is its own dynamics. Growth from a single
cell, regeneration after carving and blasts, the lizard's behaviour with its own
controller, and the tissue growing wild under the sibling's controller are all
unmodified. Nothing about regeneration is exaggerated.

**Illustrated:**

- The controllers are not run. In the paper every evolved controller emits a flat
  constant, and injecting that constant alone reproduces the controller's transfer
  outcomes in 46 of 50 matrix cells, so the page injects each controller's realized
  mean `m_t` as a constant (`D.tonics` in `nca-weights.js`).
- The transplant choreography: the lizard's state is snapshotted, a clean grown
  state goes on screen, the donor's tonic is injected, a challenge wound lands
  (in the paper, transfers are scored under a damage regime), and the visitor's
  own lizard is put back afterwards. The pacing is `TX_WOUND_AT` / `TX_END`.
- The big blast (`BIG_BLAST_R`): the same wound every time, and each press puts
  a fresh grown lizard on screen first. That is what the paper does (every
  condition starts from one shared state) and it keeps the test repeatable:
  under wound after wound this network builds up tissue, and a second blast on
  the same lizard would only show a swollen one.
- Cosmetic only: the tint while a tonic is present, the injection wave, and the
  "sick" desaturation (`DISP_FS`, `uTonic` / `uWave` / `uSick`).

The footnote line ("Interactive illustration: quantitative results in the paper")
is on screen at all times, and the "?" card says the same.

**Not shown:** the training effect itself (channel-trained parents against their
K=0 siblings, 5/5 seeds). It is statistical, so there is no honest way to make it
visible in one run, and the demo leaves it out rather than fake it.

## What the page does on its own

- **Attract mode.** After 14 s without input the lizard wounds itself every 7 s to
  show regeneration to passers-by. If the last blast has not healed, it regrows
  from a seed instead of blasting again.
- **Watchdogs**, all of which regrow from a single seed with a one-line message:
  wiped out (under 20% of its tissue for 1.6 s, or no living cell at all), overgrown
  (over 190% for 4 s), and regrew small (under 60% for 6 s; after very heavy
  scribbling this network sometimes stays mangled instead of healing).
- **Idle reset.** After 90 s without input the page returns to a clean lizard with
  the controller off, for the next visitor.

## Damage model

The cursor carves a trench whose radius follows its speed (up to 6 cells). A click
or tap blasts a disc of radius 7 whose core stays clear for 0.1 s. "Test big
blast" puts a fresh grown lizard on screen and blasts a disc of radius 10 in the
middle of its body. All were chosen from outcome trials, not for looks. See
"Measured".

## Regenerating the weights

The export reads the paper repository's checkpoints with that repository's own
model class, so it needs the paper repository and its virtualenv:

```
/path/to/neuromodulation/.venv/bin/python export_weights.py              # check, then write
/path/to/neuromodulation/.venv/bin/python export_weights.py --check-only
```

It looks for the paper repository at `../neuromodulation`; set
`NEUROMODULATION_REPO` to point somewhere else. The choice of parent and
controllers is at the top of the script (`PARENT`, `TONICS`).

`s2` was chosen from the five defence-study parents, the only organisms with
evolved controllers. In a 30 s scripted watch after one click blast it returned
to 99 to 107% of its normal tissue and stayed there, controller off or on. The
others drift: s0 and s4 keep swelling (120 to 190%), s1 overgrows after a trench,
and s3 shrinks to about half and has to be restarted. Donor s3 replica e2 is
shown because its constant sent the tissue growing wild in 6 of 6 scripted runs
of the transplant sequence (replica e1: 5 of 6).

## Developer switches

| URL flag | Effect |
|---|---|
| `?debug=1` | Small HUD: fps, steps/s, vital sign, controller state |
| `?manual=1` | No animation loop. Drive time yourself: `__demo.advance(seconds)` |
| `?tick=1` | Timer-driven loop instead of `requestAnimationFrame` |
| `?verify=1` | GPU check against `verify_ref.json` (from `export_weights.py --browser-ref PATH`) |
| `?tex=1` | Weights as textures instead of shader constants (the automatic fallback) |
| `?dpr=`, `?maxsteps=`, `?dtcap=` | Override the resolution cap and the loop's stall limits |
| `?blast=`, `?hold=`, `?lmax=`, `?l0=` | Override blast radius, blast hold, and the trench's radius limits |
| `?bigblast=` | Radius of "Test big blast" |

Keys: `R` reset, `T` transplant, `C` switch the controller, `B` big blast, `G`
grid, `Esc` close the card.

`performance.getEntriesByType("mark")` lists the startup timeline (`nca:script`,
`nca:linked`, `nca:compiled`, `nca:first-loop`, `nca:home`).

## Measured

Chrome, Apple M3, headless with the real GPU, fresh profile each time:

- First frame 0.15 to 0.32 s after navigation; the background home state is ready
  by 1.1 s.
- 60 fps and 60 sim steps/s, 99th-percentile frame time 16.8 ms, no frame over
  20 ms: at 1440x900 @2x, on a phone at 390x844 @3x, at 2560x1440, during a
  transplant (120 steps/s), and during frantic scribbling.
- With the network cut, a repeat visit loads from the service worker cache and
  runs its first frame at 0.09 s.

Healing outcomes for the lizard, twelve scripted trials per wound, counting a
lizard healed when it is back to at least 93% of its full size:

| Wound | Controller off | Controller on |
|---|---|---|
| one blast | 12/12 | 12/12 |
| two blasts | 12/12 | 12/12 |
| dragged trench, then a blast | 12/12 | 12/12 |
| touch drag, then a tap | 12/12 | 12/12 |
| thirty quick strokes | 3/12 after 10 s, 11/12 after 20 s | 10/12 after 10 s, 12/12 after 20 s |

"Test big blast" (radius 10, each press from a fresh lizard): the tissue dips to
about 60% and is back above 95% within a second. Pressed six times in a row, one
to three seconds apart, five runs at each spacing with the controller off and
five with it on, the lizard stayed between 86 and 139% of its normal size and no
watchdog restarted it.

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
| `node realtime.mjs http://127.0.0.1:8765` | Wall-clock vital sign through a transplant, a controller switch, and scribbling |
| `node realtime2.mjs` | Wall-clock healing timeline for a trench and blasts |
| `node battery.mjs http://127.0.0.1:8765 "" "label" [on]` | Healing outcomes, twelve trials per wound; the second argument is a URL query (for example `"hold=0.45&blast=9"`), `on` runs with the controller on |
| `node idletest.mjs http://127.0.0.1:8765 "" "label"` | Four minutes unattended |
| `node func.mjs http://127.0.0.1:8765` | Functional suite on the scripted clock, including `?verify=1` |
| `node stepcost.mjs http://127.0.0.1:8765/index.html?manual=1` | GPU cost per step and per frame |
| `node shots.mjs http://127.0.0.1:8765` | Screenshots of the main states into `tools/shots/` |

`func.mjs` needs `verify_ref.json` in this folder, written by
`export_weights.py --browser-ref verify_ref.json`.

## Notes for reading the page

- Two worlds of ping-pong textures: `live` is the lizard on screen; `bg` grows the
  "home" state (the organism's settled lizard) a few steps per frame so startup
  does not wait on it. `ensureHome()` finishes it on demand.
- `readVital()` counts living cells against the home state. Everything the page
  decides (sick look, watchdogs, camera, attract mode) reads that one number.
- The paper's hard regime, survival metric, and transfer protocol live in the
  paper's repository, not here. This one only borrows the trained weights.
