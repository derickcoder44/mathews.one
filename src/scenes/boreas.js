import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/**
 * Boreas: a hand-modelled coaxial X8 (four arms, eight motors) built from primitives.
 *
 * Dimensions measured off the CAD (millimetres, CAD frame: Z up, origin at the hub):
 *   overall            1944 x 1944 x 534 (prop tips, feet to mast tops)
 *   arms               4 round carbon tubes, 35 OD x 889 long, axis 77 above the hub datum,
 *                      laid out as a pinwheel: each tube is offset 126 from centre, runs
 *                      through the hub and butts into the side of the next one
 *   motors             coaxial pair at 736 along / 126 across each arm (1493 diagonal),
 *                      68 dia x 34 cans, mount plates 88 x 52 clamped round the tube
 *   props              21 in (533 dia) two-blade, upper disc at +132, lower at +11
 *   hub plates         305 square at 0, +53 and +100; 188 square payload plate under the hub;
 *                      210 x 180 battery deck at +144 on 40 standoffs
 *   batteries          two 68 x 210 x 88 packs side by side on the deck
 *   landing gear       four 25 dia legs hinged under the hub corners, splayed ~14.5 deg
 *                      tangentially, 80 x 80 x 50 feet; stance 428 across, floor at -267
 *   masts              two 150 x 25 x 200 truss masts clamped on opposite arms, each
 *                      carrying a 46 x 350 x 19 slotted carbon rail at +251
 *
 * The model is built in the CAD frame (mm, Z up) inside `cad`, which is rotated and scaled
 * so the returned group is in metres, Y up, feet on y = 0. Forward is -Z (CAD +Y).
 */

const ACCENT = 0xe0b01c; // this project's accent, matched in style.css
const FLOOR = 267; // CAD datum to the underside of the feet
const TUBE_Z = 77;
const OFFSET = 126; // arm tube offset from the hub centre
const MOTOR_X = 736;

