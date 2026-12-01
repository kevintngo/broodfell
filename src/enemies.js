// The swarm: creature types, instanced rendering with a walk cycle done in the vertex shader,
// steering, attacks, deaths, enemy shots, and the director that keeps packs coming.
import * as THREE from 'three';
import { G, TAU, rnd, rndS, chance, clamp, sat, lerp, damp, angDiff, pick } from './core.js';
import { buildCreature } from './creature.js';
import { dismember, blastParts, updateParts, registerParts, clearParts } from './parts.js';
import { biomeAt, collide, BIOMES, world, caveOpen, sight } from './world.js';
import { fxU, shake, light, shockwave, zoomPunch } from './gfx.js';
import { emit, decal, scar, gore, bloodHit, heavyHit, sparkHit, explosion, groundBreak, burrow, dust, beam, flameLick, scuff, shade, SP, F } from './fx.js';
import { gfx } from './gfx.js';
import { sfx } from './audio.js';
import { makeNav } from './nav.js';

// The walking distance to the marine from everywhere near him, refreshed a few times a second.
// A creature that cannot see him steps down it, so it comes round the rock instead of pressing into it.
const hunt = makeNav(), hv = [0, 0]; let huntT = 0;

// What each kind is made of inside. None of them bleeds red: ash things run sulphur yellow, the marsh green, the
// rift violet, the hive and its lord a cold teal, the ice blue.
const P = (blood, flesh, bone, glow) => ({ blood, flesh, bone, glow });
// size: body length in metres. yaw turns the generated model to face +Z. leg: [height share that counts as leg, stride, lift, side reach]
export const ET = {
  skitter: { model: 'ash_skitter', size: 2.1, yaw: 0.45, hp: 24, speed: 6.4, dmg: 6, r: 0.55, xp: 1, mass: 1, kind: 'swarm', em: [0.45, 0.9, 3.2], leg: [0.42, 0.1, 0.06, 9], pal: P([0.58, 0.44, 0.06], [0.15, 0.11, 0.07], [0.75, 0.7, 0.6], [3, 1.6, 0.2]), pitch: 1.2, cap: 150 },
  brute: { model: 'ash_brute', size: 3.5, yaw: 0, hp: 460, speed: 3.1, dmg: 21, r: 1.35, xp: 12, mass: 9, kind: 'brute', em: [0.45, 0.9, 3.4], leg: [0.5, 0.07, 0.04, 9], pal: P([0.6, 0.45, 0.05], [0.12, 0.1, 0.09], [0.3, 0.27, 0.25], [4, 2.0, 0.2]), pitch: 0.45, cap: 10 },
  tick: { model: 'fungal_tick', size: 1.9, yaw: 0, hp: 18, speed: 6.9, dmg: 5, r: 0.5, xp: 1, mass: 0.8, kind: 'swarm', em: [0.3, 0.8, 2.6], leg: [0.3, 0.08, 0.07, 0.2], pal: P([0.22, 0.5, 0.08], [0.1, 0.2, 0.08], [0.3, 0.75, 0.6], [0.4, 3, 2]), pitch: 1.5, cap: 150 },
  bloat: { model: 'fungal_bloat', size: 2.5, yaw: 0.5, hp: 95, speed: 2.3, dmg: 24, r: 1.0, xp: 5, mass: 4, kind: 'bloat', em: [0.3, 0.75, 2.6], leg: [0.3, 0.05, 0.03, 9], pal: P([0.4, 0.6, 0.05], [0.35, 0.33, 0.2], [0.6, 0.8, 0.1], [1.5, 3, 0.2]), pitch: 0.6, cap: 14 },
  shardback: { model: 'crystal_shardback', size: 2.0, yaw: 0, hp: 46, speed: 4.7, dmg: 8, r: 0.62, xp: 2, mass: 1.6, kind: 'swarm', em: [0.35, 0.85, 3.0], leg: [0.32, 0.08, 0.05, 9], pal: P([0.4, 0.05, 0.5], [0.12, 0.08, 0.2], [0.7, 0.3, 0.9], [2.5, 0.5, 3]), pitch: 0.9, cap: 120, armor: 0.3 },
  stalker: { model: 'crystal_stalker', size: 2.8, yaw: 0, hp: 75, speed: 4.3, dmg: 14, r: 0.7, xp: 5, mass: 2, kind: 'ranged', em: [0.35, 0.85, 3.4], leg: [0.6, 0.12, 0.07, 9], pal: P([0.5, 0.05, 0.4], [0.2, 0.08, 0.2], [0.9, 0.2, 0.7], [3, 0.4, 2]), pitch: 1.0, cap: 14 },
  ripper: { model: 'hive_ripper', size: 2.2, yaw: -0.6, hp: 28, speed: 7.7, dmg: 7, r: 0.55, xp: 1, mass: 1, kind: 'swarm', em: [1.5, 2, 0], leg: [0.45, 0.11, 0.07, 9], pal: P([0.05, 0.46, 0.42], [0.14, 0.2, 0.2], [0.8, 0.75, 0.62], null), pitch: 1.1, cap: 150 },
  matron: { model: 'hive_matron', size: 3.8, yaw: 0, hp: 560, speed: 2.3, dmg: 18, r: 1.5, xp: 14, mass: 10, kind: 'matron', em: [0.3, 0.75, 2.2], leg: [0.3, 0.06, 0.04, 0.3], pal: P([0.05, 0.46, 0.42], [0.3, 0.26, 0.14], [0.9, 0.7, 0.2], [3, 2, 0.3]), pitch: 0.4, cap: 8 },
  mite: { model: 'frost_mite', size: 1.6, yaw: 0, hp: 15, speed: 6.1, dmg: 5, r: 0.48, xp: 1, mass: 0.8, kind: 'swarm', em: [0.6, 1.0, 3.4], leg: [0.28, 0.07, 0.06, 0.25], pal: P([0.12, 0.3, 0.5], [0.5, 0.6, 0.7], [0.8, 0.9, 1], [0.5, 2, 3]), pitch: 1.6, cap: 150 },
  leaper: { model: 'frost_leaper', size: 2.6, yaw: -0.7, hp: 64, speed: 5.5, dmg: 13, r: 0.65, xp: 4, mass: 2, kind: 'leaper', em: [0.6, 1.0, 3.4], leg: [0.5, 0.12, 0.07, 9], pal: P([0.12, 0.3, 0.55], [0.45, 0.5, 0.6], [0.8, 0.9, 1], [0.5, 2, 3]), pitch: 0.8, cap: 16 },
  harbinger: { model: 'boss_harbinger', size: 7.6, yaw: 0, hp: 5200, speed: 3.3, dmg: 30, r: 2.5, xp: 80, mass: 60, kind: 'boss', em: [0.45, 0.9, 4], leg: [0.4, 0.05, 0.03, 9], pal: P([0.06, 0.42, 0.5], [0.08, 0.1, 0.11], [0.8, 0.75, 0.65], [0.5, 3.6, 4]), pitch: 0.3, cap: 2 },
};
export const ROSTER = [['skitter', 'brute'], ['tick', 'bloat'], ['shardback', 'stalker'], ['ripper', 'matron'], ['mite', 'leaper']];
const EXPL = ['fire', 'spore', 'crystal', 'egg', 'frost'];

