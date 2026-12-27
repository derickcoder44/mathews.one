import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStage, addStudio, createHud, reducedMotion } from '../stage.js';
import { tint } from '../theme.js';

const ACCENT = 0xf2a01e; // this project's accent, matched in style.css

// Layout, in meters. Two racks of totes face each other across an aisle that
// runs along X; shuttles travel the aisle and discharge to either side.
const COLS = 8;
const ROWS = 4;
const PITCH_X = 0.5;
const PITCH_Y = 0.42;
const Y0 = 0.22; // floor of the lowest tote
const TOTE = { w: 0.42, h: 0.27, d: 0.5 };
const RACK_Z = 0.66; // center of each rack
const CAPACITY = 9; // a tote is swapped after this many items, or sooner if it is piled to the rim
const colX = (c) => (c - (COLS - 1) / 2) * PITCH_X;
const rowY = (r) => Y0 + r * PITCH_Y;
const RACK_LEN = COLS * PITCH_X + 0.06;
// The lifts stand directly against the two ends of the wall.
const LIFT_X = RACK_LEN / 2 + 0.2;
const INDUCT = { x: -LIFT_X, y: rowY(1) + 0.3 };

// Each tote tracks how high its pile is on a coarse grid, so the next item
// lands on top of whatever is already underneath it.
const GX = 3;
const GZ = 3;

const ease = (k) => k * k * (3 - 2 * k);
const rand = (a, b) => a + Math.random() * (b - a);

/**
 * A sketch of a shuttle-loop item sorter of the kind sold commercially:
 * single items arrive on a conveyor and pass a scan tunnel, each rides its own small shuttle through
 * the aisle, and a cross-belt discharges it sideways into a destination tote,
 * where it tumbles onto the pile. The settling is animated, not simulated.
 * It is an illustration for the page, not a model of the real machine.
 */
