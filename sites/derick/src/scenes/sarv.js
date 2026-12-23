import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStage, createHud, reducedMotion } from '../stage.js';
import { tint, onTheme } from '../theme.js';

const ACCENT = 0xe0364f; // this project's accent, matched in style.css
const AREA = { w: 11, d: 8 }; // terrain patch
const ALT = 1.7; // cruise height above the pad, scene units
const ALT_M = 60; // what that height stands for on the readout, meters
const LEGS = 5;
const LEG_X = 3.5;
const LEG_GAP = 1.2;
const PAD = new THREE.Vector3(-4.7, 0, -2.4);
const IR = { w: 0.86, d: 0.64 }; // infrared footprint on the ground
const RGB = { w: 1.3, d: 0.98 };

/** Gentle hills, flattened around the launch pad. */
function ground(x, z) {
  const hills = 0.14 * Math.sin(0.7 * x + 0.4) * Math.cos(0.9 * z) + 0.06 * Math.sin(1.9 * x - 1.3 * z);
  const d = Math.hypot(x - PAD.x, z - PAD.z);
  return hills * THREE.MathUtils.smoothstep(d, 0.4, 1.4);
}

/** The quadplane: a fixed wing for cruise, four lift rotors on twin booms for take-off and landing. Nose points along +Z. */
function makeAircraft() {
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f0ec, roughness: 0.45 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c2b29, roughness: 0.5 });
  const orange = new THREE.MeshStandardMaterial({ color: ACCENT, roughness: 0.5 });
  const g = new THREE.Group();
  const props = [];
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  const fuselage = add(new THREE.CapsuleGeometry(0.075, 0.42, 8, 20), white, 0, 0, 0.08);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.scale.set(1, 1, 1.15);
  const tail = add(new THREE.ConeGeometry(0.07, 0.6, 20), white, 0, 0.01, -0.46);
  tail.rotation.x = -Math.PI / 2;
  add(new THREE.BoxGeometry(0.012, 0.15, 0.1), white, 0, 0.09, -0.7); // fin
  add(new THREE.BoxGeometry(0.46, 0.012, 0.09), white, 0, 0.165, -0.71); // T-tail
  add(new THREE.BoxGeometry(1.7, 0.022, 0.18), white, 0, 0.085, 0.04); // wing
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.06, 0.024, 0.18), orange, s * 0.88, 0.085, 0.04); // wing tip
    const boom = add(new THREE.CylinderGeometry(0.014, 0.014, 0.66, 10), white, s * 0.36, 0.05, 0.02);
    boom.rotation.x = Math.PI / 2;
    for (const e of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.022, 0.022, 0.05, 12), dark, s * 0.36, 0.085, 0.02 + e * 0.32);
      props.push(add(new THREE.BoxGeometry(0.016, 0.004, 0.27), dark, s * 0.36, 0.113, 0.02 + e * 0.32));
    }
  }
  add(new THREE.SphereGeometry(0.035, 16, 12), dark, 0, -0.06, 0.26); // camera payload under the nose
  for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 6), dark, s * 0.36, -0.02, 0.2); // skids
  return { g, props };
}

/**
 * An illustration of a search sortie: the aircraft lifts off vertically,
 * transitions to wing-borne flight, flies a lawnmower pattern, and its
 * infrared camera picks out a person sheltering under a tree. The terrain,
 * the route and the detection are made up for the page.
 */