export const enemies = []; export const shots = [];
export const swarm = { alive: 0, kills: 0, boss: null, onKill: null, onHurt: null, intensity: 0, phase: 'calm', awake: 0, tide: 0 };
const dummy = new THREE.Object3D(), tmpC = new THREE.Color();

// ---- models ----------------------------------------------------------------------------------------------
export async function initEnemies(onStep) {
  const keys = Object.keys(ET); let done = 0;
  const T0 = performance.now();
  await Promise.all(keys.map(async k => { const t = ET[k]; t.key = k; const a = performance.now(); await buildCreature(t, G.scene); t.loadMs = Math.round(performance.now() - a); done++; if (onStep) onStep(done / keys.length); }));
  G.dbg.enemyMs = Math.round(performance.now() - T0);
  registerParts(keys.map(k => ET[k]));
}
// which clip an enemy shows. Walk cycles advance with distance covered, so feet stay planted.
function play(e, name, dur) {
  if (e.clipN === name) return; const c = e.t.clips[name] || e.t.clips.move; e.clipN = name; e.clip = c; e.ct = 0; e.cdur = dur || c.dur;
}

// ---- spatial grid ----------------------------------------------------------------------------------------------
// (heads starts at -1, 'empty': left at zero, a round fired on the very first frame, before the grid was first built,
// walked a list that never ended and froze the page)
const GS = 2.6, GB = 64, heads = new Int16Array(GB * GB).fill(-1), nexts = new Int16Array(512);
const gi = (x, z) => ((Math.floor(x / GS) & 63) << 6) | (Math.floor(z / GS) & 63);
function rebuildGrid() { heads.fill(-1); for (let i = 0; i < enemies.length && i < 512; i++) { const e = enemies[i]; if (e.dead || e.state === 'corpse' || e.state === 'dying') continue; const k = gi(e.x, e.z); nexts[i] = heads[k]; heads[k] = i; } }
// calls fn(enemy) for every living enemy whose circle touches the given circle
export function forNear(x, z, r, fn) {
  const c = Math.ceil((r + 2.6) / GS), gx = Math.floor(x / GS), gz = Math.floor(z / GS);
  for (let j = -c; j <= c; j++) for (let i = -c; i <= c; i++) {
    let n = heads[(((gx + i) & 63) << 6) | ((gz + j) & 63)];
    while (n >= 0) { const e = enemies[n]; n = nexts[n]; if (!e || e.dead) continue; const dx = e.x - x, dz = e.z - z, rr = r + e.r; if (dx * dx + dz * dz < rr * rr) fn(e); }
  }
}

