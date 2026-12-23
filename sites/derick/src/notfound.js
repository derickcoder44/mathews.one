import * as THREE from 'three';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './style.css';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { AfterimagePass } from 'three/addons/postprocessing/AfterimagePass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createStage, addStudio, reducedMotion } from './stage.js';
import { createPoppy } from './scenes/poppy.js';

/**
 * The 404 page: Poppy flying home across a small, stylized Seattle, for ever.
 *
 * The route runs west to east, the way the real places sit: in low over Puget
 * Sound past the ferries, over the piers and the Great Wheel, up a downtown street
 * past the Space Needle and the Spheres, out across Lake Washington and its floating bridge
 * (with a Link train on it), into
 * the evergreen foothills and through a Cascade valley with Rainier off to one
 * side, then down through the forest to the water again. (The last leg is a cheat:
 * the Cascades do not really drain back into the Sound this quickly.)
 *
 * The drone stays put and the world scrolls under it, wrapping every PERIOD meters.
 * u is the distance into the repeat; a point at u sits at z = -u in a tile.
 */
const SPEED = 34; // m/s over the ground
const SOUND = 70; // u where the Sound meets the waterfront
const CITY_END = 210; // downtown gives way to Lake Washington
const LAKE_END = 258; // the lake's far shore
const PERIOD = 380;
const BRIDGE_U = 236;
const HALF = 34; // half-width of the strip that has things on it
const WIDE = 130; // half-width of the ground itself, out past where the haze hides it

const stage = createStage(document.getElementById('lost-canvas'), { fov: 34 });
const { scene, camera } = stage;
camera.far = 160;
camera.updateProjectionMatrix();
addStudio(scene, { shadowSize: 3, shadowOpacity: 0.22, lightPos: [3, 12, -2] });
// Distant terrain fades into a hazy sky: dusk in the dark theme, overcast daylight in the light one.
scene.fog = new THREE.Fog(0x000000, 24, 92);
scene.background = new THREE.Color();
const matchPage = () => {
  scene.fog.color.set(document.documentElement.dataset.theme === 'dark' ? 0x2b3440 : 0xcbd8e0);
  scene.background.copy(scene.fog.color);
};
matchPage();
new MutationObserver(matchPage).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

const rnd = (a, b) => a + Math.random() * (b - a);
const wrap = (u) => ((u % PERIOD) + PERIOD) % PERIOD;
const ease = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// The route. Straight in over the water and up a downtown street; where the street
// ends it simply climbs over the rooftops rather than dodging round them.
const BLOCK = 2.6;
const VALLEY_FROM = 272;
const VALLEY_TO = 360;
const SWING = 40; // how far the route is carried sideways by the turn over the lake
const pathX = (v) => {
  const u = wrap(v);
  const r = (u - VALLEY_FROM) / (VALLEY_TO - VALLEY_FROM);
  const wind = r > 0 && r < 1 ? 2.2 * Math.sin(r * Math.PI * 3) * Math.sin(r * Math.PI) : 0;
  // The big turns happen over open water. Out on Lake Washington the route swings
  // right, toward Rainier, and takes the pass on that new heading; it only comes
  // back round to the east on the far side, out over the Sound.
  const home = ease(PERIOD - 34, PERIOD + 40, u < 40 ? u + PERIOD : u);
  const swing = SWING * (ease(CITY_END + 8, VALLEY_FROM + 30, u) - home + (u < 40 ? 1 : 0));
  return wind + swing;
};
// Height: skimming the Sound, below the rooftops downtown, low over the lake,
// then up into the valley and back down to the water.
const LOW = 1.1, STREET = 3.0, OVER = 7.2, LAKE = 1.35, VALLEY = 2.4;
const STREET_END = 160; // the street being flown stops here, and Poppy goes over the roofs
const RESUME = 178; // to drop back into a street on the far side, the one the Spheres are on
const altitude = (v) => {
  const u = wrap(v);
  return (
    LOW + (STREET - LOW) * ease(SOUND - 10, SOUND + 14, u) + (OVER - STREET) * ease(STREET_END - 34, STREET_END + 18, u) + (STREET - OVER) * ease(RESUME - 14, RESUME + 8, u) + (LAKE - STREET) * ease(CITY_END - 8, CITY_END + 24, u) +
    (VALLEY - LAKE) * ease(LAKE_END - 4, LAKE_END + 18, u) + (LOW - VALLEY) * ease(PERIOD - 28, PERIOD, u)
  );
};

/* ---------- layout: generated once, drawn in every copy of the world ---------- */

const layout = { peaks: [], caps: [], trees: [], towers: [], tiers: [], spires: [], cars: [], boats: [], ferries: [], piers: [] };

