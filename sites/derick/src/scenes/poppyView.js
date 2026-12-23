import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStage, addStudio, createHud, reducedMotion } from '../stage.js';
import { createPoppy } from './poppy.js';

const ACCENT = 0x2fb574; // this project's accent, matched in style.css

/** A turntable for the hand-built Poppy model, props idling. */
export function initPoppy(canvas, { hudEl }) {
  const stage = createStage(canvas, { fov: 30 });
  const { scene, camera } = stage;
  addStudio(scene, { shadowSize: 2.0, shadowOpacity: 0.2, lightPos: [1.6, 4.2, 2.2] });

  const { group, spin, span, height } = createPoppy(ACCENT);
  scene.add(group);

  camera.position.set(2.2, 1.3, 2.9);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, height * 0.5, 0);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.enableDamping = true;
  controls.minPolarAngle = 0.3;
  controls.maxPolarAngle = Math.PI / 2 + 0.25; // low enough to look up at the payload
  controls.autoRotate = !reducedMotion;
  controls.autoRotateSpeed = 0.7;
  controls.update();
  stage.onResize = () => {
    const fit = THREE.MathUtils.clamp(1.2 / camera.aspect, 1, 1.8);
    const dir = camera.position.clone().sub(controls.target).normalize();
    camera.position.copy(controls.target).addScaledVector(dir, span * 1.7 * fit);
  };
  createHud(hudEl)({ span: `${span.toFixed(2)} m`, height: `${height.toFixed(2)} m`, props: '21 in' });
  stage.onFrame = (dt) => {
    spin(dt, reducedMotion ? 0 : 0.12);
    controls.update();
  };
  return stage;
}
