import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStage, createHud, reducedMotion } from '../stage.js';
import { tint } from '../theme.js';

const ACCENT = 0xf0591b; // this project's accent, matched in style.css

// Coast phase in feet and seconds, from the team's airbrake sizing scripts for
// Celsius I: 21.62 kg at burnout, Cd 0.46 on 0.019 m^2, air density 1.1 kg/m^3,
// burnout at 435.47 m and 157.94 m/s, target 1280 m (4,200 ft).
const G = 32.17;
const K0 = 6.776e-5; // 0.5 * rho * Cd * A / m with the brakes closed, per foot
const BRAKE_GAIN = 1.6; // fully open brakes multiply drag by 1 + this (illustrative)
const TARGET = 4200;
const H0 = 1429; // altitude at motor burnout
const V0 = 518; // velocity at motor burnout, ft/s
const BURN_ACCEL = (V0 * V0) / (2 * H0); // constant thrust that reaches burnout speed at burnout altitude (illustrative)
const DRIFT = 130; // sideways speed, ft/s: as the climb slows this is what turns the nose over
const S = 0.006; // scene units per foot
const STEP = 100; // one altitude ring every 100 ft

/** Angle from vertical at a given climb speed: upright at burnout speed, level at apogee. */
const pitch = (v) => Math.atan2(DRIFT * Math.max(0, 1 - v / V0) ** 0.7, Math.max(v, 0));

/** Apogee the rocket would reach if the brakes stayed where they are. */
const predict = (h, v, u) => {
  const k = K0 * (1 + BRAKE_GAIN * u);
  return h + Math.log(1 + (k * v * v) / G) / (2 * k);
};

/**
 * An illustration of airbrake apogee control: the motor burns with the brakes
 * locked shut, then after burnout the controller predicts where the rocket
 * will top out and opens the brakes until that prediction sits on the target.
 * The rocket follows its velocity, so it arcs over as it slows.
 */