// Olympics: a hazy ridge far across the Sound, to the left on the way in.
for (let i = 0; i < 26; i++) {
  const h = rnd(6, 11);
  const p = { x: -rnd(48, 78), z: -rnd(-6, SOUND + 6), h, r: h * rnd(0.9, 1.3), rot: rnd(0, 6.3), shade: rnd(0.85, 1.05) };
  layout.peaks.push(p);
  layout.caps.push(p);
}
// Ferries and sailboats on the Sound, clear of the route.
for (let i = 0; i < 3; i++) layout.ferries.push({ side: (i % 2 ? 1 : -1) * rnd(8.5, 18), z: -rnd(8, SOUND - 14), rot: rnd(-0.5, 0.5) + Math.PI / 2 });
for (let i = 0; i < 7; i++) layout.boats.push({ side: (Math.random() < 0.5 ? -1 : 1) * rnd(3.5, 24), z: -rnd(4, SOUND - 8), rot: rnd(0, 3) });
// The waterfront piers, reaching out from the seawall.
const SHEDS = [0x9c3b2e, 0x4f8f86, 0xd9cfb8, 0x7c5a44, 0x8a9aa0];
for (const x of [-14.5, -9.5, -4.6, 4.6, 9.5, 14.5]) layout.piers.push({ x, len: x === 4.6 ? 8.5 : rnd(5, 7.5), paint: SHEDS[Math.floor(Math.random() * SHEDS.length)] });

// Downtown: narrow, uneven streets. Every fifth row is a cross street.
const TINTS = [0xb9b2a6, 0x8f9aa6, 0x5f7f86, 0xc4ad8c, 0x9c6f5c, 0x6d7078, 0xd8d3c8];
const CITY_FROM = SOUND + 2;
const ROWS = Math.floor((CITY_END - CITY_FROM) / BLOCK);
const rowZ = (gz) => -(CITY_FROM + (gz + 0.5) * BLOCK);
const isCross = (gz) => gz % 5 === 3;
// Landmarks get their own lots: [x, u, clear radius].
// Seattle Center sits apart from the towers, north of downtown: lawns and low
// pavilions with the Needle standing clear of everything. The route runs along its edge.
const CENTER = { x0: -22, x1: -2.1, u0: 73.5, u1: 128 };
const NEEDLE = [-9.5, 106];
const SPHERES = [4.9, 193]; // in among Amazon's dark glass towers, passed after the climb
const SMITH = [6.0, 92];
const COLUMBIA = [7.2, 150];
const lots = [[...SMITH, 1.6], [...COLUMBIA, 2.2], [...SPHERES, 5.4]];
for (let gx = -15; gx <= 15; gx++) {
  for (let gz = 0; gz < ROWS; gz++) {
    if (isCross(gz)) continue;
    const x = gx * BLOCK + rnd(-0.25, 0.25);
    const z = rowZ(gz) + rnd(-0.2, 0.2);
    const gap = Math.abs(x - pathX(-z)); // distance from the route at this point
    const over = -z > STREET_END && -z < RESUME; // between the two streets: roofs to fly over
    const amazon = -z >= RESUME; // the last blocks are Amazon's dark glass
    if (gap < (amazon ? 2.1 : 1.85) && !over) continue; // the street being flown
    if (lots.some(([lx, lu, r]) => Math.hypot(x - lx, -z - lu) < r)) continue;
    if (x > CENTER.x0 && x < CENTER.x1 && -z > CENTER.u0 && -z < CENTER.u1) continue;
    if (x > 1.2 && x < 10.2 && -z > RESUME - 2 && -z < 201) continue; // the Spheres' open plaza
    const sightline = x > -1 && x < 10 && -z > 160 && -z <= RESUME - 2; // kept low so the Spheres show from the rooftops
    const flank = gap < 3.6 && !over; // what lines it: mostly tall, never regular
    const under = gap < 4.5 && over; // what the route passes over: kept below it
    if (!flank && Math.random() < 0.1) continue; // a plaza
    const edge = Math.min(1, (-z - CITY_FROM) / 14, (CITY_END - -z) / 10); // low-rise at the water's edge
    const h = (sightline ? rnd(1.0, 2.4) : under ? rnd(1.6, 3.9) : flank ? (Math.random() < 0.25 ? rnd(2.2, 4) : rnd(4.5, 10)) : Math.random() < 0.2 ? rnd(4, 8.5) : rnd(0.8, 3.6)) * (0.35 + 0.65 * edge);
    const t = { x, z, h, w: flank ? rnd(0.9, 1.25) : rnd(1.1, 1.8), d: rnd(1.2, 2.2), tint: amazon && flank ? 0x33434f : TINTS[Math.floor(Math.random() * TINTS.length)], shade: rnd(0.8, 1.1) };
    layout.towers.push(t);
    if (h > 4 && Math.random() < 0.7) {
      const th = h * rnd(0.15, 0.35);
      layout.tiers.push({ ...t, y: h, h: th, w: t.w * rnd(0.5, 0.75), d: t.d * rnd(0.5, 0.75) });
      if (Math.random() < 0.4) layout.spires.push({ x: t.x, z: t.z, y: h + th, h: rnd(0.8, 2) });
    }
  }
}
// Amazon's towers: tall, dark, striped glass, standing round the Spheres.
for (const [x, u, h] of [[11.6, 186, 10.5], [11.4, 196, 8.6], [5.2, 203.5, 9.2], [-5.2, 190, 9.8]]) {
  layout.towers.push({ x, z: -u, h, w: 2.3, d: 2.6, tint: 0x33434f, shade: 1 });
}
// Columbia Center: the tall dark one. Smith Tower: white, with its pyramid.
layout.towers.push({ x: COLUMBIA[0], z: -COLUMBIA[1], h: 13.5, w: 2.1, d: 2.1, tint: 0x3a3f48, shade: 1 });
layout.tiers.push({ x: COLUMBIA[0] + 0.2, z: -COLUMBIA[1], y: 13.5, h: 1.6, w: 1.5, d: 1.7, tint: 0x3a3f48, shade: 1 });
layout.towers.push({ x: SMITH[0], z: -SMITH[1], h: 3.2, w: 2.0, d: 1.7, tint: 0xe9e4d8, shade: 1 });
layout.tiers.push({ x: SMITH[0], z: -SMITH[1], y: 3.2, h: 3.4, w: 0.95, d: 0.95, tint: 0xe9e4d8, shade: 1 });

