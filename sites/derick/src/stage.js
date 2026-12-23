import * as THREE from 'three';
import { onTheme } from './theme.js';

export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * One WebGL canvas with its own scene, camera and render loop.
 * The loop only runs while the canvas is on screen and the tab is visible.
 */
export function createStage(canvas, { fov = 32, shadows = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  onTheme((p) => (renderer.toneMappingExposure = p.exposure));
  renderer.shadowMap.enabled = shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.01, 2000);

  const stage = { renderer, scene, camera, canvas, onFrame: null, onResize: null, render: null, width: 1, height: 1 };

  function resize() {
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    if (w === stage.width && h === stage.height) return;
    stage.width = w;
    stage.height = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    stage.onResize?.(w, h);
  }

  let onScreen = false;
  let raf = 0;
  let last = 0;

  function frame(now) {
    raf = 0;
    if (!onScreen || document.hidden) return;
    // A frame's timestamp can be slightly earlier than the clock read in kick(), so clamp at zero.
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    resize();
    stage.onFrame?.(dt, now / 1000);
    if (stage.render) stage.render(dt);
    else renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  function kick() {
    if (!raf && onScreen && !document.hidden) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }

  new IntersectionObserver(
    ([entry]) => {
      onScreen = entry.isIntersecting;
      kick();
    },
    { rootMargin: '120px' },
  ).observe(canvas);
  document.addEventListener('visibilitychange', kick);
  new ResizeObserver(() => {
    resize();
    kick();
  }).observe(canvas);

  stage.kick = kick;
  return stage;
}

/** Soft studio lighting plus a ground plane that only shows the shadow. */
export function addStudio(scene, { groundY = 0, shadowSize = 4, shadowOpacity = 0.16, lightPos = [2.5, 5, 3] } = {}) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0xcfcac0, 1.15));

  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(...lightPos);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 6;
  key.shadow.bias = -0.0004;
  const c = key.shadow.camera;
  c.left = -shadowSize;
  c.right = shadowSize;
  c.top = shadowSize;
  c.bottom = -shadowSize;
  c.near = 0.1;
  c.far = 40;
  scene.add(key);
  scene.add(key.target);

  const fill = new THREE.DirectionalLight(0xfff1e2, 0.5);
  fill.position.set(-3, 2, -2);
  scene.add(fill);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.ShadowMaterial({ opacity: shadowOpacity }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = groundY;
  ground.receiveShadow = true;
  scene.add(ground);

  onTheme((p) => {
    key.color.setHex(p.key);
    ground.material.opacity = Math.min(0.6, shadowOpacity * p.shadow);
  });

  return { key, ground };
}

/** Write values into a <dl class="hud"> by data-k attribute, only when they change. */
export function createHud(root) {
  const cells = {};
  root?.querySelectorAll('[data-k]').forEach((el) => (cells[el.dataset.k] = { el, v: '' }));
  return (values) => {
    for (const k in values) {
      const c = cells[k];
      if (c && c.v !== values[k]) {
        c.v = values[k];
        c.el.textContent = values[k];
      }
    }
  };
}
