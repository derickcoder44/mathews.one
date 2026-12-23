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
 * The 404 page: Poppy in fast forward flight over mountains, a city and open ocean,
 * repeating for ever. The drone stays put and the world scrolls under it, wrapping
 * every PERIOD metres.
 */
const SPEED = 34; // m/s over the ground
const SEG = 70; // length of each kind of terrain
const PERIOD = SEG * 3;

const stage = createStage(document.getElementById('lost-canvas'), { fov: 34 });
const { scene, camera } = stage;
camera.far = 140;
camera.updateProjectionMatrix();
addStudio(scene, { shadowSize: 3, shadowOpacity: 0.22, lightPos: [3, 12, -2] });
// Distant terrain fades into a hazy sky: dusk in the dark theme, daylight in the light one.
scene.fog = new THREE.Fog(0x000000, 18, 70);
scene.background = new THREE.Color();
const matchPage = () => {
  scene.fog.color.set(document.documentElement.dataset.theme === 'dark' ? 0x2b3440 : 0xcbd8e0);
  scene.background.copy(scene.fog.color);
};
matchPage();
new MutationObserver(matchPage).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

// The world: mountains, then a city, then open ocean, each SEG metres long, repeating
// for ever. Flight is along -Z, so the ground slides towards +Z. One repeat is laid
// out once and drawn three times end to end, so the wrap is seamless.
const flat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.95, flatShading: true, ...extra });
const rnd = (a, b) => a + Math.random() * (b - a);
const HALF = 34; // half-width of the strip that has things on it
const WIDE = 130; // half-width of the ground itself, out past where the haze hides it
const layout = { peaks: [], caps: [], trees: [], towers: [], tiers: [], spires: [], cars: [], boats: [] };

// Where the flight path runs: it weaves the whole way round, and the valley, the
// streets and the boats are laid out around it. u is the distance into the repeat
// (0 at the start of the mountains); the curve closes on itself after PERIOD.
const wrap = (u) => ((u % PERIOD) + PERIOD) % PERIOD;
const W = (Math.PI * 2) / PERIOD;
const ease = (a, b, x) => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const VALLEY_X = -5; // the valley runs down the left
const STREET_X = 5.2; // the boulevard through the city, on the right
// A route with a reason for every move: follow the winding valley, bank right as it
// opens out, run the length of a boulevard between the towers, ease out over the
// sea, then swing back left to line up with the valley again.
const valleyX = (v) => {
  const u = wrap(v);
  const wind = u < 52 ? 1.3 * Math.sin((u / 52) * Math.PI * 2) : 0;
  return VALLEY_X + wind + (STREET_X - VALLEY_X) * ease(54, 84, u) - STREET_X * ease(2 * SEG - 6, 2 * SEG + 24, u) + VALLEY_X * ease(3 * SEG - 28, 3 * SEG, u);
};

// Mountains: z from 0 to -SEG. A clear valley floor along the path, walled in by
// peaks taller than the drone flies, with the range falling away further out.
for (let i = 0; i < 230; i++) {
  const u = rnd(1.5, SEG - 1.5);
  const side = Math.random() < 0.5 ? -1 : 1;
  const off = Math.random() < 0.55 ? rnd(4.2, 9) : rnd(9, HALF); // distance from the valley floor
  const h = off < 9 ? rnd(4.5, 8.5) : rnd(2.5, 7);
  const r = Math.min(h * rnd(0.5, 0.75), off - 2.3); // never spills onto the floor
  const x = valleyX(u) + side * off;
  layout.peaks.push({ x, z: -u, h, r, rot: rnd(0, 6.3), shade: rnd(0.8, 1.1) });
  if (h > 5.2) layout.caps.push({ x, z: -u, h, r, rot: rnd(0, 6.3) });
}
for (let i = 0; i < 260; i++) layout.trees.push({ x: rnd(-HALF, HALF), z: -rnd(0.5, SEG - 0.5), s: rnd(0.7, 1.4) });

