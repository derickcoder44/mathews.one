"""Keep the main assembly of a CAD mesh, drop loose parts laid out beside it, and
sort what is left into named groups.  usage: clean_assembly.py in.stl out.glb"""
import sys
import numpy as np
import trimesh

src, dst = sys.argv[1], sys.argv[2]
m = trimesh.load(src, force="mesh")
m.merge_vertices()
parts = [p for p in m.split(only_watertight=False) if len(p.faces) > 3]
b = np.array([p.bounds for p in parts])  # (n, 2, 3)
n = len(parts)
print("components", n)

# Cluster components whose bounding boxes touch (within a small margin).
margin = 6.0  # mm
parent = list(range(n))
def find(i):
    while parent[i] != i:
        parent[i] = parent[parent[i]]
        i = parent[i]
    return i
order = np.argsort(b[:, 0, 0])
for a_i, i in enumerate(order):
    for j in order[a_i + 1:]:
        if b[j, 0, 0] > b[i, 1, 0] + margin:
            break
        if np.all(b[i, 0] <= b[j, 1] + margin) and np.all(b[j, 0] <= b[i, 1] + margin):
            parent[find(i)] = find(j)
roots = np.array([find(i) for i in range(n)])
area = np.array([p.area for p in parts])
best = max(set(roots), key=lambda r: area[roots == r].sum())
keep = [parts[i] for i in range(n) if roots[i] == best]
print("clusters", len(set(roots)), "kept components", len(keep))

whole = trimesh.util.concatenate(keep)
center = whole.bounding_box.centroid
span = whole.extents
print("extents mm", span.round(1).tolist())
up = int(np.argmin(span))
horiz = [k for k in range(3) if k != up]
rmax = max(span[horiz]) / 2

groups = {"body": [], "carbon": [], "prop": []}
for p in keep:
    e = np.sort(p.extents)
    c = p.bounding_box.centroid - center
    r = np.hypot(*c[horiz])
    flat_up = p.extents[up] < 0.12 * max(p.extents[horiz])
    if flat_up and r > 0.45 * rmax and e[2] > 150 and e[1] < 0.35 * e[2]:
        groups["prop"].append(p)          # long thin blades lying flat, out at the motors
    elif e[2] > 6 * e[1] and e[2] > 150:
        groups["carbon"].append(p)        # tubes: arms, legs, rails
    else:
        groups["body"].append(p)
scene = trimesh.Scene()
for name, ps in groups.items():
    if not ps:
        continue
    g = trimesh.util.concatenate(ps)
    g.apply_translation(-center)
    g.apply_scale(0.001)
    scene.add_geometry(g, node_name=name, geom_name=name)
    print(name, len(ps), len(g.faces))
scene.export(dst)
