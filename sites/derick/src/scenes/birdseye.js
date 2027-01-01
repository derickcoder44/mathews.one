import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStage, addStudio, createHud, reducedMotion } from '../stage.js';
import { createPoppy } from './poppy.js';
import { tint } from '../theme.js';

const ACCENT = 0xe84a9c; // this project's accent, matched in style.css
const FIELD = { w: 8.4, d: 5.4 };
const ROWS = 11;
const ROW_GAP = FIELD.d / ROWS;
const rowZ = (r) => (r - (ROWS - 1) / 2) * ROW_GAP;
const SICK = 3; // sick patches the scout tags by hand
const FLIGHTS = 3; // the same survey is flown again and again through the day
const FOUND = 7; // sick patches nobody tags: the trained model finds these
const ALT = 1.75;
const PASS_GAP = 1.0; // spacing between survey passes
const VIEWS = 10;
// Four color cameras, each tilted outward: forward, back, left and right.
// `dir` is where the camera's footprint center lands, in units of flying height.
const CAMS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const TILT = 0.62; // tan of the outward tilt
const HALF = 0.3; // tan of half the field of view

/** The field sits on a hillside, so a flat map would put things in the wrong place. */
function ground(x, z) {
  return 0.85 * Math.exp(-((x - 1.2) ** 2 / 7 + (z + 0.6) ** 2 / 4)) + 0.1 * Math.sin(0.9 * x + 0.5) * Math.cos(0.8 * z) - 0.12 * Math.exp(-((x + 2.6) ** 2 + (z - 1.2) ** 2) / 3);
} // viewing rays kept per clicked plant

/**
 * An illustration of the BirdsEye workflow: a scout walks the rows and clicks
 * a handheld RTK unit at each sick plant, then the drone surveys the field.
 * Its angled cameras see each clicked plant from several directions as it
 * passes, so every click is projected into many images and the plant is fixed
 * in 3-D. An inset shows the same patch in color, in a filtered mono band and
 * as a spectrum. Field and positions are made up.
 */