// Traffic: one lane each way on the street being flown, on the cross streets, and
// on the floating bridge. Cars shrink away at the ends of their run.
const PAINT = [0xd94b3d, 0xf2c230, 0xf1efe9, 0x2f6fb0, 0x1f1f22, 0x7bbf6a, 0xe8873a];
const pick = () => PAINT[Math.floor(Math.random() * PAINT.length)];
const RUN = STREET_END - CITY_FROM; // the flown street's length
for (let i = 0; i < 28; i++) {
  const away = Math.random() < 0.5;
  layout.cars.push({ lane: away ? 0.36 : -0.36, u: rnd(0, RUN), v: (away ? 1 : -1) * rnd(6, 11), paint: pick(), len: rnd(0.7, 0.95) });
}
const crossRow = (z, y, n) => {
  for (let i = 0; i < n; i++) {
    const east = Math.random() < 0.5;
    layout.cars.push({ cross: true, y, z: z + (east ? 0.36 : -0.36), x: rnd(-HALF, HALF), v: (east ? 1 : -1) * rnd(5, 10), paint: pick(), len: rnd(0.7, 0.95) });
  }
};
for (let gz = 0; gz < ROWS; gz++) if (isCross(gz)) crossRow(rowZ(gz), 0.13, 7);
crossRow(-BRIDGE_U, 0.5, 14);

// Evergreens: thick on the lake's far shore and through the foothills, thinning at the coast.
for (let i = 0; i < 1500; i++) {
  const u = rnd(LAKE_END + 0.5, PERIOD - 1);
  const thin = u > PERIOD - 14 ? (PERIOD - u) / 14 : 1;
  if (Math.random() > thin) continue;
  const off = rnd(-HALF, HALF);
  if (Math.abs(off) < 1.9) continue; // none in Poppy's way
  layout.trees.push({ x: pathX(u) + off, z: -u, s: rnd(0.9, 2.1) });
}
// A few along the city's lake shore, and on Mercer Island's worth of green by the bridge.
for (let i = 0; i < 60; i++) layout.trees.push({ x: rnd(-HALF, HALF), z: -rnd(CITY_END - 1.5, CITY_END + 0.5), s: rnd(0.8, 1.5) });

// Cascades: foothills first, then peaks that wall in the valley, easing off toward the coast.
for (let i = 0; i < 260; i++) {
  const u = rnd(VALLEY_FROM - 6, PERIOD - 6);
  const big = ease(VALLEY_FROM - 6, VALLEY_FROM + 22, u) * (1 - ease(PERIOD - 34, PERIOD - 6, u));
  const side = Math.random() < 0.5 ? -1 : 1;
  const off = Math.random() < 0.55 ? rnd(4.2, 9) : rnd(9, HALF);
  const h = (off < 9 ? rnd(4.5, 8.5) : rnd(2.5, 7.5)) * (0.25 + 0.75 * big);
  const p = { x: pathX(u) + side * off, z: -u, h, r: Math.min(h * rnd(0.5, 0.75), off - 2.3), rot: rnd(0, 6.3), shade: rnd(0.8, 1.1) };
  layout.peaks.push(p);
  if (h > 5) layout.caps.push(p);
}
const RAINIER = { x: pathX(328) + 33, z: -328, h: 25, r: 21 }; // dead ahead after the turn, then sliding by on the right
for (const b of [...layout.ferries, ...layout.boats]) b.x = pathX(-b.z) + b.side; // clear of the route

/* ---------- geometry and materials ---------- */