export function initSarv(canvas, { hudEl, thermalEl }) {
  const stage = createStage(canvas, { fov: 30 });
  const { scene, camera } = stage;
  scene.add(new THREE.HemisphereLight(0xffffff, 0xcfcac0, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(3, 8, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 0.5, far: 30 });
  sun.shadow.bias = -0.0005;
  scene.add(sun);
  onTheme((p) => sun.color.setHex(p.key));

  camera.position.set(-5.4, 4.6, 8.6);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(-0.3, 0.5, 0);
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
    camera.position.copy(controls.target).addScaledVector(dir, 13 * fit);
  };

  // ---- Terrain, with the searched area painted onto it -------------------
  const paint = document.createElement('canvas');
  paint.width = 440;
  paint.height = 320;
  const ctx = paint.getContext('2d');
  const coverage = new THREE.CanvasTexture(paint);
  coverage.colorSpace = THREE.SRGBColorSpace;
  const toPx = (x, z) => [((x + AREA.w / 2) / AREA.w) * paint.width, ((z + AREA.d / 2) / AREA.d) * paint.height];
  const clearPaint = () => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, paint.width, paint.height);
    coverage.needsUpdate = true;
  };
  clearPaint();

  const terrainGeo = new THREE.PlaneGeometry(AREA.w, AREA.d, 66, 48);
  terrainGeo.rotateX(-Math.PI / 2);
  const tp = terrainGeo.attributes.position;
  for (let i = 0; i < tp.count; i++) tp.setY(i, ground(tp.getX(i), tp.getZ(i)));
  terrainGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(terrainGeo, tint(new THREE.MeshStandardMaterial({ map: coverage, roughness: 0.95, flatShading: true }), 'belt'));
  terrain.receiveShadow = true;
  scene.add(terrain);

  // Launch pad.
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.02, 40), new THREE.MeshStandardMaterial({ color: 0x2c2b29, roughness: 0.8 }));
  pad.position.set(PAD.x, 0.012, PAD.z);
  pad.receiveShadow = true;
  scene.add(pad);
  const padRing = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.012, 8, 48), new THREE.MeshBasicMaterial({ color: ACCENT }));
  padRing.rotation.x = Math.PI / 2;
  padRing.position.set(PAD.x, 0.026, PAD.z);
  scene.add(padRing);

  // ---- Trees ---------------------------------------------------------------
  const canopyGeo = new THREE.ConeGeometry(1, 1, 9);
  canopyGeo.translate(0, 0.5, 0);
  const trunkGeo = new THREE.CylinderGeometry(0.025, 0.035, 1, 6);
  trunkGeo.translate(0, 0.5, 0);
  const canopyMats = [0x7f9478, 0x8ea184, 0x6f866c].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true }));
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b5a48, roughness: 0.9 });
  const trees = [];
  function plant(x, z, r = 0.16 + Math.random() * 0.12) {
    const g = new THREE.Group();
    const h = r * (2.1 + Math.random() * 0.8);
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.scale.y = h * 0.4;
    const canopy = new THREE.Mesh(canopyGeo, canopyMats[Math.floor(Math.random() * canopyMats.length)]);
    canopy.scale.set(r, h, r);
    canopy.position.y = h * 0.28;
    canopy.castShadow = trunk.castShadow = true;
    g.add(trunk, canopy);
    g.position.set(x, ground(x, z), z);
    g.rotation.y = Math.random() * 3;
    scene.add(g);
    const t = { g, x, z, r };
    trees.push(t);
    return t;
  }
  for (let i = 0; i < 46; i++) {
    const x = (Math.random() - 0.5) * (AREA.w - 0.6);
    const z = (Math.random() - 0.5) * (AREA.d - 0.6);
    if (Math.hypot(x - PAD.x, z - PAD.z) > 1.1) plant(x, z);
  }
  const shelter = plant(0, 0, 0.3); // the tree the survivor is under; moved each sortie

  // ---- The survivor --------------------------------------------------------
  const survivor = new THREE.Group();
  // Sitting under the tree: a dark torso, a pale head, legs stretched out in front.
  const figure = (mat, headMat = mat) => {
    const g = new THREE.Group();
    const limb = (r, len, x, y, z, rx = 0, rz = 0) => {
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, 0, rz);
      g.add(m);
    };
    limb(0.036, 0.11, 0, 0.125, 0, -0.14); // torso, leaning back a little
    for (const side of [-1, 1]) {
      limb(0.017, 0.1, side * 0.024, 0.03, 0.085, Math.PI / 2 - 0.12); // legs
      limb(0.013, 0.085, side * 0.05, 0.12, 0.022, 0.5, side * 0.22); // arms, hands in the lap
    }
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.033, 12, 10), headMat);
    head.position.set(0, 0.252, -0.012);
    g.add(head);
    g.position.z = 0.07; // out from the trunk
    return g;
  };
  const body = figure(new THREE.MeshStandardMaterial({ color: 0x2c2b29, roughness: 0.7 }), new THREE.MeshStandardMaterial({ color: 0xf2f0ec, roughness: 0.6 }));
  body.traverse((o) => { o.castShadow = true; });
  // What the thermal camera sees: the same figure as a warm silhouette, drawn
  // through the canopy and a little larger than life so it reads from the air.
  const glow = figure(new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0, depthTest: false }));
  glow.material = glow.children[0].material;
  glow.traverse((o) => { o.renderOrder = 10; });
  glow.scale.setScalar(1.7);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.016, 8, 56), new THREE.MeshBasicMaterial({ color: ACCENT, depthTest: false, transparent: true }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.06;
  ring.renderOrder = 10;
  const pin = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.05, 0), new THREE.Vector3(0, 1.1, 0)]),
    new THREE.LineBasicMaterial({ color: ACCENT, depthTest: false, transparent: true }),
  );
  pin.renderOrder = 10;
  survivor.add(body, glow, ring, pin);
  scene.add(survivor);

  // ---- Route: lift off, then a lawnmower search ------------------------------
  const pts = [new THREE.Vector3(PAD.x, ALT, PAD.z), new THREE.Vector3(PAD.x + 0.7, ALT, PAD.z)];
  for (let i = 0; i < LEGS; i++) {
    const z = (i - (LEGS - 1) / 2) * LEG_GAP;
    const dir = i % 2 === 0 ? 1 : -1;
    pts.push(new THREE.Vector3(-dir * LEG_X, ALT, z), new THREE.Vector3(dir * LEG_X, ALT, z));
    if (i < LEGS - 1) pts.push(new THREE.Vector3(dir * (LEG_X + 0.75), ALT, z + LEG_GAP / 2));
  }
  const route = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const routeLen = route.getLength();
  scene.add(
    new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(route.getSpacedPoints(360)),
      tint(new THREE.LineBasicMaterial({ transparent: true, opacity: 0.28 }), 'ink'),
    ),
  );
  const climb = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(PAD.x, 0.03, PAD.z), new THREE.Vector3(PAD.x, ALT, PAD.z)]),
    tint(new THREE.LineBasicMaterial({ transparent: true, opacity: 0.28 }), 'ink'),
  );
  scene.add(climb);

  const { g: plane, props } = makeAircraft();
  scene.add(plane);

  // ---- Camera footprints -------------------------------------------------
  const rectLine = (mat) => {
    const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([0, 1, 2, 3].map(() => new THREE.Vector3())), mat);
    l.frustumCulled = false;
    scene.add(l);
    return l;
  };
  const rgbRect = rectLine(tint(new THREE.LineBasicMaterial({ transparent: true, opacity: 0.8 }), 'ink'));
  const irRect = rectLine(new THREE.LineBasicMaterial({ color: ACCENT }));
  const rays = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(Array.from({ length: 8 }, () => new THREE.Vector3())),
    tint(new THREE.LineBasicMaterial({ transparent: true, opacity: 0.28 }), 'ink'),
  );
  rays.frustumCulled = false;
  scene.add(rays);

  // ---- State ---------------------------------------------------------------
  const hud = createHud(hudEl);
  const tctx = thermalEl?.getContext('2d');
  const pos = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  const tan = new THREE.Vector3(1, 0, 0);
  const tan2 = new THREE.Vector3();
  const right = new THREE.Vector3();
  const corner = new THREE.Vector3();
  const hoverAt = new THREE.Vector3();
  const aim = new THREE.Vector3(); // where the cameras are pointed on the ground
  const CRUISE = 1.05; // scene units per second
  let phase; // takeoff -> transition -> search -> hover
  let clock;
  let dist; // distance flown along the route
  let roll = 0;
  let propSpeed = 0;
  let contact = 0; // 0..1, how strongly the survivor shows in infrared
  let hudClock = 0;

  function newSortie() {
    // Hide the survivor under a tree somewhere along one of the middle search legs.
    const leg = 1 + Math.floor(Math.random() * (LEGS - 2));
    const x = (Math.random() * 2 - 1) * (LEG_X - 1);
    const z = (leg - (LEGS - 1) / 2) * LEG_GAP + (Math.random() - 0.5) * 0.3;
    survivor.position.set(x, ground(x, z), z);
    survivor.rotation.y = Math.random() * 3;
    shelter.x = x + 0.07;
    shelter.z = z - 0.05;
    shelter.g.position.set(shelter.x, ground(shelter.x, shelter.z), shelter.z);
    ring.visible = pin.visible = false;
    glow.material.opacity = 0;
    clearPaint();
    phase = 'takeoff';
    clock = 0;
    dist = 0;
    contact = 0;
    pos.set(PAD.x, 0.1, PAD.z);
    tan.set(1, 0, 0);
    plane.rotation.set(0, Math.PI / 2, 0);
  }
  newSortie();

  function footprint(line, size, yLift) {
    const a = line.geometry.attributes.position;
    let n = 0;
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      corner.copy(aim).addScaledVector(right, (sx * size.w) / 2).addScaledVector(tan, (sz * size.d) / 2);
      a.setXYZ(n++, corner.x, ground(corner.x, corner.z) + yLift, corner.z);
    }
    a.needsUpdate = true;
    return a;
  }

  /**
   * What the detector sees: one fused RGBT frame. The color image shows the
   * canopy, the aligned infrared channel shows the warm body under it, and
   * the detector's box goes round the person.
   */
  const TILES = 1;
  const GAPX = 0;
  function drawPipeline(active) {
    if (!tctx) return;
    const W = (thermalEl.width - GAPX * (TILES - 1)) / TILES;
    const H = thermalEl.height;
    tctx.clearRect(0, 0, thermalEl.width, H);
    const sx = W / RGB.w;
    const sy = H / RGB.d;
    const local = (x, z) => {
      const dx = x - aim.x;
      const dz = z - aim.z;
      return [W / 2 + (dx * right.x + dz * right.z) * sx, H / 2 - (dx * tan.x + dz * tan.z) * sy];
    };
    const near = trees.filter((t) => Math.abs(t.x - aim.x) < 1.6 && Math.abs(t.z - aim.z) < 1.6);
    const [px, py] = local(survivor.position.x, survivor.position.z);

    const color = () => {
      tctx.fillStyle = '#b3a487';
      tctx.fillRect(0, 0, W, H);
      // Ground texture, fixed to the world so it slides past as the aircraft moves.
      const cell = 0.22;
      for (let gx = Math.floor((aim.x - 1.2) / cell); gx * cell < aim.x + 1.2; gx++) {
        for (let gz = Math.floor((aim.z - 1.2) / cell); gz * cell < aim.z + 1.2; gz++) {
          const h = Math.abs(Math.sin(gx * 12.9898 + gz * 78.233) * 43758.5453) % 1;
          if (h < 0.45) continue;
          const [cx, cy] = local((gx + h) * cell, (gz + 1 - h) * cell);
          tctx.fillStyle = h > 0.75 ? 'rgba(126,138,96,0.5)' : 'rgba(150,134,108,0.55)';
          tctx.beginPath();
          tctx.ellipse(cx, cy, cell * sx * (0.3 + h * 0.5), cell * sx * 0.3, h * 6, 0, Math.PI * 2);
          tctx.fill();
        }
      }
      tctx.fillStyle = 'rgba(40,36,30,0.35)'; // tree shadows
      for (const t of near) {
        const [cx, cy] = local(t.x - t.r * 0.7, t.z - t.r * 0.9);
        tctx.beginPath();
        tctx.arc(cx, cy, t.r * sx, 0, Math.PI * 2);
        tctx.fill();
      }
      tctx.fillStyle = '#5d564d'; // the person, mostly hidden by the canopy drawn over them
      tctx.fillRect(px - 0.06 * sx, py - 0.025 * sy, 0.12 * sx, 0.05 * sy);
      for (const t of near) {
        const [cx, cy] = local(t.x, t.z);
        tctx.fillStyle = '#6f8a69';
        tctx.beginPath();
        tctx.arc(cx, cy, t.r * sx, 0, Math.PI * 2);
        tctx.fill();
        tctx.fillStyle = '#86a07f';
        tctx.beginPath();
        tctx.arc(cx - t.r * sx * 0.2, cy - t.r * sx * 0.2, t.r * sx * 0.55, 0, Math.PI * 2);
        tctx.fill();
      }
    };
    const heat = (alpha, tinted) => {
      // Infrared: ground mid-gray, canopy cold and dark, a body white-hot.
      tctx.globalAlpha = alpha;
      if (!tinted) {
        tctx.fillStyle = '#8f8f8f';
        tctx.fillRect(-W, -H, W * 3, H * 3);
        tctx.fillStyle = '#4b4b4b';
        for (const t of near) {
          const [cx, cy] = local(t.x, t.z);
          tctx.beginPath();
          tctx.arc(cx, cy, t.r * sx, 0, Math.PI * 2);
          tctx.fill();
        }
      }
      // A soft halo, then the body itself from above: head, shoulders, legs.
      const g = tctx.createRadialGradient(px, py, 0, px, py, 0.2 * sx);
      g.addColorStop(0, tinted ? 'rgba(255,90,30,0.45)' : 'rgba(235,235,235,0.5)');
      g.addColorStop(1, tinted ? 'rgba(224,54,79,0)' : 'rgba(200,200,200,0)');
      tctx.fillStyle = g;
      tctx.fillRect(px - 0.24 * sx, py - 0.24 * sx, 0.48 * sx, 0.48 * sx);
      const u = 0.05 * sx;
      tctx.save();
      tctx.translate(px, py);
      tctx.rotate(-survivor.rotation.y);
      tctx.fillStyle = tinted ? 'rgba(255,132,62,0.97)' : 'rgba(255,255,255,1)';
      tctx.shadowColor = tinted ? 'rgba(255,110,40,0.9)' : 'rgba(255,255,255,0.9)';
      tctx.shadowBlur = u * 0.8;
      tctx.beginPath();
      tctx.ellipse(0, 0, u * 1.25, u * 0.75, 0, 0, Math.PI * 2); // shoulders
      tctx.fill();
      for (const side of [-1, 1]) {
        tctx.beginPath();
        tctx.ellipse(side * u * 0.5, u * 1.5, u * 0.36, u * 1.3, 0, 0, Math.PI * 2); // legs
        tctx.fill();
      }
      tctx.beginPath();
      tctx.arc(0, -u * 0.35, u * 0.62, 0, Math.PI * 2); // head
      tctx.fill();
      tctx.restore();
      tctx.globalAlpha = 1;
    };

    for (let i = 0; i < TILES; i++) {
      tctx.save();
      tctx.translate(i * (W + GAPX), 0);
      tctx.beginPath();
      tctx.roundRect(0, 0, W, H, 8);
      tctx.clip();
      if (!active) {
        tctx.fillStyle = '#2a2724';
        tctx.fillRect(0, 0, W, H);
      } else {
        color();
        heat(1, true);
        if (contact > 0.5) {
          tctx.strokeStyle = '#e8281e';
          tctx.lineWidth = 2;
          const b = 0.17 * sx;
          tctx.strokeRect(px - b, py - b, b * 2, b * 2);
        }
      }
      tctx.restore();
    }
  }

  stage.onFrame = (dt) => {
    const step = reducedMotion ? dt * 0.4 : dt;
    clock += step;
    let targetRoll = 0;
    let propTarget = 0;

    if (phase === 'takeoff') {
      // Straight up on the lift rotors.
      const k = Math.min(1, clock / 4);
      const e = k * k * (3 - 2 * k);
      pos.set(PAD.x, 0.1 + (ALT - 0.1) * e, PAD.z);
      propTarget = 42;
      if (k >= 1) {
        phase = 'transition';
        clock = 0;
      }
    } else if (phase === 'transition' || phase === 'search') {
      // Pick up speed, let the wing take over, and stop the lift rotors.
      const speed = phase === 'transition' ? CRUISE * Math.min(1, 0.15 + clock / 2.2) : CRUISE;
      propTarget = phase === 'transition' ? 42 * Math.max(0, 1 - clock / 2.2) : 0;
      dist += speed * step;
      if (phase === 'transition' && clock > 2.2) phase = 'search';
      const u = Math.min(1, dist / routeLen);
      route.getPointAt(u, pos);
      route.getTangentAt(u, tan);
      route.getTangentAt(Math.min(1, u + 0.006), tan2);
      targetRoll = THREE.MathUtils.clamp((tan.x * tan2.z - tan.z * tan2.x) * 7, -0.7, 0.7);
      if (u >= 1) newSortie();
    } else if (phase === 'hover') {
      // Brake onto the lift rotors and hold station right over the contact.
      hoverAt.set(survivor.position.x, ALT + Math.sin(clock * 1.4) * 0.025, survivor.position.z);
      pos.lerp(hoverAt, 1 - Math.exp(-1.7 * step));
      propTarget = 42;
      if (clock > 10) newSortie();
    }
    if (phase === 'takeoff' && clock === 0) return; // just reset

    // Attitude.
    tan.y = 0;
    tan.normalize();
    right.set(-tan.z, 0, tan.x);
    ahead.copy(pos).add(tan);
    plane.position.copy(pos);
    plane.lookAt(ahead);
    roll += (targetRoll - roll) * Math.min(1, step * 3);
    plane.rotateZ(roll);
    propSpeed += (propTarget - propSpeed) * Math.min(1, step * 2.5);
    props.forEach((p, i) => {
      if (propSpeed > 0.3) p.rotation.y += propSpeed * step * (i % 2 ? 1 : -1);
      else p.rotation.y *= 0.9; // stowed fore-and-aft in cruise
    });

    const looking = phase === 'search' || phase === 'hover';
    // Straight down while searching; once there is a contact the gimbal holds on it.
    if (phase === 'hover') aim.lerp(survivor.position, Math.min(1, step * 2.5));
    else aim.copy(pos);
    rgbRect.visible = irRect.visible = rays.visible = looking;
    if (looking) {
      const a = footprint(rgbRect, RGB, 0.03);
      footprint(irRect, IR, 0.04);
      const r = rays.geometry.attributes.position;
      for (let i = 0; i < 4; i++) {
        r.setXYZ(i * 2, pos.x, pos.y - 0.06, pos.z);
        r.setXYZ(i * 2 + 1, a.getX(i), a.getY(i), a.getZ(i));
      }
      r.needsUpdate = true;

      if (phase === 'search') {
        ctx.fillStyle = 'rgba(255, 196, 168, 0.5)';
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          const [px, py] = toPx(a.getX(i), a.getZ(i));
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        coverage.needsUpdate = true;

        // Has the infrared footprint reached the survivor?
        const dx = survivor.position.x - pos.x;
        const dz = survivor.position.z - pos.z;
        const along = dx * tan.x + dz * tan.z;
        if (Math.abs(dx * right.x + dz * right.z) < IR.w / 2 - 0.05 && along > 0 && along < IR.d / 2 - 0.04) {
          phase = 'hover';
          clock = 0;
          ring.visible = pin.visible = true;
        }
      }
    }
    const seen = phase === 'hover';
    contact += ((seen ? 1 : 0) - contact) * Math.min(1, dt * 4);
    glow.material.opacity = contact * (0.55 + 0.25 * Math.sin(clock * 6));
    ring.scale.setScalar(1 + 0.5 * (1 - contact));
    ring.material.opacity = pin.material.opacity = contact;
    drawPipeline(looking);

    hudClock += dt;
    if (hudClock > 0.1) {
      hudClock = 0;
      const mode = { takeoff: 'Vertical take-off', transition: 'Transition', search: 'Search', hover: 'Hover over contact' }[phase];
      hud({ mode, alt: `${Math.round((pos.y / ALT) * ALT_M)} m`, ir: seen ? 'Person detected' : looking ? 'Scanning' : 'Standby' });
    }
    controls.update();
  };

  return stage;
}
