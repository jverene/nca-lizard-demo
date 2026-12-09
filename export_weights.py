#!/usr/bin/env python3
"""Export the paper's trained networks into the live demo's weight file.

Writes nca-weights.js next to itself (``window.NCA_DEMO``) from the paper's own
checkpoints:

  organisms.random    P1 pair, K=3 parent trained with random modulator inputs
                      (mod_noise)       -> toggle state "random channels"
  organisms.none      the same pair's K=0 sibling (no modulator channels)
                                        -> toggle state "no channels"
  organisms.sibling   a defence-study K=3 parent; transplant.recipient is this
                      one and transplant.tonic is a sibling controller's
                      recorded output (realized mean m_t)  -> "transplant"

Before writing anything it checks the exported arrays against the paper's own
model class (src.nca.GrowingNCA, one deterministic step), so the web port
cannot silently drift from the training-time code.

Usage, with the paper repository's virtualenv:
    /path/to/neuromodulation/.venv/bin/python export_weights.py
    /path/to/neuromodulation/.venv/bin/python export_weights.py --check-only
    /path/to/neuromodulation/.venv/bin/python export_weights.py --browser-ref verify_ref.json
        (dev only: reference states for the page's ?verify=1 GPU check)

The paper repository is expected next to this one (../neuromodulation); set
NEUROMODULATION_REPO to point somewhere else.

Web layout (the personal-site demo's convention): 16 state channels with RGBA
in channels 0-3 (alpha = 3); perception index 3*g + k with k = 0 identity,
1 Sobel-x, 2 Sobel-y. The paper's CAX model keeps alpha LAST and emits the
gradient along rows before the gradient along columns, so the export permutes
the channels and swaps the two gradient kernels. The modulator columns are
emitted separately (``wm``, hidden x 3): they multiply global inputs, not
per-cell perceptions.

The step the page runs for these networks is CAX's NCAUpdate exactly (update
scaled by 1/(1-rate) on firing cells; alive mask = pre AND post 3x3 max-pool;
zero-padded borders, realised as a torus with a cleared 2-cell frame). The only
non-paper behaviour in the demo is the illustrative "regeneration strength"
knob, which lives in the page, not in this file.
"""

import argparse
import csv
import json
import os
import pickle
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = Path(os.environ.get("NEUROMODULATION_REPO", HERE.parent / "neuromodulation"))   # the paper's repository
sys.path.insert(0, str(ROOT))                      # for `from src.nca import ...`
OUT = HERE / "nca-weights.js"

P1 = ROOT / "experiment_results" / "20261012_p1_p1b" / "parents"
DEF = ROOT / "results_local" / "per_parent_20260817" / "parents"
DEFENSE = ROOT / "experiment_results" / "20260818_evoseed_defense"

# ---------------------------------------------------------------- selection ---
# Which networks the demo shows. PAIR is the P1 seed pair: both parents grow a
# clean lizard from the seed and the pair sits on the paper's median
# corrected-protocol gap (experiment_results/20261012_p1_p1b/ANALYSIS.md,
# 0.0121), so the demo is representative rather than the most dramatic pair.
# (Pair s1 is avoided on purpose: its K=0 parent never grows from the seed.)
PAIR = 3
ORGANISMS = {
    "random": dict(path=P1 / f"p1_k3n_s{PAIR}.pkl", mod=3,
                   label=f"P1 seed {PAIR}: K=3 parent, random modulator inputs during training"),
    "none": dict(path=P1 / f"p1_k0_s{PAIR}.pkl", mod=0,
                 label=f"P1 seed {PAIR}: paired K=0 parent (no modulator channels)"),
    "sibling": dict(path=DEF / "k3_s1.pkl", mod=3,
                    label="defence-study parent s1 (K=3, channels silent during training)"),
}
# Donor s0's controller, replica e1: its realized mean m_t. In the paper this
# donor's controller penalised all five siblings and was lethal on s1
# (paper Table 3; transfer matrix donor s0 -> recipient s1).
DONOR = dict(parent="s0", replica="e1", series=DEFENSE / "defense_s0_e1" / "m_series.csv")