// City: z from -SEG to -2*SEG. Blocks on a street grid, tallest away from the flight path.
const BLOCK = 2.6;
const TINTS = [0xb9b2a6, 0x8f9aa6, 0x5f7f86, 0xc4ad8c, 0x9c6f5c, 0x6d7078, 0xd8d3c8];
for (let gx = -15; gx <= 15; gx++) {
  for (let gz = 0; gz < Math.floor(SEG / BLOCK); gz++) {
    const x = gx * BLOCK;
    const zc = -SEG - (gz + 0.5) * BLOCK;
    const gap = Math.abs(x - valleyX(-zc)); // distance from the route at this point
    if (gap < 2.3) continue; // the boulevard, and the way into and out of it
    const flank = gap < 4.4; // the walls of the canyon: always there, always tall
    if (!flank && Math.random() < 0.12) continue; // a plaza
    const h = flank ? rnd(5, 9.5) : Math.random() < 0.2 ? rnd(4, 8.5) : rnd(0.8, 3.6);
    const t = { x: x + rnd(-0.1, 0.1), z: zc, h, w: rnd(1.2, 1.7), d: rnd(1.3, 2.1), tint: TINTS[Math.floor(Math.random() * TINTS.length)], shade: rnd(0.8, 1.1) };
    layout.towers.push(t);
    // Tall ones step in towards the top, and some carry a mast with a beacon.
    if (h > 4 && Math.random() < 0.7) {
      const th = h * rnd(0.15, 0.35);
      layout.tiers.push({ ...t, y: h, h: th, w: t.w * rnd(0.5, 0.75), d: t.d * rnd(0.5, 0.75) });
      if (Math.random() < 0.5) layout.spires.push({ x: t.x, z: t.z, y: h + th, h: rnd(0.8, 2.2) });
    }
  }
}

// Traffic on the boulevard: two lanes each way, wrapping within the city's length.
const PAINT = [0xd94b3d, 0xf2c230, 0xf1efe9, 0x2f6fb0, 0x1f1f22, 0x7bbf6a, 0xe8873a];
for (let i = 0; i < 46; i++) {
  const lane = Math.floor(Math.random() * 4); // 0,1 towards the sea; 2,3 away from it
  const away = lane >= 2;
  layout.cars.push({
    lane: (away ? 1 : -1) * (0.45 + (lane % 2) * 0.75),
    u: rnd(0, SEG),
    v: (away ? 1 : -1) * rnd(7, 13),
    paint: PAINT[Math.floor(Math.random() * PAINT.length)],
    len: rnd(0.8, 1.15),
  });
}

// Ocean: z from -2*SEG to -3*SEG. A few boats; the swell is animated below.
for (let i = 0; i < 9; i++) {
  const u = 2 * SEG + rnd(4, SEG - 4);
  const side = Math.random() < 0.5 ? -1 : 1;
  layout.boats.push({ x: valleyX(u) + side * rnd(3, HALF * 0.7), z: -u, rot: rnd(-0.5, 0.5) });
}

