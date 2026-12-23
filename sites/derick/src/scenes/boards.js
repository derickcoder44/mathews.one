import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createStage, addStudio, createHud, reducedMotion } from '../stage.js';

/**
 * A turntable viewer for circuit boards exported straight from KiCad as glTF.
 * `boards` is [{ name, tag, desc, links, model }]; `ui` holds the DOM hooks.
 */
export function initBoards(canvas, boards, ui) {
  const stage = createStage(canvas, { fov: 26 });
  const { scene, camera, renderer } = stage;

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  addStudio(scene, { groundY: -0.62, shadowSize: 2.2, shadowOpacity: 0.2, lightPos: [1.6, 4.5, 2.2] });

  // A board's layers are tens of microns apart. A tight depth range keeps them from
  // flickering through one another, most of all on narrow screens where the camera sits further back.
  camera.near = 0.5;
  camera.far = 40;
  camera.updateProjectionMatrix();
  camera.position.set(0, 1.55, 3.6);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0, 0);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.autoRotate = !reducedMotion;
  controls.autoRotateSpeed = 1.1;
  controls.update();

  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const cache = new Map();
  const holder = new THREE.Group();
  scene.add(holder);
  const hud = createHud(ui.hud);

  /** Load a board, lay it flat, center it and scale it to a common size. */
  function load(board) {
    if (!cache.has(board.model)) {
      cache.set(
        board.model,
        loader.loadAsync(board.model).then((gltf) => {
          const root = gltf.scene;
          // Things plugged into the board (an antenna, say) are left out while the
          // board itself is measured, so they don't change its size or which way is up.
          const extras = [];
          root.traverse((o) => {
            if (board.extras?.some((name) => o.name.startsWith(name))) extras.push([o, o.parent]);
          });
          for (const [o] of extras) o.removeFromParent();
          const box = new THREE.Box3().setFromObject(root);
          const size = box.getSize(new THREE.Vector3());
          // KiCad exports can be Z-up; the thinnest axis is the board normal.
          if (size.z < size.y && size.z < size.x) root.rotation.x = -Math.PI / 2;
          const wrap = new THREE.Group();
          wrap.add(root);
          const b2 = new THREE.Box3().setFromObject(wrap);
          const s2 = b2.getSize(new THREE.Vector3());
          const c2 = b2.getCenter(new THREE.Vector3());
          for (const [o, parent] of extras) parent.add(o);
          root.position.sub(c2);
          const dims = [s2.x, s2.z].sort((a, b) => b - a);
          let scale = 1.9 / Math.max(s2.x, s2.z);
          if (extras.length) {
            // Shrink and lower the board just enough to keep the whole assembly in frame.
            const all = new THREE.Box3().setFromObject(wrap);
            const full = all.getSize(new THREE.Vector3());
            scale = Math.min(scale, 1.9 / Math.max(full.x, full.z), 1.0 / full.y);
            root.position.y -= (all.max.y + all.min.y) / 2;
            root.position.x -= (all.max.x + all.min.x) / 2;
            root.position.z -= (all.max.z + all.min.z) / 2;
          }
          wrap.scale.setScalar(scale);
          wrap.userData.sizeMm = `${(dims[0] * 1000).toFixed(1)} × ${(dims[1] * 1000).toFixed(1)} mm`;
          wrap.traverse((o) => {
            if (o.isMesh) {
              o.castShadow = true;
              o.receiveShadow = true;
              // KiCad's solder mask green is baked into a small palette texture:
              // repaint the green texels a deeper green, once per texture.
              for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
                // KiCad exports mask and silkscreen as see-through layers; drawn that
                // way the mask washes out the silkscreen printed on top of it.
                if (m.transparent) {
                  m.transparent = false;
                  m.opacity = 1;
                  m.depthWrite = true;
                }
                const map = m.map;
                if (!map || !map.image) continue;
                if (!map.userData.deepGreen) {
                  const img = map.image;
                  const cv = document.createElement('canvas');
                  cv.width = img.width;
                  cv.height = img.height;
                  const cx = cv.getContext('2d');
                  cx.drawImage(img, 0, 0);
                  const px = cx.getImageData(0, 0, cv.width, cv.height);
                  for (let n = 0; n < px.data.length; n += 4) {
                    const [r, g, b] = [px.data[n], px.data[n + 1], px.data[n + 2]];
                    const sheer = px.data[n + 3] < 250;
                    px.data[n + 3] = 255;
                    // Exact palette colors a board wants swapped, such as its bare edge or pad finish.
                    const swap = board.swap?.find(([from]) => from[0] === r && from[1] === g && from[2] === b);
                    if (swap) {
                      [px.data[n], px.data[n + 1], px.data[n + 2]] = swap[1];
                      continue;
                    }
                    // Silkscreen is the see-through white layer; a board can ask for another ink.
                    if (board.silk && sheer && r > 240 && g > 240 && b > 240) {
                      [px.data[n], px.data[n + 1], px.data[n + 2]] = board.silk;
                      continue;
                    }
                    if (g > r * 1.15 && g > b * 1.1) {
                      if (board.mask) {
                        // A different solder-mask color, shaded by the original green.
                        px.data[n] = Math.min(255, g * board.mask[0]);
                        px.data[n + 1] = Math.min(255, g * board.mask[1]);
                        px.data[n + 2] = Math.min(255, g * board.mask[2]);
                      } else {
                        px.data[n] = r * 0.22;
                        px.data[n + 1] = g * 0.42;
                        px.data[n + 2] = b * 0.3;
                      }
                    }
                  }
                  cx.putImageData(px, 0, 0);
                  const deep = new THREE.CanvasTexture(cv);
                  deep.flipY = map.flipY;
                  deep.colorSpace = map.colorSpace;
                  deep.wrapS = map.wrapS;
                  deep.wrapT = map.wrapT;
                  deep.magFilter = map.magFilter;
                  deep.minFilter = map.minFilter;
                  deep.generateMipmaps = map.generateMipmaps;
                  deep.userData.deepGreen = true;
                  map.userData.deepGreen = deep;
                }
                m.map = map.userData.deepGreen === true ? map : map.userData.deepGreen;
                m.needsUpdate = true;
              }
            }
          });
          return wrap;
        }),
      );
    }
    return cache.get(board.model);
  }

  let index = 0;
  let current = null;
  let outgoing = null; // the board being flipped away
  let incoming = 1; // 0..1: the first half turns the old board edge-on, the second brings the new one round
  let turn = 1; // which way the flip goes
  let token = 0;

  async function show(i, dir = 1) {
    index = (i + boards.length) % boards.length;
    const board = boards[index];
    const mine = ++token;

    ui.name.textContent = board.name;
    ui.title.textContent = board.name;
    ui.tag.textContent = board.tag;
    ui.desc.textContent = board.desc;
    ui.links.replaceChildren(
      ...board.links.map(([label, href]) => {
        const a = document.createElement('a');
        a.href = href;
        a.rel = 'noopener';
        a.target = '_blank';
        a.textContent = label;
        return a;
      }),
    );
    hud({ idx: `${index + 1} / ${boards.length}`, size: '…' });

    const model = await load(board);
    if (mine !== token) return;
    if (outgoing) holder.remove(outgoing);
    outgoing = current;
    current = model;
    holder.add(model);
    turn = dir;
    // The first board has nothing to flip from, so it starts edge-on.
    incoming = reducedMotion ? 1 : outgoing ? 0 : 0.5;
    model.visible = !outgoing || reducedMotion;
    model.position.y = 0;
    if (reducedMotion && outgoing) {
      holder.remove(outgoing);
      outgoing = null;
    }
    hud({ size: model.userData.sizeMm });
    stage.kick();
    // Warm the next one so switching feels instant.
    load(boards[(index + 1) % boards.length]).catch(() => {});
  }

  ui.prev.addEventListener('click', () => show(index - 1, -1));
  ui.next.addEventListener('click', () => show(index + 1));
  canvas.addEventListener('pointerdown', () => ui.hint?.classList.add('is-hidden'), { once: true });

  stage.onResize = (w, h) => {
    const fit = THREE.MathUtils.clamp(1.5 / camera.aspect, 1, 2.1);
    const dir = camera.position.clone().sub(controls.target).normalize();
    camera.position.copy(controls.target).addScaledVector(dir, 3.9 * fit);
  };

  stage.onFrame = (dt) => {
    if (current && incoming < 1) {
      incoming = Math.min(1, incoming + dt * 4);
      // One half-turn: the old board flips over to edge-on, and the new one
      // carries on round from the other side.
      const e = incoming * incoming * (3 - 2 * incoming);
      if (outgoing) {
        if (e < 0.5) outgoing.rotation.x = turn * e * Math.PI;
        else {
          holder.remove(outgoing);
          outgoing.rotation.x = 0;
          outgoing = null;
        }
      }
      current.visible = e >= 0.5;
      current.rotation.x = turn * (e - 1) * Math.PI;
    }
    controls.update();
  };

  show(0).catch((err) => console.error('board viewer failed to load', err));
  return stage;
}