export function createBoreas() {
  const group = new THREE.Group();
  const cad = new THREE.Group();
  cad.rotation.x = -Math.PI / 2;
  cad.scale.setScalar(0.001);
  cad.position.y = FLOOR / 1000;
  group.add(cad);

  const shell = new THREE.MeshStandardMaterial({ color: 0xf2f0ec, roughness: 0.55, metalness: 0.05 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c2b29, roughness: 0.5, metalness: 0.3 });
  const carbon = new THREE.MeshStandardMaterial({ color: 0x242423, roughness: 0.36, metalness: 0.4 });
  const plateMat = new THREE.MeshStandardMaterial({ color: 0x302f2d, roughness: 0.45, metalness: 0.3 });
  const alloy = new THREE.MeshStandardMaterial({ color: 0xb4b2ad, roughness: 0.35, metalness: 0.7 });
  const accent = new THREE.MeshStandardMaterial({ color: ACCENT, roughness: 0.45 });
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x2c2b29, roughness: 0.32, metalness: 0.35, side: THREE.DoubleSide });
  const discMat = new THREE.MeshBasicMaterial({ color: 0x2c2b29, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });

  const mesh = (parent, geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const box = (parent, mat, sx, sy, sz, x, y, z) => mesh(parent, new THREE.BoxGeometry(sx, sy, sz), mat, x, y, z);
  /** Cylinder along a CAD axis, centred at x, y, z. */
  const cyl = (parent, mat, r, len, x, y, z, axis = 'z', seg = 28, r2 = r) => {
    const m = mesh(parent, new THREE.CylinderGeometry(r2, r, len, seg), mat, x, y, z);
    if (axis === 'z') m.rotation.x = Math.PI / 2;
    if (axis === 'x') m.rotation.z = -Math.PI / 2;
    return m;
  };
  /** Vertical cylinder from z0 to z1. */
  const post = (parent, mat, r, x, y, z0, z1, seg = 12) => cyl(parent, mat, r, z1 - z0, x, y, (z0 + z1) / 2, 'z', seg);
  /** Cylinder between two points. */
  const strut = (parent, mat, r, a, b, seg = 20) => {
    const va = new THREE.Vector3(...a);
    const d = new THREE.Vector3(...b).sub(va);
    const m = mesh(parent, new THREE.CylinderGeometry(r, r, d.length(), seg), mat);
    m.position.copy(va).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    return m;
  };
  const rrect = (w, h, r, cx = 0, cy = 0, Ctor = THREE.Shape) => {
    const s = new Ctor();
    const x = cx - w / 2;
    const y = cy - h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y);
    s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
    s.lineTo(x + w, y + h - r);
    s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    s.lineTo(x + r, y + h);
    s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    s.lineTo(x, y + r);
    s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
    return s;
  };
  const hole = (w, h, r, cx, cy) => rrect(w, h, r, cx, cy, THREE.Path);
  const poly = (pts) => new THREE.Path(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  /** Flat plate: a shape in CAD XY, extruded up from z. */
  const plate = (parent, mat, shape, t, z) =>
    mesh(parent, new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 8 }), mat, 0, 0, z);

  // ---- Hub: three 305 mm plates, payload plate below, electronics between. ----
  plate(cad, plateMat, rrect(305, 305, 8), 3, 0);
  const payload = rrect(188, 188, 12);
  payload.holes.push(hole(30, 96, 12, -12, 0));
  plate(cad, shell, payload, 5, 3);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) post(cad, alloy, 5, sx * 75, sy * 75, 8, 50.5, 6);

  const lower = rrect(305, 305, 6);
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      lower.holes.push(poly([[30, 64], [68, 64], [68, 26], [56, 26], [30, 52]].map(([x, y]) => [x * sx, y * sy])));
  plate(cad, plateMat, lower, 5, 50.5);

  // Flight-controller stack, visible through the upper plate's cut-out.
  box(cad, dark, 100, 110, 14, 0, 0, 64);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) post(cad, alloy, 4.5, sx * 42, sy * 42, 55.5, 86, 6);
  box(cad, dark, 100, 100, 3, 0, 0, 87);
  box(cad, shell, 52, 88, 9, 0, 0, 92).rotation.z = -0.52;

  const upper = rrect(305, 305, 6);
  upper.holes.push(poly(Array.from({ length: 10 }, (_, i) => [97 * Math.cos((i + 0.5) * Math.PI / 5), 97 * Math.sin((i + 0.5) * Math.PI / 5)])));
  upper.holes.push(hole(45, 28, 6, -117, 126), hole(28, 45, 6, 126, 117), hole(45, 28, 6, 117, -126), hole(28, 45, 6, -126, -117));
  plate(cad, plateMat, upper, 3, 98.5);

  // Battery deck and the two packs.
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) post(cad, alloy, 5, sx * 95, sy * 80, 101.5, 141.5, 6);
  const deck = rrect(210, 180, 10);
  deck.holes.push(hole(4, 80, 2, -85, 0), hole(4, 80, 2, 85, 0));
  plate(cad, plateMat, deck, 5, 141.5);
  box(cad, dark, 140, 20, 40, 0, -89, 121); // companion module under the deck's rear edge
  for (const sx of [-1, 1]) {
    const pack = mesh(cad, new RoundedBoxGeometry(68, 210, 88, 3, 5), accent, sx * 36.5, 0, 190.5);
    pack.userData.part = 'battery';
    box(cad, dark, 40, 4, 30, sx * 36.5, -106, 190.5); // connector end
  }

  // ---- One prop blade, lofted from root to tip with taper and twist. ----
  const R = 266.5;
  function bladeGeometry(dir) {
    const st = [
      // radius, chord, thickness, pitch (deg)
      [14, 16, 6, 10], [30, 22, 5.4, 18], [60, 36, 4.6, 22], [100, 46, 4, 15], [140, 44, 3.2, 11],
      [180, 38, 2.6, 8.5], [220, 30, 2, 7], [250, 22, 1.5, 6], [262, 14, 1.2, 5.5], [R, 5, 0.8, 5.5],
    ];
    const N = 8;
    const pos = [];
    const idx = [];
    for (const [r, c, t, deg] of st) {
      const b = THREE.MathUtils.degToRad(deg);
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        const u = Math.cos(a) * c * 0.5 + c * 0.08; // chordwise, leading edge positive
        const v = Math.sin(a) * t * 0.5 * (1 + 0.4 * Math.cos(a)); // fatter toward the leading edge
        pos.push(r, dir * (u * Math.cos(b) - v * Math.sin(b)), u * Math.sin(b) + v * Math.cos(b));
      }
    }
    for (let s = 0; s < st.length - 1; s++)
      for (let i = 0; i < N; i++) {
        const a = s * N + i;
        const b = s * N + ((i + 1) % N);
        idx.push(a, b, a + N, b, b + N, a + N);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  const blades = { 1: bladeGeometry(1), [-1]: bladeGeometry(-1) };
  const discGeo = new THREE.RingGeometry(20, R, 64);

  const props = [];
  function addProp(parent, x, y, z, dir, angle) {
    const p = new THREE.Group();
    p.position.set(x, y, z);
    p.rotation.z = angle;
    for (const a of [0, Math.PI]) mesh(p, blades[dir], bladeMat).rotation.z = a;
    cyl(p, dark, 15, 9, 0, 0, 0, 'z', 24);
    const d = new THREE.Mesh(discGeo, discMat);
    p.add(d);
    p.userData.dir = dir;
    parent.add(p);
    props.push(p);
  }

  // ---- Four identical quadrants: arm, motor pod, ESC brackets, corner clamp, leg. ----
  for (let k = 0; k < 4; k++) {
    const q = new THREE.Group();
    q.rotation.z = (k * Math.PI) / 2;
    cad.add(q);
    const front = k === 1; // the arm pointing along CAD +Y
    const y = OFFSET;

    // Arm tube: runs from the far side of the hub (butting into the next tube) out to the motor.
    cyl(q, carbon, 17.5, 889, 340, y, TUBE_Z, 'x', 32);
    if (front) cyl(q, accent, 18.3, 16, 600, y, TUBE_Z, 'x', 32);

    // Corner clamp where the neighbouring tube butts into this one, and its four standoffs.
    box(q, shell, 49, 67, 20.5, y, 118, 65.75);
    box(q, shell, 49, 67, 20, y, 118, 88);
    for (const [sx, sy] of [[147, 147], [147, 88], [105, 147], [105, 88]]) post(q, alloy, 3.5, sx, sy, 55.5, 98.5, 8);

    // Two ESC brackets straddling the tube and hanging off the hub edge.
    for (const cx of [16, 101]) {
      for (const s of [-1, 1]) box(q, shell, 5, 56, 43, cx + s * 29, 132.5, 76.5);
      box(q, shell, 63, 4, 43, cx, 160, 76.5);
      box(q, shell, 50, 24, 4, cx, 172, 60);
      box(q, dark, 46, 20, 26, cx, 172, 78);
    }
    post(q, alloy, 4, 6, 141, 3, 50.5, 6);

    // Motor pod: two plates clamped round the tube, a motor above and one inverted below.
    for (const z of [53, 100]) mesh(q, new RoundedBoxGeometry(88, 52, 4, 2, 1.5), plateMat, MOTOR_X, y, z);
    for (const s of [-1, 1]) box(q, front ? accent : shell, 8, 52, 43, MOTOR_X + s * 39, y, 76.5);
    for (const s of [1, -1]) {
      const zz = (z) => 76.5 + s * (z - 76.5); // mirror about the tube axis for the lower motor
      cyl(q, dark, 30, 5, MOTOR_X, y, zz(104.5), 'z', 36);
      cyl(q, alloy, 27, 3, MOTOR_X, y, zz(108.5), 'z', 36);
      cyl(q, dark, 34, 21, MOTOR_X, y, zz(120.5), 'z', 40);
      const cap = cyl(q, dark, 34, 5, MOTOR_X, y, zz(133.5), 'z', 40, 24);
      if (s < 0) cap.rotation.x = -Math.PI / 2;
      cyl(q, alloy, 9, 6, MOTOR_X, y, zz(138), 'z', 20);
      const dir = (k % 2 ? -1 : 1) * s;
      addProp(q, MOTOR_X, y, s > 0 ? 135 : 16, dir, s > 0 ? 0.84 : 0.44);
    }

    // Landing leg: hinge bracket under the hub corner, tube splayed along +Y, square foot.
    box(q, shell, 62, 56, 22, 128, 115, 39);
    cyl(q, alloy, 4, 68, 128, 131, 14, 'x', 12);
    const top = [128, 131.5, 29];
    const bot = [128, 204, -253];
    strut(q, carbon, 12.5, top, bot);
    const at = (f) => top.map((v, i) => v + (bot[i] - v) * f);
    strut(q, shell, 19, at(0.2), at(0.36), 24); // clamp collar on the hinge
    const foot = cyl(q, dark, 56.5, 50, 129, 212, -242, 'z', 4, 26);
    foot.geometry = foot.geometry.toNonIndexed(); // flat facets on the square frustum
    foot.geometry.computeVertexNormals();
    foot.rotation.y = Math.PI / 4;
    foot.userData.part = 'foot';
  }

  function spin(dt, throttle = 0.6) {
    const w = 10 + throttle * 50;
    discMat.opacity = 0.03 + 0.05 * throttle;
    for (const p of props) p.rotation.z += p.userData.dir * w * dt;
  }

  return { group, spin, span: 1.944, height: 0.5 }; // feet to battery tops; the CAD's two masts and rails are left out
}
