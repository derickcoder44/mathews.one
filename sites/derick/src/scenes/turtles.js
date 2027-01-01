import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStage, createHud, reducedMotion } from '../stage.js';
import { createPoppy } from './poppy.js';
import { tint } from '../theme.js';

const UV = 0x8a5cff;
const NEON = 0x7dff5a; // every tag fluoresces the same green under ultraviolet
const BEACH = { w: 5.4, d: 6.4 };
const SEA_Z = 0.6; // waterline
const SWIM = 8; // how far out the hatchlings are followed, swimming for the moon
const NEST = new THREE.Vector3(0, 0, -0.25); // close to the water: the swim is the subject, not the crawl
const COUNT = 120;
const PREDATORS = 3;
const MAX_TAKEN = Math.round(COUNT * 0.3);
const TAKEN = 0xff5a4a; // a track that ends at a predator
const ALT = 2.5;
const SPOT = 1.0; // radius the ultraviolet lamp lights on the sand
const TRAIL = 60; // track points kept per hatchling

/**
 * An illustration of Teeny Tiny Neon Turtles: hatchlings carry tags that
 * fluoresce under ultraviolet, and a drone with a UV lamp follows the clutch
 * through its first swim, tracking every tag: how each one swims, where it
 * goes, and which are taken by predators. The beach, the paths, the predators
 * and the drone's route are made up.
 */
