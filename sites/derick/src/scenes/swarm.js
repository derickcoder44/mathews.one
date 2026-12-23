import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStage, createHud, reducedMotion } from '../stage.js';
import { tint, palette } from '../theme.js';

const ACCENT = 0x19b5b0; // this project's accent, matched in style.css
const SOUND = 4.2; // how fast a ping travels in this scene, scene units per second
const NOISE = 0.04; // range measurement noise, 1 sigma

const SX = 6.4;
const SY = 3; // depth
const SZ = 4.4;

function gauss() {
  let u = 0;
  while (u === 0) u = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random());
}

/** Height of the sea surface at (x, z): a few swells crossing each other. */
function swell(x, z, t) {
  return 0.085 * Math.sin(1.5 * x + 1.3 * t) + 0.055 * Math.sin(2.2 * z - 1.7 * t + 0.8 * x) + 0.03 * Math.sin(3.1 * (x + z) + 2.3 * t);
}

/**
 * The current: one slow gyre that fills the box, turning one way near the
 * surface and the other way at depth, with its center wandering over time.
 * Near the surface the swell adds a back-and-forth surge that dies off with
 * depth. Writes the horizontal velocity at point p into out.
 */
function current(p, t, out) {
  const cx = Math.sin(t * 0.07) * 0.9;
  const cz = Math.cos(t * 0.05) * 0.5;
  const ax = (Math.PI * (p.x - cx)) / SX;
  const az = (Math.PI * (p.z - cz)) / SZ;
  const shear = Math.cos((-p.y / SY) * Math.PI * 1.15); // +1 at the surface, reversing below mid-depth
  const A = 1.05 * shear;
  out.set(-A * (Math.PI / SZ) * Math.cos(ax) * Math.sin(az), 0, A * (Math.PI / SX) * Math.sin(ax) * Math.cos(az));
  const surge = 0.5 * Math.exp(p.y / 0.8);
  out.x += surge * Math.cos(1.5 * p.x + 1.3 * t);
  out.z += surge * 0.6 * Math.cos(2.2 * p.z - 1.7 * t + 0.8 * p.x);
  return out;
}

/**
 * An illustration of the VOLT idea: depth-keeping vehicles are carried along
 * by subsurface currents, and GPS-located surface floats find them by sound.
 * Each ping from a float gives every vehicle a noisy range; three floats and
 * a known depth pin down a position, and the track of positions traces the
 * current. A toy model, not field data.
 */
