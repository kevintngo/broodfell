// He cannot lose. When he goes down the cave falls dark, a spotlight finds him from above, and a carton of
// fries comes down the beam. When it reaches him there is a burst of gold, everything near is thrown back,
// and he gets up with his armour whole. The run carries on: nothing is reset.
//
// The whole thing runs on real time (the world itself is slowed to a crawl while it plays):
//   0.0  he falls                     1.2  the spotlight stutters on
//   1.9  the fries appear, descending 4.4  they arrive: the burst
//   4.4  he rises                     5.6  he is back, and the cave's own light returns
import * as THREE from 'three';
import { G, TAU, rnd, rndS, sat, smooth, damp } from './core.js';
import { pl } from './state.js';
import { gfx, light, shake, shockwave, post } from './gfx.js';
import { emit, decal, beam, shade, SP, F } from './fx.js';
import { damageArea, enemies } from './enemies.js';
import { sfx } from './audio.js';

const HIGH = 12.5;
// times: seconds after he goes down for the spotlight, the fries appearing, the burst, and him being up
export const revive = { on: false, t: 0, count: 0, fries: null, burst: false, spotOn: false, keep: null, done: null, times: { spot: 1.2, fries: 1.9, burst: 4.4, up: 5.6 } };

// The carton: a tapered paper scoop in teal and white stripes with a gold star, and a fistful of fries standing in it.
function buildFries() {
  const g = new THREE.Group();
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256; const c = cv.getContext('2d');
  c.fillStyle = '#f4f1ea'; c.fillRect(0, 0, 256, 256); c.fillStyle = '#1f9a94'; for (let i = 0; i < 6; i++) c.fillRect(i * 46 + 8, 0, 24, 256);
  c.fillStyle = '#f4f1ea'; c.fillRect(96, 0, 64, 256); c.fillStyle = '#1f9a94'; c.fillRect(124, 0, 8, 256);
  c.fillStyle = '#d9a520'; c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 9 : 22; c.lineTo(128 + Math.cos(a) * r, 150 + Math.sin(a) * r); } c.closePath(); c.fill();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  // the scoop: a box drawn in toward the bottom, its front lip dipped and its back raised
  const box = new THREE.BoxGeometry(1, 1, 1, 8, 4, 2), P = box.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), t = y + 0.5, w = 0.36 + 0.2 * t, d = 0.2 + 0.1 * t;
    const top = z > 0 ? 0.44 + 0.1 * (2 * x) * (2 * x) : 0.62 - 0.05 * (2 * x) * (2 * x);
    P.setXYZ(i, x * w, t * top, z * d);
  }
  box.computeVertexNormals();
  const paper = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0, emissive: new THREE.Color(0.1, 0.1, 0.09), emissiveMap: tex, emissiveIntensity: 1.2 });
  const carton = new THREE.Mesh(box, paper); g.add(carton);     // no cast shadow: this close to the spotlight it would black out half the floor
  const fryM = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.95, 0.66, 0.2), roughness: 0.55, metalness: 0, emissive: new THREE.Color(0.5, 0.26, 0.03) });
  let s = 5; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 22; i++) {
    const len = 0.34 + R() * 0.3, f = new THREE.Mesh(new THREE.BoxGeometry(0.052, len, 0.052), fryM);
    f.position.set((R() - 0.5) * 0.42, 0.42 + len * 0.28 + R() * 0.06, (R() - 0.5) * 0.17);
    f.rotation.set((R() - 0.5) * 0.5, R() * 3, (R() - 0.5) * 0.6 + f.position.x * 0.8); g.add(f);
  }
  g.scale.setScalar(1.9); g.visible = false;
  return g;
}
export function initRevive() { revive.fries = buildFries(); G.scene.add(revive.fries); }