CH, HID, N = 16, 128, 96
TOL_STEP = 2e-4       # max |diff| allowed on one deterministic step
DECIMALS = 6


# ----------------------------------------------------------- loading helpers ---
def load_paper(path: Path) -> dict:
    with open(path, "rb") as f:
        pure = pickle.load(f)
    l0, l1 = pure["update"]["layers"][0], pure["update"]["layers"][1]
    return dict(path=str(path), kern=np.asarray(pure["perceive"]["conv"]["kernel"]),
                W1=np.asarray(l0["kernel"])[0, 0], b1=np.asarray(l0["bias"]),
                W2=np.asarray(l1["kernel"])[0, 0], b2=np.asarray(l1["bias"]))


def load_tonic(path: Path) -> list[float]:
    """Realized mean m_t of one controller rollout (3 channels)."""
    with open(path) as f:
        rows = list(csv.DictReader(f))
    m = np.array([[float(r["m_k0"]), float(r["m_k1"]), float(r["m_k2"])] for r in rows])
    return [float(v) for v in m.mean(axis=0)]


def to_web(p: dict) -> dict:
    """Paper weights -> the site's weight layout. ``perm[b]`` = paper channel held in web channel b."""
    perm = [(b + 12) % 16 for b in range(16)]        # web 0..3 = RGBA, web 3 = alpha
    K = p["W1"].shape[0] - 48
    w1 = np.zeros((HID, 48), np.float64)
    for b in range(16):
        for kp, kb in ((0, 0), (1, 2), (2, 1)):       # rows-gradient -> site Sobel-y, cols -> Sobel-x
            w1[:, 3 * b + kb] = p["W1"][3 * perm[b] + kp]
    r = lambda a: [round(float(v), DECIMALS) for v in np.asarray(a).reshape(-1)]
    return dict(channels=CH, hidden=HID, fireRate=0.5, fireScale=2.0, mod=K,
                w1=r(w1), wm=r(p["W1"][48:].T), b1=r(p["b1"]),
                w2=r(p["W2"][:, perm].T), b2=r(p["b2"][perm]))


# ----------------------------------------------- reference: the paper's model ---
def paper_step(p: dict, x: np.ndarray, m: np.ndarray | None) -> np.ndarray:
    """One step of src.nca.GrowingNCA with dropout disabled (deterministic).
    x: (H, W, 16) paper layout, alpha last."""
    import jax.numpy as jnp
    from flax import nnx

    from src.nca import GrowingNCA, load_params

    K = p["W1"].shape[0] - 48
    cs = GrowingNCA(num_mod_channels=K, channel_size=CH, hidden_size=HID, cell_dropout_rate=0.0, rngs=nnx.Rngs(0))
    load_params(cs, p["path"])
    inp = None
    if K:                                          # GrowingNCA._step broadcasts the K-vector to every cell
        inp = jnp.broadcast_to(jnp.asarray(np.asarray(m, np.float32)), x.shape[:2] + (K,))
    xj = jnp.asarray(x)
    return np.asarray(cs.update(xj, cs.perceive(xj), inp))     # NCAUpdate(state, perception, input)