export function initUis(canvas, { hudEl }) {
  const stage = createStage(canvas, { fov: 30 });
  const { scene, camera } = stage;
  addStudio(scene, { shadowSize: 4, shadowOpacity: 0.16, lightPos: [2.2, 6, 3.4] });

  camera.position.set(3.6, 2.7, 5.4);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(-0.2, 0.9, 0.3);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.enableDamping = true;
  controls.minPolarAngle = 0.5;
  controls.maxPolarAngle = Math.PI / 2 - 0.06;
  controls.autoRotate = !reducedMotion;
  controls.autoRotateSpeed = 0.35;
  controls.update();
  stage.onResize = () => {
    const fit = THREE.MathUtils.clamp(1.75 / camera.aspect, 1, 2.3);
    const dir = camera.position.clone().sub(controls.target).normalize();
    camera.position.copy(controls.target).addScaledVector(dir, 6.6 * fit);
  };

  const steel = tint(new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.1 }), 'soft');
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c2b29, roughness: 0.55 });
  const orange = new THREE.MeshStandardMaterial({ color: ACCENT, roughness: 0.55 });
  const box = (w, h, d, mat, x, y, z, parent = scene) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // ---- Items -----------------------------------------------------------
  // Unit shapes, scaled per item. `rest` is the pose an item lies in and
  // `h` its height in that pose.
  const shapes = {
    box: new THREE.BoxGeometry(1, 1, 1),
    can: new THREE.CylinderGeometry(0.5, 0.5, 1, 20),
    ball: new THREE.SphereGeometry(0.5, 20, 14),
    pouch: new THREE.CapsuleGeometry(0.5, 0.7, 6, 16),
  };
  const itemMats = [0xd8c6a6, 0xcbb690, 0xbfa57c, 0xefeae0, 0x5a554e, 0x7d95a6, 0x93a48b, 0xd1a94b, 0xb86b4b].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.78 }),
  );
  const Z_AXIS = new THREE.Vector3(0, 0, 1);
  function makeItem() {
    const kind = ['box', 'box', 'box', 'can', 'can', 'ball', 'pouch'][Math.floor(Math.random() * 7)];
    const m = new THREE.Mesh(shapes[kind], itemMats[Math.floor(Math.random() * itemMats.length)]);
    const rest = new THREE.Quaternion();
    let h;
    let r; // half-width of the footprint
    if (kind === 'box') {
      const a = rand(0.09, 0.17);
      const c = rand(0.08, 0.15);
      h = rand(0.035, 0.1);
      m.scale.set(a, h, c);
      r = Math.max(a, c) / 2;
    } else if (kind === 'can') {
      const d = rand(0.055, 0.085);
      const len = rand(0.09, 0.16);
      m.scale.set(d, len, d);
      if (Math.random() < 0.65) {
        rest.setFromAxisAngle(Z_AXIS, Math.PI / 2); // lying on its side
        h = d;
        r = len / 2;
      } else {
        h = len;
        r = d / 2;
      }
    } else if (kind === 'ball') {
      const d = rand(0.07, 0.1);
      m.scale.setScalar(d);
      h = d;
      r = d / 2;
    } else {
      const d = rand(0.09, 0.12);
      m.scale.set(d, d * 0.95, d * 0.45); // a soft, flattened bag
      rest.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
      h = d * 0.45;
      r = d * 0.8;
    }
    m.quaternion.copy(rest);
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData = { h, r, rest };
    return m;
  }

  // ---- Racks and totes -------------------------------------------------
  const rackTop = rowY(ROWS - 1) + TOTE.h + 0.14;
  const rackLen = COLS * PITCH_X + 0.06;
  for (const side of [-1, 1]) {
    for (let c = 0; c <= COLS; c++) {
      for (const dz of [-0.27, 0.27]) box(0.03, rackTop, 0.03, steel, colX(c) - PITCH_X / 2, rackTop / 2, side * RACK_Z + dz);
    }
    for (let r = 0; r < ROWS; r++) {
      for (const dz of [-0.27, 0.27]) box(rackLen, 0.02, 0.03, steel, 0, rowY(r) - 0.012, side * RACK_Z + dz);
    }
  }

  const glass = new THREE.MeshPhysicalMaterial({ color: 0xf5f3ef, roughness: 0.4, transparent: true, opacity: 0.2, depthWrite: false });
  const glassHot = new THREE.MeshPhysicalMaterial({ color: ACCENT, roughness: 0.4, transparent: true, opacity: 0.4, depthWrite: false });
  const edge = tint(new THREE.LineBasicMaterial({ transparent: true, opacity: 0.5 }), 'ink');
  const toteGeo = new THREE.BoxGeometry(TOTE.w, TOTE.h, TOTE.d);
  const toteEdges = new THREE.EdgesGeometry(toteGeo);

  const yaw = new THREE.Quaternion();
  const lean = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  const axis = new THREE.Vector3();
  /** Choose where an item comes to rest in a tote and update the pile. Returns the resting pose. */
  function settle(t, m) {
    const { h, r, rest } = m.userData;
    // Prefer the low spots, the way a dropped item slides off a pile.
    let best = 0;
    let bestScore = Infinity;
    for (let i = 0; i < GX * GZ; i++) {
      const score = t.pile[i] + Math.random() * 0.05;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    const gx = best % GX;
    const gz = Math.floor(best / GX);
    const limX = Math.max(0, TOTE.w / 2 - 0.02 - r);
    const limZ = Math.max(0, TOTE.d / 2 - 0.02 - r);
    const x = THREE.MathUtils.clamp(((gx + rand(0.25, 0.75)) / GX - 0.5) * TOTE.w, -limX, limX);
    const z = THREE.MathUtils.clamp(((gz + rand(0.25, 0.75)) / GZ - 0.5) * TOTE.d, -limZ, limZ);
    const base = t.pile[best];
    t.pile[best] = base + h * 0.9;
    // Neighboring cells rise a little too: big items overhang.
    for (let i = 0; i < GX * GZ; i++) {
      const near = Math.abs((i % GX) - gx) + Math.abs(Math.floor(i / GX) - gz) === 1;
      if (near && r > 0.06) t.pile[i] = Math.max(t.pile[i], base + h * 0.35);
    }
    // Final pose: lying in its rest pose, turned any way round, leaning slightly on its neighbors.
    yaw.setFromAxisAngle(UP, rand(0, Math.PI * 2));
    axis.set(rand(-1, 1), 0, rand(-1, 1)).normalize();
    lean.setFromAxisAngle(axis, base > 0.01 ? rand(-0.22, 0.22) : rand(-0.04, 0.04));
    return {
      pos: new THREE.Vector3(x, 0.012 + base + h / 2, z),
      quat: lean.clone().multiply(yaw).multiply(rest),
    };
  }
  const isFull = (t) => t.count >= CAPACITY || Math.max(...t.pile) > TOTE.h - 0.05;

  const totes = [];
  for (const side of [-1, 1]) {
    for (let c = 0; c < COLS; c++) {
      for (let r = 0; r < ROWS; r++) {
        const g = new THREE.Group();
        g.position.set(colX(c), rowY(r), side * RACK_Z);
        const shell = new THREE.Mesh(toteGeo, glass);
        shell.position.y = TOTE.h / 2;
        shell.renderOrder = 2;
        const lines = new THREE.LineSegments(toteEdges, edge);
        lines.position.y = TOTE.h / 2;
        const contents = new THREE.Group();
        g.add(shell, lines, contents);
        scene.add(g);
        const t = { g, shell, contents, side, c, r, count: 0, pile: new Float32Array(GX * GZ), swap: 0, claimed: false, name: `${side < 0 ? 'A' : 'B'}${c + 1}-${r + 1}` };
        // Start partly full so the machine looks mid-shift.
        const n = Math.floor(Math.random() * 6);
        for (let i = 0; i < n && !isFull(t); i++) {
          const m = makeItem();
          const pose = settle(t, m);
          m.position.copy(pose.pos);
          m.quaternion.copy(pose.quat);
          contents.add(m);
          t.count++;
        }
        totes.push(t);
      }
    }
  }

  // ---- Track and shuttles ---------------------------------------------
  // Shuttles circulate one way: up the front column, along the level of their
  // destination, down the back column, and home along the bottom.
  const X_FRONT = INDUCT.x;
  const X_BACK = LIFT_X;
  const Y_RETURN = 0.1;
  const trackLen = X_BACK - X_FRONT;
  const trackMid = (X_BACK + X_FRONT) / 2;
  // A pair of rails for every level a shuttle runs along: one above each row of
  // totes, and the return run at the bottom. They are as long as the wall and
  // hang off its uprights; the lifts carry a short piece of rail between them.
  const RAIL_Z = 0.3;
  const WHEEL_R = 0.03;
  const railY = (y) => y - 0.05 - WHEEL_R - 0.01; // top of the rail sits under the wheels
  const levelOf = (r) => rowY(r) + TOTE.h + 0.05;
  const levels = [Y_RETURN, ...Array.from({ length: ROWS }, (_, r) => levelOf(r))];
  const railLen = RACK_LEN;
  const brackets = [];
  for (const y of levels) {
    for (const dz of [-RAIL_Z, RAIL_Z]) {
      box(railLen, 0.02, 0.025, dark, 0, railY(y), dz);
      for (let c = 0; c <= COLS; c += 2) brackets.push([colX(c) - PITCH_X / 2, railY(y), dz]);
    }
  }
  // Brackets from the rack uprights to the rails, drawn in one call.
  const bracketMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.02, 0.016, 0.1), steel, brackets.length);
  const bm = new THREE.Matrix4();
  brackets.forEach(([x, y, dz], i) => bracketMesh.setMatrixAt(i, bm.makeTranslation(x, y - 0.002, dz + Math.sign(dz) * 0.045)));
  scene.add(bracketMesh);
  // Lift masts at both ends, and the carriage in each: a piece of rail that
  // rides up and down with the shuttle standing on it.
  const lifts = [X_FRONT, X_BACK].map((x) => {
    for (const dz of [-RAIL_Z, RAIL_Z]) {
      for (const dx of [-0.19, 0.19]) box(0.025, rackTop, 0.025, dark, x + dx, rackTop / 2, dz + Math.sign(dz) * 0.03);
    }
    for (const dx of [-0.19, 0.19]) box(0.025, 0.025, RAIL_Z * 2 + 0.085, dark, x + dx, rackTop, 0);
    const carriage = new THREE.Group();
    for (const dz of [-RAIL_Z, RAIL_Z]) box(0.36, 0.02, 0.025, orange, 0, 0, dz, carriage);
    for (const dx of [-0.15, 0.15]) box(0.02, 0.016, RAIL_Z * 2, dark, dx, -0.012, 0, carriage);
    carriage.position.set(x, railY(Y_RETURN), 0);
    scene.add(carriage);
    return { x, carriage };
  });
  const SHUTTLES = 4;
  const wheelGeo = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.03, 14).rotateX(Math.PI / 2);
  const bots = [];
  for (let n = 0; n < SHUTTLES; n++) {
    const g = new THREE.Group();
    box(0.34, 0.05, 0.54, orange, 0, -0.045, 0, g); // deck
    box(0.28, 0.02, 0.5, dark, 0, -0.01, 0, g); // cross-belt
    // Flanged wheels on the rails; they turn as the shuttle rolls.
    const wheels = [];
    for (const dx of [-0.12, 0.12]) {
      for (const dz of [-RAIL_Z, RAIL_Z]) {
        const w = new THREE.Mesh(wheelGeo, dark);
        w.position.set(dx, -0.05, dz);
        w.castShadow = true;
        g.add(w);
        wheels.push(w);
      }
      box(0.012, 0.012, RAIL_Z * 2, dark, dx, -0.05, 0, g); // axle
    }
    scene.add(g);
    const x = X_FRONT + (n + 0.4) * (trackLen / SHUTTLES);
    g.position.set(x, Y_RETURN, 0);
    bots.push({ g, wheels, pos: new THREE.Vector2(x, Y_RETURN), from: new THREE.Vector2(), to: new THREE.Vector2(), state: 'return', k: 0, dur: 1, item: null, dest: null });
  }

  // ---- Induct conveyor -------------------------------------------------
  // The belt comes in from the side, at right angles to the aisle, and ends
  // at the front column where shuttles pick up.
  const beltEnd = 0.31; // z of the end of the belt
  const beltLen = 2.2;
  box(0.4, 0.04, beltLen, dark, INDUCT.x, INDUCT.y - 0.04, beltEnd + beltLen / 2);
  for (const dz of [0.15, beltLen - 0.15]) {
    for (const dx of [-0.17, 0.17]) box(0.03, INDUCT.y - 0.06, 0.03, steel, INDUCT.x + dx, (INDUCT.y - 0.06) / 2, beltEnd + dz);
  }
  // Scan tunnel: every item passes through it on the way to a shuttle and is
  // identified there, which is what decides its destination.
  const SCAN_Z = beltEnd + 0.75;
  const tunnel = new THREE.Group();
  tunnel.position.set(INDUCT.x, INDUCT.y - 0.02, SCAN_Z);
  tunnel.rotation.y = Math.PI / 2; // built along X, turned to sit across the belt
  scene.add(tunnel);
  for (const dx of [-0.2, 0.2]) {
    for (const dz of [-0.24, 0.24]) box(0.03, 0.42, 0.03, dark, dx, 0.21, dz, tunnel);
    box(0.03, 0.03, 0.51, dark, dx, 0.42, 0, tunnel);
  }
  for (const dz of [-0.24, 0.24]) box(0.43, 0.03, 0.03, dark, 0, 0.42, dz, tunnel);
  box(0.43, 0.012, 0.51, dark, 0, 0.44, 0, tunnel); // hood
  for (const [dx, dz] of [[-0.2, -0.24], [0.2, 0.24], [-0.2, 0.24], [0.2, -0.24]]) box(0.05, 0.05, 0.05, steel, dx * 0.8, 0.39, dz * 0.8, tunnel); // cameras
  const scanMat = new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false });
  const scanPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.4), scanMat);
  scanPlane.rotation.y = Math.PI / 2;
  scanPlane.position.y = 0.2;
  tunnel.add(scanPlane);
  const scanLine = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.004, 0.45), new THREE.MeshBasicMaterial({ color: ACCENT }));
  scanLine.position.y = 0.012;
  tunnel.add(scanLine);
  let scanFlash = 0;
  let scanned = 0;

  const GAP = 0.36;
  const queue = [];
  function enqueue(z) {
    const m = makeItem();
    m.position.set(INDUCT.x + rand(-0.04, 0.04), INDUCT.y - 0.02 + m.userData.h / 2, z);
    scene.add(m);
    queue.push(m);
  }
  for (let i = 0; i < 6; i++) enqueue(beltEnd + 0.2 + i * GAP);
  for (const m of queue) m.userData.scanned = m.position.z < SCAN_Z;

  // ---- Cycle -----------------------------------------------------------
  const hud = createHud(hudEl);
  let sorted = 0;
  const SPEED = 2.3; // m/s along the track
  const falling = []; // items in the air between a shuttle and their resting place

  function move(b, x, y, state) {
    b.state = state;
    b.k = 0;
    b.from.copy(b.pos);
    b.to.set(x, y);
    b.dur = Math.max(0.16, b.from.distanceTo(b.to) / SPEED);
  }
  function pause(b, state, dur) {
    b.state = state;
    b.k = 0;
    b.dur = dur;
  }
  const inductBusy = () => bots.some((b) => b.state === 'rise' || b.state === 'load');
  function load(b) {
    b.item = queue.shift();
    b.itemX = b.item.position.x;
    b.itemZ = b.item.position.z;
    enqueue(queue[queue.length - 1].position.z + GAP);
    const open = totes.filter((t) => t.swap === 0 && !t.claimed);
    b.dest = open[Math.floor(Math.random() * open.length)];
    b.dest.claimed = true;
    b.dest.shell.material = glassHot;
    hud({ dest: b.dest.name });
    pause(b, 'load', 0.3);
  }
  /** The item leaves the belt: hand it to the tote and let it fall onto the pile. */
  function release(b) {
    const t = b.dest;
    const m = b.item;
    b.item = null;
    const pose = settle(t, m);
    t.contents.attach(m); // keeps its place in the world, now in the tote's coordinates
    axis.set(rand(-1, 1), rand(-0.3, 0.3), rand(-1, 1)).normalize();
    falling.push({
      m,
      t,
      k: 0,
      from: m.position.clone(),
      to: pose.pos,
      quat: pose.quat,
      axis: axis.clone(),
      turns: rand(2.2, 4.5) * (Math.random() < 0.5 ? -1 : 1),
      bounce: rand(0.012, 0.03),
    });
    t.count++;
    sorted++;
    hud({ sorted: String(sorted) });
  }
  /** What a shuttle does when it finishes its current step. */
  function next(b) {
    const levelY = b.dest ? levelOf(b.dest.r) : 0;
    if (b.state === 'return' || b.state === 'hold') {
      if (inductBusy()) b.state = 'hold';
      else move(b, X_FRONT, INDUCT.y, 'rise');
    } else if (b.state === 'rise') load(b);
    else if (b.state === 'load') move(b, X_FRONT, levelY, 'lift');
    else if (b.state === 'lift') move(b, colX(b.dest.c), levelY, 'run');
    else if (b.state === 'run') pause(b, 'tip', 0.2);
    else if (b.state === 'tip') {
      release(b);
      move(b, X_BACK, levelY, 'runout');
    } else if (b.state === 'runout') move(b, X_BACK, Y_RETURN, 'drop');
    else if (b.state === 'drop') {
      b.dest = null;
      move(b, X_FRONT, Y_RETURN, 'return');
    }
  }
  hud({ sorted: '0', scanned: '0' });
  for (const b of bots) move(b, X_FRONT, Y_RETURN, 'return');

  const spin = new THREE.Quaternion();
  const FALL = 0.62; // seconds from leaving the belt to lying still
  stage.onFrame = (dt) => {
    const step = reducedMotion ? dt * 0.4 : dt;

    for (const b of bots) {
      if (b.state === 'hold') {
        next(b);
        continue;
      }
      b.k = Math.min(1, b.k + step / b.dur);
      const e = ease(b.k);
      const it = b.item;
      if (b.state === 'load') {
        it.position.x = b.itemX + (b.pos.x - b.itemX) * e;
        it.position.z = b.itemZ * (1 - e);
      } else if (b.state === 'tip') {
        // The cross-belt carries the item to the edge of the shuttle.
        it.position.z = b.dest.side * 0.3 * b.k * b.k;
      } else {
        const x0 = b.pos.x;
        b.pos.lerpVectors(b.from, b.to, e);
        const roll = (b.pos.x - x0) / WHEEL_R;
        if (roll) for (const w of b.wheels) w.rotation.z -= roll;
        if (it) it.position.set(b.pos.x, b.pos.y + it.userData.h / 2, 0);
      }
      b.g.position.set(b.pos.x, b.pos.y, 0);
      if (b.k >= 1) next(b);
    }
    // Each lift carriage stays under whichever shuttle is standing in its mast.
    for (const l of lifts) {
      const rider = bots.find((b) => Math.abs(b.pos.x - l.x) < 0.02);
      if (rider) l.carriage.position.y = railY(rider.pos.y);
    }

    // Items in the air: thrown sideways, falling, one small bounce, tumbling to rest.
    for (let i = falling.length - 1; i >= 0; i--) {
      const f = falling[i];
      f.k = Math.min(1, f.k + step / FALL);
      const air = Math.min(1, f.k / 0.6);
      const across = 1 - (1 - air) * (1 - air); // keeps the belt's sideways speed, then stops
      f.m.position.x = f.from.x + (f.to.x - f.from.x) * across;
      f.m.position.z = f.from.z + (f.to.z - f.from.z) * across;
      f.m.position.y = f.from.y + (f.to.y - f.from.y) * air * air;
      if (f.k > 0.6) {
        const s = (f.k - 0.6) / 0.4;
        f.m.position.y += f.bounce * Math.sin(Math.PI * s) * (1 - s);
      }
      const left = (1 - f.k) * (1 - f.k);
      spin.setFromAxisAngle(f.axis, f.turns * left);
      f.m.quaternion.copy(f.quat).multiply(spin);
      if (f.k >= 1) {
        f.m.position.copy(f.to);
        f.m.quaternion.copy(f.quat);
        f.t.shell.material = glass;
        f.t.claimed = false;
        if (isFull(f.t)) f.t.swap = 0.0001;
        falling.splice(i, 1);
      }
    }

    // Queue shuffles forward to the end of the belt.
    queue.forEach((m, i) => {
      const z = beltEnd + 0.2 + i * GAP;
      m.position.z += (z - m.position.z) * Math.min(1, step * 6);
      if (!m.userData.scanned && m.position.z < SCAN_Z) {
        m.userData.scanned = true;
        scanFlash = 1;
        scanned++;
        hud({ scanned: String(scanned) });
      }
    });
    scanFlash = Math.max(0, scanFlash - step * 3.5);
    scanMat.opacity = 0.08 + 0.5 * scanFlash;

    for (const t of totes) {
      if (t.swap === 0) continue;
      // A full tote slides out the back of the rack and an empty one slides in.
      t.swap += step / 1.6;
      const out = t.swap < 0.5 ? ease(t.swap * 2) : 1 - ease((t.swap - 0.5) * 2);
      t.g.position.z = t.side * (RACK_Z + out * 0.75);
      if (t.swap >= 0.5 && t.count) {
        t.contents.clear();
        t.pile.fill(0);
        t.count = 0;
      }
      if (t.swap >= 1) {
        t.swap = 0;
        t.g.position.z = t.side * RACK_Z;
      }
    }
    controls.update();
  };

  return stage;
}
