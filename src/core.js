// Shared maths, random numbers, the hash the ground shader also uses, input, and the game-state object.
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const sat = v => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export function angDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
export const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const rndS = (a = 1) => (Math.random() * 2 - 1) * a;
export const pick = arr => arr[(Math.random() * arr.length) | 0];
export const chance = p => Math.random() < p;

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Integer hash. The GLSL copy in world.js must stay identical.
export function hash2i(x, y, seed) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ (seed | 0);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
export const hashf = (x, y, seed) => (hash2i(x, y, seed) >>> 8) / 16777216;
export function vnoise(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hashf(ix, iy, seed), b = hashf(ix + 1, iy, seed), c = hashf(ix, iy + 1, seed), d = hashf(ix + 1, iy + 1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

// Everything the modules share.
export const G = {
  time: 0, dt: 0, realDt: 0, frame: 0, timeScale: 1, slowmo: 1, hitStop: 0,
  seed: 1337, paused: false, quality: 1,
  scene: null, camera: null, renderer: null,
  player: null, run: null,
  dbg: {},
};

// ---- input -------------------------------------------------------------------------------------
// Keys and mouse, a gamepad, or two thumbs on a touch screen. All of them end up as the same few values:
// a move direction (mx, mz), somewhere to look, and triggers.
export const input = {
  mx: 0, mz: 0, dash: false, lastActive: -99, keys: new Set(), pick: 0, msx: 0, msy: 0, hasMouse: false, fire: false, alt: false, q: false, e: false, reload: false,
  padAim: null, padFire: false, touch: false, stickAim: null, stickFire: false, lookT: -9,
};
const now = () => performance.now() / 1000, active = () => { input.lastActive = now(); };
const KEYMAP = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
addEventListener('keydown', e => {
  if (e.repeat) return;
  input.keys.add(e.code);
  if (KEYMAP[e.code] || e.code === 'Space') { e.preventDefault(); active(); }
  if (e.code === 'Space') input.dash = true;
  if (e.code === 'KeyQ') { input.q = true; active(); } if (e.code === 'KeyE') { input.e = true; active(); } if (e.code === 'KeyR') { input.reload = true; active(); }
  if (e.code === 'Digit1') input.pick = 1; if (e.code === 'Digit2') input.pick = 2; if (e.code === 'Digit3') input.pick = 3;
});
addEventListener('keyup', e => input.keys.delete(e.code));
addEventListener('blur', () => { input.keys.clear(); input.fire = false; });
// The mouse aims and fires. Moving it alone does not take control from the autopilot; a click or a key does.
// (A touch screen also sends pretend mouse events after each tap; those are ignored.)
let lastTouch = -9; const fromTouch = () => now() - lastTouch < 1;
const onUI = e => e.target && e.target.closest && e.target.closest('#snd, .card, .tbtn');
addEventListener('mousemove', e => { if (fromTouch()) return; input.msx = e.clientX; input.msy = e.clientY; input.hasMouse = true; input.lookT = now(); if (manualControl()) active(); });
addEventListener('mousedown', e => { if (fromTouch() || onUI(e)) return; input.msx = e.clientX; input.msy = e.clientY; input.hasMouse = true; active(); if (e.button === 0) input.fire = true; if (e.button === 2) input.alt = true; });
addEventListener('mouseup', e => { if (e.button === 0) input.fire = false; });
addEventListener('contextmenu', e => e.preventDefault());

// ---- touch: the left thumb moves him, the right thumb aims, and pushing it further out fires --------------------
// Each stick appears under the thumb wherever it lands on its half of the screen, and its base follows the
// thumb if it travels past the rim, so it never runs out of travel.
const RAD = 56, sticks = { L: { id: -1, ox: 0, oy: 0, x: 0, y: 0, el: null }, R: { id: -1, ox: 0, oy: 0, x: 0, y: 0, el: null } };
function drawStick(side) {
  const s = sticks[side]; if (!s.el) s.el = document.getElementById(side === 'L' ? 'stL' : 'stR'); const el = s.el; if (!el) return;
  if (s.id === -1) { // at rest: a faint ring in the corner shows where the thumb goes
    const m = Math.min(110, innerWidth * 0.2), pad = el.parentElement ? parseFloat(getComputedStyle(el.parentElement).getPropertyValue('--sb')) || 0 : 0;
    el.style.transform = 'translate(' + (side === 'L' ? m : innerWidth - m) + 'px,' + (innerHeight - m - pad) + 'px)'; el.classList.remove('on', 'fire'); el.lastElementChild.style.transform = '';
  } else { el.style.transform = 'translate(' + s.ox + 'px,' + s.oy + 'px)'; el.classList.add('on'); el.lastElementChild.style.transform = 'translate(' + s.x * RAD + 'px,' + s.y * RAD + 'px)'; if (side === 'R') el.classList.toggle('fire', Math.hypot(s.x, s.y) > 0.55); }
}
export function layoutTouch() { drawStick('L'); drawStick('R'); }
addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch') return;
  lastTouch = now(); active();
  if (!input.touch) { input.touch = true; document.documentElement.classList.add('touch'); layoutTouch(); }
  if (onUI(e)) return;                                    // buttons and cards look after themselves
  const side = e.clientX < innerWidth / 2 ? 'L' : 'R', s = sticks[side]; if (s.id !== -1) return;
  s.id = e.pointerId; s.ox = e.clientX; s.oy = e.clientY; s.x = s.y = 0; drawStick(side); e.preventDefault();
}, { passive: false });
addEventListener('pointermove', e => {
  if (e.pointerType !== 'touch') return; lastTouch = now();
  for (const side of ['L', 'R']) {
    const s = sticks[side]; if (s.id !== e.pointerId) continue;
    let dx = e.clientX - s.ox, dy = e.clientY - s.oy; const l = Math.hypot(dx, dy);
    if (l > RAD) { s.ox += dx * (1 - RAD / l); s.oy += dy * (1 - RAD / l); dx *= RAD / l; dy *= RAD / l; }
    s.x = dx / RAD; s.y = dy / RAD; drawStick(side); active();
  }
}, { passive: true });
const lift = e => { if (e.pointerType === 'touch') lastTouch = now(); for (const side of ['L', 'R']) { const s = sticks[side]; if (s.id === e.pointerId) { s.id = -1; s.x = s.y = 0; drawStick(side); } } };
addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
for (const ev of ['gesturestart', 'gesturechange', 'dblclick']) addEventListener(ev, e => e.preventDefault(), { passive: false });   // no pinch or double-tap zoom
addEventListener('touchmove', e => { if (input.touch) e.preventDefault(); }, { passive: false });                                // no page scroll or bounce
/** A touch button: sets one trigger while pressed. Used by the interface for dash, reload and the abilities. */
export function touchButton(el, key) {
  el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); lastTouch = now(); active(); input[key] = true; el.classList.add('down'); if (navigator.vibrate) navigator.vibrate(8); }, { passive: false });
  const up = () => el.classList.remove('down'); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', up);
}