/** Call once when he goes down. */
export function startRevive() {
  const R = revive, f = gfx.flash; R.on = true; R.t = 0; R.burst = false; R.spotOn = false; R.count++;
  R.keep = { angle: f.angle, penumbra: f.penumbra, decay: f.decay, distance: f.distance, color: f.color.clone() };
  pl.rise = 0;
}
const col = new THREE.Color();
/** Each frame while he is down. dt is real seconds. */
export function updateRevive(dt) {
  const R = revive; if (!R.on) { G.dim = damp(G.dim || 0, 0, 2.2, dt); return; }
  R.t += dt; const t = R.t, f = gfx.flash, x = pl.x, z = pl.z, T_SPOT = R.times.spot, T_FRIES = R.times.fries, T_BURST = R.times.burst, T_UP = R.times.up;
  // the cave goes dark, and comes back once he is up
  G.dim = t < T_BURST ? smooth(0.15, 1.3, t) : 1 - smooth(T_BURST + 0.2, T_UP + 0.4, t);
  // the spotlight: his own torch light, lifted high overhead and pointed straight down, so it throws real shadows
  let on = t > T_SPOT ? 1 : 0; if (t > T_SPOT + 0.12 && t < T_SPOT + 0.22) on = 0; if (t > T_SPOT + 0.34 && t < T_SPOT + 0.4) on = 0.3;   // it stutters as it strikes
  if (on && !R.spotOn) { R.spotOn = true; sfx('clang', x, z, 0.9, 0.6); }
  const fade = 1 - smooth(T_UP - 0.2, T_UP + 0.5, t);
  f.position.set(x + 0.4, HIGH, z + 0.6); f.target.position.set(x, 0, z); f.target.updateMatrixWorld();
  f.angle = 0.27; f.penumbra = 0.6; f.decay = 0.4; f.distance = 40; f.color.setRGB(1, 0.95, 0.82); f.intensity = 62 * on * fade;
  if (on) {
    // the beam itself, wider toward the floor, and dust drifting through it
    const k = 0.085 * on * fade;
    beam(x, HIGH, z, x, 7, z, 1.0 * k, 0.95 * k, 0.8 * k, -1.6); beam(x, 9.5, z, x, 3, z, 0.9 * k, 0.85 * k, 0.72 * k, -3.2); beam(x, 5.5, z, x, 0.1, z, 0.8 * k, 0.76 * k, 0.64 * k, -4.8);
    if (Math.random() < dt * 26) { const a = rnd(TAU), r = rnd(0, 1.9); emit(x + Math.cos(a) * r, rnd(0.3, 7), z + Math.sin(a) * r, rndS(0.12), rnd(-0.25, 0.1), rndS(0.12), rnd(1.5, 3), 0.035, 0.02, [3, 2.8, 2.2, 0.9], [1.5, 1.3, 1, 0], 0, 0.2, SP.DOT, F.ADD); }
  }
  // the fries: down the beam, turning slowly, with a little sway, scattering gold
  const F3 = R.fries;
  if (t > T_FRIES && !R.burst) {
    const k = sat((t - T_FRIES) / (T_BURST - T_FRIES)), e = 1 - (1 - k) * (1 - k), y = HIGH - 1.5 - (HIGH - 2.9) * e;
    F3.visible = true; F3.position.set(x + Math.sin(t * 1.7) * 0.12 * (1 - k), y + Math.sin(t * 3.1) * 0.05, z + Math.cos(t * 1.3) * 0.12 * (1 - k)); F3.rotation.set(Math.sin(t * 2.2) * 0.07, t * 1.5, Math.sin(t * 1.9) * 0.07);
    if (Math.random() < dt * 34) { const a = rnd(TAU); emit(F3.position.x + Math.cos(a) * 0.5, y + rnd(0, 1.4), F3.position.z + Math.sin(a) * 0.5, Math.cos(a) * 0.5, rnd(-0.4, 0.8), Math.sin(a) * 0.5, rnd(0.6, 1.3), 0.07, 0.015, [9, 6, 1.6, 1], [4, 1.6, 0.1, 0], -1.2, 0.6, SP.DOT, F.ADD); }
    if (Math.random() < dt * 5) emit(F3.position.x + rndS(0.4), y + rnd(0.3, 1.2), F3.position.z + rndS(0.4), 0, 0, 0, 0.28, 0.5, 0.1, [7, 5, 1.6, 1], [3, 1.5, 0.2, 0], 0, 0, SP.FLARE, F.ADD, rnd(TAU));
    light(F3.position.x, y + 0.6, F3.position.z, col.setRGB(1, 0.72, 0.3), 34, 9, 0.12, 1);
    shade(F3.position.x, F3.position.z, 1.7 - 0.9 * e, 0.08 + 0.5 * e);                 // a soft shadow under it that gathers as it comes down
  }
  // they arrive
  if (t >= T_BURST && !R.burst) {
    R.burst = true; F3.visible = false;
    for (let i = 0; i < 70; i++) { const a = rnd(TAU), s = rnd(2, 11); emit(x, rnd(0.4, 1.8), z, Math.cos(a) * s, rnd(1, 9), Math.sin(a) * s, rnd(0.5, 1.3), rnd(0.07, 0.16), 0.02, [10, 6.5, 1.6, 1], [4, 1.4, 0.1, 0], -7, 1.6, chance9() ? SP.STREAK : SP.DOT, F.ADD | F.STRETCH); }
    for (let i = 0; i < 26; i++) { const a = rnd(TAU), r = rnd(0.2, 1.4); emit(x + Math.cos(a) * r, rnd(0.1, 0.6), z + Math.sin(a) * r, 0, rnd(3, 9), 0, rnd(0.6, 1.2), 0.1, 0.02, [9, 7, 2.5, 1], [3, 2, 0.4, 0], 0, 1, SP.DOT, F.ADD); }
    emit(x, 1.2, z, 0, 0, 0, 0.22, 2, 6.5, [3.2, 2.2, 0.8, 1], [1.2, 0.5, 0.08, 0], 0, 0, SP.SOFT, F.ADD);
    emit(x, 1.2, z, 0, 0, 0, 0.3, 1.5, 4.5, [6, 5, 3, 1], [3, 1.8, 0.5, 0], 0, 0, SP.FLARE, F.ADD, rnd(TAU));
    decal(x, z, 1, 14, 0, SP.RING, [6, 4, 1, 1], 0.6, 1, 0.6); decal(x, z, 1, 8, 0, SP.RING, [8, 6.5, 3, 1], 0.42, 1, 0.42);
    light(x, 2, z, col.setRGB(1, 0.78, 0.36), 360, 24, 0.9, 9, 1.5); shockwave(x, 1, z, 1.3, 1.5, 0.6); shake(0.45); post.uFlash.value = 0.14;
    damageArea(x, z, 8.5, 150, 36, 'blast', 0.3);
    for (const e of enemies) { if (e.dead || e.state === 'corpse') continue; const dx = e.x - x, dz = e.z - z, d = Math.hypot(dx, dz) || 1; if (d < 15) { e.vx += dx / d * 16 / Math.max(1, e.t.mass * 0.4); e.vz += dz / d * 16 / Math.max(1, e.t.mass * 0.4); } }
    sfx('nova', x, z, 1); sfx('level');
  }
  // he rises
  if (t >= T_BURST) pl.rise = sat((t - T_BURST) / (T_UP - T_BURST - 0.1));
  if (t >= T_UP) {
    R.on = false; F3.visible = false; const K = R.keep; f.angle = K.angle; f.penumbra = K.penumbra; f.decay = K.decay; f.distance = K.distance; f.color.copy(K.color);
    pl.dead = false; pl.rise = 0; pl.hp = pl.maxHp; pl.inv = 2.5; pl.ammo = pl.mag; pl.reloadT = 0; pl.vx = pl.vz = 0; pl.fireT = -9; pl.aimT = 0;
    R.done && R.done();
  }
}
const chance9 = () => Math.random() < 0.6;
