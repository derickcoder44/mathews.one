import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/**
 * Poppy: a hand-modelled pinwheel quad carrying the BirdsEye camera payload, built from primitives.
 *
 * Dimensions measured off the CAD (millimetres, Z up, origin on top of the hub's upper plate).
 * The CAD's own X/Y run along the arms; everything on the centreline (flight controller,
 * batteries, GPS, payload) sits at 45 deg to them, so the model is built in a body frame
 * u (right), v (forward), z (up) with the airframe turned 45 deg inside it. The end carrying
 * the GPS antennas is the nose (per the owner; the CAD itself does not say).
 *   overall            1289 across the prop tips x 384 tall (feet at -292, GPS tops at +92)
 *   arms               4 round carbon tubes, 20 dia x 498, axis at -27, laid out as a
 *                      pinwheel: each tube is offset 100 from centre and runs from 83 behind
 *                      the hub centre out to 415
 *   motors             one per arm at 378 along / 100 across (782 diagonal), 62 dia x 13 can,
 *                      on two 78 x 36 x 4 plates clamped above and below the tube
 *   props              21 in (533 dia) two-blade, disc at +19
 *   hub                two 234 square plates (0 to -5 and -49 to -54), four 68 x 72 x 45 printed
 *                      clamps between them, each gripping two tubes
 *   batteries          two 49 x 171 x 63 packs lying across the top plate, one behind the other
 *   GPS                two octagonal RTK modules flush in a 60 x 114 obround holder (+77 to +90),
 *                      in a 64 x 118 printed tray on two flared 10.8 dia posts, 90 ahead of centre, side by side
 *   landing gear       a pair of tapered plates clamped either side of each arm at 249 along:
 *                      50 wide at the tube, 10 at the foot, 283 tall, 23 apart, slotted;
 *                      stance 536 across the diagonal, floor at -292
 *   payload plate      irregular 222 octagon at -95 to -87, on four standoffs under the hub
 *   payload case       170 across-flats octagon x 85 tall (-94 to -179), centred 52 behind centre
 *   camera holder      150 across-flats octagon under the case, tapering over -189 to -214 to
 *                      92 across; its four cardinal faces carry the RGB cameras, each tilted
 *                      40.5 deg out from straight down (forward, back, left, right); the flat
 *                      underside has four more windows in a 44 mm square, looking straight down
 *   radar altimeter    108 x 79 x 20 box under the payload plate, 74 ahead of centre
 *   also               optical-flow sensor clamped on the rear-right arm at 146 along,
 *                      two 125 long telemetry antennas hanging from the hub's left edge
 *
 * The model is built in millimetres inside `cad`, which is rotated and scaled so the returned
 * group is in metres, Y up, feet on y = 0. Forward is -Z (body +v), right is +X (body +u).
 */

const ACCENT = 0xe84a9c;
const FLOOR = 292; // datum to the underside of the feet
const TUBE_Z = -27;
const OFFSET = 100; // arm tube offset from the hub centre
const MOTOR_X = 378;
const LEG_X = 249;
const PAYLOAD_AFT = 52; // payload centre behind the hub centre
const CAM_TILT = THREE.MathUtils.degToRad(40.5);

/** A tileable 2x2 twill carbon-fibre weave: one tile is four tows (20 mm) square. */
function carbonWeave() {
  const N = 4;
  const S = 16; // pixels per tow
  const c = document.createElement('canvas');
  c.width = c.height = N * S;
  const g = c.getContext('2d');
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const warp = ((i + j) % 4) < 2; // over two, under two, stepping one tow per row
      const grad = warp ? g.createLinearGradient(i * S, 0, (i + 1) * S, 0) : g.createLinearGradient(0, j * S, 0, (j + 1) * S);
      const hi = warp ? '#4a4a4c' : '#2e2e30';
      grad.addColorStop(0, '#141415');
      grad.addColorStop(0.5, hi);
      grad.addColorStop(1, '#141415');
      g.fillStyle = grad;
      g.fillRect(i * S, j * S, S, S);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 25); // around the 63 mm circumference, along the 498 mm length
  tex.anisotropy = 8;
  return tex;
}