// ---- spawning ---------------------------------------------------------------------------------------------------
export function spawn(key, x, z, opt = {}) {
  const t = ET[key]; if (!t || !t.im || !t.clips || enemies.length >= 420) return null;
  const k = opt.scale || rnd(0.9, 1.12), el = opt.elite ? 1.35 : 1;
  const e = { t, x, z, y: 0, vx: 0, vz: 0, rot: rnd(TAU), hp: t.hp * (opt.hpMul || 1) * (opt.elite ? 3 : 1), maxHp: 0, r: t.r * k * el, sc: t.size * k * el, state: opt.burrow === false ? 'chase' : 'spawn', st: 0, ph: rnd(TAU), flash: 0, lunge: 0, atk: rnd(0.3), cd: rnd(1, 3), dead: false, die: 0, burn: 0, burnT: 0, side: chance(0.5) ? 1 : -1, wob: rnd(TAU), ax: 0, az: 0, elite: !!opt.elite, sink: 0, dmgMul: opt.dmgMul || 1, hitT: 0, clipN: '', clip: null, ct: Math.random(), cdur: 1, dustD: Math.random(), fh: 0, slideT: 0, slideS: 1, stuck: 0 };
  play(e, 'move'); e.ct = Math.random();
  e.maxHp = e.hp; enemies.push(e);
  if (e.state === 'spawn') { burrow(x, z, undefined, t.r); sfx('burrow', x, z, 0.7); if (chance(0.15)) sfx('screech', x, z, 0.5, 0.8 + t.pitch * 0.2); }
  return e;
}
const tb = { id: 0, id2: 0, w: 1 };
const dir = { t: 0, uneasy: 8, pack: 40 };
export function resetSwarm() { clearParts(); enemies.length = 0; shots.length = 0; swarm.alive = 0; swarm.kills = 0; swarm.boss = null; swarm.phase = 'calm'; swarm.awake = 0; dir.t = 0; dir.uneasy = 8; dir.pack = rnd(28, 40); huntT = 0; for (const k in ET) if (ET[k].im) ET[k].im.count = 0; }
function wake(e, loud) {
  if (e.state !== 'dormant') return; e.state = 'chase'; e.st = 0; e.atk = rnd(0.2, 0.6);
  if (loud) sfx('screech', e.x, e.z, 0.9, 0.8 + e.t.pitch * 0.2);
  if (e.t.kind === 'boss') { swarm.boss = e; swarm.onEvent && swarm.onEvent('boss'); sfx('roar', e.x, e.z, 1.3); }
  // it calls the others lying near it
  for (const o of enemies) if (o.state === 'dormant' && Math.hypot(o.x - e.x, o.z - e.z) < 9) { o.state = 'chase'; o.st = 0; o.atk = rnd(0.3, 0.9); }
}
// The caves are mostly empty. Each stretch may hold a few things lying still in the dark, or waiting
// under the floor; they are placed once, when the marine first comes near, and never come back.
function populate(dt, pl) {
  dir.t += dt; let awake = 0;
  // (G.staged: a recording places every creature itself, so nothing is put down here)
  if (!G.staged) for (const ch of world.active) {
    if (Math.abs((ch.cx + 0.5) * 26 - pl.x) > 46 || Math.abs((ch.cz + 0.5) * 26 - pl.z) > 46) continue;
    for (const L of ch.lairs) {
      if (L.done) continue; const depth = 1 + Math.hypot(L.x, L.z) / 500;
      const b = biomeAt(L.x, L.z, tb).id, ros = ROSTER[b], opt = { burrow: false, hpMul: 1.5 * depth, dmgMul: 1.4 * depth };
      if (L.boss) { L.done = true; const e = spawn('harbinger', L.x, L.z, { burrow: false, hpMul: 0.7 * depth, dmgMul: depth, scale: 1 }); if (e) e.state = 'dormant'; continue; }
      if (L.ambush) {
        if (Math.hypot(pl.x - L.x, pl.z - L.z) > 6.5) continue; L.done = true; sfx('screech', pl.x, pl.z, 1.1, 0.9);
        for (let i = 0; i < L.n; i++) { const a = rnd(TAU), o = collide(pl.x + Math.cos(a) * rnd(4, 6.5), pl.z + Math.sin(a) * rnd(4, 6.5), 0.6); spawn(ros[0], o.x, o.z, { hpMul: 1.6 * depth, dmgMul: 1.4 * depth }); }
        continue;
      }
      L.done = true;
      for (let i = 0; i < L.n; i++) { const o = collide(L.x + rndS(1.6), L.z + rndS(1.6), 0.6), e = spawn(ros[0], o.x, o.z, opt); if (e) e.state = 'dormant'; }
      if (L.special) { const o = collide(L.x + rndS(2), L.z + rndS(2), 1.4), e = spawn(ros[1], o.x, o.z, { burrow: false, hpMul: 1.3 * depth, dmgMul: 1.3 * depth }); if (e) e.state = 'dormant'; }
    }
  }
  for (const e of enemies) {
    if (e.dead) continue;
    if (e.state === 'dormant') {
      const d = Math.hypot(e.x - pl.x, e.z - pl.z);
      if (d < 3.5 || (d < 9.5 && sight(e.x, e.z, pl.x, pl.z)) || (pl.noise > 0 && d < 17 && sight(e.x, e.z, pl.x, pl.z))) wake(e, true);
    } else if (e.state !== 'corpse' && e.state !== 'dying') { if (Math.hypot(e.x - pl.x, e.z - pl.z) < 38) awake++; else if ((e.farT = (e.farT || 0) + dt) > 25 && e.t.mass < 20) e.dead = true; }
  }
  // Now and then a pack comes hunting out of the dark: it gathers somewhere he cannot see and runs him down.
  dir.pack -= dt * (awake > 5 ? 0 : 1);
  if (dir.pack <= 0 && !pl.dead && !G.staged && Math.hypot(pl.x, pl.z) > 30) {
    dir.pack = 4;
    for (let t = 0; t < 10; t++) {
      const a = rnd(TAU), r = rnd(17, 27), x = pl.x + Math.cos(a) * r, z = pl.z + Math.sin(a) * r; if (caveOpen(x, z) < 0.03 || sight(pl.x, pl.z, x, z)) continue;
      const c = hunt.near(x, z, 0); if (c < 0 || hunt.dist[c] > 46) continue;      // it has to be able to walk to him
      const depth = 1 + Math.hypot(x, z) / 500, ros = ROSTER[biomeAt(x, z, tb).id], n = 5 + ((Math.random() * 5) | 0);
      for (let i = 0; i < n; i++) { const o = collide(x + rndS(2.4), z + rndS(2.4), 0.6); spawn(ros[0], o.x, o.z, { hpMul: 0.9 * depth, dmgMul: 1.1 * depth }); }
      sfx('burrow', x, z, 2.4, 0.7); dir.pack = rnd(24, 40); break;
    }
  }
  swarm.awake = awake; swarm.intensity = sat(awake / 6); swarm.phase = awake ? 'build' : 'calm';
  // something moves, far off, when it has been quiet for a while
  dir.uneasy -= dt * (awake ? 0 : 1);
  if (dir.uneasy <= 0 && !G.staged) { dir.uneasy = rnd(11, 26); const a = rnd(TAU), r = rnd(22, 34); sfx(chance(0.5) ? 'burrow' : 'thud', pl.x + Math.cos(a) * r, pl.z + Math.sin(a) * r, 2.0, rnd(0.6, 0.9)); }
}