export function initBirdseye(canvas, { hudEl, bandsEl }) {
  const stage = createStage(canvas, { fov: 30 });
  const { scene, camera } = stage;
  addStudio(scene, { shadowSize: 6, shadowOpacity: 0.18, lightPos: [3, 7, 4] });

  camera.position.set(5.6, 4.4, 7.4);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0.3, 0);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.enableDamping = true;
  controls.minPolarAngle = 0.4;
  controls.maxPolarAngle = Math.PI / 2 - 0.15;
  controls.autoRotate = !reducedMotion;
  controls.autoRotateSpeed = 0.3;
  controls.update();
  stage.onResize = () => {
    const fit = THREE.MathUtils.clamp(1.2 / camera.aspect, 1, 1.9);
    const dir = camera.position.clone().sub(controls.target).normalize();
    camera.position.copy(controls.target).addScaledVector(dir, 11.4 * fit);
  };

  // ---- Field -------------------------------------------------------------
  const soilGeo = new THREE.PlaneGeometry(FIELD.w + 0.8, FIELD.d + 0.6, 60, 40);
  soilGeo.rotateX(-Math.PI / 2);
  const sp0 = soilGeo.attributes.position;
  for (let i = 0; i < sp0.count; i++) sp0.setY(i, ground(sp0.getX(i), sp0.getZ(i)) + 0.04);
  soilGeo.computeVertexNormals();
  const soil = new THREE.Mesh(soilGeo, tint(new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide, transparent: true }), 'belt'));
  soil.receiveShadow = true;
  scene.add(soil);
  const cropMat = new THREE.MeshStandardMaterial({ color: 0x8ea184, roughness: 0.9 });
  const sickMat = new THREE.MeshStandardMaterial({ color: 0xc9a352, roughness: 0.9 });
  // Each row is a line of small plants so single plants can go off-color.
  const PLANTS = 28;
  const plantGeo = new THREE.SphereGeometry(0.11, 7, 5);
  plantGeo.scale(1.15, 0.55, 0.9);
  const plants = new THREE.InstancedMesh(plantGeo, new THREE.MeshStandardMaterial({ roughness: 0.9, transparent: true }), ROWS * PLANTS);
  plants.castShadow = plants.receiveShadow = true;
  const m4 = new THREE.Matrix4();
  const plantX = (i) => (i / (PLANTS - 1) - 0.5) * FIELD.w;
  for (let r = 0; r < ROWS; r++) {
    for (let i = 0; i < PLANTS; i++) {
      m4.makeTranslation(plantX(i), ground(plantX(i), rowZ(r)) + 0.08, rowZ(r));
      plants.setMatrixAt(r * PLANTS + i, m4);
    }
  }
  scene.add(plants);
  const healthy = new THREE.Color(cropMat.color);
  const stressed = new THREE.Color(sickMat.color);

  // ---- 3-D reconstruction ---------------------------------------------------
  // A point cloud of the field. A point appears once two photos have seen it,
  // which is what it takes to triangulate it; at the end the real field fades
  // and the reconstructed model is left standing.
  const GX = 120;
  const GZ = 78;
  const PER = 7; // points on each plant
  const CLOUD = GX * GZ + ROWS * PLANTS * PER;
  const base = new Float32Array(CLOUD * 3);
  const hue = new Float32Array(CLOUD * 3);
  const seen = new Uint8Array(CLOUD);
  {
    const c = new THREE.Color();
    let n = 0;
    for (let i = 0; i < GX; i++) {
      for (let j = 0; j < GZ; j++) {
        const x = ((i + Math.random()) / GX - 0.5) * (FIELD.w + 0.7);
        const z = ((j + Math.random()) / GZ - 0.5) * (FIELD.d + 0.5);
        base.set([x, ground(x, z) + 0.06, z], n * 3);
        c.setHex(0x9a8166).offsetHSL(0, 0, (Math.random() - 0.5) * 0.14);
        hue.set([c.r, c.g, c.b], n * 3);
        n++;
      }
    }
    for (let r = 0; r < ROWS; r++) {
      for (let i = 0; i < PLANTS; i++) {
        for (let k = 0; k < PER; k++) {
          const a = Math.random() * 6.283;
          const q = Math.sqrt(Math.random());
          const x = plantX(i) + Math.cos(a) * q * 0.12;
          const z = rowZ(r) + Math.sin(a) * q * 0.095;
          base.set([x, ground(plantX(i), rowZ(r)) + 0.08 + 0.07 * (1 - q * q), z], n * 3);
          n++;
        }
      }
    }
  }
  const cloudGeo = new THREE.BufferGeometry();
  cloudGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CLOUD * 3), 3));
  cloudGeo.setAttribute('color', new THREE.BufferAttribute(hue, 3));
  const cloud = new THREE.Points(cloudGeo, new THREE.PointsMaterial({ size: 0.05, vertexColors: true, sizeAttenuation: true }));
  cloud.frustumCulled = false;
  scene.add(cloud);
  let mapped = 0;
  let real = 1; // how solid the real field is drawn

  // The base station really is a bucket.
  const bucket = new THREE.Group();
  const pail = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.14, 0.3, 20), new THREE.MeshStandardMaterial({ color: ACCENT, roughness: 0.6 }));
  pail.position.y = 0.19;
  pail.castShadow = true;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 8), new THREE.MeshStandardMaterial({ color: 0x2c2b29 }));
  mast.position.y = 0.58;
  const helix = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 12), new THREE.MeshStandardMaterial({ color: 0xf2f0ec }));
  helix.position.y = 0.86;
  bucket.add(pail, mast, helix);
  bucket.position.set(-FIELD.w / 2 - 0.1, ground(-FIELD.w / 2 - 0.1, FIELD.d / 2 + 0.05) + 0.04, FIELD.d / 2 + 0.05);
  scene.add(bucket);

  // ---- Scout ---------------------------------------------------------------
  const scout = new THREE.Group();
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.2, 4, 10), new THREE.MeshStandardMaterial({ color: 0x2c2b29, roughness: 0.7 }));
  torso.position.y = 0.2;
  torso.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), new THREE.MeshStandardMaterial({ color: 0xf2f0ec, roughness: 0.6 }));
  head.position.y = 0.42;
  head.castShadow = true;
  scout.add(torso, head);
  scene.add(scout);

  // ---- Drone ---------------------------------------------------------------
  // Poppy with its camera payload. The scene is not to scale, so it is drawn large.
  // `quad` is the flight frame: its origin sits 0.2 above the feet, and the model is
  // turned so its nose points along +X, the direction the first pass is flown.
  const poppy = createPoppy(ACCENT);
  const { spin } = poppy;
  poppy.group.scale.setScalar(1.3);
  poppy.group.rotation.y = -Math.PI / 2;
  poppy.group.position.y = -0.2;
  const quad = new THREE.Group();
  quad.add(poppy.group);
  scene.add(quad);
  // The payload's four color lenses, in the order of CAMS, and where they are right now.
  const lenses = poppy.lenses;
  const lensAt = CAMS.map(() => new THREE.Vector3());
  const ppos = new THREE.Vector3(); // underside of the payload: where every image is taken from
  function sightFromPayload() {
    quad.updateMatrixWorld(true);
    poppy.payload.getWorldPosition(ppos);
    lenses.forEach((l, c) => l.getWorldPosition(lensAt[c]));
  }
  const frameMat = tint(new THREE.LineBasicMaterial({ transparent: true }), 'ink');
  const frames = CAMS.map(() => {
    const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([0, 1, 2, 3].map(() => new THREE.Vector3())), frameMat);
    l.frustumCulled = false;
    scene.add(l);
    return l;
  });
  const rays = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(Array.from({ length: 32 }, () => new THREE.Vector3())),
    tint(new THREE.LineBasicMaterial({ transparent: true, opacity: 0.22 }), 'ink'),
  );
  rays.frustumCulled = false;
  scene.add(rays);
  /** Where a camera ray with slopes (tx, tz) from the drone meets the hillside. */
  const hit = new THREE.Vector3();
  function cast(from, tx, tz) {
    let t = from.y; // start from the flat-ground answer and refine against the terrain
    for (let n = 0; n < 4; n++) t = from.y - ground(from.x + tx * t, from.z + tz * t) - 0.05;
    return hit.set(from.x + tx * t, from.y - t, from.z + tx * 0 + tz * t);
  }
  /** Is a ground point inside any of the four camera footprints? */
  function inView(from, x, z) {
    const hgt = from.y - ground(x, z);
    const ax = (x - from.x) / hgt;
    const az = (z - from.z) / hgt;
    return CAMS.some(([cx, cz]) => Math.abs(ax - cx * TILT) < HALF && Math.abs(az - cz * TILT) < HALF);
  }
  // Survey route: along the rows, three rows per pass.
  const passes = [];
  for (let z = -FIELD.d / 2 + 0.5, i = 0; z < FIELD.d / 2; z += PASS_GAP, i++) {
    const a = new THREE.Vector3(-FIELD.w / 2 + 0.3, ALT, z);
    const b = new THREE.Vector3(FIELD.w / 2 - 0.3, ALT, z);
    passes.push(...(i % 2 ? [b, a] : [a, b]));
  }
  const home = new THREE.Vector3(bucket.position.x + 0.7, 0, bucket.position.z - 0.1);
  home.y = ground(home.x, home.z) + 0.2;

  // ---- Pins and labels -----------------------------------------------------
  const pinGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.1, 0), new THREE.Vector3(0, 0.62, 0)]);
  const pinMat = new THREE.LineBasicMaterial({ color: ACCENT });
  const dotGeo = new THREE.SphereGeometry(0.045, 10, 8);
  const dotMat = new THREE.MeshBasicMaterial({ color: ACCENT });
  const boxGeo = new THREE.BufferGeometry().setFromPoints(
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => new THREE.Vector3(x * 0.24, 0.2, z * 0.24)),
  );
  const marks = [];
  for (let i = 0; i < SICK; i++) {
    const g = new THREE.Group();
    const pin = new THREE.Line(pinGeo, pinMat);
    const dot = new THREE.Mesh(dotGeo, dotMat);
    dot.position.y = 0.66;
    const label = new THREE.LineLoop(boxGeo, pinMat);
    g.add(pin, dot, label);
    scene.add(g);
    marks.push({ g, pin, dot, label, clicked: false, labeled: false, pop: 0, views: 0, id: i });
  }

  // The sick plants nobody clicked. Once the model has been trained on the
  // tagged ones, it boxes these by itself.
  const finds = [];
  for (let i = 0; i < FOUND; i++) {
    const box = new THREE.LineLoop(boxGeo, pinMat);
    scene.add(box);
    finds.push({ box, pop: 0, shown: false });
  }
  let found = 0;

  // Viewing rays: one line per image a clicked plant appears in.
  const viewGeo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: SICK * VIEWS * 2 }, () => new THREE.Vector3()));
  const viewRays = new THREE.LineSegments(viewGeo, new THREE.LineBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.4 }));
  viewRays.frustumCulled = false;
  scene.add(viewRays);
  // The path flown so far, and a dot wherever a photo of a clicked plant was taken.
  const TRAIL = 900;
  const trailGeo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: TRAIL }, () => new THREE.Vector3()));
  const trail = new THREE.Line(trailGeo, tint(new THREE.LineBasicMaterial({ transparent: true, opacity: 0.45 }), 'ink'));
  trail.frustumCulled = false;
  scene.add(trail);
  let trailN = 0;
  const shotDots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial({ color: ACCENT }), SICK * VIEWS);
  shotDots.frustumCulled = false;
  scene.add(shotDots);
  // The live line of sight from the drone to the plant it is imaging.
  const sight = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
    new THREE.LineBasicMaterial({ color: ACCENT }),
  );
  sight.frustumCulled = false;
  scene.add(sight);
  const bctx = bandsEl?.getContext('2d');
  let views = 0;
  let flight = 1;
  let focus = null; // the clicked plant the inset is showing

  const hud = createHud(hudEl);
  let phase; // scout -> survey -> detect
  let clock = 0;
  let stop = 0; // which mark, or which survey waypoint, we are heading for
  let clicks = 0;
  let labels = 0;
  let images = 0;
  let shutter = 0;
  let shots = 0;
  let flash = 0;
  const dpos = new THREE.Vector3(); // drone
  const spos = new THREE.Vector3(); // scout
  const goal = new THREE.Vector3();

  function reset() {
    const col = new THREE.Color();
    for (let i = 0; i < ROWS * PLANTS; i++) plants.setColorAt(i, col.copy(healthy).offsetHSL(0, 0, (Math.random() - 0.5) * 0.05));
    const used = new Set();
    marks.forEach((mk, n) => {
      // Spread the sick patches over the rows, in walking order.
      const r = Math.min(ROWS - 1, Math.round(((n + 0.5) / SICK) * (ROWS - 1) + (Math.random() - 0.5)));
      let i;
      do i = 2 + Math.floor(Math.random() * (PLANTS - 4));
      while (used.has(r * PLANTS + i));
      used.add(r * PLANTS + i);
      for (const d of [-1, 0, 1]) plants.setColorAt(r * PLANTS + i + d, col.copy(stressed).offsetHSL(0, 0, (Math.random() - 0.5) * 0.06));
      mk.g.position.set(plantX(i), ground(plantX(i), rowZ(r)), rowZ(r));
      mk.clicked = mk.labeled = false;
      mk.pop = 0;
      mk.views = 0;
      mk.pin.visible = mk.dot.visible = mk.label.visible = false;
    });
    // The untagged sick patches, anywhere else in the field, revealed left to right.
    for (const f of finds) {
      let r;
      let i;
      do {
        r = Math.floor(Math.random() * ROWS);
        i = 2 + Math.floor(Math.random() * (PLANTS - 4));
      } while ([-2, -1, 0, 1, 2].some((d) => used.has(r * PLANTS + i + d)));
      used.add(r * PLANTS + i);
      for (const d of [-1, 0, 1]) plants.setColorAt(r * PLANTS + i + d, col.copy(stressed).offsetHSL(0, 0, (Math.random() - 0.5) * 0.06));
      f.box.position.set(plantX(i), ground(plantX(i), rowZ(r)), rowZ(r));
      f.box.visible = f.shown = false;
      f.pop = 0;
    }
    finds.sort((a, b) => a.box.position.x - b.box.position.x);
    found = 0;
    plants.instanceColor.needsUpdate = true;
    for (let p = 0; p < ROWS * PLANTS; p++) {
      plants.getColorAt(p, col);
      for (let k = 0; k < PER; k++) {
        const n = (GX * GZ + p * PER + k) * 3;
        const v = 0.85 + Math.random() * 0.4;
        hue.set([col.r * v, col.g * v, col.b * v], n);
      }
    }
    cloudGeo.attributes.color.needsUpdate = true;
    seen.fill(0);
    const cp = cloudGeo.attributes.position;
    for (let n = 0; n < CLOUD; n++) cp.setXYZ(n, 0, -50, 0);
    cp.needsUpdate = true;
    mapped = 0;
    // Walk the rows in a serpentine, so visit order follows the row order.
    marks.sort((a, b) => a.g.position.z - b.g.position.z || a.g.position.x - b.g.position.x);
    phase = 'scout';
    clock = 0;
    stop = 0;
    clicks = labels = images = views = 0;
    flight = 1;
    focus = null;
    const va = viewGeo.attributes.position;
    for (let i = 0; i < va.count; i++) va.setXYZ(i, 0, -5, 0);
    va.needsUpdate = true;
    trailN = 0;
    trailGeo.setDrawRange(0, 0);
    shotDots.count = 0;
    sight.visible = false;
    spos.set(home.x, 0, home.z + 0.4);
    dpos.copy(home);
    quad.position.copy(dpos);
    quad.rotation.set(0, 0, 0);
    frames.forEach((f) => (f.visible = false));
    rays.visible = false;
  }
  reset();

  const toward = (p, target, speed, step) => {
    goal.copy(target).sub(p);
    const d = goal.length();
    if (d < speed * step) {
      p.copy(target);
      return true;
    }
    p.addScaledVector(goal, (speed * step) / d);
    return false;
  };
  const stand = new THREE.Vector3();

  stage.onFrame = (dt) => {
    const step = reducedMotion ? dt * 0.4 : dt;
    clock += step;

    if (phase === 'scout') {
      spin(dt, 0);
      const mk = marks[stop];
      if (mk) {
        // Stand in the furrow beside the plant.
        stand.set(mk.g.position.x, 0, mk.g.position.z + ROW_GAP / 2);
        if (toward(spos, stand, 1.5, step)) {
          mk.clicked = true;
          focus = mk;
          mk.pin.visible = mk.dot.visible = true;
          clicks++;
          stop++;
        }
      } else if (toward(spos, stand.set(home.x, 0, home.z + 0.4), 2.2, step)) {
        phase = 'survey';
        stop = -1; // -1: climbing out
        clock = 0;
      }
      scout.position.copy(spos);
      scout.position.y = ground(spos.x, spos.z) + 0.04 + Math.abs(Math.sin(clock * 9)) * 0.02;
    } else if (phase === 'survey') {
      spin(dt, 0.7);
      const target = stop === -1 ? passes[0] : stop < passes.length ? passes[stop] : home;
      const before = dpos.clone();
      // Flown quickly: what matters is how often, not the single flight.
      if (toward(dpos, target, stop >= passes.length ? 6 : 5, step)) {
        if (stop >= passes.length && flight < FLIGHTS) {
          // Back at the base: take off again for the next flight of the day.
          flight++;
          stop = -2;
          trailN = 0;
          trailGeo.setDrawRange(0, 0);
        } else if (stop >= passes.length) {
          phase = 'detect';
          clock = 0;
        }
        stop++;
      }
      quad.position.copy(dpos);
      sightFromPayload(); // one frame behind on the lean, which is too small to see
      if (trailN < TRAIL) {
        trailGeo.attributes.position.setXYZ(trailN++, ppos.x, ppos.y, ppos.z);
        trailGeo.attributes.position.needsUpdate = true;
        trailGeo.setDrawRange(0, trailN);
      }
      // Lean into the direction of travel.
      before.sub(dpos).multiplyScalar(-1 / Math.max(step, 1e-4));
      quad.rotation.z += (-before.x * 0.09 - quad.rotation.z) * Math.min(1, step * 5);
      quad.rotation.x += (before.z * 0.09 - quad.rotation.x) * Math.min(1, step * 5);

      const overField = stop >= 1 && stop < passes.length && Math.abs(dpos.y - ALT) < 0.01;
      frames.forEach((f) => (f.visible = overField));
      rays.visible = overField;
      sight.visible = false;
      if (overField) {
        const r = rays.geometry.attributes.position;
        CAMS.forEach(([cx, cz], c) => {
          const a = frames[c].geometry.attributes.position;
          [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz], i) => {
            const g = cast(dpos, cx * TILT + sx * HALF, cz * TILT + sz * HALF);
            a.setXYZ(i, g.x, g.y + 0.03, g.z);
            r.setXYZ((c * 4 + i) * 2, lensAt[c].x, lensAt[c].y, lensAt[c].z);
            r.setXYZ((c * 4 + i) * 2 + 1, g.x, g.y + 0.03, g.z);
          });
          a.needsUpdate = true;
        });
        r.needsUpdate = true;
        shutter += step;
        // Hold a line of sight on the nearest clicked plant in view.
        let near = null;
        for (const mk of marks) {
          const dx = mk.g.position.x - dpos.x;
          const dz = mk.g.position.z - dpos.z;
          if (!inView(dpos, mk.g.position.x, mk.g.position.z)) continue;
          if (!near || Math.hypot(dx, dz) < Math.hypot(near.g.position.x - dpos.x, near.g.position.z - dpos.z)) near = mk;
        }
        if (near) {
          focus = near;
          const sp = sight.geometry.attributes.position;
          sp.setXYZ(0, ppos.x, ppos.y, ppos.z);
          sp.setXYZ(1, near.g.position.x, near.g.position.y + 0.14, near.g.position.z);
          sp.needsUpdate = true;
          sight.visible = true;
        }
        if (shutter > 0.15) {
          shutter = 0;
          flash = 1;
          images++;
          // Everything in this photo gains a view; two views place a point in 3-D.
          const cp = cloudGeo.attributes.position;
          for (let n = 0; n < CLOUD; n++) {
            if (seen[n] > 1 || !inView(dpos, base[n * 3], base[n * 3 + 2])) continue;
            if (++seen[n] === 2) {
              cp.setXYZ(n, base[n * 3], base[n * 3 + 1], base[n * 3 + 2]);
              mapped++;
            }
          }
          cp.needsUpdate = true;
          // Every clicked plant in view is projected into this image: one more
          // viewing ray, from a different angle each time.
          const va = viewGeo.attributes.position;
          for (const mk of marks) {
            const dx = mk.g.position.x - dpos.x;
            const dz = mk.g.position.z - dpos.z;
            if (!inView(dpos, mk.g.position.x, mk.g.position.z)) continue;
            views++;
            if (mk.views >= VIEWS) continue; // enough rays drawn; later photos are only counted
            const n = (mk.id * VIEWS + mk.views) * 2;
            va.setXYZ(n, ppos.x, ppos.y, ppos.z);
            va.setXYZ(n + 1, mk.g.position.x, mk.g.position.y + 0.14, mk.g.position.z);
            va.needsUpdate = true;
            m4.makeTranslation(ppos.x, ppos.y, ppos.z);
            shotDots.setMatrixAt(shotDots.count++, m4);
            shotDots.instanceMatrix.needsUpdate = true;
            mk.views++;
            if (mk.views === 3) {
              mk.labeled = true;
              mk.label.visible = true;
              labels++;
            }
          }
          shots++;
        }
      }
      flash = Math.max(0, flash - step * 4);
      frameMat.opacity = 0.35 + 0.65 * flash;
    } else {
      // Trained on the tagged plants, the model now boxes the rest one by one.
      spin(dt, 0);
      const due = Math.min(FOUND, Math.floor((clock - 0.7) / 0.45) + 1);
      while (clock > 0.7 && found < due) {
        finds[found].shown = finds[found].box.visible = true;
        found++;
      }
      if (clock > 0.7 + FOUND * 0.45 + 5) reset();
    }
    for (const f of finds) {
      if (!f.shown || f.pop >= 1) continue;
      f.pop = Math.min(1, f.pop + dt * 3.5);
      f.box.scale.setScalar(1 + 1.2 * (1 - f.pop));
    }

    for (const mk of marks) {
      if (!mk.labeled || mk.pop >= 1) continue;
      mk.pop = Math.min(1, mk.pop + dt * 3.5);
      mk.label.scale.setScalar(1 + 1.2 * (1 - mk.pop));
    }
    // Once the flights are done the real field fades, leaving the reconstruction
    // with the model's detections on it.
    real += ((phase === 'detect' && clock > 0.4 ? 0.08 : 1) - real) * Math.min(1, step * 2.5);
    soil.material.opacity = plants.material.opacity = real;
    plants.castShadow = real > 0.5;
    hud({
      phase: phase === 'scout' ? '1 · Tag' : phase === 'survey' ? `2 · Flight ${flight} of ${FLIGHTS} today` : '3 · Detect',
      clicks: String(clicks),
      labels: String(views),
      model: phase === 'detect' ? `${found} more` : '–',
    });
    controls.update();
  };

  /**
   * The same patch of field three ways: color, where early stress barely
   * shows; a filtered mono band, where it does; and the spectrometer's 18
   * channels for the patch.
   */
  function drawBands() {
    if (!bctx) return;
    const W = bandsEl.width;
    const H = bandsEl.height;
    const T = 105;
    bctx.clearRect(0, 0, W, H);
    const seed = focus ? focus.id * 7.13 : 0;
    const rnd = (n) => Math.abs(Math.sin(n * 12.9898 + seed) * 43758.5453) % 1;
    for (let tile = 0; tile < 2; tile++) {
      bctx.save();
      bctx.translate(tile * (T + 10), 0);
      bctx.beginPath();
      bctx.roundRect(0, 0, T, H, 8);
      bctx.clip();
      bctx.fillStyle = tile ? '#2c2c2c' : '#5a4b3c';
      bctx.fillRect(0, 0, T, H);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 6; c++) {
          const sick = focus && r === 1 && c >= 2 && c <= 3;
          const j = rnd(r * 6 + c);
          if (tile) {
            const v = sick ? 70 + j * 25 : 190 + j * 45; // healthy leaves reflect strongly here
            bctx.fillStyle = `rgb(${v},${v},${v})`;
          } else {
            bctx.fillStyle = sick ? `rgb(${138 + j * 14},${158 + j * 10},${108})` : `rgb(${118 + j * 14},${158 + j * 14},${112})`;
          }
          bctx.beginPath();
          bctx.ellipse((c + 0.5) * (T / 6), (r + 0.5) * (H / 3), T / 14, H / 8.5, 0, 0, Math.PI * 2);
          bctx.fill();
        }
      }
      bctx.restore();
    }
    // Spectrum: reflectance at the spectrometer's 18 wavelengths, 410 to 940 nm.
    // A healthy leaf absorbs red and reflects near-infrared strongly; a stressed
    // one reflects more red and less near-infrared.
    const x0 = 2 * (T + 10);
    const SW = W - x0;
    bctx.fillStyle = 'rgba(0,0,0,0.28)';
    bctx.beginPath();
    bctx.roundRect(x0, 0, SW, H, 8);
    bctx.fill();
    const NM = [410, 435, 460, 485, 510, 535, 560, 585, 610, 645, 680, 705, 730, 760, 810, 860, 900, 940];
    const bump = (nm, c, w) => Math.exp(-(((nm - c) / w) ** 2));
    const edge = (nm) => 1 / (1 + Math.exp(-(nm - 715) / 14));
    const healthy = (nm) => 0.05 + 0.1 * bump(nm, 550, 38) + 0.52 * edge(nm);
    const sick = (nm) => 0.07 + 0.1 * bump(nm, 565, 50) + 0.09 * bump(nm, 650, 45) + 0.3 * edge(nm);
    const px = (nm) => x0 + 10 + ((nm - 410) / 530) * (SW - 20);
    const py = (v) => H - 16 - (v / 0.62) * (H - 26);
    // The visible part of the axis, tinted with its colors.
    const vis = bctx.createLinearGradient(px(410), 0, px(700), 0);
    ['#6a4bd8', '#3f7be0', '#3fbf8a', '#d8d24a', '#e0833f', '#d84a4a'].forEach((c, n) => vis.addColorStop(n / 5, c));
    bctx.fillStyle = vis;
    bctx.fillRect(px(410), H - 13, px(700) - px(410), 3);
    bctx.fillStyle = '#8a8a8a';
    bctx.fillRect(px(700), H - 13, px(940) - px(700), 3);
    const curve = (fn, color, width) => {
      bctx.strokeStyle = bctx.fillStyle = color;
      bctx.lineWidth = width;
      bctx.beginPath();
      NM.forEach((nm, n) => (n ? bctx.lineTo(px(nm), py(fn(nm))) : bctx.moveTo(px(nm), py(fn(nm)))));
      bctx.stroke();
      for (const nm of NM) {
        bctx.beginPath();
        bctx.arc(px(nm), py(fn(nm)), width + 0.6, 0, Math.PI * 2);
        bctx.fill();
      }
    };
    curve(healthy, 'rgba(255,255,255,0.75)', 1.2);
    if (focus) curve(sick, '#e84a9c', 1.6);
    bctx.font = '9px ui-monospace, monospace';
    bctx.fillStyle = 'rgba(255,255,255,0.6)';
    bctx.fillText('410 nm', px(410), H - 2);
    bctx.textAlign = 'right';
    bctx.fillText('940 nm', px(940), H - 2);
    bctx.textAlign = 'left';
  }

  focus = { id: 1 };
  drawBands(); // a fixed explainer, drawn once
  focus = null;
  return stage;
}
