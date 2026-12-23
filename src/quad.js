import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const ACCENT = 0xa44ee0;

/**
 * A small procedural quadcopter (X frame). Forward is -Z, up is +Y, right is +X.
 * Roughly 0.5 m motor to motor. Returns the group and a spin(dt, throttle) function.
 */
export function createQuad(accentColour = ACCENT) {
  const quad = new THREE.Group();

  const shell = new THREE.MeshStandardMaterial({ color: 0xf1efea, roughness: 0.55, metalness: 0.05 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c2b29, roughness: 0.5, metalness: 0.3 });
  const carbon = new THREE.MeshStandardMaterial({ color: 0x3a3937, roughness: 0.7, metalness: 0.1 });
  const accent = new THREE.MeshStandardMaterial({ color: accentColour, roughness: 0.45 });
  const blade = new THREE.MeshStandardMaterial({ color: 0x2c2b29, roughness: 0.6, transparent: true, opacity: 0.55 });
  const disc = new THREE.MeshBasicMaterial({ color: 0x2c2b29, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false });

  const mesh = (geo, mat) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    return m;
  };

  // Body: lower tray, upper shell, battery, and a forward-facing camera.
  const tray = mesh(new RoundedBoxGeometry(0.17, 0.028, 0.24, 4, 0.012), dark);
  quad.add(tray);
  const top = mesh(new RoundedBoxGeometry(0.15, 0.05, 0.2, 6, 0.024), shell);
  top.position.y = 0.036;
  quad.add(top);
  const battery = mesh(new RoundedBoxGeometry(0.075, 0.035, 0.15, 3, 0.008), dark);
  battery.position.y = -0.032;
  quad.add(battery);
  const cam = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 24), dark);
  cam.rotation.x = Math.PI / 2;
  cam.position.set(0, 0.02, -0.125);
  quad.add(cam);
  const lens = mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.006, 24), new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.1, metalness: 0.8 }));
  lens.rotation.x = Math.PI / 2;
  lens.position.set(0, 0.02, -0.142);
  quad.add(lens);
  // Orange nose stripe marks the front.
  const stripe = mesh(new RoundedBoxGeometry(0.152, 0.008, 0.03, 2, 0.003), accent);
  stripe.position.set(0, 0.063, -0.07);
  quad.add(stripe);

  // Arms, motors and props.
  const props = [];
  const R = 0.25;
  const corners = [
    [1, -1, 1], // front right, spins CCW
    [-1, 1, 1], // rear left, CCW
    [-1, -1, -1], // front left, CW
    [1, 1, -1], // rear right, CW
  ];
  for (const [sx, sz, dir] of corners) {
    const x = (sx * R) / Math.SQRT2;
    const z = (sz * R) / Math.SQRT2;
    const arm = mesh(new RoundedBoxGeometry(0.026, 0.014, R, 2, 0.006), carbon);
    arm.position.set(x / 2, 0.004, z / 2);
    arm.rotation.y = Math.atan2(x, z);
    quad.add(arm);

    const motor = mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.03, 28), sz < 0 ? accent : dark);
    motor.position.set(x, 0.026, z);
    quad.add(motor);
    const bell = mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.012, 28), shell);
    bell.position.set(x, 0.047, z);
    quad.add(bell);

    const prop = new THREE.Group();
    prop.position.set(x, 0.058, z);
    const b = mesh(new RoundedBoxGeometry(0.21, 0.003, 0.02, 2, 0.0015), blade);
    prop.add(b);
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.108, 48), disc);
    d.rotation.x = -Math.PI / 2;
    prop.add(d);
    prop.userData.dir = dir;
    quad.add(prop);
    props.push(prop);

    const leg = mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.07, 10), carbon);
    leg.position.set(x * 0.62, -0.04, z * 0.62);
    quad.add(leg);
    const foot = mesh(new THREE.SphereGeometry(0.009, 12, 10), dark);
    foot.position.set(x * 0.62, -0.076, z * 0.62);
    quad.add(foot);
  }

  function spin(dt, throttle = 0.6) {
    const w = 18 + throttle * 60;
    for (const p of props) p.rotation.y += p.userData.dir * w * dt;
  }

  return { quad, spin, groundClearance: 0.085 };
}