// ---- damage and death -----------------------------------------------------------------------------------------------
export function damage(e, dmg, dx = 0, dz = 0, knock = 0, src = 'bullet') {
  if (e.dead || e.state === 'dying' || e.state === 'corpse') return false;
  if (e.state === 'dormant') wake(e, true);
  if (e.t.armor && src === 'bullet') dmg *= 1 - e.t.armor;
  e.hp -= dmg; if (e.flash < 0.25) e.flash = e.t.mass > 20 ? 0.4 : e.t.mass > 3 ? 0.46 : 1;      // the bigger it is, the less a round lights it up: the lord under fire glows, it does not strobe white
  const kb = knock / e.t.mass; e.vx += dx * kb; e.vz += dz * kb;
  if (src === 'bullet') {
    if (G.time - e.hitT > 0.06) {
      e.hitT = G.time; const big = e.t.mass > 3, hx = e.x - dx * e.r * 0.55, hy = e.sc * e.t.ext.hy * (big ? rnd(0.4, 0.75) : 0.6), hz = e.z - dz * e.r * 0.55;
      if (big) {
        // something that size should visibly take the round: a wet burst through it, bits thrown off, and it rocks back
        const crit = dmg > 24; heavyHit(hx, hy, hz, dx, dz, e.t.pal.blood, e.t.pal.flesh || e.t.pal.bone || [0.2, 0.2, 0.2], e.r, crit);
        // (the shove goes by weight: sustained fire slows a brute, it does not hold it off, and the lord barely feels it)
        const sh = Math.min(0.45, 1.6 / e.t.mass); if (e.state !== 'claw' && e.state !== 'sweep') e.lunge = Math.min(e.lunge, e.t.mass > 20 ? -0.12 : -0.3); e.vx += dx * sh; e.vz += dz * sh;
        const Z = BIOMES[G.zone || 0]; scuff(e.x + rndS(e.r), e.z + rndS(e.r), -dx, -dz, 1.3 + e.sc * 0.25, Z.dust, 0.3);
        shake(crit ? 0.07 : 0.03, e.x, e.z); if (crit) G.hitStop = Math.max(G.hitStop, 0.018);
      } else bloodHit(hx, hy, hz, dx, dz, e.t.pal.blood, 0.8);
      if (e.t.armor && chance(0.5)) sparkHit(e.x, e.sc * 0.4, e.z, dx, dz, [6, 2, 9], 4);
    }
    sfx(e.t.armor ? 'clang' : 'hit', e.x, e.z, 0.8);
    // However many rounds a second go into it, gunfire only pushes a heavy thing back so fast: less than it walks.
    // Fire slows a brute, a matron or the lord; it does not hold them off for good. (Blasts still throw them.)
    if (e.t.mass > 3) { const vmax = 11 / e.t.mass, v = Math.hypot(e.vx, e.vz); if (v > vmax) { e.vx *= vmax / v; e.vz *= vmax / v; } }
  }
  if (e.hp <= 0) { kill(e, dx, dz, src === 'bullet' ? (dmg > e.maxHp * 0.9 ? 'gib' : 'auto') : 'gib', knock); return true; }
  return false;
}
export function damageArea(x, z, radius, dmg, knock = 6, src = 'blast', falloff = 0.6) {
  let n = 0;
  forNear(x, z, radius, e => { const dx = e.x - x, dz = e.z - z, d = Math.hypot(dx, dz) || 0.01; const k = 1 - falloff * sat(d / radius); if (damage(e, dmg * k, dx / d, dz / d, knock * k * 2, src)) n++; });
  blastParts(x, z, radius * 1.15, knock * 1.1);
  for (const e of enemies) if (e.state === 'corpse' && !e.dead) { const dx = e.x - x, dz = e.z - z, d = Math.hypot(dx, dz); if (d < radius) { e.dead = true; dismember(e, dx / (d + 0.1), dz / (d + 0.1), knock * (1 - d / radius) + 3); } }
  return n;
}
function kill(e, dx, dz, mode, knock) {
  if (e.dead || e.state === 'dying') return;
  const t = e.t, big = t.mass > 3;
  swarm.kills++; swarm.onKill && swarm.onKill(e);
  sfx(big ? 'dieBig' : 'die', e.x, e.z, 1, 0.8 + t.pitch * 0.2); sfx('gore', e.x, e.z, big ? 1.2 : 0.6);
  const sca = e.sc * 0.55;
  if (t.kind === 'bloat') { e.dead = true; dismember(e, 0, 0, 9); bloatBurst(e); return; }
  if (t.kind === 'boss') { e.state = 'dying'; e.st = 0; e.bossDeath = true; play(e, 'roar', 1.5); swarm.onEvent && swarm.onEvent('bossdown'); return; }
  if (t.kind === 'matron') { for (let i = 0; i < 6; i++) { const a = rnd(TAU); const s = spawn('ripper', e.x + Math.cos(a) * 1.2, e.z + Math.sin(a) * 1.2, { burrow: false }); if (s) { s.vx = Math.cos(a) * 9; s.vz = Math.sin(a) * 9; } } mode = 'gib'; }
  if (mode === 'gib' || big || (mode === 'auto' && chance(0.45))) {
    // comes apart: every limb, the head and the torso fly as their own bodies
    e.dead = true; dismember(e, dx, dz, 3.5 + knock * 0.45); gore(e.x, e.z, sca, t.pal, dx, dz, 3 + knock * 0.25, big, true);
    if (big) { shake(0.35, e.x, e.z); shockwave(e.x, 0.6, e.z, 0.5, 0.6, 0.4); light(e.x, 1.2, e.z, tmpC.setRGB(0.35 + t.pal.blood[0], 0.35 + t.pal.blood[1], 0.35 + t.pal.blood[2]), 60, 9, 0.25, 1); G.hitStop = Math.max(G.hitStop, 0.05); }
  } else {
    // falls: the death clip plays while the body is carried by the hit, then it lies there
    e.state = 'dying'; e.st = 0; e.vx += dx * (7 + knock * 0.6) / t.mass; e.vz += dz * (7 + knock * 0.6) / t.mass; play(e, 'death', Math.min(0.85, t.clips.death ? t.clips.death.dur : 0.6));
    bloodHit(e.x, sca, e.z, dx, dz, t.pal.blood, 2.2);
    decal(e.x + dx * 0.6, e.z + dz * 0.6, 0.3, rnd(1.0, 1.6) * sca, rnd(TAU), SP.SPLAT + ((Math.random() * 3) | 0), [t.pal.blood[0] * 0.3, t.pal.blood[1] * 0.3, t.pal.blood[2] * 0.3, 0.85], rnd(12, 20), 2);
  }
}
function bloatBurst(e) {
  const b = biomeAt(e.x, e.z, tb).id; const kind = b === 1 ? 'spore' : 'acid';
  explosion(e.x, e.z, 1.25, kind, 0.8); sfx('burst', e.x, e.z, 1); gore(e.x, e.z, e.sc * 0.6, e.t.pal, 0, 0, 3, true);
  decal(e.x, e.z, 1.5, 4.6, rnd(TAU), SP.SPLAT, [0.1, 0.45, 0.06, 0.6], 5, 1, 0.3); decal(e.x, e.z, 1.5, 4.4, rnd(TAU), SP.SPLAT2, [0.05, 0.12, 0.02, 0.8], 16, 2, 0.3);
  damageArea(e.x, e.z, 4.6, 70, 9, 'blast');
  const pl = G.player; if (pl && !pl.dead) { const d = Math.hypot(pl.x - e.x, pl.z - e.z); if (d < 4.2) pl.hurt(e.t.dmg * e.dmgMul * (1 - d / 6), e.x, e.z); }
}