export function createPoppy(accentColour = ACCENT) {
  const group = new THREE.Group();
  const cad = new THREE.Group();
  cad.rotation.x = -Math.PI / 2;
  cad.scale.setScalar(0.001);
  cad.position.y = FLOOR / 1000;
  group.add(cad);
  // The airframe proper, in the CAD's arm-aligned axes.
  const air = new THREE.Group();
  air.rotation.z = -Math.PI / 4;
  cad.add(air);

  const shell = new THREE.MeshStandardMaterial({ color: 0xf2f0ec, roughness: 0.55, metalness: 0.05 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c2b29, roughness: 0.5, metalness: 0.3 });
  // The arm tubes: a 2x2 twill weave, drawn once and wrapped around each round tube.
  const carbon = new THREE.MeshStandardMaterial({ color: 0xffffff, map: carbonWeave(), roughness: 0.3, metalness: 0.45 });
  const plateMat = new THREE.MeshStandardMaterial({ color: 0x302f2d, roughness: 0.45, metalness: 0.3 });
  const alloy = new THREE.MeshStandardMaterial({ color: 0xb4b2ad, roughness: 0.35, metalness: 0.7 });
  const accent = new THREE.MeshStandardMaterial({ color: accentColour, roughness: 0.45 });
  const tubeGeo = new THREE.CylinderGeometry(10, 10, 498, 24); // round carbon tube, 20 dia
  const bandGeo = new THREE.CylinderGeometry(10.9, 10.9, 26, 24);
  const glass = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.1, metalness: 0.8 });
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x2c2b29, roughness: 0.32, metalness: 0.35, side: THREE.DoubleSide });
  const discMat = new THREE.MeshBasicMaterial({ color: 0x2c2b29, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });

  // Geometries are shared: the four quadrants repeat every part.
  const geos = new Map();
  const geo = (key, make) => {
    if (!geos.has(key)) geos.set(key, make());
    return geos.get(key);
  };
  const mesh = (parent, g, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const box = (parent, mat, sx, sy, sz, x, y, z) =>
    mesh(parent, geo(`b${sx},${sy},${sz}`, () => new THREE.BoxGeometry(sx, sy, sz)), mat, x, y, z);
  const rbox = (parent, mat, sx, sy, sz, r, x, y, z) =>
    mesh(parent, geo(`r${sx},${sy},${sz},${r}`, () => new RoundedBoxGeometry(sx, sy, sz, 2, r)), mat, x, y, z);
  /** Cylinder (or frustum, r2 at the top) along Z, centred at x, y, z. `flat` gives faceted sides. */
  const cyl = (parent, mat, r, len, x, y, z, seg = 24, r2 = r, flat = false) => {
    const g = geo(`c${r},${r2},${len},${seg},${flat}`, () => {
      const c = new THREE.CylinderGeometry(r2, r, len, seg);
      if (!flat) return c;
      const f = c.toNonIndexed();
      f.computeVertexNormals();
      return f;
    });
    const m = mesh(parent, g, mat, x, y, z);
    m.rotation.x = Math.PI / 2;
    return m;
  };
  const rrect = (w, h, r) => {
    const s = new THREE.Shape();
    const x = -w / 2;
    const y = -h / 2;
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
  const poly = (pts, Ctor = THREE.Shape) => new Ctor(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const extrude = (shape, depth) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 });

  // ---- Hub: two square plates with the flight controller between them. ----
  const hubPlate = extrude(rrect(234, 234, 5), 5);
  mesh(air, hubPlate, plateMat, 0, 0, -5);
  mesh(air, hubPlate, plateMat, 0, 0, -54);
  box(cad, dark, 92, 42, 30, 15, 6, -34);

  // Batteries, strapped down one behind the other, lying across the hub.
  for (const s of [-1, 1]) rbox(cad, dark, 171, 48, 63, 4, 0, s * 24.6, 31.5);
  box(cad, shell, 26, 99.5, 64.5, 0, 0, 31.5);

  // GPS stand: a printed obround tray (64 x 118, rim to +80.6) on two 10.8 dia posts 42 apart,
  // each bolted down through its bore and flaring into the tray's underside with a 40 radius
  // sweep that the tray's sides cut off flat. A 60 x 114 x 13 holder sits in the tray with the
  // two octagonal RTK modules sunk flush into it side by side, their leads leaving aft.
  // It stands at the nose; `stand` is its own frame, x running aft and y to the right.
  {
    const stand = new THREE.Group();
    stand.position.set(0, 90, 0);
    stand.rotation.z = -Math.PI / 2;
    cad.add(stand);
    const PU = 21; // posts fore and aft of the centre
    const HL = 27; // half the straight run; the modules sit on the end-radius centres
    const obround = (r, Ctor = THREE.Shape) => {
      const o = new Ctor();
      o.moveTo(-r, -HL);
      o.absarc(0, -HL, r, Math.PI, Math.PI * 2);
      o.lineTo(r, HL);
      o.absarc(0, HL, r, 0, Math.PI);
      o.closePath();
      return o;
    };
    // Posts, with the first of the flare turned on the same profile (out to where the tray's
    // sides start cutting it).
    const flare = (r) => 34.6 + Math.sqrt(1600 - (45.4 - r) ** 2);
    const post = [new THREE.Vector2(5.4, 0)];
    for (let i = 0; i <= 8; i++) post.push(new THREE.Vector2(5.4 + 0.7 * i, flare(5.4 + 0.7 * i)));
    const postGeo = new THREE.LatheGeometry(post, 28);
    for (const s of [-1, 1]) mesh(stand, postGeo, shell, s * PU, 0, 0).rotation.x = Math.PI / 2;
    // The rest of the underside: both flares merged, trimmed to the tray outline, plus the
    // tray's outer wall up to its floor.
    const R = 32;
    const FLOOR_Z = 76.6;
    const under = (u, v) => {
      let z = 74.6;
      for (const s of [-1, 1]) {
        const r = Math.max(Math.hypot(u - s * PU, v), 10.6);
        if (r < 45.4) z = Math.min(z, flare(r));
      }
      return z;
    };
    const NU = 40;
    const NV = 108;
    const pos = [];
    const idx = [];
    for (let j = 0; j <= NV; j++) {
      const v = (HL + R) * ((2 * j) / NV - 1);
      const half = Math.abs(v) <= HL ? R : Math.sqrt(Math.max(0, R * R - (Math.abs(v) - HL) ** 2));
      for (let i = 0; i <= NU; i++) {
        const u = half * ((2 * i) / NU - 1);
        pos.push(u, v, under(u, v));
      }
    }
    const W = NU + 1;
    for (let j = 0; j < NV; j++) {
      for (let i = 0; i < NU; i++) {
        const a = j * W + i;
        idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1);
      }
    }
    for (const side of [0, NU]) {
      const base = pos.length / 3;
      for (let j = 0; j <= NV; j++) {
        const k = (j * W + side) * 3;
        pos.push(pos[k], pos[k + 1], pos[k + 2], pos[k], pos[k + 1], FLOOR_Z);
      }
      for (let j = 0; j < NV; j++) {
        const a = base + 2 * j;
        if (side) idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
        else idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
    }
    const web = new THREE.BufferGeometry();
    web.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    web.setIndex(idx);
    web.computeVertexNormals();
    mesh(stand, web, shell);
    mesh(stand, extrude(obround(R - 0.5), 1), shell, 0, 0, FLOOR_Z - 1); // tray floor
    const rim = obround(R);
    rim.holes.push(obround(30.2, THREE.Path));
    mesh(stand, extrude(rim, 4), shell, 0, 0, FLOOR_Z);

    // Holder: an obround block with an octagonal pocket per module, a counterbore over each
    // post for its M4 cap screw, and a lead slot through the aft wall behind each module.
    const HR = 30;
    const cut = Math.asin(6 / HR);
    const holder = new THREE.Shape();
    holder.moveTo(-HR, -HL);
    holder.absarc(0, -HL, HR, Math.PI, Math.PI * 2 - cut);
    for (const s of [-1, 1]) {
      if (s > 0) holder.lineTo(HR, HL - 6);
      holder.lineTo(23, s * HL - 6);
      holder.lineTo(23, s * HL + 6);
      if (s < 0) holder.lineTo(HR, -HL + 6);
    }
    holder.absarc(0, HL, HR, cut, Math.PI);
    holder.closePath();
    for (const s of [-1, 1]) {
      const oct = [];
      for (let k = 0; k < 8; k++) {
        const t = Math.PI / 8 - (k * Math.PI) / 4;
        oct.push([23.3 * Math.cos(t), s * HL + 23.3 * Math.sin(t)]);
      }
      holder.holes.push(poly(oct, THREE.Path));
      const bore = new THREE.Path();
      bore.absarc(s * PU, 0, 4.1, 0, Math.PI * 2, true);
      holder.holes.push(bore);
    }
    mesh(stand, extrude(holder, 13.4), dark, 0, 0, FLOOR_Z);
    for (const s of [-1, 1]) {
      cyl(stand, alloy, 3.5, 3.6, s * PU, 0, 88, 16); // cap screw head
      const v = s * HL;
      cyl(stand, glass, 22.9, 4.2, 0, v, 87.3, 8, 21, true).rotation.y = Math.PI / 8; // module lid
      cyl(stand, accent, 2.2, 1.2, 15.5, v, 89.3, 12); // status light pipe
      for (const [du, dv] of [[-15.5, 0], [10, -14], [10, 14]]) cyl(stand, alloy, 1.6, 1, du, v + dv, 89.3, 8);
      box(stand, shell, 6, 9, 10, 26.5, v, 82); // lead plug in the slot
      box(stand, dark, 13, 5, 3.4, 35, v, 82.4); // lead, off aft over the rim
    }
  }

  // Telemetry antennas hanging from the left edge of the hub.
  for (const y of [-52, -67]) cyl(air, dark, 4.5, 125, -33, y, -99.5, 10);

  // Optical-flow sensor clamped on the rear-right arm.
  box(air, shell, 40, 50, 30, 146, OFFSET, TUBE_Z);
  box(air, dark, 28, 28, 10, 146, OFFSET, -48);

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
  const discGeo = new THREE.RingGeometry(16, R, 56);

  const props = [];
  function addProp(parent, x, y, z, dir, angle) {
    const p = new THREE.Group();
    p.position.set(x, y, z);
    p.rotation.z = angle;
    for (const a of [0, Math.PI]) mesh(p, blades[dir], bladeMat).rotation.z = a;
    cyl(p, dark, 12, 8, 0, 0, 0, 20);
    p.add(new THREE.Mesh(discGeo, discMat));
    p.userData.dir = dir;
    parent.add(p);
    props.push(p);
  }

  // Landing-leg plate: 50 wide where it clamps the tube, tapering to the foot, with a long slot.
  const legShape = poly([[-25, -9], [25, -9], [25, -45], [5, -FLOOR], [-5, -FLOOR], [-25, -45]]);
  legShape.holes.push(poly([[-9, -62], [9, -62], [4, -131], [-4, -131]], THREE.Path));
  const legGeo = extrude(legShape, 6);
  legGeo.rotateX(Math.PI / 2); // profile into the X-Z plane, thickness along -Y

  // ---- Four identical quadrants: arm, hub clamp, motor pod, leg. ----
  for (let k = 0; k < 4; k++) {
    const q = new THREE.Group();
    q.rotation.z = (k * Math.PI) / 2;
    air.add(q);
    const front = k === 1 || k === 2; // these two arms carry the forward pair of motors
    const y = OFFSET;

    // Arm tube, from the far side of the hub out past the motor.
    const tube = new THREE.Mesh(tubeGeo, carbon);
    tube.position.set(166, y, TUBE_Z);
    tube.rotation.z = Math.PI / 2;
    tube.castShadow = true;
    q.add(tube);
    if (front) {
      const band = new THREE.Mesh(bandGeo, accent);
      band.position.set(300, y, TUBE_Z);
      band.rotation.z = Math.PI / 2;
      q.add(band);
    }

    // Printed clamp between the hub plates; this tube and the next one both pass through it.
    box(q, shell, 68, 72, 44, 84, 81, -27);

    // Motor pod: plates above and below the tube, clamp blocks between them, motor on top.
    for (const z of [-10, -44]) rbox(q, plateMat, 78, 36, 4, 1.5, MOTOR_X, y, z);
    for (const s of [-1, 1]) box(q, front ? accent : shell, 7, 32, 30, MOTOR_X + s * 34.5, y, TUBE_Z);
    cyl(q, alloy, 22, 8, MOTOR_X, y, -4, 24);
    cyl(q, dark, 31, 13, MOTOR_X, y, 6.5, 32);
    cyl(q, dark, 31, 6, MOTOR_X, y, 16, 32, 13);
    addProp(q, MOTOR_X, y, 20, k % 2 ? -1 : 1, 0.5 + k * 0.4);

    // Landing leg: a plate either side of the tube, joined by a spacer at the foot.
    mesh(q, legGeo, plateMat, LEG_X, y - 8.5, 0);
    mesh(q, legGeo, plateMat, LEG_X, y + 14.5, 0);
    box(q, shell, 17, 17, 10, LEG_X, y, -287).userData.part = 'foot';
  }

  // ---- Payload plate under the hub, on four standoffs, with the radar altimeter. ----
  for (const [u, v] of [[-56, -36], [54, 44], [-45, 42], [46, -50]]) cyl(cad, alloy, 6, 33, u, v, -70.5, 8);
  const payloadPlate = poly([[57, -111], [111, -57], [111, 4], [4, 111], [-2, 111], [-111, 2], [-111, -57], [-57, -111]]);
  mesh(cad, extrude(payloadPlate, 8), shell, 0, 0, -95);
  box(cad, shell, 115, 75, 6, 0, 75, -98);
  rbox(cad, dark, 108, 79, 20, 4, 0, 73.5, -111);

  // ---- Payload: octagonal case, camera holder below it. Origin at the holder's underside. ----
  const payload = new THREE.Group();
  payload.position.set(0, -PAYLOAD_AFT, -214);
  cad.add(payload);
  const OCT = 1 / Math.cos(Math.PI / 8); // across-flats to across-corners
  const oct = (mat, across, len, z, acrossTop = across) => {
    const m = cyl(payload, mat, (across / 2) * OCT, len, 0, 0, z, 8, (acrossTop / 2) * OCT, true);
    m.rotation.y = Math.PI / 8; // flats face forward, back, left and right
    return m;
  };
  oct(shell, 170, 85, 77.5);
  box(payload, dark, 62, 4, 26, 0, -84, 79); // connector panel on the aft side
  oct(dark, 150, 10, 30);
  oct(dark, 92, 25, 12.5, 150);

  // Four RGB cameras on the holder's tilted faces, in the order forward, back, right, left.
  const lenses = [];
  const down = new THREE.Vector3(0, 0, -1);
  for (const [du, dv] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const cam = new THREE.Group();
    cam.position.set(du * 61, dv * 61, 12.5);
    cam.quaternion.setFromUnitVectors(down, new THREE.Vector3(du * Math.sin(CAM_TILT), dv * Math.sin(CAM_TILT), -Math.cos(CAM_TILT)));
    rbox(cam, shell, 30, 30, 5, 1.5, 0, 0, -1.5);
    cyl(cam, dark, 9.5, 9, 0, 0, -8.5, 20);
    const lens = cyl(cam, glass, 7, 1.5, 0, 0, -13.2, 20);
    lens.userData.part = 'lens';
    payload.add(cam);
    lenses.push(lens);
  }
  // Four windows in the flat underside, looking straight down.
  for (const su of [-1, 1])
    for (const sv of [-1, 1]) {
      const w = box(payload, glass, 15, 15, 2, su * 22, sv * 22, -0.5);
      w.rotation.z = 0.35;
    }

  function spin(dt, throttle = 0.6) {
    const w = 10 + throttle * 50;
    discMat.opacity = 0.03 + 0.05 * throttle;
    for (const p of props) p.rotation.z += p.userData.dir * w * dt;
  }

  // Height is feet to GPS tops. `lenses` are the four RGB lenses: forward, back, right, left.
  return { group, spin, span: 1.289, height: 0.384, payload, lenses };
}