const geo = {
  peak: new THREE.ConeGeometry(1, 1, 6),
  tree: new THREE.ConeGeometry(0.16, 0.55, 5),
  box: new THREE.BoxGeometry(1, 1, 1),
  plane: new THREE.PlaneGeometry(WIDE * 2, SEG),
  sea: new THREE.PlaneGeometry(WIDE * 2, SEG, 150, 56).rotateX(-Math.PI / 2),
};
const mats = {
  rock: flat(0x6f7568), snow: flat(0xf1efe9), tree: flat(0x3f5a40), grass: flat(0x56664a),
  street: flat(0x2f2e2c), mast: flat(0x8d8a84), beacon: new THREE.MeshBasicMaterial({ color: 0xff4a3a }), car: flat(0xffffff, { roughness: 0.5 }),
  sea: flat(0x2f6f8f, { roughness: 0.3, metalness: 0.25 }), boat: flat(0xf1efe9),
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
const roof = flat(0x77736c);
mats.tower = [wall, wall, roof, roof, wall, wall]; // +x, -x, +y, -y, +z, -z
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const C = new THREE.Color();
const instanced = (parent, g, mat, items, place, colour) => {
  const im = new THREE.InstancedMesh(g, mat, items.length);
  items.forEach((it, i) => {
    place(it);
    im.setMatrixAt(i, M.compose(P, Q.setFromEuler(E), S));
    if (colour) im.setColorAt(i, colour(it));
  });
  parent.add(im);
};
const ground = (parent, mat, k) => {
  const g = new THREE.Mesh(geo.plane, mat);
  g.rotation.x = -Math.PI / 2;
  g.position.set(0, 0, -(k + 0.5) * SEG);
  parent.add(g);
};
const traffic = []; // each tile's cars, moved every frame
function buildTile() {
  const tile = new THREE.Group();
  ground(tile, mats.grass, 0);
  ground(tile, mats.street, 1);
  const sea = new THREE.Mesh(geo.sea, mats.sea); // one shared surface, animated once per frame
  sea.position.set(0, 0, -2.5 * SEG);
  tile.add(sea);
  instanced(tile, geo.peak, mats.rock, layout.peaks, (p) => { P.set(p.x, p.h / 2, p.z); E.set(0, p.rot, 0); S.set(p.r, p.h, p.r); }, (p) => C.set(0xffffff).multiplyScalar(p.shade));
  instanced(tile, geo.peak, mats.snow, layout.caps, (p) => { P.set(p.x, p.h * 0.86, p.z); E.set(0, p.rot, 0); S.set(p.r * 0.3, p.h * 0.3, p.r * 0.3); });
  instanced(tile, geo.tree, mats.tree, layout.trees, (t) => { P.set(t.x, 0.27 * t.s, t.z); E.set(0, 0, 0); S.setScalar(t.s); });
  const block = (t) => { P.set(t.x, (t.y ?? 0) + t.h / 2, t.z); E.set(0, 0, 0); S.set(t.w, t.h, t.d); };
  const paint = (t) => C.set(t.tint).multiplyScalar(t.shade);
  instanced(tile, geo.box, mats.tower, layout.towers, block, paint);
  instanced(tile, geo.box, mats.tower, layout.tiers, block, paint);
  instanced(tile, geo.box, mats.mast, layout.spires, (p) => { P.set(p.x, p.y + p.h / 2, p.z); E.set(0, 0, 0); S.set(0.05, p.h, 0.05); });
  instanced(tile, geo.box, mats.beacon, layout.spires, (p) => { P.set(p.x, p.y + p.h, p.z); E.set(0, 0, 0); S.setScalar(0.13); });
  const cars = new THREE.InstancedMesh(geo.box, mats.car, layout.cars.length);
  layout.cars.forEach((c, i) => cars.setColorAt(i, C.set(c.paint)));
  tile.add(cars);
  traffic.push(cars);
  instanced(tile, geo.box, mats.boat, layout.boats, (b) => { P.set(b.x, 0.2, b.z); E.set(0, b.rot, 0); S.set(0.5, 0.4, 1.5); });
  return tile;
}
const field = new THREE.Group();
scene.add(field);
for (let k = -1; k <= 1; k++) {
  const tile = buildTile();
  tile.position.z = -k * PERIOD;
  field.add(tile);
}

// Cars drive along the boulevard, following its line, and wrap at the city limits.
function drive(dt) {
  for (const c of layout.cars) c.u = (((c.u + c.v * dt) % SEG) + SEG) % SEG;
  layout.cars.forEach((c, i) => {
    const u = SEG + c.u;
    P.set(valleyX(u) + c.lane, 0.13, -u);
    S.set(0.42, 0.26, c.len);
    M.compose(P, Q.identity(), S);
    for (const cars of traffic) cars.setMatrixAt(i, M);
  });
  for (const cars of traffic) cars.instanceMatrix.needsUpdate = true;
}

// The swell: a few crossing wave trains. The pattern repeats across the surface's
// own length, so the three copies meet without a seam.
const seaPos = geo.sea.attributes.position;
const K = (Math.PI * 2) / SEG;
function swell(t) {
  for (let i = 0; i < seaPos.count; i++) {
    const x = seaPos.getX(i);
    const z = seaPos.getZ(i);
    seaPos.setY(i, 0.2 * Math.sin(z * K * 9 + t * 2.6) + 0.13 * Math.sin(x * 0.55 + z * K * 5 - t * 1.9) + 0.08 * Math.sin(x * 0.95 - z * K * 3 - t * 3.1));
  }
  seaPos.needsUpdate = true;
  geo.sea.computeVertexNormals();
}

// How high Poppy flies along the repeat: through the valley below the peaks, up
// and over the city, then down to skim the waves.
const smooth = (a, b, x) => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const VALLEY = 2.3, CITY = 3.0, SEA = 1.1; // the city is flown below the rooftops
const altitude = (v) => {
  const u = wrap(v);
  return VALLEY + (CITY - VALLEY) * smooth(SEG - 18, SEG + 14, u) - (CITY - SEA) * smooth(2 * SEG - 22, 2 * SEG + 30, u) + (VALLEY - SEA) * smooth(3 * SEG - 30, 3 * SEG, u) ;
};

// Speed lines in the air around the drone.
const LINES = 90;
const streak = new Float32Array(LINES * 6);
const lines = [];
for (let i = 0; i < LINES; i++) {
  lines.push({
    x: (Math.random() - 0.5) * 9,
    y: -1.4 + Math.random() * 3,
    z: (Math.random() - 0.5) * 30,
    len: 0.5 + Math.random() * 1.6,
    v: 0.8 + Math.random() * 0.7,
  });
}
const streakGeo = new THREE.BufferGeometry();
streakGeo.setAttribute('position', new THREE.BufferAttribute(streak, 3));
scene.add(new THREE.LineSegments(streakGeo, new THREE.LineBasicMaterial({ color: 0xd8d4ca, transparent: true, opacity: 0.32 })));

// Poppy, nose down and leaning into it.
const poppy = createPoppy(0x2fb574);
const drone = new THREE.Group();
drone.add(poppy.group);
poppy.group.position.y = -poppy.height / 2;
scene.add(drone);

// Seen from behind and to one side, so the rows rush towards the viewer. The
// camera aims well below the drone, which leaves the lower half for the text.
const EYE = new THREE.Vector3(1.2, 0.3, 3.1); // relative to the drone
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

const at = new THREE.Vector3();
const look = new THREE.Vector3();
let travelled = 0;
stage.onFrame = (dt, t) => {
  const v = reducedMotion ? 0 : SPEED;
  travelled = (travelled + v * dt) % PERIOD;
  field.position.z = travelled;

  swell(t);
  drive(reducedMotion ? 0 : dt);

  // Where the drone is: on the path, at the height the terrain below calls for.
  const alt = altitude(travelled);
  const x = valleyX(travelled);
  const slope = (valleyX(travelled + 1.5) - valleyX(travelled - 1.5)) / 3; // which way the path heads
  const curve = (valleyX(travelled + 3) - 2 * x + valleyX(travelled - 3)) / 9; // how hard it is turning
  const climb = (altitude(travelled + 1.5) - altitude(travelled - 1.5)) / 3;
  at.set(x + Math.sin(t * 1.7) * 0.04, alt + Math.sin(t * 2.9) * 0.03, Math.sin(t * 1.1) * 0.05);
  drone.position.copy(at);
  drone.rotation.order = 'YXZ';
  drone.rotation.y = -Math.atan(slope); // nose along the path
  drone.rotation.x = -0.42 + climb * 0.35 + Math.sin(t * 3.3) * 0.02; // nose up in the climb, further down in the dive
  drone.rotation.z = THREE.MathUtils.clamp(-curve * 11, -0.45, 0.45) + Math.sin(t * 2.1) * 0.04; // bank into each turn

  // The camera rides along behind and to one side.
  look.set(x, alt, 0).add(AIM); // locked to the drone, so it stays centred and sharp
  camera.position.copy(look).addScaledVector(EYE.clone().sub(AIM), back);
  camera.lookAt(look);

  for (let i = 0; i < LINES; i++) {
    const l = lines[i];
    l.z += v * l.v * dt;
    if (l.z > 15) l.z -= 30;
    streak.set([x + l.x, alt + l.y, l.z, x + l.x, alt + l.y, l.z + l.len], i * 6);
  }
  streakGeo.attributes.position.needsUpdate = true;

  poppy.spin(dt, reducedMotion ? 0 : 1);
};
