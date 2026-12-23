import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStage, addStudio, createHud, reducedMotion } from '../stage.js';
import { createBoreas } from './boreas.js';

/** A turntable for the hand-built Boreas model, props idling. */
export function initBoreas(canvas, { hudEl }) {
  const stage = createStage(canvas, { fov: 30 });
  const { scene, camera } = stage;
  addStudio(scene, { shadowSize: 2.6, shadowOpacity: 0.2, lightPos: [1.8, 4.5, 2.4] });

  const { group, spin, span, height } = createBoreas();
  scene.add(group);

  camera.position.set(2.6, 1.7, 3.4);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, height * 0.55, 0);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.enableDamping = true;
  controls.minPolarAngle = 0.3;
  controls.maxPolarAngle = Math.PI / 2 - 0.03;
  controls.autoRotate = !reducedMotion;
  controls.autoRotateSpeed = 0.7;
  controls.update();
  stage.onResize = () => {
    const fit = THREE.MathUtils.clamp(1.2 / camera.aspect, 1, 1.8);
    const dir = camera.position.clone().sub(controls.target).normalize();
    camera.position.copy(controls.target).addScaledVector(dir, span * 1.55 * fit);
  };
  createHud(hudEl)({ span: `${span.toFixed(2)} m`, height: `${height.toFixed(2)} m`, layout: 'Coaxial X8' });
  stage.onFrame = (dt) => {
    spin(dt, reducedMotion ? 0 : 0.12);
    controls.update();
  };
  return stage;
}