export function initTurtles(canvas, { hudEl }) {
  const stage = createStage(canvas, { fov: 30, shadows: false });
  const { scene, camera } = stage;
  scene.add(new THREE.HemisphereLight(0x8fa0c8, 0x2a2622, 0.55)); // moonlight
  const moon = new THREE.DirectionalLight(0xbfd0ff, 0.6);
  moon.position.set(-3, 6, 2);
  scene.add(moon);

  // Looking down the beach from behind the nest, out to sea and the moon.
  camera.position.set(-2.9, 2.7, -8.2);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0.1, 1.0, 0.2);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.enableDamping = true;
  controls.minPolarAngle = 0.4;
  controls.maxPolarAngle = Math.PI / 2 - 0.15;
  controls.minAzimuthAngle = Math.PI - 0.9; // stay on the landward side
  controls.maxAzimuthAngle = Math.PI + 0.9;
  controls.update();
  stage.onResize = () => {
    const fit = THREE.MathUtils.clamp(1.2 / camera.aspect, 1, 1.9);
    const dir = camera.position.clone().sub(controls.target).normalize();
    camera.position.copy(controls.target).addScaledVector(dir, 9.2 * fit);
  };

  // ---- Beach at night ---------------------------------------------------
  const sand = new THREE.Mesh(new THREE.PlaneGeometry(40, 30, 120, 90), new THREE.MeshStandardMaterial({ color: 0x6b5f50, roughness: 1, flatShading: true }));
  sand.rotation.x = -Math.PI / 2;
  const sp = sand.geometry.attributes.position;
  // Ripples in the dry sand; it slopes away under the water (local y is world -z).
  for (let i = 0; i < sp.count; i++) sp.setZ(i, -sp.getY(i) > SEA_Z - 0.3 ? -0.08 : 0.03 * Math.sin(sp.getX(i) * 2.3) * Math.cos(sp.getY(i) * 1.9));
  sand.geometry.computeVertexNormals();
  scene.add(sand);
  // Sand and sea run off into the dark instead of ending at an edge.
  scene.fog = new THREE.Fog(0x16171d, 12, 30);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), tint(new THREE.MeshStandardMaterial({ roughness: 0.75, transparent: true, opacity: 0.8 }), 'water'));
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, 0.03, SEA_Z + 15 - 0.2);
  scene.add(sea);
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(40, 0.06), new THREE.MeshBasicMaterial({ color: 0xcfd8e6, transparent: true, opacity: 0.5 }));
  foam.rotation.x = -Math.PI / 2;
  foam.position.set(0, 0.036, SEA_Z - 0.17);
  scene.add(foam);

  // The moon, low over the water, and its glitter path: what the hatchlings steer by.
  const moonPos = new THREE.Vector3(0.75, 2.3, SEA_Z + SWIM + 2.6); // far enough out that they never reach it
  const moonDisc = new THREE.Mesh(new THREE.SphereGeometry(0.56, 32, 20), new THREE.MeshBasicMaterial({ color: 0xf4efdc, fog: false }));
  moonDisc.position.copy(moonPos);
  scene.add(moonDisc);
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.82, 32, 20), new THREE.MeshBasicMaterial({ color: 0xf4efdc, transparent: true, opacity: 0.12, depthWrite: false, fog: false }));
  halo.position.copy(moonPos);
  scene.add(halo);
  const glitter = new THREE.Mesh(
    new THREE.PlaneGeometry(0.45, SWIM + 2.4),
    new THREE.MeshBasicMaterial({ color: 0xf4efdc, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  glitter.rotation.x = -Math.PI / 2;
  glitter.position.set(moonPos.x * 0.8, 0.04, SEA_Z + (SWIM + 2.4) / 2);
  scene.add(glitter);
  moon.position.set(moonPos.x, 2.5, moonPos.z);

  const nest = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 24), new THREE.MeshStandardMaterial({ color: 0x3a332b, roughness: 1 }));
  nest.rotation.x = Math.PI / 2;
  nest.position.copy(NEST).setY(0.03);
  scene.add(nest);

  // ---- Hatchlings and their tags ----------------------------------------
  const bodyGeo = new THREE.SphereGeometry(0.03, 8, 6);
  bodyGeo.scale(0.8, 0.45, 1.15);
  const bodies = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ color: 0x2b2824, roughness: 0.9 }), COUNT);
  const tags = new THREE.InstancedMesh(new THREE.SphereGeometry(0.017, 8, 6), new THREE.MeshBasicMaterial(), COUNT);
  scene.add(bodies, tags);
  const trailGeo = new THREE.BufferGeometry();
  const trailPos = new Float32Array(COUNT * (TRAIL - 1) * 2 * 3);
  const trailCol = new Float32Array(COUNT * (TRAIL - 1) * 2 * 3);
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
  trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 3));
  const trails = new THREE.LineSegments(trailGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 }));
  trails.frustumCulled = false;
  scene.add(trails);

  // Predators: dark shapes under the surface with a fin showing. Each stalks one
  // swimmer at a time; where it catches one, a ring is left on the water.
  const predMat = new THREE.MeshBasicMaterial({ color: 0x05070b, transparent: true, opacity: 0.75, depthWrite: false });
  const finMat = new THREE.MeshStandardMaterial({ color: 0x1b2230, roughness: 0.6 });
  const preds = [];
  for (let i = 0; i < PREDATORS; i++) {
    const g = new THREE.Group();
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.1, 20), predMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(0.55, 2.4, 1); // long axis along the group's +z, the way it swims
    shadow.position.y = 0.042;
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.09, 4), finMat);
    fin.scale.z = 2.2;
    fin.position.y = 0.07;
    g.add(shadow, fin);
    scene.add(g);
    preds.push({ g, x: 0, z: 0, head: 0, prey: null, rest: 0 });
  }
  const ringGeo = new THREE.RingGeometry(0.05, 0.065, 24).rotateX(-Math.PI / 2);
  const rings = new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({ color: TAKEN, transparent: true, opacity: 0.9, depthWrite: false }), MAX_TAKEN);
  rings.frustumCulled = false;
  rings.count = 0;
  scene.add(rings);
  const ringAge = [];
  const ringAt = [];
  let taken = 0;
  function placePredators() {
    preds.forEach((pr, i) => {
      pr.x = (i - (PREDATORS - 1) / 2) * 1.6 + (Math.random() - 0.5);
      pr.z = SEA_Z + 2 + Math.random() * (SWIM - 3);
      pr.head = Math.random() * Math.PI * 2;
      pr.prey = null;
      pr.rest = 3 + Math.random() * 4;
    });
    taken = 0;
    rings.count = 0;
    ringAge.length = ringAt.length = 0;
  }
  placePredators();

  const hatch = [];
  function spawn(k, delay) {
    const a = Math.random() * Math.PI * 2;
    k.x = NEST.x + Math.cos(a) * 0.12;
    k.z = NEST.z + Math.sin(a) * 0.12;
    // Most head for the water; some start off the wrong way and wander.
    k.lost = Math.random() < 0.18;
    k.head = k.lost ? Math.random() * Math.PI * 2 : Math.PI / 2 + (Math.random() - 0.5) * 1.5;
    k.speed = 0.09 + Math.random() * 0.05;
    k.wait = delay;
    k.glow = 0;
    k.pts = [];
    k.seen = false;
    k.gone = false;
    k.taken = false;
    k.color.set(NEON);
  }
  for (let i = 0; i < COUNT; i++) {
    const k = { color: new THREE.Color(NEON), phase: Math.random() * 6 };
    spawn(k, Math.random() * 5); // one emergence: the clutch comes out together
    hatch.push(k);
  }

  // ---- Drone with the ultraviolet lamp -----------------------------------
  // The same airframe as BirdsEye's Poppy, with the camera payload swapped for a
  // UV lamp and a camera, both aimed 45 degrees ahead.
  const poppy = createPoppy(0xa44ee0);
  {
    const cad = poppy.payload.parent; // millimeters, z up, +y forward
    const at = poppy.payload.position;
    poppy.payload.visible = false;
    const rig = new THREE.Group();
    rig.position.set(at.x, at.y, 0);
    cad.add(rig);
    const body = new THREE.MeshStandardMaterial({ color: 0x2c2b29, roughness: 0.5, metalness: 0.3 });
    const lens = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.1, metalness: 0.8 });
    const uv = new THREE.MeshBasicMaterial({ color: 0x9a5cff });
    const aim = new THREE.Vector3(0, 1, -1).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), aim);
    const add = (geo, mat, x, y, z, tilted) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      if (tilted) m.quaternion.copy(turn);
      rig.add(m);
      return m;
    };
    add(new THREE.BoxGeometry(110, 110, 30), body, 0, 0, -110); // mount under the payload plate
    add(new THREE.CylinderGeometry(34, 26, 60, 20), body, -26, 26, -150, true); // lamp housing
    add(new THREE.CylinderGeometry(30, 30, 3, 20), uv, -26, 26, -150, true).translateY(31); // UV LED face
    add(new THREE.BoxGeometry(34, 34, 34), body, 38, 22, -144, true); // camera
    add(new THREE.CylinderGeometry(11, 11, 8, 16), lens, 38, 22, -144, true).translateY(20);
  }
  const spin = poppy.spin;
  poppy.group.scale.setScalar(1.3);
  poppy.group.rotation.y = Math.PI; // nose toward the sea
  poppy.group.position.y = -0.2;
  const quad = new THREE.Group();
  quad.add(poppy.group);
  scene.add(quad);
  // The lamp is aimed 45 degrees ahead of the drone, so the beam is a slanted
  // cone and the lit patch is an oval.
  const SLANT = (ALT - 0.1) * Math.SQRT2;
  const coneGeo = new THREE.ConeGeometry(SPOT, SLANT, 48, 1, true);
  coneGeo.translate(0, -SLANT / 2, 0);
  const cone = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color: UV, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(cone);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(SPOT, 48), new THREE.MeshBasicMaterial({ color: UV, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }));
  pool.rotation.x = -Math.PI / 2;
  pool.scale.y = Math.SQRT2;
  cone.rotation.x = -Math.PI / 4;
  pool.position.y = 0.05;
  scene.add(pool);
  const lamp = new THREE.PointLight(UV, 5, 4, 1.6);
  scene.add(lamp);

  const hud = createHud(hudEl);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  const p3 = new THREE.Vector3();
  const col = new THREE.Color();
  const dpos = new THREE.Vector3(NEST.x, ALT, NEST.z);
  const follow = new THREE.Vector3();
  let t = 0;
  let sample = 0;
  let hudClock = 0;

  stage.onFrame = (dt) => {
    const step = reducedMotion ? dt * 0.4 : dt;
    t += step;
    spin(dt, 0.6);
    // A slow sweep back and forth over the beach.
    const px = dpos.x;
    const pz = dpos.z;
    // Follow the hatchlings: hold over the middle of the group as it heads for the water.
    let cx = 0;
    let cz = 0;
    let out = 0;
    for (const k of hatch) {
      if (k.wait > 0 || k.gone) continue;
      cx += k.x;
      cz += k.z;
      out++;
    }
    // It stays with them out over the water, nearly as far as they are tracked.
    if (out) follow.set(cx / out, ALT, Math.min(cz / out, SEA_Z + SWIM * 0.92));
    else follow.set(NEST.x, ALT, NEST.z);
    dpos.lerp(follow, 1 - Math.exp(-1.2 * step));
    // Once the whole clutch has reached the sea, start again from the nest.
    if (!out && hatch.every((k) => k.gone)) {
      hatch.forEach((k) => spawn(k, 2 + Math.random() * 5));
      placePredators();
    }
    // The view travels out to sea with the swimmers.
    const shift = (Math.max(0.2, dpos.z - 0.6) - controls.target.z) * (1 - Math.exp(-1.5 * step));
    controls.target.z += shift;
    camera.position.z += shift;

    // Predators cruise, then go for a swimmer the drone can see.
    for (const pr of preds) {
      if (pr.prey && (pr.prey.gone || pr.prey.z < SEA_Z + 0.4)) pr.prey = null;
      if (!pr.prey) {
        pr.rest -= step;
        if (pr.rest <= 0 && taken < MAX_TAKEN) {
          const near = hatch.filter((k) => k.wait <= 0 && !k.gone && k.z > SEA_Z + 0.8 && Math.hypot(k.x - pr.x, k.z - pr.z) < 2.6 && !preds.some((o) => o.prey === k));
          if (near.length) pr.prey = near[Math.floor(Math.random() * near.length)];
          else pr.rest = 0.5;
        }
      }
      const tx = pr.prey ? pr.prey.x : pr.x + Math.cos(pr.head + Math.sin(t * 0.5 + pr.z) * 0.8);
      const tz = pr.prey ? pr.prey.z : THREE.MathUtils.clamp(pr.z + Math.sin(pr.head), SEA_Z + 1.2, SEA_Z + SWIM - 0.5) + (dpos.z - pr.z) * 0.1;
      const want = Math.atan2(tz - pr.z, tx - pr.x);
      pr.head += Math.atan2(Math.sin(want - pr.head), Math.cos(want - pr.head)) * Math.min(1, step * (pr.prey ? 5 : 1.2));
      const pace = pr.prey ? 0.75 : 0.16;
      pr.x += Math.cos(pr.head) * pace * step;
      pr.z += Math.sin(pr.head) * pace * step;
      if (pr.prey && Math.hypot(pr.prey.x - pr.x, pr.prey.z - pr.z) < 0.09) {
        const k = pr.prey;
        k.gone = k.taken = true;
        k.color.set(TAKEN); // its track stays, in red, ending here
        ringAt.push(k.x, k.z);
        ringAge.push(0);
        rings.count = ringAge.length;
        taken++;
        pr.prey = null;
        pr.rest = 2.5 + Math.random() * 4;
      }
      pr.g.position.set(pr.x, 0, pr.z);
      pr.g.rotation.y = -pr.head + Math.PI / 2;
    }
    // Each catch leaves a ripple that spreads and then stays as a small ring.
    for (let i = 0; i < ringAge.length; i++) {
      ringAge[i] += step;
      const grow = 1 + 2.2 * Math.exp(-ringAge[i] * 1.6) * Math.min(1, ringAge[i] * 6);
      m4.makeScale(grow, 1, grow).setPosition(ringAt[i * 2], 0.046, ringAt[i * 2 + 1]);
      rings.setMatrixAt(i, m4);
    }
    if (ringAge.length) rings.instanceMatrix.needsUpdate = true;
    // dpos is the point on the sand the lamp is aimed at; the drone sits back from it.
    quad.position.set(dpos.x, ALT, dpos.z - ALT);
    quad.rotation.z = -(dpos.x - px) * 6;
    quad.rotation.x = (dpos.z - pz) * 6;
    cone.position.set(dpos.x, ALT - 0.1, dpos.z - (ALT - 0.1));
    pool.position.x = lamp.position.x = dpos.x;
    pool.position.z = lamp.position.z = dpos.z;
    lamp.position.y = 0.9;

    sample += step;
    const record = sample > 0.22;
    if (record) sample = 0;
    let lit = 0;
    let tracked = 0;
    let w = 0;
    hatch.forEach((k, i) => {
      if (k.wait > 0) {
        k.wait -= step;
      } else if (!k.gone) {
        // Crawl: flippers give the path a wiggle; lost ones turn slowly at random.
        // In the water each takes its own line: they fan out as they swim for the moon.
        const swimming = k.z > SEA_Z;
        const aim = Math.atan2(moonPos.z - k.z, moonPos.x + (swimming ? Math.sin(k.phase * 3.1) * 1.4 : 0) - k.x);
        k.head += (k.lost ? Math.sin(t * 0.7 + k.phase) * 0.9 : (aim - k.head) * 0.4) * step + Math.sin(t * (swimming ? 8 : 5) + k.phase) * (swimming ? 0.9 : 0.6) * step;
        const pace = k.z > SEA_Z ? k.speed * 2.2 : k.speed; // quicker once they are swimming
        k.x += Math.cos(k.head) * pace * step;
        k.z += Math.sin(k.head) * pace * step;
        // Lost ones find their way eventually.
        if (k.lost && Math.random() < step * 0.12) k.lost = false;
        if (k.z > SEA_Z) k.lost = false;
        k.x = THREE.MathUtils.clamp(k.x, -BEACH.w / 2 + 0.15, BEACH.w / 2 - 0.15);
        k.z = Math.max(k.z, -BEACH.d / 2 + 0.15);
        if (k.z > SEA_Z + SWIM) k.gone = true; // out to sea
      }
      const inBeam = k.wait <= 0 && !k.gone && Math.hypot(k.x - dpos.x, (k.z - dpos.z) / Math.SQRT2) < SPOT;
      k.glow += ((inBeam ? 1 : 0) - k.glow) * Math.min(1, step * 6);
      if (inBeam && !k.wasIn && !k.taken) k.pts = []; // a new sighting starts a new track
      k.wasIn = inBeam;
      if (inBeam) {
        lit++;
        k.seen = true;
        if (record) {
          k.pts.push(k.x, k.z);
          if (k.pts.length > TRAIL * 2) k.pts.splice(0, 2);
        }
      }
      if (k.seen) tracked++;
      const y = k.wait > 0 || k.gone ? -0.3 : k.z > SEA_Z ? 0.04 + 0.006 * Math.sin(t * 3 + k.phase) : 0.045;
      q.setFromAxisAngle(up, -k.head + Math.PI / 2);
      m4.compose(p3.set(k.x, y, k.z), q, one);
      bodies.setMatrixAt(i, m4);
      m4.makeTranslation(k.x, y + 0.016, k.z);
      tags.setMatrixAt(i, m4);
      tags.setColorAt(i, col.copy(k.color).multiplyScalar(0.05 + 0.95 * k.glow));
      // The recorded track, in the tag's color, brightest at the newest end.
      const n = k.pts.length / 2;
      for (let s = 0; s < n - 1; s++) {
        const f = ((s + 1) / n) * 0.8;
        for (const e of [0, 1]) {
          trailPos[w * 3] = k.pts[(s + e) * 2];
          trailPos[w * 3 + 1] = 0.05;
          trailPos[w * 3 + 2] = k.pts[(s + e) * 2 + 1];
          trailCol[w * 3] = k.color.r * f;
          trailCol[w * 3 + 1] = k.color.g * f;
          trailCol[w * 3 + 2] = k.color.b * f;
          w++;
        }
      }
    });
    bodies.instanceMatrix.needsUpdate = tags.instanceMatrix.needsUpdate = true;
    tags.instanceColor.needsUpdate = true;
    trailGeo.attributes.position.needsUpdate = trailGeo.attributes.color.needsUpdate = true;
    trailGeo.setDrawRange(0, w);

    hudClock += dt;
    if (hudClock > 0.15) {
      hudClock = 0;
      hud({ lit: String(lit), tracked: `${tracked} of ${COUNT}`, taken: String(taken) });
    }
    controls.update();
  };

  return stage;
}