const flat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.95, flatShading: true, ...extra });
const geo = {
  cone: new THREE.ConeGeometry(1, 1, 6),
  big: new THREE.ConeGeometry(1, 1, 11),
  tree: new THREE.ConeGeometry(0.17, 0.62, 5),
  box: new THREE.BoxGeometry(1, 1, 1),
  sea: new THREE.PlaneGeometry(WIDE * 2, SOUND + 2, 150, 58).rotateX(-Math.PI / 2),
};
const mats = {
  rock: flat(0x6b7370), snow: flat(0xf1efe9), tree: flat(0x2f4f3a), grass: flat(0x4e6048),
  street: flat(0x2f2e2c), mast: flat(0x8d8a84), beacon: new THREE.MeshBasicMaterial({ color: 0xff4a3a }),
  car: flat(0xffffff, { roughness: 0.5 }), sea: flat(0x2f6a86, { roughness: 0.3, metalness: 0.25 }),
  lake: new THREE.MeshStandardMaterial({ color: 0x3b7f97, roughness: 0.22, metalness: 0.3 }),
  white: flat(0xf1efe9, { roughness: 0.6 }), green: flat(0x1f6b4a), wood: flat(0x6b5440), deck: flat(0x8f8d88),
  glow: new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), paint: flat(0xffffff), plaza: flat(0x8f8b83),
  chrome: flat(0xc9ccd0, { roughness: 0.25, metalness: 0.8 }), glass: flat(0x6f8f9a, { roughness: 0.2, metalness: 0.4 }), link: flat(0x1f6fb5, { roughness: 0.5 }),
};
// Tower walls carry a grid of windows, some lit; roofs are plain.
function windows() {
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 64, 128);
  for (let r = 0; r < 14; r++) {
    for (let col = 0; col < 5; col++) {
      const lit = Math.random();
      g.fillStyle = lit < 0.42 ? '#ffd9a0' : lit < 0.5 ? '#bfe3ff' : '#1d2126';
      g.fillRect(4 + col * 12, 5 + r * 9, 8, 5);
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const wall = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, emissive: 0xffffff, emissiveMap: windows(), emissiveIntensity: 0.85 });
mats.tower = [wall, wall, flat(0x77736c), flat(0x77736c), wall, wall]; // +x, -x, +y, -y, +z, -z

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const C = new THREE.Color();
const instanced = (parent, g, mat, items, place, color) => {
  const im = new THREE.InstancedMesh(g, mat, items.length);
  items.forEach((it, i) => {
    place(it);
    im.setMatrixAt(i, M.compose(P, Q.setFromEuler(E), S));
    if (color) im.setColorAt(i, color(it));
  });
  parent.add(im);
  return im;
};
const part = (parent, g, mat, x, y, z, sx = 1, sy = 1, sz = 1) => {
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
};
const ground = (parent, mat, u0, u1, y = 0) => {
  const g = part(parent, new THREE.PlaneGeometry(WIDE * 2, u1 - u0), mat, 0, y, -(u0 + u1) / 2);
  g.rotation.x = -Math.PI / 2;
};
// A snow cap is the top `f` of its cone, fractionally larger so it sits proud.
const cap = (p, f) => { P.set(p.x, p.h * (1 - f / 2) + 0.01, p.z); E.set(0, p.rot ?? 0, 0); S.set(p.r * f * 1.03, p.h * f, p.r * f * 1.03); };