export function initAirbrake(canvas, { hudEl }) {
  const stage = createStage(canvas, { fov: 30, shadows: false });
  const { scene, camera } = stage;
  scene.add(new THREE.HemisphereLight(0xffffff, 0xcfcac0, 1.25));
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(3, 4, 5);
  scene.add(sun);

  camera.position.set(3.1, 0.7, 5.6);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0.15, 0);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.enableDamping = true;
  controls.minPolarAngle = 0.9;
  controls.maxPolarAngle = Math.PI / 2 + 0.2;
  controls.autoRotate = !reducedMotion;
  controls.autoRotateSpeed = 0.6;
  controls.update();
  stage.onResize = () => {
    const fit = THREE.MathUtils.clamp(1.2 / camera.aspect, 1, 1.7);
    const dir = camera.position.clone().sub(controls.target).normalize();
    camera.position.copy(controls.target).addScaledVector(dir, 6.9 * fit);
  };

  // ---- Rocket ----------------------------------------------------------
  const shell = new THREE.MeshStandardMaterial({ color: 0xf2f0ec, roughness: 0.45 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c2b29, roughness: 0.5 });
  const orange = new THREE.MeshStandardMaterial({ color: ACCENT, roughness: 0.5 });
  const R = 0.13;
  const rocket = new THREE.Group();
  scene.add(rocket);

  // The airframe separates at the coupler (JOINT) to let the drogue out.
  const JOINT = 0.72;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(R, R, JOINT + 1.15, 40), shell);
  body.position.y = (JOINT - 1.15) / 2;
  rocket.add(body);
  const upperBody = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 1.15 - JOINT, 40), shell);
  upperBody.position.y = (JOINT + 1.15) / 2;
  rocket.add(upperBody);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(R, 0.55, 40), shell);
  nose.position.y = 1.15 + 0.275;
  rocket.add(nose);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.002, R + 0.002, 0.05, 40), dark);
  band.position.y = 0.72;
  rocket.add(band);
  const bay = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.003, R + 0.003, 0.34, 40), dark);
  bay.position.y = -0.3;
  rocket.add(bay);
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.6, R * 0.75, 0.08, 24), dark);
  nozzle.position.y = -1.19;
  rocket.add(nozzle);

  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(0.3, -0.16);
  finShape.lineTo(0.3, -0.36);
  finShape.lineTo(0, -0.42);
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.014, bevelEnabled: false });
  finGeo.translate(R - 0.004, 0, -0.007);

  // Four brake flaps, hinged at the top so the trailing edge swings out.
  const flaps = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const fin = new THREE.Mesh(finGeo, shell);
    fin.rotation.y = a + Math.PI / 4;
    fin.position.y = -0.72;
    rocket.add(fin);

    const mount = new THREE.Group();
    mount.rotation.y = a;
    mount.position.y = -0.15;
    const hinge = new THREE.Group();
    hinge.position.x = R + 0.008;
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.3, 0.15), orange);
    flap.position.y = -0.15;
    hinge.add(flap);
    mount.add(hinge);
    rocket.add(mount);
    flaps.push(hinge);
  }

  // Motor plume: two nested cones under the nozzle, flickering while the motor burns.
  const plumeGeo = new THREE.ConeGeometry(1, 1, 20, 1, true);
  plumeGeo.rotateX(Math.PI); // tip points down
  plumeGeo.translate(0, -0.5, 0); // base at the nozzle
  const plumeOuter = new THREE.Mesh(plumeGeo, new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide }));
  const plumeInner = new THREE.Mesh(plumeGeo, new THREE.MeshBasicMaterial({ color: 0xffe2a8, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }));
  const plume = new THREE.Group();
  plume.add(plumeOuter, plumeInner);
  plume.position.y = -1.23;
  rocket.add(plume);

  // Split the parts into the two sections, each pivoting at the coupler.
  const upper = new THREE.Group();
  const lower = new THREE.Group();
  upper.position.y = lower.position.y = JOINT;
  const upperParts = [upperBody, nose];
  for (const part of [...rocket.children]) {
    const g = upperParts.includes(part) ? upper : lower;
    part.position.y -= JOINT;
    g.add(part);
  }
  rocket.add(upper, lower);

  // Drogue parachute and shock cord, drawn in the scene so they hang straight down.
  const drogue = new THREE.Group();
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: ACCENT, roughness: 0.7, side: THREE.DoubleSide }),
  );
  canopy.scale.y = 0.75;
  drogue.add(canopy);
  const shroudPts = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    shroudPts.push(new THREE.Vector3(Math.cos(a) * 0.34, 0, Math.sin(a) * 0.34), new THREE.Vector3(0, -0.55, 0));
  }
  drogue.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(shroudPts), tint(new THREE.LineBasicMaterial({ transparent: true, opacity: 0.6 }), 'ink')));
  scene.add(drogue);
  const cord = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]),
    tint(new THREE.LineBasicMaterial({ transparent: true, opacity: 0.7 }), 'ink'),
  );
  cord.frustumCulled = false;
  scene.add(cord);
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pTop = new THREE.Vector3();

  // ---- Altitude rings --------------------------------------------------
  const circle = (r) =>
    new THREE.BufferGeometry().setFromPoints(
      Array.from({ length: 97 }, (_, i) => new THREE.Vector3(Math.cos((i / 96) * Math.PI * 2) * r, 0, Math.sin((i / 96) * Math.PI * 2) * r)),
    );
  const ringGeo = circle(0.95);
  const SPAN = 11; // rings drawn above and below the rocket
  const rings = [];
  for (let j = -SPAN; j <= SPAN; j++) {
    const line = new THREE.LineLoop(ringGeo, tint(new THREE.LineBasicMaterial({ transparent: true }), 'ink'));
    scene.add(line);
    rings.push(line);
  }
  const targetRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.12, 0.012, 8, 96),
    new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true }),
  );
  targetRing.rotation.x = Math.PI / 2;
  scene.add(targetRing);
  const predRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.78, 0.01, 8, 96),
    tint(new THREE.MeshBasicMaterial({ transparent: true }), 'ink'),
  );
  predRing.rotation.x = Math.PI / 2;
  scene.add(predRing);
  const fadeAt = (y) => THREE.MathUtils.clamp(1 - Math.abs(y) / (SPAN * STEP * S), 0, 1);

  // Speed streaks: short lines rushing past, longer the faster the rocket goes.
  const STREAKS = 70;
  const streakGeo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: STREAKS * 2 }, () => new THREE.Vector3()));
  const streakMat = tint(new THREE.LineBasicMaterial({ transparent: true, opacity: 0 }), 'ink');
  const streaks = new THREE.LineSegments(streakGeo, streakMat);
  streaks.frustumCulled = false;
  scene.add(streaks);
  const streakAt = Array.from({ length: STREAKS }, () => {
    const a = Math.random() * Math.PI * 2;
    const r = 0.45 + Math.random() * 1.3;
    return { x: Math.cos(a) * r, z: Math.sin(a) * r, y: (Math.random() - 0.5) * 7 };
  });

  // ---- Flight ----------------------------------------------------------
  const hud = createHud(hudEl);
  const feet = (x) => `${Math.round(x).toLocaleString('en-US')} ft`;
  let h, v, u, integ, pred, done, hold, burning, vBurnout, tip, tipDir;
  let flick = 0;
  function launch() {
    h = 0;
    v = 0;
    burning = true;
    vBurnout = V0 * (0.975 + Math.random() * 0.05); // every motor burns a little differently
    pred = null;
    tip = 0;
    tipDir = Math.random() < 0.5 ? -1 : 1;
    rocket.rotation.set(0, 0, 0);
    upper.position.y = JOINT;
    upper.rotation.z = lower.rotation.z = 0;
    drogue.visible = cord.visible = false;
    u = 0;
    integ = 0;
    done = false;
    hold = 0;
  }
  launch();

  let hudClock = 0;
  stage.onFrame = (dt) => {
    const step = reducedMotion ? dt * 0.4 : dt;
    if (burning) {
      // Boost: brakes locked shut until the motor burns out.
      v += BURN_ACCEL * step;
      h += v * step;
      if (v >= vBurnout) burning = false;
    } else if (!done) {
      pred = predict(h, v, u);
      // PI controller on the predicted-apogee error; the flaps move at a limited rate.
      const err = pred - TARGET;
      integ = THREE.MathUtils.clamp(integ + 0.0025 * err * step, 0, 1);
      const cmd = THREE.MathUtils.clamp(integ + 0.0008 * err, 0, 1);
      u += THREE.MathUtils.clamp(cmd - u, -1.6 * step, 1.6 * step);

      const k = K0 * (1 + BRAKE_GAIN * u);
      v -= (G + k * v * v) * step;
      h += v * step;
      if (v <= 0) {
        done = true;
        pred = h;
      }
    } else {
      // Apogee: the airframe separates, the drogue comes out and the two halves
      // hang from it on the shock cord as it starts down.
      hold += step;
      v = 0;
      u += (0 - u) * Math.min(1, dt * 3);
      const e = THREE.MathUtils.smoothstep(hold, 0.25, 1.5);
      upper.position.y = JOINT + 0.75 * e;
      upper.rotation.z = -tipDir * 0.75 * e;
      lower.rotation.z = tipDir * 0.6 * e;
      h -= 28 * e * step;
      rocket.updateMatrixWorld(true);
      upper.getWorldPosition(pA);
      lower.getWorldPosition(pB);
      pTop.set((pA.x + pB.x) / 2, Math.max(pA.y, pB.y) + 0.25 + 0.95 * e, 0);
      drogue.visible = cord.visible = hold > 0.25;
      drogue.position.set(pTop.x, pTop.y + 0.55, pTop.z);
      drogue.scale.set(0.25 + 0.75 * e, 0.4 + 0.6 * e, 0.25 + 0.75 * e);
      const cp = cord.geometry.attributes.position;
      cp.setXYZ(0, pA.x, pA.y, pA.z);
      cp.setXYZ(1, pTop.x, pTop.y, pTop.z);
      cp.setXYZ(2, pTop.x, pTop.y, pTop.z);
      cp.setXYZ(3, pB.x, pB.y, pB.z);
      cp.needsUpdate = true;
      if (hold > 4.2) launch();
    }

    // The rocket points along its velocity, so it arcs over as the climb slows
    // and is level at apogee.
    const want = burning ? 0 : pitch(v); // straight up under thrust, then a slow arc
    tip += (want - tip) * Math.min(1, step * 2.5);
    rocket.rotation.z = -tipDir * tip;
    for (const f of flaps) f.rotation.z = u * 1.05;
    // Streaks fall past at the rocket's speed, along its direction of travel.
    const sp = streakGeo.attributes.position;
    const fall = Math.max(0, v) * S * step;
    const len = Math.max(0, v) * 0.0011;
    const sx = Math.sin(tip) * tipDir;
    const sy = Math.cos(tip);
    streakAt.forEach((k, n) => {
      k.y -= fall;
      if (k.y < -3.5) k.y += 7;
      const bx = k.x + sx * k.y;
      const by = sy * k.y;
      sp.setXYZ(n * 2, bx, by, k.z);
      sp.setXYZ(n * 2 + 1, bx + sx * len, by + sy * len, k.z);
    });
    sp.needsUpdate = true;
    streakMat.opacity = done ? 0 : 0.5 * Math.min(1, Math.max(0, v) / V0);
    flick += dt * 40;
    plume.visible = burning;
    if (burning) {
      const f = 0.85 + 0.15 * Math.sin(flick) * Math.sin(flick * 0.37);
      plumeOuter.scale.set(0.085, 0.95 * f, 0.085);
      plumeInner.scale.set(0.045, 0.55 * f, 0.045);
    }
    const base = Math.floor(h / STEP);
    // The rings sit on the flight path, which bends over toward apogee: each
    // is shifted sideways and tilted to face along the path at its altitude.
    const top = pred ?? TARGET;
    const gEff = burning || top - h < 1 ? G : THREE.MathUtils.clamp((v * v) / (2 * (top - h)), G, 3 * G);
    const speedAt = (alt) => Math.sqrt(2 * gEff * Math.max(0, top - alt));
    const lean = (alt) => (burning ? 0 : Math.min(1.25, pitch(speedAt(alt))));
    // Sideways travel between here and a ring: add up the path's slope in 50 ft steps.
    const side = (alt) => {
      if (burning) return 0;
      let x = 0;
      const n = Math.max(1, Math.round(Math.abs(alt - h) / 50));
      const d = (alt - h) / n;
      for (let i = 0; i < n; i++) x += Math.tan(lean(h + d * (i + 0.5))) * d;
      return x;
    };
    rings.forEach((line, n) => {
      const alt = (base + n - SPAN) * STEP;
      line.position.y = (alt - h) * S;
      line.position.x = tipDir * side(alt) * S;
      line.rotation.z = -tipDir * lean(alt);
      line.visible = alt >= 0 && alt <= top + 1;
      line.material.opacity = (alt % 500 === 0 ? 0.42 : 0.14) * fadeAt(line.position.y);
    });
    targetRing.position.y = (TARGET - h) * S;
    targetRing.position.x = predRing.position.x = tipDir * side(top) * S;
    targetRing.material.opacity = fadeAt(targetRing.position.y);
    predRing.visible = pred !== null;
    predRing.position.y = ((pred ?? h) - h) * S;
    predRing.material.opacity = 0.85 * fadeAt(predRing.position.y);

    hudClock += dt;
    if (hudClock > 0.08) {
      hudClock = 0;
      const phase = burning ? 'Motor burn' : done ? (hold > 0.25 ? 'Drogue out' : 'Apogee') : 'Coast, braking';
      hud({ phase, speed: `${Math.round(Math.max(0, v) * 0.6818)} mph`, alt: feet(h), pred: pred === null ? '–' : feet(pred), brake: burning ? 'Locked' : `${Math.round(u * 100)}%` });
    }
    controls.update();
  };

  return stage;
}