# ------------------------------------------- port: what the GLSL step computes ---
def smoothstep(e0: float, e1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def damage_keep(spec: dict | None) -> np.ndarray:
    """Multiplicative keep-mask (H, W) of one step's damage, exactly as the page's mask pass."""
    keep = np.ones((N, N))
    if not spec:
        return keep
    cf = np.stack(np.meshgrid(np.arange(N) + 0.5, np.arange(N) + 0.5, indexing="xy"))   # (x, y), y down
    if "blast" in spec:
        d = np.hypot(cf[0] - spec["blast"][0], cf[1] - spec["blast"][1])
        keep *= smoothstep(spec["blast"][2] - 1.5, spec["blast"][2], d)
    if "lesion" in spec:
        d = np.hypot(cf[0] - spec["mouse"][0], cf[1] - spec["mouse"][1])
        keep *= smoothstep(spec["lesion"] - 1.6, spec["lesion"] + 0.6, d)
    if "cut" in spec:                          # hard-edged rectangle: a soft edge would leave a strip
        x0, y0, x1, y1 = spec["cut"]          # of half-alive cells that regrows into a second animal
        keep[(cf[0] >= x0) & (cf[0] < x1) & (cf[1] >= y0) & (cf[1] < y1)] = 0.0
    return keep


def web_step(e: dict, x: np.ndarray, m: np.ndarray, fire: np.ndarray, scale: float,
             spec: dict | None = None, border: int = 0, heal: float = 1.0) -> np.ndarray:
    """Mirror of the page's two shader passes. x: (16, H, W) web layout, alpha = x[3]."""
    H, W = x.shape[1:]
    xp = np.pad(x, ((0, 0), (1, 1), (1, 1)))
    feats = []
    for g in range(16):
        c = xp[g, 1:-1, 1:-1]
        sx = (2 * (xp[g, 1:-1, 2:] - xp[g, 1:-1, :-2]) + (xp[g, 2:, 2:] - xp[g, 2:, :-2])
              + (xp[g, :-2, 2:] - xp[g, :-2, :-2])) / 8.0
        sy = ((xp[g, 2:, :-2] + 2 * xp[g, 2:, 1:-1] + xp[g, 2:, 2:])
              - (xp[g, :-2, :-2] + 2 * xp[g, :-2, 1:-1] + xp[g, :-2, 2:])) / 8.0
        feats += [c, sx, sy]
    P = np.stack(feats).reshape(48, -1)
    w1 = np.asarray(e["w1"], np.float64).reshape(HID, 48)
    wm = np.asarray(e["wm"], np.float64).reshape(HID, e["mod"]) if e["mod"] else np.zeros((HID, 0))
    h = np.maximum(w1 @ P + (wm @ np.asarray(m, np.float64))[:, None] + np.asarray(e["b1"])[:, None], 0.0)
    dx = (np.asarray(e["w2"], np.float64).reshape(CH, HID) @ h + np.asarray(e["b2"])[:, None]).reshape(CH, H, W)
    vigor = np.where(x[3] >= 0.1, 1.0, heal)        # illustrative knob: 1.0 = untouched dynamics
    new = x + scale * fire[None] * vigor[None] * dx
    a_old, a_new = x[3], new[3]

    def pool3(a):
        ap = np.pad(a, 1)                           # zero padding at the borders
        out = np.full(a.shape, -np.inf)
        for dy in range(3):
            for dxx in range(3):
                out = np.maximum(out, ap[dy:dy + a.shape[0], dxx:dxx + a.shape[1]])
        return out

    s = new * ((pool3(a_old) > 0.1) & (pool3(a_new) > 0.1))[None]
    if border:                                      # dead frame = zero-padding semantics on a torus
        fr = np.zeros((H, W))
        fr[border:H - border, border:W - border] = 1.0
        s *= fr[None]
    return s * damage_keep(spec)[None]


def to_web_layout(x_paper: np.ndarray) -> np.ndarray:
    """(H, W, 16) alpha-last -> (16, H, W) with RGBA first."""
    return np.stack([x_paper.transpose(2, 0, 1)[(b + 12) % 16] for b in range(16)])


def to_paper_layout(x_web: np.ndarray) -> np.ndarray:
    return np.stack([x_web[(c + 4) % 16] for c in range(16)]).transpose(1, 2, 0)


def check_one(name: str, p: dict, e: dict) -> float:
    rng = np.random.default_rng(7)
    x = (rng.standard_normal((N, N, CH)) * 0.3).astype(np.float64)
    x[..., 12:16] = np.clip(x[..., 12:16], 0, 1)
    x[..., 15] *= rng.random((N, N)) > 0.6
    m = rng.uniform(-1, 1, 3) if e["mod"] else np.zeros(0)
    ones = np.ones((N, N))
    got = to_paper_layout(web_step(e, to_web_layout(x), m, ones, 1.0))
    d = float(np.abs(paper_step(p, x, m if e["mod"] else None) - got).max())
    print(f"  {name:8s} mod={e['mod']}  max|paper model - web port| = {d:.2e}  {'ok' if d < TOL_STEP else 'FAIL'}")
    if d >= TOL_STEP:
        sys.exit(f"export check failed for {name}")
    return d


def browser_reference(path: Path, exported: dict) -> None:
    """Dev-only reference for the page's ?verify=1 GPU check.

    Start = a lizard grown from the seed with seeded stochastic firing (so both
    sides begin from bit-identical rounded floats), plus a patch of tissue near
    the border to exercise the cleared frame. Then every cell is forced to fire
    (deterministic) while scripted damage is applied; the page replays the same
    script and must land on the same 16-channel state."""
    rng = np.random.default_rng(11)
    yy, xx = np.mgrid[0:N, 0:N]
    script = [None,
              {"blast": [50.0, 50.0, 9.0]}, {"blast": [50.0, 50.0, 9.0]},
              {"mouse": [38.0, 60.0], "lesion": 4.0}, {"mouse": [38.0, 60.0], "lesion": 4.0},
              {"cut": [-1.0, -1.0, 48.0, 97.0]},
              {"mouse": [70.0, 30.0], "lesion": 3.0}, None, None]
    ones = np.ones((N, N))
    ref = {"steps": len(script), "organisms": {}}
    for name, e in exported.items():
        cur = np.zeros((CH, N, N))
        cur[3, N // 2, N // 2] = 1.0
        for _ in range(224):                         # the page's own home-state recipe
            cur = web_step(e, cur, np.zeros(e["mod"]), (rng.random((N, N)) < 0.5).astype(float),
                           e["fireScale"], None, border=2)
        cur[:, 2:7, 2:9] = cur[:, 40:45, 40:47]      # tissue touching the dead frame
        start = np.round(cur, 5)                     # exactly what the page uploads
        after1 = web_step(e, start, np.zeros(e["mod"]), ones, 1.0, None, border=2)
        for i, spec in enumerate(script):
            cur = web_step(e, start if i == 0 else cur, np.zeros(e["mod"]), ones, 1.0, spec, border=2)
        ref["organisms"][name] = {"start": start.reshape(-1).tolist(), "script": script,
                                  "after1": np.round(after1, 5).reshape(-1).tolist(),
                                  "final": np.round(cur, 4).reshape(-1).tolist()}
        print(f"  reference {name:8s}: alive cells at start {(start[3] > 0.1).sum():.0f}, at end {(cur[3] > 0.1).sum():.0f}, "
              f"max |state| {np.abs(cur).max():.1f}")
    path.write_text(json.dumps(ref))
    print(f"browser reference -> {path}  ({path.stat().st_size / 1e6:.1f} MB)")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check-only", action="store_true")
    ap.add_argument("--browser-ref", type=Path, default=None)
    args = ap.parse_args()

    paper = {n: load_paper(o["path"]) for n, o in ORGANISMS.items()}
    exported = {n: to_web(p) for n, p in paper.items()}
    tonic = load_tonic(DONOR["series"])

    print("checking exported arrays against src.nca.GrowingNCA (one deterministic step)")
    for n in ORGANISMS:
        check_one(n, paper[n], exported[n])
    if args.browser_ref:
        browser_reference(args.browser_ref, exported)
    if args.check_only:
        return

    data = {
        "meta": {"source": "neuromodulation paper checkpoints, via live_demo/export_weights.py",
                 "pair": PAIR, "labels": {n: o["label"] for n, o in ORGANISMS.items()}},
        "organisms": exported,
        "transplant": {"recipient": "sibling", "tonic": tonic,
                       "donor": f"defence-study parent {DONOR['parent']}, controller replica {DONOR['replica']}"},
    }
    OUT.write_text("window.NCA_DEMO = " + json.dumps(data, separators=(",", ":")) + ";\n")
    k = sum(len(v) for o in exported.values() for v in o.values() if isinstance(v, list))
    print(f"wrote {OUT.relative_to(HERE)}: {OUT.stat().st_size / 1024:.0f} KB, {k} weights, "
          f"tonic {[round(t, 5) for t in tonic]}")


if __name__ == "__main__":
    main()