function spaceNeedle() {
  const g = new THREE.Group();
  const cyl = (rt, rb, h, y, mat = mats.white, seg = 14) => part(g, new THREE.CylinderGeometry(rt, rb, h, seg), mat, 0, y + h / 2, 0);
  // Three pairs of slender legs, leaning in to a narrow waist and flaring again under the saucer.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    const leg = new THREE.Group();
    leg.rotation.y = a;
    part(leg, geo.box, mats.white, 0.52, 2.7, 0, 0.16, 5.5, 0.34).rotation.z = 0.115;
    part(leg, geo.box, mats.white, 0.42, 7.1, 0, 0.14, 3.5, 0.3).rotation.z = -0.1;
    g.add(leg);
  }
  cyl(0.17, 0.17, 8.8, 0, mats.mast, 8); // the lift core
  cyl(0.3, 0.3, 0.1, 1.9); // the low ring
  cyl(1.7, 0.6, 0.4, 8.8); // underside of the saucer
  cyl(1.95, 1.95, 0.08, 9.2, mats.glow, 28); // the halo, lit
  cyl(1.5, 1.72, 0.3, 9.28, mats.glow, 28); // the observation deck
  cyl(0.5, 1.62, 0.4, 9.58); // the roof
  cyl(0.2, 0.34, 0.5, 9.98);
  cyl(0.03, 0.09, 2.0, 10.48, mats.mast, 6);
  part(g, geo.box, mats.beacon, 0, 12.5, 0, 0.14, 0.14, 0.14);
  return g;
}
// Seattle Center round the Needle's feet: lawn, the International Fountain, MoPOP's
// crumpled metal, the Science Center's arches, the arena's sloped roof.
function seattleCenter() {
  const g = new THREE.Group();
  const w = CENTER.x1 - CENTER.x0, d = CENTER.u1 - CENTER.u0;
  const lawn = part(g, new THREE.PlaneGeometry(w, d), mats.grass, (CENTER.x0 + CENTER.x1) / 2, 0.03, -(CENTER.u0 + CENTER.u1) / 2);
  lawn.rotation.x = -Math.PI / 2;
  // The fountain: a wide bowl with a silver dome and its jets.
  part(g, new THREE.CylinderGeometry(1.9, 2.1, 0.08, 28), mats.street, -14, 0.08, -112);
  part(g, new THREE.SphereGeometry(0.6, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mats.chrome, -14, 0.1, -112);
  for (let i = 0; i < 7; i++) part(g, geo.box, mats.white, -14 + Math.cos(i * 0.9) * 0.5, 0.9, -112 + Math.sin(i * 0.9) * 0.5, 0.03, rnd(0.5, 1.1), 0.03);
  // MoPOP, next to the Needle.
  const blob = new THREE.IcosahedronGeometry(1, 1);
  for (const [color, x, z, sx, sy, sz] of [[0x7b3fa0, -4.4, -107.5, 1.5, 0.9, 1.3], [0xb5332f, -5.4, -110.6, 1.3, 1.05, 1.6], [0xb8bcc2, -3.7, -110.4, 1.2, 0.8, 1.2], [0xc9a23f, -4.6, -113.2, 1.4, 0.75, 1.1], [0x6aa7d8, -6.4, -113, 1.0, 0.65, 1.0]]) {
    part(g, blob, flat(color, { roughness: 0.3, metalness: 0.65 }), x, sy * 0.5, z, sx, sy, sz).rotation.y = rnd(0, 3);
  }
  // Pacific Science Center: white courtyard buildings and five tall arches over a pool.
  part(g, geo.box, mats.lake, -13.5, 0.05, -90, 4.2, 0.06, 3.4);
  for (const [x, z, sx, sz] of [[-16.6, -90, 1.4, 5.2], [-13.5, -86.6, 5.6, 1.3], [-10.6, -91, 1.2, 3.2]]) part(g, geo.box, mats.white, x, 0.4, z, sx, 0.8, sz);
  const arch = new THREE.TorusGeometry(0.5, 0.045, 5, 16, Math.PI);
  for (let i = 0; i < 5; i++) part(g, arch, mats.white, -14.6 + (i % 3) * 1.1, 0.1, -89.4 - Math.floor(i / 3) * 1.3, 1, 5.2, 1).rotation.y = (i % 2) * (Math.PI / 2);
  // The arena, half sunk under its big sloped roof.
  part(g, geo.box, mats.glass, -15.5, 0.35, -121.5, 4.6, 0.7, 4.6);
  part(g, new THREE.ConeGeometry(3.6, 1.5, 4), mats.street, -15.5, 1.45, -121.5).rotation.y = Math.PI / 4;
  // Low pavilions and trees.
  for (const [x, z, sx, sz] of [[-8.6, -118.5, 3.4, 2.0], [-18.4, -103, 2.2, 3.6], [-10, -96.4, 2.4, 1.4]]) part(g, geo.box, mats.white, x, 0.35, z, sx, 0.7, sz);
  const trees = [];
  for (let i = 0; i < 46; i++) trees.push({ x: rnd(CENTER.x0 + 1, CENTER.x1 - 0.6), z: -rnd(CENTER.u0 + 1, CENTER.u1 - 1) });
  instanced(g, geo.tree, mats.tree, trees.filter((t) => Math.hypot(t.x - NEEDLE[0], -t.z - NEEDLE[1]) > 2.2 && Math.hypot(t.x + 14, t.z + 112) > 2.4), (t) => { P.set(t.x, 0.42, t.z); E.set(0, 0, 0); S.setScalar(1.35); });
  return g;
}
// The Spheres: three glass domes of pentagonal panels, lit from inside, in a row.
function spheres() {
  const g = new THREE.Group();
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fd6cf, roughness: 0.15, metalness: 0.2, flatShading: true, emissive: 0x4f9a68, emissiveIntensity: 0.6, transparent: true, opacity: 0.72 });
  const frame = new THREE.LineBasicMaterial({ color: 0xf1efe9 });
  for (const [z, r] of [[-1.85, 1.2], [0, 1.6], [1.85, 1.2]]) {
    const ball = new THREE.IcosahedronGeometry(r, 1);
    part(g, ball, glass, 0, r * 0.62, z);
    const ribs = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(r * 1.01, 2)), frame);
    ribs.position.set(0, r * 0.62, z);
    g.add(ribs);
    part(g, new THREE.ConeGeometry(0.28, 0.9, 5), mats.tree, 0, 0.45, z); // the plants inside
  }
  return g;
}
function greatWheel() {
  const g = new THREE.Group();
  const R = 3.3, HUB = R + 0.7;
  const wheel = new THREE.Group();
  wheel.position.y = HUB;
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(R, 0.07, 6, 48), mats.white));
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(R * 0.9, 0.03, 5, 48), mats.glow)); // the lights round the rim
  for (let i = 0; i < 10; i++) part(wheel, geo.box, mats.white, 0, 0, 0, 2 * R, 0.03, 0.03).rotation.z = (i / 10) * Math.PI;
  for (let i = 0; i < 21; i++) {
    const a = (i / 21) * Math.PI * 2;
    part(wheel, geo.box, mats.white, Math.cos(a) * (R + 0.16), Math.sin(a) * (R + 0.16), 0, 0.26, 0.3, 0.3); // gondolas
  }
  part(wheel, new THREE.SphereGeometry(0.22, 10, 8), mats.white, 0, 0, 0);
  g.add(wheel);
  // The A-frame: three legs a side, splayed along the pier and meeting at the hub.
  for (const s of [-1, 1]) for (const lean of [-0.42, 0, 0.42]) {
    const leg = part(g, geo.box, mats.white, Math.sin(lean) * HUB / 2, HUB / 2, s * 0.42, 0.11, HUB / Math.cos(lean), 0.11);
    leg.rotation.z = -lean;
    leg.rotation.x = s * 0.1;
  }
  g.userData.wheel = wheel;
  return g;
}

