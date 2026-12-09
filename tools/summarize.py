import json, sys
o = json.load(sys.stdin); t = o.get("timeline", {}); m = t.get("marks", {})
print(f"compiled {m.get('nca:compiled')} ms, first frame {m.get('nca:first-loop')} ms, home states done {o.get('marksEnd', {}).get('home')} ms | long frames (s, ms) {o.get('longFrames')} | fps {o.get('fps')} | frame ms {o.get('frameMs')} | over {o.get('over')} | steps/s {o.get('stepsPerSec')} | vital {o.get('vital')} | canvas {o.get('env', {}).get('canvas')} | err {o.get('err') or o.get('error')}")