export function initSwarm(canvas, { hudEl, hintEl }) {
  const stage = createStage(canvas, { fov: 30, shadows: false });
  const { scene, camera } = stage;
  scene.add(new THREE.HemisphereLight(0xffffff, 0xc9d3d8, 1.3));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(2, 6, 3);
  scene.add(sun);

  // Water volume: faint box, tinted surface, sea floor grid.
  const frame = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(SX, SY, SZ)),
    tint(new THREE.LineBasicMaterial({ transparent: true, opacity: 0.22 }), 'ink'),
  );
  frame.position.y = -SY / 2;
  scene.add(frame);
  // The sea surface: a faceted sheet that rolls with the swell.
  const seaGeo = new THREE.PlaneGeometry(SX, SZ, 44, 30);
  seaGeo.rotateX(-Math.PI / 2);
  const seaPos = seaGeo.attributes.position;
  const surface = new THREE.Mesh(
    seaGeo,
    tint(new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false, flatShading: true, roughness: 0.35, metalness: 0.1 }), 'water'),
  );
  surface.renderOrder = 3;
  scene.add(surface);
  // A faint body of water under it.
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(SX, SY, SZ),
    tint(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.07, side: THREE.BackSide, depthWrite: false }), 'water'),
  );
  body.position.y = -SY / 2;
  scene.add(body);
  const floorGrid = new THREE.GridHelper(SX, 16, 0xffffff, 0xffffff);
  floorGrid.scale.z = SZ / SX;
  floorGrid.position.y = -SY;
  floorGrid.material.transparent = true;
  floorGrid.material.opacity = 0.7;
  tint(floorGrid.material, 'grid');
  scene.add(floorGrid);

  camera.position.set(5.6, 2.2, 7.4);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, -SY * 0.5, 0);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.enableDamping = true;
  controls.minPolarAngle = 0.5;
  controls.maxPolarAngle = Math.PI / 2 + 0.25;
  controls.autoRotate = !reducedMotion;
  controls.autoRotateSpeed = 0.4;
  controls.update();
  stage.onResize = () => {
    const fit = THREE.MathUtils.clamp(1.2 / camera.aspect, 1, 1.9);
    const dir = camera.position.clone().sub(controls.target).normalize();
    camera.position.copy(controls.target).addScaledVector(dir, 11.6 * fit);
  };

  // ---- The current, drawn as short streaks ------------------------------
  const STREAKS = 560;
  const seeds = [];
  const streakPos = new Float32Array(STREAKS * 6);
  const respawn = (s) => {
    s.p.set((Math.random() - 0.5) * SX * 0.96, -Math.random() * SY * 0.96 - 0.04, (Math.random() - 0.5) * SZ * 0.96);
    s.life = 2 + Math.random() * 5;
  };
  for (let i = 0; i < STREAKS; i++) {
    const s = { p: new THREE.Vector3(), life: 0 };
    respawn(s);
    seeds.push(s);
  }
  const streakGeo = new THREE.BufferGeometry();
  streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
  const streaks = new THREE.LineSegments(streakGeo, tint(new THREE.LineBasicMaterial({ transparent: true, opacity: 0.6 }), 'soft'));
  streaks.frustumCulled = false;
  scene.add(streaks);

  // ---- Floats and vehicles ----------------------------------------------
  const shell = new THREE.MeshStandardMaterial({ color: 0xf2f0ec, roughness: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c2b29, roughness: 0.5 });
  const orange = new THREE.MeshStandardMaterial({ color: ACCENT, roughness: 0.5 });

  function makeFloat() {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.09, 24), orange));
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.3, 8), dark);
    mast.position.y = 0.19;
    g.add(mast);
    return g;
  }
  /** A drifter: a round hull with a band and a stubby mast. It has no thrusters to fight the current. */
  function makeVehicle() {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.SphereGeometry(0.105, 24, 16), shell);
    hull.scale.y = 1.25;
    g.add(hull);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.106, 0.014, 8, 32), dark);
    band.rotation.x = Math.PI / 2;
    g.add(band);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 8), dark);
    mast.position.y = 0.18;
    g.add(mast);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 8), orange);
    cap.position.y = 0.25;
    g.add(cap);
    return g;
  }

  const floats = [
    [-SX * 0.36, 0.02, -SZ * 0.3],
    [SX * 0.38, 0.02, -SZ * 0.12],
    [-SX * 0.05, 0.02, SZ * 0.36],
  ].map((p) => {
    const mesh = makeFloat();
    mesh.position.set(...p);
    scene.add(mesh);
    return { mesh, pos: mesh.position.clone() };
  });

  const N = 6;
  const TRAIL = 140;
  const estGeo = new THREE.IcosahedronGeometry(0.16, 1);
  const estMat = new THREE.MeshBasicMaterial({ color: ACCENT, wireframe: true, transparent: true, opacity: 0.7 });
  const errMat = new THREE.LineBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.6 });
  const trailMat = new THREE.LineBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.55 });
  const vehicles = [];
  for (let i = 0; i < N; i++) {
    const mesh = makeVehicle();
    scene.add(mesh);
    const ghost = new THREE.Mesh(estGeo, estMat);
    scene.add(ghost);
    const err = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), errMat);
    err.frustumCulled = false;
    scene.add(err);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 3), 3));
    trailGeo.setDrawRange(0, 0);
    const trail = new THREE.Line(trailGeo, trailMat);
    trail.frustumCulled = false;
    scene.add(trail);
    // Spread through the box, each holding its own depth.
    const a = (i / N) * Math.PI * 2 + Math.random() * 0.6;
    const rad = 0.45 + Math.random() * 0.35;
    const depth = -SY * (0.1 + (0.74 * ((i * 5) % N)) / (N - 1));
    const pos = new THREE.Vector3(Math.cos(a) * rad * SX * 0.42, depth, Math.sin(a) * rad * SZ * 0.42);
    vehicles.push({ mesh, ghost, err, trail, track: [], pos, depth, est: pos.clone(), phase: Math.random() * 6 });
  }
  function scatter() {
    for (const v of vehicles) {
      v.est.set(v.pos.x + gauss() * 1.1, v.depth, v.pos.z + gauss() * 1.1);
      v.track.length = 0;
    }
  }

  // ---- Pings -----------------------------------------------------------
  // A ping is drawn as a faint shell with one crisp ring at the surface.
  const shellGeo = new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); // lower half only
  const ringGeo = new THREE.BufferGeometry().setFromPoints(
    Array.from({ length: 97 }, (_, i) => new THREE.Vector3(Math.cos((i / 96) * Math.PI * 2), 0, Math.sin((i / 96) * Math.PI * 2))),
  );
  const MAX_R = 6.5;
  const waves = []; // { mesh, r, origin, heard }
  const flashes = []; // { line, life }
  let pingCount = 0;
  let turn = 0;
  let sincePing = 0;

  function ping() {
    const from = floats[turn % floats.length];
    turn++;
    pingCount++;
    const mesh = new THREE.Group();
    mesh.add(new THREE.Mesh(shellGeo, new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.05, depthWrite: false, side: THREE.DoubleSide })));
    mesh.add(new THREE.Line(ringGeo, new THREE.LineBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.6 })));
    mesh.position.copy(from.pos);
    scene.add(mesh);
    waves.push({ mesh, r: 0.01, origin: from.pos.clone(), heard: new Set() });
  }

  const tmp = new THREE.Vector3();
  function hear(v, wave) {
    // Draw the range that was just measured.
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([wave.origin.clone(), v.pos.clone()]),
      new THREE.LineBasicMaterial({ color: palette().ink, transparent: true, opacity: 0.5 }),
    );
    scene.add(line);
    flashes.push({ line, life: 1 });
    // The float knows where it is (GPS) and the vehicle knows its depth
    // (pressure), so the range fixes how far away it is horizontally.
    const measured = wave.origin.distanceTo(v.pos) + gauss() * NOISE;
    tmp.copy(v.est).sub(wave.origin);
    const predicted = tmp.length() || 1e-6;
    v.est.addScaledVector(tmp.multiplyScalar(1 / predicted), (measured - predicted) * 0.7);
    v.est.y = v.depth;
  }

  const hud = createHud(hudEl);
  let t = Math.random() * 100;
  scatter();
  canvas.addEventListener('click', () => {
    scatter();
    hintEl?.classList.add('is-hidden');
  });

  const vel = new THREE.Vector3();
  let hudClock = 0;
  let trackClock = 0;
  stage.onFrame = (dt) => {
    const step = reducedMotion ? dt * 0.25 : dt;
    t += step;

    // Streaks drift with the water; each is drawn from where it was a moment ago.
    for (let i = 0; i < STREAKS; i++) {
      const s = seeds[i];
      current(s.p, t, vel);
      s.p.addScaledVector(vel, step);
      s.life -= step;
      if (s.life <= 0 || Math.abs(s.p.x) > SX / 2 || Math.abs(s.p.z) > SZ / 2) respawn(s);
      const o = i * 6;
      streakPos[o] = s.p.x;
      streakPos[o + 1] = s.p.y;
      streakPos[o + 2] = s.p.z;
      streakPos[o + 3] = s.p.x - vel.x * 0.8;
      streakPos[o + 4] = s.p.y;
      streakPos[o + 5] = s.p.z - vel.z * 0.8;
    }
    streakGeo.attributes.position.needsUpdate = true;

    // Roll the surface, and let the floats ride it.
    for (let i = 0; i < seaPos.count; i++) seaPos.setY(i, swell(seaPos.getX(i), seaPos.getZ(i), t));
    seaPos.needsUpdate = true;
    seaGeo.computeVertexNormals();
    for (const f of floats) {
      const { x, z } = f.pos;
      f.mesh.position.y = swell(x, z, t) + 0.03;
      f.mesh.rotation.z = (swell(x + 0.15, z, t) - swell(x - 0.15, z, t)) / 0.3;
      f.mesh.rotation.x = -(swell(x, z + 0.15, t) - swell(x, z - 0.15, t)) / 0.3;
    }

    // Vehicles go wherever the water takes them, holding depth. Their
    // estimates only move when a ping arrives.
    trackClock += step;
    const record = trackClock > 0.12;
    if (record) trackClock = 0;
    let errSum = 0;
    for (const v of vehicles) {
      current(v.pos, t, vel);
      v.pos.addScaledVector(vel, step);
      v.pos.x = THREE.MathUtils.clamp(v.pos.x, -SX / 2 + 0.15, SX / 2 - 0.15);
      v.pos.z = THREE.MathUtils.clamp(v.pos.z, -SZ / 2 + 0.15, SZ / 2 - 0.15);
      v.pos.y = v.depth + Math.sin(t * 0.8 + v.phase) * 0.03 + swell(v.pos.x, v.pos.z, t) * 0.5 * Math.exp(v.depth / 0.8);
      v.mesh.rotation.z = vel.x * 0.5; // heels over in the flow
      v.mesh.rotation.x = -vel.z * 0.5;
      v.mesh.position.copy(v.pos);
      v.ghost.position.copy(v.est);
      v.ghost.rotation.y += dt * 0.6;
      const a = v.err.geometry.attributes.position;
      a.setXYZ(0, v.pos.x, v.pos.y, v.pos.z);
      a.setXYZ(1, v.est.x, v.est.y, v.est.z);
      a.needsUpdate = true;
      errSum += v.pos.distanceTo(v.est);

      // The located positions, strung together, are the measurement of the current.
      if (record) {
        v.track.push(v.est.x, v.est.y, v.est.z);
        if (v.track.length > TRAIL * 3) v.track.splice(0, 3);
        const tp = v.trail.geometry.attributes.position;
        tp.array.set(v.track);
        tp.needsUpdate = true;
        v.trail.geometry.setDrawRange(0, v.track.length / 3);
      }
    }

    sincePing += step;
    if (sincePing > 0.5) {
      sincePing = 0;
      ping();
    }
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i];
      w.r += SOUND * step;
      w.mesh.scale.setScalar(w.r);
      const fade = Math.max(0, 1 - w.r / MAX_R);
      w.mesh.children[0].material.opacity = 0.05 * fade;
      w.mesh.children[1].material.opacity = 0.6 * fade;
      for (const v of vehicles) {
        if (!w.heard.has(v) && w.origin.distanceTo(v.pos) <= w.r) {
          w.heard.add(v);
          hear(v, w);
        }
      }
      if (w.r > MAX_R) {
        scene.remove(w.mesh);
        for (const c of w.mesh.children) c.material.dispose();
        waves.splice(i, 1);
      }
    }
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i];
      f.life -= dt * 2.2;
      f.line.material.opacity = 0.5 * Math.max(0, f.life);
      if (f.life <= 0) {
        scene.remove(f.line);
        f.line.geometry.dispose();
        f.line.material.dispose();
        flashes.splice(i, 1);
      }
    }

    hudClock += dt;
    if (hudClock > 0.12) {
      hudClock = 0;
      hud({ nodes: `${N} + ${floats.length}`, err: `${(errSum / N).toFixed(2)} m`, pings: String(pingCount) });
    }
    controls.update();
  };

  return stage;
}