const traffic = []; // each tile's cars, moved every frame
const wheels = []; // each tile's Great Wheel
const trains = []; // each tile's Link train
const monos = []; // each tile's monorail train
const LINK_Z = BRIDGE_U + 1.35;
function buildTile() {
  const tile = new THREE.Group();
  // Water and land.
  part(tile, geo.sea, mats.sea, 0, 0, -(SOUND + 2) / 2 + 1);
  ground(tile, mats.street, SOUND, CITY_END);
  ground(tile, mats.lake, CITY_END, LAKE_END, 0.02);
  ground(tile, mats.grass, LAKE_END, PERIOD);
  ground(tile, mats.grass, -3, 1.2, 0.03); // the beach the forest comes down to

  // The Sound.
  for (const f of layout.ferries) {
    const ferry = new THREE.Group();
    ferry.position.set(f.x, 0.1, f.z);
    ferry.rotation.y = f.rot;
    part(ferry, geo.box, mats.white, 0, 0.3, 0, 4.4, 0.6, 1.3);
    part(ferry, geo.box, mats.green, 0, 0.62, 0, 4.45, 0.09, 1.34); // Washington State Ferries green
    part(ferry, geo.box, mats.white, 0, 0.9, 0, 3.2, 0.46, 1.05);
    part(ferry, geo.box, mats.glow, 0, 0.9, 0, 2.9, 0.12, 1.07);
    for (const s of [-1, 1]) part(ferry, geo.box, mats.white, s * 1.1, 1.3, 0, 0.5, 0.34, 0.5);
    tile.add(ferry);
  }
  instanced(tile, geo.box, mats.white, layout.boats, (b) => { P.set(b.x, 0.16, b.z); E.set(0, b.rot, 0); S.set(0.34, 0.3, 1.2); });
  instanced(tile, geo.cone, mats.white, layout.boats, (b) => { P.set(b.x, 0.95, b.z); E.set(0, b.rot, 0); S.set(0.05, 1.5, 0.42); }); // sails

  // The waterfront.
  instanced(tile, geo.box, mats.wood, layout.piers, (p) => { P.set(p.x, 0.16, -(SOUND - p.len / 2 + 0.5)); E.set(0, 0, 0); S.set(1.7, 0.32, p.len + 1); });
  // Each pier carries a long painted shed with a pitched roof. The Great Wheel's pier
  // keeps its shed short, with the wheel out on the end over the water.
  const shedLen = (p) => (p.x === 4.6 ? 3.4 : p.len * 0.62);
  const shedZ = (p) => -(SOUND - shedLen(p) / 2 - 0.2);
  instanced(tile, geo.box, mats.paint, layout.piers, (p) => { P.set(p.x, 0.62, shedZ(p)); E.set(0, 0, 0); S.set(1.25, 0.6, shedLen(p)); }, (p) => C.set(p.paint));
  instanced(tile, geo.box, mats.street, layout.piers, (p) => { P.set(p.x, 0.88, shedZ(p)); E.set(0, 0, Math.PI / 4); S.set(0.8, 0.8, shedLen(p) + 0.1); });
  const wheel = greatWheel();
  wheel.position.set(4.6, 0.3, -(SOUND - 6.6));
  wheel.rotation.y = -0.8; // nearly in line with its pier, as the real one is, but turned enough to show its face
  tile.add(wheel);
  wheels.push(wheel.userData.wheel);

  // Downtown.
  const block = (t) => { P.set(t.x, (t.y ?? 0) + t.h / 2, t.z); E.set(0, 0, 0); S.set(t.w, t.h, t.d); };
  const tintOf = (t) => C.set(t.tint).multiplyScalar(t.shade);
  instanced(tile, geo.box, mats.tower, layout.towers, block, tintOf);
  instanced(tile, geo.box, mats.tower, layout.tiers, block, tintOf);
  instanced(tile, geo.box, mats.mast, layout.spires, (p) => { P.set(p.x, p.y + p.h / 2, p.z); E.set(0, 0, 0); S.set(0.05, p.h, 0.05); });
  instanced(tile, geo.box, mats.beacon, layout.spires, (p) => { P.set(p.x, p.y + p.h, p.z); E.set(0, 0, 0); S.setScalar(0.13); });
  const needle = spaceNeedle();
  needle.position.set(NEEDLE[0], 0, -NEEDLE[1]);
  needle.scale.setScalar(0.98);
  tile.add(needle);
  tile.add(seattleCenter());
  // The monorail: a raised beam from Seattle Center down the street Poppy flies, and its train.
  const MONO = { x: -1.5, u0: 99, u1: STREET_END - 2 };
  part(tile, geo.box, mats.mast, MONO.x, 1.02, -(MONO.u0 + MONO.u1) / 2, 0.2, 0.14, MONO.u1 - MONO.u0);
  for (let u = MONO.u0 + 1; u < MONO.u1; u += 5.5) part(tile, geo.box, mats.mast, MONO.x, 0.5, -u, 0.14, 1.0, 0.14);
  part(tile, geo.box, mats.white, MONO.x - 0.5, 0.55, -MONO.u0, 0.9, 1.1, 1.8); // its Seattle Center station
  const mono = new THREE.Group();
  for (const z of [-1.05, 1.05]) {
    part(mono, geo.box, mats.white, 0, 0.26, z, 0.42, 0.46, 2.0);
    part(mono, geo.box, mats.beacon, 0, 0.1, z, 0.44, 0.1, 2.02); // the red stripe
    part(mono, geo.box, mats.glow, 0, 0.34, z, 0.44, 0.12, 1.7);
  }
  mono.position.set(MONO.x, 1.1, 0);
  mono.userData = MONO;
  tile.add(mono);
  monos.push(mono);
  const domes = spheres();
  domes.position.set(SPHERES[0], 0, -SPHERES[1]);
  domes.scale.setScalar(1.7);
  tile.add(domes);
  // The Spheres' plaza and its street trees.
  part(tile, geo.box, mats.plaza, SPHERES[0] + 0.8, 0.03, -SPHERES[1] + 4, 9, 0.05, 23);
  for (const [dx, dz] of [[-3.2, -4], [-3.2, -1.3], [-3.2, 1.3], [-3.2, 4], [3.2, -4], [3.2, 4]]) part(tile, geo.tree, mats.tree, SPHERES[0] + dx, 0.5, -SPHERES[1] + dz, 1.5, 1.5, 1.5);
  const pyramid = part(tile, new THREE.ConeGeometry(0.72, 1.5, 4), mats.white, SMITH[0], 6.6 + 0.75, -SMITH[1]);
  pyramid.rotation.y = Math.PI / 4;
  const cars = new THREE.InstancedMesh(geo.box, mats.car, layout.cars.length);
  layout.cars.forEach((c, i) => cars.setColorAt(i, C.set(c.paint)));
  tile.add(cars);
  traffic.push(cars);

  // Lake Washington and its floating bridge.
  part(tile, geo.box, mats.deck, 0, 0.26, -BRIDGE_U - 0.45, WIDE * 2, 0.3, 2.6);
  part(tile, geo.box, mats.white, 0, 0.1, -BRIDGE_U - 0.45, WIDE * 2, 0.16, 3.2); // pontoons
  // Link light rail shares the bridge: its track on the far side, and a train on it.
  part(tile, geo.box, mats.street, 0, 0.42, -LINK_Z, WIDE * 2, 0.03, 0.5);
  const train = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 2.75;
    part(train, geo.box, mats.white, x, 0.3, 0, 2.6, 0.5, 0.46);
    part(train, geo.box, mats.link, x, 0.13, 0, 2.62, 0.14, 0.48); // the blue along the skirt
    part(train, geo.box, mats.glow, x, 0.38, 0, 2.3, 0.14, 0.48); // lit windows
  }
  part(train, geo.box, mats.mast, 0, 0.72, 0, 0.9, 0.04, 0.04); // pantograph
  train.position.set(0, 0.44, -LINK_Z);
  tile.add(train);
  trains.push(train);

  // Forest and mountains.
  instanced(tile, geo.tree, mats.tree, layout.trees, (t) => { P.set(t.x, 0.31 * t.s, t.z); E.set(0, 0, 0); S.setScalar(t.s); });
  instanced(tile, geo.tree, mats.tree, layout.trees, (t) => { P.set(t.x, 0.62 * t.s, t.z); E.set(0, 0, 0); S.setScalar(t.s * 0.72); }); // second tier
  instanced(tile, geo.cone, mats.rock, layout.peaks, (p) => { P.set(p.x, p.h / 2, p.z); E.set(0, p.rot, 0); S.set(p.r, p.h, p.r); }, (p) => C.set(0xffffff).multiplyScalar(p.shade));
  instanced(tile, geo.cone, mats.snow, layout.caps, (p) => cap(p, 0.3));
  // Rainier: alone, far bigger than anything near it, snow most of the way down.
  part(tile, geo.big, mats.rock, RAINIER.x, RAINIER.h / 2, RAINIER.z, RAINIER.r, RAINIER.h, RAINIER.r);
  const f = 0.62;
  part(tile, geo.big, mats.snow, RAINIER.x, RAINIER.h * (1 - f / 2) + 0.02, RAINIER.z, RAINIER.r * f * 1.03, RAINIER.h * f, RAINIER.r * f * 1.03);
  return tile;
}
const field = new THREE.Group();
scene.add(field);
for (let k = -1; k <= 1; k++) {
  const tile = buildTile();
  tile.position.z = -k * PERIOD;
  field.add(tile);
}

