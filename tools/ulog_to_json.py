"""Convert a PX4 ULog into a compact trajectory JSON for the site's flight replay."""
import json, sys
import numpy as np
from pyulog import ULog

src, dst = sys.argv[1], sys.argv[2]
hz = float(sys.argv[3]) if len(sys.argv) > 3 else 20.0
u = ULog(src, message_name_filter_list=["vehicle_local_position", "vehicle_attitude", "trajectory_setpoint"])
d = {m.name: m.data for m in u.data_list}
p = d["vehicle_local_position"]
t = p["timestamp"] / 1e6
t0, t1 = t[0], t[-1]
ts = np.arange(t0, t1, 1.0 / hz)
def interp(src_t, v): return np.interp(ts, src_t, v)
out = {"hz": hz, "duration": round(float(t1 - t0), 2),
       # NED -> three.js (x east, y up, z south): x=y_ned, y=-z_ned, z=-x_ned
       "pos": np.round(np.stack([interp(t, p["y"]), -interp(t, p["z"]), -interp(t, p["x"])], 1), 3).tolist(),
       "vel": np.round(np.sqrt(interp(t, p["vx"])**2 + interp(t, p["vy"])**2 + interp(t, p["vz"])**2), 2).tolist()}
a = d.get("vehicle_attitude")
if a is not None:
    ta = a["timestamp"] / 1e6
    q = np.stack([interp(ta, a["q[%d]" % i]) for i in range(4)], 1)
    q /= np.linalg.norm(q, axis=1, keepdims=True)
    out["quat"] = np.round(q, 4).tolist()  # w,x,y,z in NED/FRD
sp = d.get("trajectory_setpoint")
if sp is not None and "position[0]" in sp:
    pts = np.stack([sp["position[1]"], -sp["position[2]"], -sp["position[0]"]], 1)
    pts = pts[~np.isnan(pts).any(1)]
    uniq = []
    for r in np.round(pts, 1).tolist():
        if not uniq or uniq[-1] != r: uniq.append(r)
    out["setpoints"] = uniq[:200]
json.dump(out, open(dst, "w"), separators=(",", ":"))
pos = np.array(out["pos"])
print(src.split("/")[-1], "dur", out["duration"], "n", len(pos), "extent", np.round(pos.max(0) - pos.min(0), 1).tolist(), "setpoints", len(out.get("setpoints", [])))
