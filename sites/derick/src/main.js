import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './style.css';
import { onTheme, toggleTheme } from './theme.js';
import { initUis } from './scenes/uis.js';
import { initSwarm } from './scenes/swarm.js';
import { initAirbrake } from './scenes/airbrake.js';
import { initSarv } from './scenes/sarv.js';
import { initBirdseye } from './scenes/birdseye.js';
import { initTurtles } from './scenes/turtles.js';
import { initBoreas } from './scenes/boreasView.js';
import { initPoppy } from './scenes/poppyView.js';
import { initFlight } from './scenes/flight.js';
import { initBoards } from './scenes/boards.js';

const $ = (id) => document.getElementById(id);

const BOARDS = [
  {
    name: 'BreadCrumb RTK',
    tag: 'GNSS',
    desc: 'A handheld RTK positioning board: a u-blox ZED-F9P receiver, an ESP32-S3, and an IMU, magnetometer and barometer. Press CLICK to record a precise, time-stamped position.',
    links: [['Repository', 'https://github.com/derickcoder44/BreadCrumb']],
    model: '/models/breadcrumb-rtk.glb',
    extras: ['J6_SMA'], // the antenna on its connector: not part of the board's outline
    mask: [0.085, 0.085, 0.095], // black solder mask
    swap: [
      [[148, 148, 148], [20, 20, 22]], // board edge: black, like the mask
      [[187, 187, 187], [214, 170, 72]], // exposed pads and holes: ENIG gold
    ],
  },
  {
    name: 'LED Driver Breakout',
    tag: 'Payload',
    desc: 'A driver board for a UV LED payload, built to help spot small, marked turtles from the air.',
    links: [['Repository', 'https://github.com/derickcoder44/LED-Driver-Breakout']],
    model: '/models/led-driver.glb',
    mask: [0.36, 0.13, 0.58], // purple solder mask
  },
];

$('year').textContent = new Date().getFullYear();

// The button names the theme it switches to.
const themeBtn = $('theme-toggle');
onTheme((p) => (themeBtn.textContent = p.name === 'dark' ? 'Light' : 'Dark'));
themeBtn.addEventListener('click', toggleTheme);

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

if (hasWebGL()) {
  initUis($('uis-canvas'), { hudEl: $('uis-hud') });

  initFlight($('flight-canvas'), {
    hudEl: $('flight-hud'),
    playBtn: $('flight-play'),
    scrub: $('flight-scrub'),
    url: '/data/preflight-waypoints.json',
  }).catch((err) => console.error('flight replay failed to load', err));

  initSarv($('sarv-canvas'), { hudEl: $('sarv-hud'), thermalEl: $('sarv-thermal') });

  initBirdseye($('birdseye-canvas'), { hudEl: $('birdseye-hud'), bandsEl: $('birdseye-bands') });

  initTurtles($('turtles-canvas'), { hudEl: $('turtles-hud') });

  initSwarm($('swarm-canvas'), { hudEl: $('swarm-hud'), hintEl: $('swarm-hint') });

  initAirbrake($('airbrake-canvas'), { hudEl: $('airbrake-hud') });

  initBoreas($('boreas-canvas'), { hudEl: $('boreas-hud') });
  initPoppy($('poppy-canvas'), { hudEl: $('poppy-hud') });

  initBoards($('board-canvas'), BOARDS, {
    hud: $('board-hud'),
    name: $('board-name'),
    title: $('board-title'),
    tag: $('board-tag'),
    desc: $('board-desc'),
    links: $('board-links'),
    prev: $('board-prev'),
    next: $('board-next'),
    hint: document.querySelector('.panel--boards .glass--hint'),
  });
} else {
  document.documentElement.classList.add('no-webgl');
}