/* ---------- things that move ---------- */

function drive(dt) {
  layout.cars.forEach((c, i) => {
    let k;
    if (c.cross) {
      c.x = ((((c.x + c.v * dt + HALF) % (2 * HALF)) + 2 * HALF) % (2 * HALF)) - HALF;
      k = Math.min(1, (HALF - Math.abs(c.x)) / 3);
      P.set(c.x, c.y, c.z);
      S.set(c.len * k, 0.26 * k, 0.4 * k);
    } else {
      c.u = (((c.u + c.v * dt) % RUN) + RUN) % RUN;
      k = Math.min(1, c.u / 4, (RUN - c.u) / 4);
      const u = CITY_FROM + c.u;
      P.set(pathX(u) + c.lane, 0.13, -u);
      S.set(0.4 * k, 0.26 * k, c.len * k);
    }
    M.compose(P, Q.identity(), S);
    for (const cars of traffic) cars.setMatrixAt(i, M);
  });
  for (const cars of traffic) cars.instanceMatrix.needsUpdate = true;
}

// The swell on the Sound: a few crossing wave trains, flattening out at the seawall.
const seaPos = geo.sea.attributes.position;
const seaLen = SOUND + 2;
function swell(t) {
  for (let i = 0; i < seaPos.count; i++) {
    const x = seaPos.getX(i);
    const z = seaPos.getZ(i);
    const calm = Math.min(1, (z + seaLen / 2) / 8, (seaLen / 2 - z) / 5); // still at both shores
    seaPos.setY(i, Math.max(0, calm) * (0.2 * Math.sin(z * 0.82 + t * 2.6) + 0.13 * Math.sin(x * 0.55 + z * 0.45 - t * 1.9) + 0.08 * Math.sin(x * 0.95 - z * 0.27 - t * 3.1)));
  }
  seaPos.needsUpdate = true;
  geo.sea.computeVertexNormals();
}

