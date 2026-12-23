import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { createStage, addStudio, createHud, reducedMotion } from '../stage.js';
import { tint } from '../theme.js';
import { createQuad } from '../quad.js';

const ACCENT = 0x3d8bf2; // this project's accent, matched in style.css
const SPEED = 2; // replay speed multiplier

/**
 * Replays a real PX4 flight log (converted by tools/ulog_to_json.py).
 * Positions arrive already mapped to three.js axes (x east, y up, z south).
 */
export async function initFlight(canvas, { hudEl, playBtn, scrub, url }) {
  const stage = createStage(canvas, { fov: 30 });
  const { scene, camera } = stage;

  const data = await (await fetch(url)).json();
  const n = data.pos.length;
  const dur = (n - 1) / data.hz;

  // Centre the flight on the origin and rest it on the ground.
  const box = new THREE.Box3();
  const pts = data.pos.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  pts.forEach((p) => box.expandByPoint(p));
  const centre = box.getCenter(new THREE.Vector3());
  const offset = new THREE.Vector3(-centre.x, -box.min.y, -centre.z);
  pts.forEach((p) => p.add(offset));
  const size = box.getSize(new THREE.Vector3());
  const span = Math.max(size.x, size.z, size.y);

  addStudio(scene, { shadowSize: span * 0.9, shadowOpacity: 0.22, lightPos: [span * 0.3, span * 2.2, span * 0.5] });

  // Ground: a faint grid and a few range rings.
  const grid = new THREE.GridHelper(Math.ceil(span * 3), Math.ceil(span * 3), 0xffffff, 0xffffff);
  tint(grid.material, 'grid');
  grid.material.transparent = true;
  grid.material.opacity = 0.55;
  grid.position.y = 0.002;
  scene.add(grid);

  // Path: the whole route faintly, and the part flown so far in orange.
  const flat = [];
  pts.forEach((p) => flat.push(p.x, p.y, p.z));
  const lineMat = (color, width, opacity) =>
    new LineMaterial({ color, linewidth: width, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
  const ghostMat = tint(lineMat(0x8d8b86, 1.5, 0.45), 'soft');
  const flownMat = lineMat(ACCENT, 2.6, 1);
  const ghost = new Line2(new LineGeometry().setPositions(flat), ghostMat);
  const flown = new Line2(new LineGeometry().setPositions(flat), flownMat);
  scene.add(ghost, flown);
  // Shadow of the route on the ground helps read height.
  const track = new Line2(new LineGeometry().setPositions(flat.map((v, i) => (i % 3 === 1 ? 0.004 : v))), tint(lineMat(0x3b3a38, 1.2, 0.14), 'ink'));
  scene.add(track);

  // Commanded waypoints from the log's trajectory setpoints.
  const ringGeo = new THREE.TorusGeometry(0.22, 0.014, 8, 48);
  const ringMat = tint(new THREE.MeshBasicMaterial({ color: 0x3b3a38, transparent: true, opacity: 0.55 }), 'ink');
  const seen = [];
  for (const s of data.setpoints || []) {
    const p = new THREE.Vector3(s[0], s[1], s[2]).add(offset);
    if (p.y < 0.3 || seen.some((q) => q.distanceTo(p) < 0.5)) continue;
    seen.push(p);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.copy(p);
    ring.rotation.x = Math.PI / 2;
    scene.add(ring);
    const stem = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([p, new THREE.Vector3(p.x, 0, p.z)]),
      tint(new THREE.LineBasicMaterial({ color: 0x3b3a38, transparent: true, opacity: 0.16 }), 'ink'),
    );
    scene.add(stem);
  }

  // Vehicle.
  const { quad, spin, groundClearance } = createQuad(ACCENT);
  // Drawn larger than life so it reads at the scale of the whole route.
  const SCALE = THREE.MathUtils.clamp(span / 2.4, 1, 4);
  quad.scale.setScalar(SCALE);
  scene.add(quad);
  const plumb = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, -1, 0)]),
    new THREE.LineBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.35 }),
  );
  scene.add(plumb);

  // Camera.
  const focus = new THREE.Vector3(0, size.y * 0.5, 0);
  camera.position.set(span * 1.25, span * 0.95, span * 1.55);
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(focus);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.enableDamping = true;
  controls.minPolarAngle = 0.25;
  controls.maxPolarAngle = Math.PI / 2 - 0.06;
  controls.autoRotate = !reducedMotion;
  controls.autoRotateSpeed = 0.55;
  controls.update();

  stage.onResize = (w, h) => {
    ghostMat.resolution.set(w, h);
    flownMat.resolution.set(w, h);
    track.material.resolution.set(w, h);
    // Pull back on narrow panels so the whole route stays in frame.
    const fit = THREE.MathUtils.clamp(1.15 / camera.aspect, 1, 1.9);
    const dir = camera.position.clone().sub(controls.target).normalize();
    camera.position.copy(controls.target).addScaledVector(dir, span * 3.7 * fit);
  };

  // Playback state.
  let t = 0;
  let playing = !reducedMotion;
  let scrubbing = false;
  const hud = createHud(hudEl);
  const q = new THREE.Quaternion();
  const q2 = new THREE.Quaternion();
  const quatAt = (i, out) => {
    const a = data.quat[i]; // w, x, y, z in NED/FRD
    return out.set(a[2], -a[3], -a[1], a[0]); // -> three.js axes
  };

  function setPlaying(v) {
    playing = v;
    playBtn.classList.toggle('is-paused', !v);
    playBtn.querySelector('[data-label]').textContent = v ? 'Pause' : 'Play';
    playBtn.setAttribute('aria-label', v ? 'Pause replay' : 'Play replay');
  }
  setPlaying(playing);
  playBtn.addEventListener('click', () => {
    if (!playing && t >= dur - 0.05) t = 0;
    setPlaying(!playing);
    stage.kick();
  });
  scrub.addEventListener('pointerdown', () => (scrubbing = true));
  window.addEventListener('pointerup', () => (scrubbing = false));
  scrub.addEventListener('input', () => {
    t = (scrub.value / 1000) * dur;
  });

  let hold = 0;
  stage.onFrame = (dt) => {
    if (playing && !scrubbing) {
      if (t >= dur) {
        // Rest at the end for a moment, then loop.
        hold += dt;
        if (hold > 1.6) {
          hold = 0;
          t = 0;
        }
      } else {
        t = Math.min(dur, t + dt * SPEED);
      }
    }
    const f = (t / dur) * (n - 1);
    const i = Math.max(0, Math.min(n - 2, Math.floor(f)));
    const a = f - i;

    quad.position.lerpVectors(pts[i], pts[i + 1], a);
    quad.position.y += groundClearance * SCALE;
    if (data.quat) quad.quaternion.copy(quatAt(i, q).slerp(quatAt(i + 1, q2), a));
    const speed = data.vel[i] + (data.vel[i + 1] - data.vel[i]) * a;
    spin(dt, playing ? 0.35 + Math.min(0.6, speed / 4) : 0.05);

    flown.geometry.instanceCount = Math.max(1, i);
    plumb.position.copy(quad.position);
    plumb.scale.y = quad.position.y;

    if (!scrubbing) scrub.value = String(Math.round((t / dur) * 1000));
    hud({
      t: `${t.toFixed(1)} s`,
      alt: `${(quad.position.y - groundClearance * SCALE).toFixed(1)} m`,
      spd: `${speed.toFixed(1)} m/s`,
    });
    controls.update();
  };

  return stage;
}
