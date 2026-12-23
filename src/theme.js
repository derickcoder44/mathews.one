// Light and dark themes. CSS reads [data-theme] on <html>; the 3D scenes read palette().

const LIGHT = {
  name: 'light',
  ink: 0x3b3a38, // lines and markers drawn in the scenes
  soft: 0x8d8b86, // secondary lines
  grid: 0xc6c2b9,
  belt: 0xd3d0c9,
  water: 0x6f9fb8,
  key: 0xffffff, // main light colour
  shadow: 1, // multiplier on ground-shadow opacity
  exposure: 1.05,
};
const DARK = {
  name: 'dark',
  ink: 0xe9e2d6,
  soft: 0x9a9084,
  grid: 0x4d463d,
  belt: 0x38322c,
  water: 0x4f8098,
  key: 0xffe6cc, // warmer, like a lamp
  shadow: 2.4,
  exposure: 0.95,
};

const mq = window.matchMedia('(prefers-color-scheme: dark)');
const subs = new Set();
let stored = null;
try {
  stored = localStorage.getItem('theme');
} catch {
  /* storage unavailable: follow the system */
}

export const isDark = () => (stored ? stored === 'dark' : mq.matches);
export const palette = () => (isDark() ? DARK : LIGHT);

function apply() {
  document.documentElement.dataset.theme = palette().name;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDark() ? '#1b1815' : '#f6f5f2');
  for (const cb of subs) cb(palette());
}

/** Run cb now and again whenever the theme changes. */
export function onTheme(cb) {
  subs.add(cb);
  cb(palette());
}

/** Keep a material's colour in step with a palette entry. */
export function tint(material, key) {
  onTheme((p) => material.color.setHex(p[key]));
  return material;
}

export function toggleTheme() {
  stored = isDark() ? 'light' : 'dark';
  try {
    localStorage.setItem('theme', stored);
  } catch {
    /* ignore */
  }
  apply();
}

mq.addEventListener('change', () => {
  if (!stored) apply();
});
apply();