// Drizzle and speed, in one: streaks in the air around the drone.
const LINES = 90;
const streak = new Float32Array(LINES * 6);
const lines = [];
for (let i = 0; i < LINES; i++) {
  lines.push({ x: (Math.random() - 0.5) * 9, y: -1.4 + Math.random() * 3, z: (Math.random() - 0.5) * 30, len: 0.5 + Math.random() * 1.6, v: 0.8 + Math.random() * 0.7 });
}
const streakGeo = new THREE.BufferGeometry();
streakGeo.setAttribute('position', new THREE.BufferAttribute(streak, 3));
const air = new THREE.LineSegments(streakGeo, new THREE.LineBasicMaterial({ color: 0xd8d4ca, transparent: true, opacity: 0.32 }));
air.frustumCulled = false;
scene.add(air);

// Poppy, nose down and leaning into it.
const poppy = createPoppy(0x2fb574);
const drone = new THREE.Group();
drone.add(poppy.group);
poppy.group.position.y = -poppy.height / 2;
drone.rotation.order = 'YXZ';
scene.add(drone);

// Seen from behind and a little to one side, looking ahead more than down.
const EYE = new THREE.Vector3(0.85, 0.3, 3.2); // relative to the drone
const AIM = new THREE.Vector3(0, -0.42, -0.9);
let back = 1;

// Motion blur: each frame is blended over a fading copy of the ones before it, so the
// ground, which moves a long way per frame, smears, and the drone, which barely moves, stays sharp.
let composer = null;
if (!reducedMotion) {
  composer = new EffectComposer(stage.renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new AfterimagePass(0.74));
  composer.addPass(new OutputPass());
  stage.render = () => composer.render();
}
stage.onResize = (w, h) => {
  if (composer) {
    composer.setPixelRatio(stage.renderer.getPixelRatio());
    composer.setSize(w, h);
  }
  // Step back on tall, narrow screens so the drone stays in frame.
  back = THREE.MathUtils.clamp(1.25 / (w / h), 1, 2.1);
};
stage.onResize(stage.width, stage.height);

const look = new THREE.Vector3();
const att = { yaw: 0, pitch: -0.4, roll: 0, cam: 0 };
const UP = new THREE.Vector3(0, 1, 0);
const here = new THREE.Vector3();
// Start out over the water, with the skyline coming up (?u=170 starts elsewhere on the loop, for checking).
const query = new URLSearchParams(location.search);
const HOLD = query.has('hold'); // ?u=170&hold freezes the flight there
let traveled = Number(query.get('u')) || SOUND - 55;
stage.onFrame = (dt, t) => {
  const v = reducedMotion ? 0 : SPEED;
  if (!HOLD) traveled = (traveled + v * dt) % PERIOD;
  field.position.z = traveled;
  swell(t);
  drive(reducedMotion ? 0 : dt);
  for (const w of wheels) w.rotation.z = t * 0.25;
  for (const m of monos) { const { u0, u1 } = m.userData; m.position.z = -((u0 + u1) / 2 + (u1 - u0 - 6) / 2 * Math.sin(t * 0.45)); }
  // The train crosses the lake so that it is passing under the route just as Poppy
  // goes over: its place on the bridge follows how far away the drone still is.
  const ahead = ((BRIDGE_U - traveled + PERIOD * 1.5) % PERIOD) - PERIOD / 2;
  for (const tr of trains) tr.position.x = pathX(BRIDGE_U) + ahead * 0.3;

  // Where the drone is: on the route, at the height the ground below calls for.
  const alt = altitude(traveled);
  const x = pathX(traveled);
  // Attitude is read off a long stretch of the route and then eased toward, so
  // the drone rolls into a turn and out of it rather than snapping.
  const slope = (pathX(traveled + 5) - pathX(traveled - 5)) / 10; // which way the route heads
  const curve = (pathX(traveled + 9) - 2 * x + pathX(traveled - 9)) / 81; // how hard it is turning
  const climb = (altitude(traveled + 5) - altitude(traveled - 5)) / 10;
  const k = 1 - Math.exp(-dt * 2.2);
  att.yaw += (-Math.atan(slope) - att.yaw) * k;
  att.pitch += (-0.4 + climb * 0.3 - att.pitch) * k;
  att.roll += (THREE.MathUtils.clamp(-curve * 11, -0.4, 0.4) - att.roll) * k;
  drone.position.set(x, alt + Math.sin(t * 0.9) * 0.03, 0);
  drone.rotation.set(att.pitch, att.yaw, att.roll + Math.sin(t * 0.7) * 0.015);

  // The camera rides along, locked to the drone so it stays centerd and sharp.
  // It swings round behind the drone a beat late, so a turn reads as a turn.
  att.cam += (att.yaw - att.cam) * (1 - Math.exp(-dt * 1.5));
  look.copy(AIM).applyAxisAngle(UP, att.cam).add(here.set(x, alt, 0));
  camera.position.copy(EYE).sub(AIM).multiplyScalar(back).applyAxisAngle(UP, att.cam).add(look);
  camera.lookAt(look);
  air.position.copy(here);
  air.rotation.y = att.yaw;

  for (let i = 0; i < LINES; i++) {
    const l = lines[i];
    l.z += v * l.v * dt;
    if (l.z > 15) l.z -= 30;
    streak.set([l.x, l.y, l.z, l.x, l.y, l.z + l.len], i * 6);
  }
  streakGeo.attributes.position.needsUpdate = true;
  poppy.spin(dt, reducedMotion ? 0 : 1);
};