// ---- per-frame --------------------------------------------------------------------------------------------------------
const counts = {};
// ?parade=<clip> : one of every creature standing in rows, playing that clip (for checking the rigs)
function parade(dt) {
  if (!enemies.length) { let i = 0; for (const k in ET) { if (!ET[k].im) continue; const e = spawn(k, (i % 6 - 2.5) * 4.2, -3 - ((i / 6) | 0) * 5.5, { burrow: false, scale: 1 }); if (e) { e.rot = +(G.paradeRot || 0.5); e.state = 'chase'; } i++; } }
  for (const e of enemies) { play(e, G.parade); if (G.paradeT !== undefined) e.ct = Math.min(0.999, G.paradeT); else e.ct = (e.ct + dt / Math.max(0.5, e.clip.dur)) % 1; e.flash = 0; }
}
export function updateEnemies(dt, pl) {
  if (G.parade) { parade(dt); updateParts(dt, pl); writeInstances(); return; }
  populate(dt, pl); rebuildGrid();
  huntT -= dt; if (huntT <= 0 && !pl.dead) { huntT = 0.4; hunt.flood(pl.x, pl.z, 0.4); }
  let alive = 0; const px = pl.x, pz = pl.z, pdead = pl.dead;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i]; if (e.dead) continue; const t = e.t;
    e.flash = Math.max(0, e.flash - dt * 15); e.st += dt; e.atk -= dt; e.cd -= dt;
    let dx = px - e.x, dz = pz - e.z; const d = Math.hypot(dx, dz) || 0.001; dx /= d; dz /= d;
    if (d > 3.5 && hunt.ready && e.state !== 'dormant' && e.state !== 'spawn') {
      e.navT = (e.navT || 0) - dt;
      if (e.navT <= 0) { e.navT = 0.22 + Math.random() * 0.2; if (!sight(e.x, e.z, px, pz) && hunt.toward(e.x, e.z, hv)) { e.nx = hv[0]; e.nz = hv[1]; e.onNav = true; } else e.onNav = false; }
      if (e.onNav) { e.sx = damp(e.sx === undefined ? e.nx : e.sx, e.nx, 7, dt); e.sz = damp(e.sz === undefined ? e.nz : e.sz, e.nz, 7, dt); const sl = Math.hypot(e.sx, e.sz) || 1; dx = e.sx / sl; dz = e.sz / sl; } else { e.sx = dx; e.sz = dz; }
    } else { e.onNav = false; e.sx = dx; e.sz = dz; }
    if (e.state === 'dying') { updateDying(e, dt); continue; }
    if (e.state === 'corpse') { if (e.st > 7) { e.sink += dt * 0.5; if (e.sink > 1) e.dead = true; } continue; }
    if (e.state === 'dormant') { alive++; e.ct = (e.ct + dt * 0.02) % 1; if (d > 95) e.dead = true; continue; }
    alive++;
    if (d > 62 && t.kind !== 'boss') { e.dead = true; alive--; continue; }
    // fire damage over time
    if (e.burn > 0) { e.burn -= dt; e.burnT -= dt; if (e.burnT <= 0) { e.burnT = 0.25; flameLick(e.x + rndS(e.r * 0.5), e.sc * t.ext.hy * 0.7, e.z + rndS(e.r * 0.5), 0.8 + e.r * 0.5); if (damage(e, e.burnDps * 0.25, 0, 0, 0, 'burn')) continue; if (chance(0.15)) sfx('burn', e.x, e.z, 0.5); } }
    // Each kind moves at close to the pace its own walk cycle was made for: a run played slow reads as gliding.
    if (!t.pace) { const c = t.clips && t.clips.move, nat = c ? c.D * t.size / c.dur : t.speed; t.pace = clamp(t.speed * 0.85, nat * 0.9, nat * 1.22); }
    let mvx = 0, mvz = 0, sp = t.pace * (e.elite ? 1.1 : 1), want = Math.atan2(dx, dz), busy = false;
    if (e.state === 'spawn') { e.y = -e.sc * t.ext.hy * (1 - sat(e.st / 0.5)); if (e.st >= 0.5) { e.state = 'chase'; e.y = 0; } busy = true; }
    else if (pdead) { mvx = Math.cos(e.wob + G.time * 0.3) * sp * 0.3; mvz = Math.sin(e.wob + G.time * 0.3) * sp * 0.3; want = Math.atan2(mvx, mvz); }
    else switch (t.kind) {
      case 'swarm': {
        const fl = d > 3.5 && d < 15 ? 0.42 * e.side : 0;
        mvx = (dx - dz * fl) * sp; mvz = (dz + dx * fl) * sp;
        if (e.state === 'windup') { busy = true; e.lunge = sat(e.st / 0.2); if (e.st > 0.2) { e.state = 'bite'; e.st = 0; if (d < e.r + 1.35) pl.hurt(t.dmg * e.dmgMul, e.x, e.z); } }
        else if (e.state === 'bite') { busy = true; e.lunge = 1 - sat(e.st / 0.18); if (e.st > 0.18) { e.state = 'chase'; e.atk = rnd(0.55, 0.9); e.lunge = 0; play(e, 'move'); } }
        else if (d < e.r + 1.05 && e.atk <= 0) { e.state = 'windup'; e.st = 0; play(e, 'attack', 0.42); }
        break;
      }
      case 'brute': case 'boss': {
        const boss = t.kind === 'boss';
        if (e.state === 'windup') {
          busy = true; e.lunge = -0.6 * sat(e.st / 0.6); want = Math.atan2(e.ax, e.az);
          if (((e.st * 20) | 0) % 2 === 0) beam(e.x, 0.2, e.z, e.x + e.ax * 12, 0.2, e.z + e.az * 12, 2.2, 0.3, 0.1, 0.5 + e.r * 0.5, 0.35);
          if (e.st > (boss ? 0.8 : 0.7)) { e.state = 'charge'; e.st = 0; sfx('thud', e.x, e.z, 1); play(e, 'charge'); }
        } else if (e.state === 'charge') {
          busy = true; e.lunge = 0; const cs = boss ? 15 : 13; e.x += e.ax * cs * dt; e.z += e.az * cs * dt; want = Math.atan2(e.ax, e.az); e.ct = (e.ct + cs * dt / (e.clip.D * e.sc)) % 1;
          if (chance(0.5)) dust(e.x + rndS(0.5), e.z + rndS(0.5), 1, 1.4);
          if (d < e.r + 1.0) { pl.hurt(t.dmg * e.dmgMul, e.x, e.z, 14); e.st = 9; }
          forNear(e.x, e.z, e.r * 0.8, o => { if (o !== e && o.t.mass < 3) { o.vx += e.ax * 10 + rndS(6); o.vz += e.az * 10 + rndS(6); } });
          const hit = collide(e.x, e.z, e.r * 0.8).hit;
          if (e.st > (boss ? 1.1 : 0.85) || hit) { e.state = 'chase'; e.cd = boss ? rnd(4, 6) : rnd(3.5, 6); e.lunge = 0; slam(e, boss ? 1.6 : 1.0, pl); play(e, 'move'); }
        } else if (e.state === 'claw') {
          // The lord's quick strike: it rears, then throws itself the last stride on to him and brings a claw down.
          busy = true;
          if (e.st < 0.28) { e.lunge = -0.6 * sat(e.st / 0.28); e.ax = dx; e.az = dz; want = Math.atan2(dx, dz); }
          else {
            e.lunge = 1 - sat((e.st - 0.4) / 0.24); want = Math.atan2(e.ax, e.az);
            if (e.st < 0.4 && d > e.r + 0.5) { e.x += e.ax * 13 * dt; e.z += e.az * 13 * dt; }
            if (e.st >= 0.4 && !e.swung) { e.swung = true; slam(e, 0.9, pl, e.r + 0.9, 0.7); }
          }
          if (e.st > 0.66) { e.state = 'chase'; e.atk = rnd(0.22, 0.4); e.lunge = 0; e.swung = false; e.combo = (e.combo || 0) + 1; play(e, 'move'); }
        } else if (e.state === 'sweep') {
          busy = true; e.lunge = e.st < 0.55 ? -0.5 * sat(e.st / 0.55) : 1; want = e.rot;
          if (e.st < 0.55 && ((e.st * 16) | 0) % 2 === 0) decal(e.x + Math.sin(e.rot) * 3.5, e.z + Math.cos(e.rot) * 3.5, 9, 9, 0, SP.RING, [2.5, 0.2, 0.1, 0.5], 0.09, 1, 0.01);
          if (e.st >= 0.55 && !e.swung) { e.swung = true; slam(e, 1.8, pl, 3.5); }
          if (e.st > 1.0) { e.state = 'chase'; e.atk = rnd(0.4, 0.6); e.lunge = 0; e.swung = false; e.combo = (e.combo || 0) + 1; play(e, 'move'); }
        } else if (e.state === 'summon') {
          busy = true; e.lunge = -0.3; if (e.st > 1.0) { e.state = 'chase'; const b = biomeAt(e.x, e.z, tb).id; for (let k = 0; k < 12; k++) { const a = rnd(TAU), o = collide(e.x + Math.cos(a) * rnd(4, 8), e.z + Math.sin(a) * rnd(4, 8), 0.6); spawn(ROSTER[b][0], o.x, o.z, {}); } e.lunge = 0; play(e, 'move'); }
        } else {
          mvx = dx * sp; mvz = dz * sp;
          // The lord does not stand over him waiting. In reach it strikes, and strikes again: two claws and then the
          // great slam, with barely a breath between. From a little further off it opens with the slam.
          if (boss && d < e.r + 0.9) mvx = mvz = 0;          // it is on him: no more walking, only hitting
          if (boss && e.atk <= 0 && d < e.r + 2.7 && (e.combo || 0) % 3 !== 2) { e.state = 'claw'; e.st = 0; e.swung = false; e.ax = dx; e.az = dz; sfx('screech', e.x, e.z, 0.7, 0.45); play(e, 'attack', 0.66); }
          else if (boss && d < e.r + 3.4 && e.atk <= 0) { e.state = 'sweep'; e.st = 0; e.swung = false; sfx('roar', e.x, e.z, 0.7, 1.3); play(e, 'attack', 1.0); }
          else if (boss && e.cd <= 0 && chance(0.35)) { e.state = 'summon'; e.st = 0; e.cd = rnd(7, 10); play(e, 'roar', 1.0); sfx('roar', e.x, e.z, 1.2); shake(0.4, e.x, e.z); shockwave(e.x, 2, e.z, 0.8, 1.2, 0.8); }
          else if (e.cd <= 0 && d > 5 && d < 15) { e.state = 'windup'; e.st = 0; e.ax = dx; e.az = dz; play(e, 'attack', 1.5); sfx(boss ? 'roar' : 'screech', e.x, e.z, 1, boss ? 1 : 0.4); }
          else if (!boss && d < e.r + 1.2 && e.atk <= 0) { e.atk = 1.3; pl.hurt(t.dmg * e.dmgMul, e.x, e.z, 8); slam(e, 0.6, pl, 0); play(e, 'attack', 0.7); e.swingT = 0.7; }
          if (e.swingT > 0) { e.swingT -= dt; if (e.swingT <= 0 && e.state === 'chase') play(e, 'move'); }
        }
        if (!busy) e.lunge = damp(e.lunge, 0, 6, dt);
        break;
      }
      case 'bloat': {
        mvx = dx * sp; mvz = dz * sp;
        if (e.state === 'swell') { busy = true; e.lunge = Math.sin(e.st * 30) * 0.3; e.flash = 0.3 + 0.3 * Math.sin(e.st * 40); if (e.st > 0.55) { e.dead = true; swarm.kills++; bloatBurst(e); alive--; continue; } }
        else if (d < e.r + 1.7) { e.state = 'swell'; e.st = 0; play(e, 'attack', 0.6); sfx('spit', e.x, e.z, 1, 0.6); }
        break;
      }
      case 'ranged': {
        const tgt = 11.5, k = clamp((d - tgt) / 3, -1, 1);
        mvx = (dx * k - dz * 0.55 * e.side) * sp; mvz = (dz * k + dx * 0.55 * e.side) * sp;
        if (e.state === 'aim') {
          busy = true; mvx = mvz = 0; e.lunge = -0.4 * sat(e.st / 0.6);
          beam(e.x + dx * 0.8, e.sc * 0.62, e.z + dz * 0.8, e.x + dx * Math.min(d, 16), 0.9, e.z + dz * Math.min(d, 16), 2.4, 0.3, 1.6, 0.07 + e.st * 0.1, 0.35 + e.st * 0.5);
          if (e.st > 0.65) { e.state = 'chase'; e.cd = rnd(2.2, 3.4); e.lunge = 0; play(e, 'move'); shots.push({ x: e.x + dx * 0.9, y: e.sc * 0.62, z: e.z + dz * 0.9, vx: dx * 17, vz: dz * 17, life: 1.6, dmg: t.dmg * e.dmgMul, col: [5, 0.8, 4] }); sfx('spit', e.x, e.z, 1, 1.5); light(e.x + dx, 1.4, e.z + dz, 0xff40d0, 40, 8, 0.15, 1); }
        } else { e.lunge = damp(e.lunge, 0, 5, dt); if (e.cd <= 0 && d < 16) { e.state = 'aim'; e.st = 0; play(e, 'attack', 0.9); } }
        break;
      }
      case 'matron': {
        mvx = dx * sp; mvz = dz * sp;
        if (e.state === 'birth') { busy = true; e.lunge = Math.sin(e.st * 22) * 0.2; if (e.st > 0.7) { e.state = 'chase'; e.cd = rnd(4.5, 6.5); play(e, 'move'); for (let k = 0; k < 3; k++) { const a = e.rot + Math.PI + rndS(1); const s = spawn('ripper', e.x + Math.sin(a) * e.r, e.z + Math.cos(a) * e.r, { burrow: false }); if (s) { s.vx = Math.sin(a) * 7; s.vz = Math.cos(a) * 7; } } bloodHit(e.x, 0.8, e.z, -dx, -dz, [0.8, 0.6, 0.1], 2.5); sfx('gore', e.x, e.z, 0.9); } }
        else if (e.cd <= 0 && d < 22) { e.state = 'birth'; e.st = 0; play(e, 'attack', 0.8); }
        else if (d < e.r + 1.2 && e.atk <= 0) { e.atk = 1.4; pl.hurt(t.dmg * e.dmgMul, e.x, e.z, 6); e.lunge = 1; }
        if (!busy) e.lunge = damp(e.lunge, 0, 5, dt);
        break;
      }
      case 'leaper': {
        mvx = (dx - dz * 0.3 * e.side) * sp; mvz = (dz + dx * 0.3 * e.side) * sp;
        if (e.state === 'crouch') { busy = true; mvx = mvz = 0; e.lunge = -0.7 * sat(e.st / 0.35); if (e.st > 0.38) { e.state = 'leap'; e.st = 0; play(e, 'leap', 0.6); const lead = 0.45; e.ax = e.x; e.az = e.z; e.tx = px + pl.vx * lead - dx * 0.4; e.tz = pz + pl.vz * lead - dz * 0.4; sfx('screech', e.x, e.z, 0.7, 1.3); } }
        else if (e.state === 'leap') {
          busy = true; const k = sat(e.st / 0.55); e.x = lerp(e.ax, e.tx, k); e.z = lerp(e.az, e.tz, k); e.y = Math.sin(k * Math.PI) * 3.2; e.lunge = 0.8; want = Math.atan2(e.tx - e.ax, e.tz - e.az);
          if (k >= 1) { e.state = 'chase'; e.y = 0; e.cd = rnd(2.5, 4.5); e.lunge = 0; play(e, 'move'); groundBreak(e.x, e.z, 0.5, { plates: false }); decal(e.x, e.z, 0.5, 3.6, 0, SP.RING, [0.6, 1.6, 2.4, 0.5], 0.3, 1, 0.3); sfx('thud', e.x, e.z, 0.6, 1.4); if (Math.hypot(px - e.x, pz - e.z) < 1.7) pl.hurt(t.dmg * e.dmgMul, e.x, e.z, 6); }
        }
        else if (e.cd <= 0 && d > 4.5 && d < 11) { e.state = 'crouch'; e.st = 0; play(e, 'attack', 0.9); }
        else if (d < e.r + 1.1 && e.atk <= 0) { e.atk = 1.0; pl.hurt(t.dmg * 0.6 * e.dmgMul, e.x, e.z); e.lunge = 1; }
        if (!busy) e.lunge = damp(e.lunge, 0, 6, dt);
        break;
      }
    }
    // pressed against a wall: slide along it for a moment to find the way round
    if (e.slideT > 0 && !busy) { e.slideT -= dt; const s0 = Math.hypot(mvx, mvz); mvx = (-dz * e.slideS * 0.92 + dx * 0.3) * s0; mvz = (dx * e.slideS * 0.92 + dz * 0.3) * s0; want = Math.atan2(mvx, mvz); }
    const bx0 = e.x, bz0 = e.z;
    // knockback, movement, separation
    const kd = Math.exp(-dt * 7); e.vx *= kd; e.vz *= kd;
    if (busy && e.state !== 'charge') { mvx *= 0.0; mvz *= 0.0; }
    const stag = e.flash > 0.5 && t.mass < 3 ? 0.55 : 1;
    const stepx = (mvx * stag + e.vx) * dt, stepz = (mvz * stag + e.vz) * dt;
    if (e.state !== 'leap') { e.x += stepx; e.z += stepz; }
    const mvd = Math.hypot(mvx, mvz) * stag * dt;
    if (!e.clip.loop) e.ct = Math.min(0.999, e.ct + dt / e.cdur);
    // dust off the feet and claw prints, only where the camera can see them
    if ((mvd > 0 || e.state === 'charge') && e.y < 0.1 && Math.abs(e.x - gfx.cam.tx) < 25 && Math.abs(e.z - gfx.cam.tz) < 19) {
      const Z = BIOMES[G.zone || 0], fx = Math.sin(e.rot), fz = Math.cos(e.rot);
      e.dustD -= mvd + (e.state === 'charge' ? 13 * dt : 0);
      if (e.dustD <= 0) { e.dustD = rnd(0.3, 0.55) * (0.5 + e.sc * 0.22) / Z.dustK; scuff(e.x - fx * e.r * 0.5 + rndS(e.r * 0.4), e.z - fz * e.r * 0.5 + rndS(e.r * 0.4), fx, fz, 0.75 + e.sc * 0.36, Z.dust, 0.3 + Math.min(0.1, t.mass * 0.01)); if (t.mass > 3) scuff(e.x + rndS(e.r), e.z + rndS(e.r), fx, fz, 1.2 + e.sc * 0.3, Z.dust, 0.26); if (t.mass > 20) { scar(e.x + rndS(e.r * 0.6), e.z + rndS(e.r * 0.6), 0.8, rnd(1.6, 2.6), rnd(TAU), SP.CRACK, [0.008, 0.007, 0.007, 0.8], rnd(22, 32)); shake(0.045, e.x, e.z); } }
    }
    if (e.state !== 'leap' && e.state !== 'spawn') {
      forNear(e.x, e.z, e.r, o => { if (o === e || o.state === 'leap') return; const ox = e.x - o.x, oz = e.z - o.z, od = Math.hypot(ox, oz) || 0.01, ov = e.r + o.r - od; if (ov > 0) { const k = ov / od * (o.t.mass / (o.t.mass + t.mass)) * 0.5; e.x += ox * k; e.z += oz * k; } });
      if (!pdead) { const ox = e.x - px, oz = e.z - pz, od = Math.hypot(ox, oz) || 0.01, ov = e.r + 0.45 - od; if (ov > 0 && t.mass < 20) { e.x += ox / od * ov; e.z += oz / od * ov; } }
      const o = collide(e.x, e.z, Math.min(1.2, e.r * 0.75)); e.x = o.x; e.z = o.z;
      // Legs follow the ground: the walk cycle advances by how far the body really travelled the way it faces,
      // so it does not run on the spot against a wall or keep stepping while it is shoved backwards.
      if (e.clip.loop && e.state !== 'charge') { const adv = (e.x - bx0) * Math.sin(e.rot) + (e.z - bz0) * Math.cos(e.rot); e.ct = (((e.ct + Math.max(-0.4 * mvd, adv) * 1.08 / (e.clip.D * e.sc)) % 1) + 1) % 1; }
      const want2 = Math.hypot(mvx, mvz) * dt; if (want2 > 0.01 && o.hit && Math.hypot(e.x - bx0, e.z - bz0) < want2 * 0.35) { e.stuck = (e.stuck || 0) + dt; if (e.stuck > 0.3) { e.stuck = 0; e.slideT = rnd(0.7, 1.4); e.slideS = chance(0.5) ? 1 : -1; } } else e.stuck = Math.max(0, (e.stuck || 0) - dt * 0.5);
    }
    // face the way it is actually going (they used to face the marine while running at an angle to him)
    if (!busy && Math.hypot(mvx, mvz) > 0.5) want = Math.atan2(mvx, mvz);
    e.rot += angDiff(e.rot, want) * (1 - Math.exp(-dt * (t.mass > 3 ? 6 : 13)));
  }
  swarm.alive = alive;
  // remove the dead (swap-remove keeps indices valid for the next frame's grid)
  for (let i = enemies.length - 1; i >= 0; i--) if (enemies[i].dead) { if (enemies[i] === swarm.boss) swarm.boss = null; enemies[i] = enemies[enemies.length - 1]; enemies.pop(); }
  updateShots(dt, pl); updateParts(dt, pl); writeInstances();
}
// Something heavy coming down on the floor, `reach` metres in front of e: the floor breaks under it, and it hurts
// him if he is near (`hurt` is the share of the creature's damage; size under 1 only hurts if it is told to).
function slam(e, size, pl, reach = 0, hurt = size >= 1 ? 0.8 : 0) {
  const x = e.x + Math.sin(e.rot) * reach, z = e.z + Math.cos(e.rot) * reach;
  groundBreak(x, z, 0.7 * size); shake(0.3 * size, x, z); shockwave(x, 0.3, z, 0.5 * size, 0.7, 0.4);
  decal(x, z, 1, 7 * size, 0, SP.RING, [1.6, 1.2, 0.9, 0.5], 0.35, 1, 0.35);
  sfx('thud', x, z, 0.9 * size);
  if (hurt && !pl.dead && Math.hypot(pl.x - x, pl.z - z) < 2.6 * Math.max(1, size)) pl.hurt(e.t.dmg * e.dmgMul * hurt, x, z, 12);
}
function updateDying(e, dt) {
  const t = e.t;
  if (e.bossDeath) {
    e.flash = 0.5 + 0.5 * Math.sin(e.st * 40); e.ct = Math.min(0.999, e.ct + dt / e.cdur); G.slowmo = 0.35;
    if (chance(dt * 9)) { const a = rnd(TAU); explosion(e.x + Math.cos(a) * rnd(1, 3), e.z + Math.sin(a) * rnd(1, 3), rnd(0.6, 1.1), 'fire', rnd(1, 3.5)); gore(e.x, e.z, 1.2, t.pal, Math.cos(a), Math.sin(a), 6, false); }
    if (e.st > 1.5) { e.dead = true; dismember(e, 0, 0, 16); explosion(e.x, e.z, 2.6, 'fire', 1.5); explosion(e.x, e.z, 1.6, 'plasma', 2.5); for (let k = 0; k < 4; k++) gore(e.x + rndS(2), e.z + rndS(2), 2.2, t.pal, rndS(1), rndS(1), 8, true); G.hitStop = 0.12; G.slowmo = 0.25; shake(1, e.x, e.z); damageArea(e.x, e.z, 9, 200, 14, 'blast'); }
    return;
  }
  const kd = Math.exp(-dt * 4.5); e.vx *= kd; e.vz *= kd; e.x += e.vx * dt; e.z += e.vz * dt;
  const o = collide(e.x, e.z, e.r * 0.5); e.x = o.x; e.z = o.z;
  e.ct = Math.min(0.999, e.ct + dt / e.cdur); e.die = e.ct;
  if (e.ct >= 0.999) { e.state = 'corpse'; e.st = rnd(0, 2); }
}
function updateShots(dt, pl) {
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i]; s.life -= dt; s.x += s.vx * dt; s.z += s.vz * dt;
    const c = s.col; beam(s.x - s.vx * 0.05, s.y, s.z - s.vz * 0.05, s.x, s.y, s.z, c[0], c[1], c[2], 0.32);
    emit(s.x, s.y, s.z, rndS(0.5), rndS(0.5), rndS(0.5), 0.3, 0.3, 0.05, [c[0], c[1], c[2], 1], [c[0] * 0.3, c[1] * 0.3, c[2] * 0.3, 0], 0, 0, SP.SOFT, F.ADD);
    let hit = s.life <= 0;
    if (!pl.dead && Math.hypot(pl.x - s.x, pl.z - s.z) < 0.7) { pl.hurt(s.dmg, s.x - s.vx, s.z - s.vz, 3); hit = true; }
    else if (collide(s.x, s.z, 0.15).hit) hit = true;
    if (hit) { sparkHit(s.x, s.y, s.z, s.vx, s.vz, c, 8); shots.splice(i, 1); }
  }
}
function writeInstances() {
  for (const k in ET) counts[k] = 0;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i], t = e.t, n = counts[t.key]; if (!t.im || n >= t.cap) continue;
    const corpse = e.state === 'corpse', sq = e.state === 'swell' ? 1 + e.st * 0.5 : 1;
    dummy.position.set(e.x, e.y - e.sink * e.sc * 0.4, e.z); dummy.rotation.set(0, e.rot, 0); dummy.scale.setScalar(e.sc * sq); dummy.updateMatrix();
    t.im.setMatrixAt(n, dummy.matrix);
    if ((e.state !== 'spawn' || e.st > 0.25) && Math.abs(e.x - gfx.cam.tx) < 30 && Math.abs(e.z - gfx.cam.tz) < 26) shade(e.x, e.z, e.r * 1.55 + 0.2, corpse ? 0.38 : 0.6 / (1 + Math.max(0, e.y) * 0.5));
    const o = n * 4, c = e.clip; t.fa.array[o] = c.row0 + e.ct * c.F; t.fa.array[o + 1] = e.flash + (e.elite ? 0.12 : 0); t.fa.array[o + 2] = 0; t.fa.array[o + 3] = corpse ? 0.75 : (e.state === 'dying' && !e.bossDeath ? e.die * 0.5 : 0);
    counts[t.key]++;
  }
  for (const k in ET) { const t = ET[k]; if (!t.im) continue; t.im.count = counts[k]; if (counts[k]) { t.im.instanceMatrix.needsUpdate = true; t.fa.needsUpdate = true; } }
}
// picks the densest cluster near the player (for grenades and the lance)
export function densest(px, pz, minR, maxR, rad = 4) {
  let best = null, bs = 0;
  for (let i = 0; i < enemies.length; i += 2) {
    const e = enemies[i]; if (e.dead || e.state === 'dying' || e.state === 'corpse') continue;
    const d = Math.hypot(e.x - px, e.z - pz); if (d < minR || d > maxR) continue;
    let s = 0; forNear(e.x, e.z, rad, o => { if (o.state !== 'corpse' && o.state !== 'dying') s += o.t.mass > 3 ? 4 : 1; });
    if (s > bs) { bs = s; best = e; }
  }
  return best;
}
export const targetable = e => !e.dead && e.state !== 'dying' && e.state !== 'corpse';