export function pollInput() {
  let x = 0, z = 0;
  for (const k of input.keys) { const m = KEYMAP[k]; if (m) { x += m[0]; z += m[1]; } }
  const pads = navigator.getGamepads ? navigator.getGamepads() : []; input.padAim = null; input.padFire = false;
  for (const p of pads) {
    if (!p) continue;
    const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
    if (Math.hypot(ax, ay) > 0.25) { x += ax; z += ay; active(); }
    if (p.buttons[0] && p.buttons[0].pressed) { if (!input._padA) input.dash = true; input._padA = true; active(); } else input._padA = false;
    for (let i = 0; i < 3; i++) { const b = p.buttons[[2, 3, 1][i]]; if (b && b.pressed) input.pick = i + 1; }
    const rx = p.axes[2] || 0, ry = p.axes[3] || 0; if (Math.hypot(rx, ry) > 0.35) { input.padAim = Math.atan2(rx, ry); active(); }
    if (p.buttons[7] && p.buttons[7].pressed) { input.padFire = true; active(); }
  }
  // thumbs: a small dead zone in the middle, then smoothly up to full
  const L = sticks.L, R = sticks.R, ll = Math.hypot(L.x, L.y), rl = Math.hypot(R.x, R.y);
  if (ll > 0.14) { const k = Math.min(1, (ll - 0.14) / 0.72) / ll; x += L.x * k; z += L.y * k; }
  input.stickAim = rl > 0.2 ? Math.atan2(R.x, R.y) : null; input.stickFire = rl > 0.55;
  if (L.id !== -1 || R.id !== -1) active();
  const l = Math.hypot(x, z);
  if (l > 1) { x /= l; z /= l; }
  input.mx = x; input.mz = z;
  if (l > 0.01) active();
}
export const manualControl = () => now() - input.lastActive < 9;
