// The marine's weapons, upgrades and pickups: rounds, grenades, the nova, the arc coil, the orbital lance,
// biomass and med kits. Nothing in here moves or turns him; player.js decides where he points and when he fires.
import * as THREE from 'three';
import { G, TAU, rnd, rndS, chance, clamp, sat, lerp, damp } from './core.js';
import { pl, lvl, need } from './state.js';
import { segHit, refreshProps, takeItem } from './world.js';
import { light, shake, kick, shockwave, zoomPunch, post } from './gfx.js';
import { emit, decal, scar, beam, bolt, muzzleFlash, sparkHit, impact, explosion, dustRing, gib, gore, flameLick, SP, F } from './fx.js';
import { BIOMES } from './world.js';
import { swarm, forNear, damage, damageArea, targetable, spawn } from './enemies.js';
import { sfx } from './audio.js';

export const UP = {
  rapid: { n: 'Rapid Cyclers', d: 'Rifle fires 22% faster.', max: 6, w: 1.2 },
  caliber: { n: 'High Calibre', d: '+25% rifle damage and a harder punch.', max: 6, w: 1.2 },
  split: { n: 'Split Barrel', d: 'One more round in every shot.', max: 3, w: 1.3 },
  pierce: { n: 'Tungsten Core', d: 'Rounds punch through one more body.', max: 4, w: 1 },
  incend: { n: 'Incendiary Mix', d: 'Rounds set targets on fire.', max: 4, w: 1.3 },
  frag: { n: 'Frag Launcher', d: 'Right click lobs a grenade where you point.', max: 5, w: 2.0, key: 'RMB' },
  arc: { n: 'Arc Coil', d: 'Every few hits, lightning leaps on to the next body.', max: 4, w: 1.6 },
  lance: { n: 'Orbital Lance', d: 'E calls a beam from orbit onto where you point.', max: 4, w: 1.6, key: 'E' },
  nova: { n: 'Shock Nova', d: 'Q throws back everything close to you.', max: 4, w: 1.6, key: 'Q' },
  magazine: { n: 'Extended Magazine', d: 'Ten more rounds before each reload.', max: 3, w: 1.2 },
  plating: { n: 'Ceramic Plating', d: '+25 armour, and patches 30% now.', max: 5, w: 0.9 },
  repair: { n: 'Nano Repair', d: 'Armour slowly rebuilds itself.', max: 4, w: 0.9 },
  servo: { n: 'Servo Boost', d: 'Move 8% faster, dash sooner.', max: 4, w: 0.8 },
  magnet: { n: 'Mag Field', d: 'Pulls biomass in from further away.', max: 3, w: 0.7 },
  crit: { n: 'Targeting Suite', d: '+12% chance of a heavy critical hit.', max: 5, w: 1 },
};
const bullets = [], nades = [], strikes = [], orbs = [], kits = [], trails = [];
let orbMesh = null, kitMesh = null;
export const arsenal = { bullets, nades, strikes, orbs, kits, trails }; G.dbg.arsenal = arsenal;

export function initArsenal() {
  orbMesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.1, 0).scale(0.7, 1.7, 0.7), new THREE.MeshStandardMaterial({ color: 0x06141a, emissive: new THREE.Color(0.5, 4.5, 6), roughness: 0.3 }), 400);
  orbMesh.frustumCulled = false; orbMesh.count = 0; G.scene.add(orbMesh);
  kitMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.34, 0.5), new THREE.MeshStandardMaterial({ color: 0x2a3a2a, emissive: new THREE.Color(0.3, 2.4, 0.5), roughness: 0.5 }), 8);
  kitMesh.frustumCulled = false; kitMesh.count = 0; kitMesh.castShadow = true; G.scene.add(kitMesh);
  swarm.onKill = e => {
    pl.kills++; const n = e.t.xp * 4, big = e.t.mass > 3;
    for (let i = 0; i < Math.min(8, Math.ceil(n / 2)); i++) dropOrb(e.x + rndS(0.5), e.z + rndS(0.5), Math.ceil(n / Math.min(8, Math.ceil(n / 2))));
    if (big && chance(0.4) || chance(0.012)) kits.push({ x: e.x, z: e.z, t: 0 });
  };
}
export function resetArsenal() { trails.length = 0; bullets.length = 0; nades.length = 0; strikes.length = 0; orbs.length = 0; kits.length = 0; }
function dropOrb(x, z, v) { if (orbs.length > 380) { pl.xp += orbs[0].v; orbs.shift(); } const a = rnd(TAU), s = rnd(1.5, 5); orbs.push({ x, z, y: 0.4, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: rnd(3, 6), v, t: rnd(TAU) }); }

// ---- upgrades -------------------------------------------------------------------------------------------------------------
export const levelUI = { open: false, choices: [], t: 0, onOpen: null, onClose: null };
export function offer() {
  const pool = Object.keys(UP).filter(k => lvl(k) < UP[k].max); const ch = [];
  for (let i = 0; i < 3 && pool.length; i++) { let tw = 0; for (const k of pool) tw += UP[k].w * (lvl(k) === 0 ? 1.4 : 1); let r = Math.random() * tw, c = pool[0]; for (const k of pool) { r -= UP[k].w * (lvl(k) === 0 ? 1.4 : 1); if (r <= 0) { c = k; break; } } ch.push(c); pool.splice(pool.indexOf(c), 1); }
  if (!ch.length) { pl.hp = Math.min(pl.maxHp, pl.hp + 30); pl.pending = 0; return; }
  levelUI.open = true; levelUI.choices = ch; levelUI.t = 0; levelUI.onOpen && levelUI.onOpen(ch); sfx('level');
}
export function choose(i) {
  if (!levelUI.open) return; const k = levelUI.choices[clamp(i, 0, levelUI.choices.length - 1)];
  pl.up[k] = lvl(k) + 1; levelUI.open = false; pl.pending--; levelUI.onClose && levelUI.onClose(k); sfx('pickUp');
  if (k === 'plating') { pl.maxHp += 25; pl.hp = Math.min(pl.maxHp, pl.hp + pl.maxHp * 0.3); }
  if (k === 'magazine') { pl.mag += 10; pl.ammo = pl.mag; }
  decal(pl.x, pl.z, 1, 8, 0, SP.RING, [0.6, 3, 4, 1], 0.5, 1, 0.5); light(pl.x, 1.5, pl.z, 0x60e0ff, 120, 12, 0.5, 2);
  for (let j = 0; j < 26; j++) { const a = rnd(TAU); emit(pl.x + Math.cos(a) * 0.6, rnd(0.1, 1.8), pl.z + Math.sin(a) * 0.6, Math.cos(a) * 2, rnd(2, 6), Math.sin(a) * 2, rnd(0.5, 1), 0.1, 0.02, [1, 6, 8, 1], [0.2, 1, 3, 0], 0, 1, SP.DOT, F.ADD); }
}
const ITEM_TXT = { cell: ['Biomass core', 'Research surge'], med: ['Med-gel', 'Armour patched'], over: ['Overcharge cell', 'Overcharge'], relic: ['Relic recovered', 'Relic'] };
export function grab(it) {
  takeItem(it); sfx('pickUp', pl.x, pl.z); const c = it.col;
  decal(it.x, it.z, 1, 7, 0, SP.RING, [c[0] * 3, c[1] * 3, c[2] * 3, 1], 0.5, 1, 0.5); light(it.x, 1.5, it.z, new THREE.Color(c[0], c[1], c[2]), 160, 13, 0.6, 2);
  for (let j = 0; j < 30; j++) { const a = rnd(TAU); emit(it.x + Math.cos(a) * 0.4, rnd(0.2, 1.6), it.z + Math.sin(a) * 0.4, Math.cos(a) * rnd(1, 4), rnd(2, 7), Math.sin(a) * rnd(1, 4), rnd(0.5, 1.1), 0.12, 0.02, [c[0] * 6, c[1] * 6, c[2] * 6, 1], [c[0], c[1], c[2], 0], -3, 1, SP.DOT, F.ADD); }
  if (it.kind === 'cell') gainXp(Math.max(8, Math.round(pl.need * 0.35)));
  else if (it.kind === 'med') pl.hp = Math.min(pl.maxHp, pl.hp + pl.maxHp * 0.45);
  else if (it.kind === 'over') pl.over = 10;
  else { pl.relics++; }
  pl.onItem && pl.onItem(ITEM_TXT[it.kind][0], it.kind === 'relic' ? 'Relic ' + pl.relics : ITEM_TXT[it.kind][1]);
}
function gainXp(v) { pl.xp += v; while (pl.xp >= pl.need) { pl.xp -= pl.need; pl.lvl++; pl.need = need(pl.lvl); pl.pending++; } }

// ---- weapons --------------------------------------------------------------------------------------------------------------
export function fire() {
  const n = 1 + lvl('split'), dmg = 12 * (1 + 0.25 * lvl('caliber')) * (1 + 0.05 * pl.relics) * (pl.over > 0 ? 1.5 : 1), spread = 0.085;
  const ax = Math.sin(pl.aim), az = Math.cos(pl.aim);
  for (let i = 0; i < n; i++) {
    const a = pl.aim + (i - (n - 1) / 2) * spread + rndS(0.022), dx = Math.sin(a), dz = Math.cos(a), crit = chance(0.05 + 0.12 * lvl('crit'));
    bullets.push({ x: pl.muzzle.x, z: pl.muzzle.z, y: pl.muzzle.y, dx, dz, life: 0.42, dmg: dmg * (crit ? 2.5 : 1), crit, pierce: lvl('pierce'), last: null, len: 0, far: 0 });
  }
  muzzleFlash(pl.muzzle.x, pl.muzzle.y, pl.muzzle.z, ax, az, 1 + n * 0.12);
  pl.recoil = 1; kick(-ax, -az, 0.9 + n * 0.25); shake(0.035 + n * 0.012);
  sfx('shot', pl.x, pl.z, 1, 1 - lvl('caliber') * 0.04);
  // The spent casing: out of the port on the rifle's right side, thrown to his right, up and a little back, away from
  // him. (It used to start behind the muzzle and fly to his left, which on a short rifle meant out of his chest.)
  const rx = -az, rz = ax, v = rnd(2, 3.6), b = rnd(0.2, 1); gib(2, pl.port.x, pl.port.y, pl.port.z, rx * v - ax * b, rnd(2.6, 4.2), rz * v - az * b, 1, [1, 1, 1], null, 2.5);
}
export function updateBullets(dt) {
  const inc = lvl('incend');
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i]; let dead = false; const step = 62 * dt, x0 = b.x, z0 = b.z; b.x += b.dx * step; b.z += b.dz * step; b.life -= dt; b.len = Math.min(4.2, b.len + step); b.far = Math.min(18, b.far + step);
    const c = segHit(x0, z0, b.x, b.z);
    if (c) {
      dead = true; impact(b.x - b.dx * 0.4, b.y, b.z - b.dz * 0.4, b.dx, b.dz, BIOMES[G.zone || 0].dust); sfx('clang', b.x, b.z, 0.5);
      if (c.p && c.p.hp > 0) { c.p.hp -= b.dmg; if (c.p.hp <= 0) burstProp(c.p); }
    } else {
      let hit = null, hd = 1e9; const mx = (x0 + b.x) * 0.5, mz = (z0 + b.z) * 0.5;
      forNear(mx, mz, step * 0.5 + 0.1, e => { if (e === b.last || e.state === 'spawn' && e.st < 0.15) return; const t = sat(((e.x - x0) * b.dx + (e.z - z0) * b.dz) / step), qx = x0 + b.dx * step * t - e.x, qz = z0 + b.dz * step * t - e.z; if (qx * qx + qz * qz < (e.r + 0.12) * (e.r + 0.12) && e.y < 1.6) { const d = (e.x - x0) * b.dx + (e.z - z0) * b.dz; if (d < hd) { hd = d; hit = e; } } });
      if (hit) {
        if (inc) { hit.burn = 2.5 + inc * 0.5; hit.burnDps = 7 * inc; }
        damage(hit, b.dmg, b.dx, b.dz, 5 + lvl('caliber') * 1.6 + (b.crit ? 6 : 0), 'bullet');
        if (lvl('arc') && ++pl.arcN >= Math.max(3, 7 - lvl('arc'))) { pl.arcN = 0; pl.target = hit; arc(); }
        if (b.crit) { emit(hit.x, 1, hit.z, 0, 0, 0, 0.1, 2.2, 0.6, [9, 7, 3, 1], [6, 2, 0.2, 0], 0, 0, SP.FLARE, F.ADD, rnd(TAU)); shake(0.06); }
        if (b.pierce > 0) { b.pierce--; b.last = hit; b.dmg *= 0.8; } else dead = true;
      }
    }
    if (dead || b.life <= 0) bullets.splice(i, 1);          // no line is drawn for a round in flight: the flash and the hit are enough
  }
}
function burstProp(p) {
  p.dead = true; refreshProps();
  const kind = p.key === 'fungal_pods' ? 'spore' : 'egg';
  explosion(p.x, p.z, 1.5, kind, 0.8); damageArea(p.x, p.z, 5.5, 130, 12, 'blast');
  gore(p.x, p.z, 1.3, kind === 'spore' ? { blood: [0.3, 0.6, 0.05], flesh: [0.2, 0.3, 0.1], bone: [0.5, 0.8, 0.2], glow: [1, 3, 0.5] } : { blood: [0.66, 0.52, 0.08], flesh: [0.3, 0.26, 0.14], bone: [0.9, 0.7, 0.2], glow: [3, 2, 0.3] }, 0, 0, 4, true);
  if (kind === 'egg') for (let i = 0; i < 3; i++) { const a = rnd(TAU); spawn('ripper', p.x + Math.cos(a), p.z + Math.sin(a), { burrow: false }); }
  if (!pl.dead && Math.hypot(pl.x - p.x, pl.z - p.z) < 3.5) pl.hurt(14, p.x, p.z, 8);
}
export function updateNades(dt) {
  for (let i = nades.length - 1; i >= 0; i--) {
    const g = nades[i]; g.t += dt; const k = sat(g.t / g.dur); const x = lerp(g.x0, g.x1, k), z = lerp(g.z0, g.z1, k), y = lerp(1.2, 0.2, k) + Math.sin(k * Math.PI) * 3.4;
    emit(x, y, z, rndS(0.3), 0.2, rndS(0.3), 0.4, 0.3, 0.6, [0.5, 0.5, 0.5, 0.3], [0.2, 0.2, 0.2, 0], 0.3, 1, SP.SMOKE, F.LIT, rnd(TAU));
    emit(x, y, z, 0, 0, 0, 0.05, 0.5, 0.3, [8, 3, 0.5, 1], [4, 1, 0, 0], 0, 0, SP.SOFT, F.ADD);
    if (k >= 1) { const L = lvl('frag'); explosion(x, z, 1.05 + L * 0.1, 'fire'); damageArea(x, z, 3.7 + L * 0.3, 60 + 26 * L, 12, 'blast'); G.hitStop = Math.max(G.hitStop, 0.03); nades.splice(i, 1); }
  }
}
export function nova() {
  const L = lvl('nova'); pl.novaT = Math.max(3.5, 9 - 1.4 * L); const r = 5 + 0.6 * L;
  damageArea(pl.x, pl.z, r, 45 + 22 * L, 30, 'blast', 0.3);
  decal(pl.x, pl.z, 1, r * 2.3, 0, SP.RING, [2, 5, 9, 1], 0.4, 1, 0.4); decal(pl.x, pl.z, 1, r * 1.5, 0, SP.RING, [5, 7, 9, 1], 0.3, 1, 0.3);
  emit(pl.x, 1, pl.z, 0, 0, 0, 0.14, 3, 9, [5, 8, 14, 1], [1, 2, 6, 0], 0, 0, SP.SOFT, F.ADD);
  dustRing(pl.x, pl.z, 1.7); scar(pl.x, pl.z, 1.6, r * 0.95, rnd(TAU), SP.CRACK, [0.008, 0.007, 0.007, 0.6], rnd(30, 40));          // the floor round him cracks and the dust is driven off it
  for (let i = 0; i < 40; i++) { const a = rnd(TAU), s = rnd(10, 22); emit(pl.x, rnd(0.3, 1.4), pl.z, Math.cos(a) * s, rnd(0, 3), Math.sin(a) * s, rnd(0.2, 0.45), 0.09, 0.02, [5, 8, 14, 1], [1, 2, 6, 0], -4, 2.5, SP.STREAK, F.ADD | F.STRETCH); }
  for (let i = 0; i < 6; i++) { const a = rnd(TAU); bolt(pl.x, 1.2, pl.z, pl.x + Math.cos(a) * r, 0.3, pl.z + Math.sin(a) * r, [3, 6, 14], 0.16, 0.2); }
  light(pl.x, 1.6, pl.z, 0x80b0ff, 380, 18, 0.4, 4); shockwave(pl.x, 1, pl.z, 1.2, 1.3, 0.5); shake(0.45); zoomPunch(0.02); sfx('nova', pl.x, pl.z); G.hitStop = Math.max(G.hitStop, 0.04);
}
export function arc() {
  const L = lvl('arc'); let from = { x: pl.muzzle.x, y: pl.muzzle.y, z: pl.muzzle.z }, cur = pl.target, jumps = 2 + L; const seen = new Set();
  if (!cur) return false;
  while (cur && jumps-- > 0) {
    seen.add(cur); const ty = cur.sc * cur.t.ext.hy * 0.6;
    bolt(from.x, from.y, from.z, cur.x, ty, cur.z, [3, 7, 16], 0.2, 0.17);
    sparkHit(cur.x, ty, cur.z, 0, 0, [4, 8, 16], 6); light(cur.x, 1.2, cur.z, 0x70a8ff, 60, 8, 0.14, 1);
    const dx = cur.x - from.x, dz = cur.z - from.z, d = Math.hypot(dx, dz) || 1; damage(cur, 30 + 11 * L, dx / d, dz / d, 4, 'arc');
    from = { x: cur.x, y: ty, z: cur.z }; let nb = null, nd = 7 * 7;
    forNear(cur.x, cur.z, 7, e => { if (seen.has(e) || !targetable(e)) return; const q = (e.x - cur.x) ** 2 + (e.z - cur.z) ** 2; if (q < nd) { nd = q; nb = e; } }); cur = nb;
  }
  sfx('zap', pl.x, pl.z, 1); return true;
}
export function updateStrikes(dt) {
  for (let i = strikes.length - 1; i >= 0; i--) {
    const s = strikes[i]; s.t += dt;
    if (s.t < 1) { // warning
      const k = s.t; if (((s.t * 14) | 0) !== s.tick) { s.tick = (s.t * 14) | 0; decal(s.x, s.z, s.r * 2.2 * (1 - k * 0.5), s.r * 2.2 * (1 - k * 0.5), 0, SP.RING, [2.2, 0.5, 0.2, 0.35 + k * 0.5], 0.1, 1, 0.01); }
      beam(s.x, 0, s.z, s.x + 4, 60, s.z - 6, 3, 1.2, 0.5, 0.05 + k * 0.12, 0.5 + k);
    } else if (!s.hit) {
      s.hit = true; const L = lvl('lance');
      explosion(s.x, s.z, 2.3 + L * 0.2, 'plasma', 0.8); explosion(s.x + rndS(1.5), s.z + rndS(1.5), 1.4, 'fire', 0.6);
      damageArea(s.x, s.z, s.r, 280 + 95 * L, 22, 'blast', 0.4);
      decal(s.x, s.z, 2, s.r * 3.4, 0, SP.RING, [6, 8, 14, 1], 0.55, 1, 0.55); decal(s.x, s.z, 3, s.r * 1.4, rnd(TAU), SP.SOFT, [3, 2, 1, 1], 3.5, 1, 0.2);
      for (let j = 0; j < 12; j++) { const a = rnd(TAU), d = rnd(1, s.r * 0.8); decal(s.x + Math.cos(a) * d, s.z + Math.sin(a) * d, 0.6, rnd(1, 2), rnd(TAU), SP.SOFT, [4, 1.2, 0.2, 1], rnd(1.5, 3.5), 1, 0.1); }
      light(s.x, 4, s.z, 0xa0c8ff, 1400, 34, 0.9, 9, 1.4); post.uFlash.value = 0.35; shake(1, s.x, s.z); zoomPunch(0.05); G.hitStop = Math.max(G.hitStop, 0.09); sfx('lance', s.x, s.z);
      if (!pl.dead && Math.hypot(pl.x - s.x, pl.z - s.z) < s.r * 0.5) pl.hurt(12, s.x, s.z, 14);
    } else {
      const k = sat((s.t - 1) / 0.55), a = (1 - k) * (1 - k);
      beam(s.x, 0, s.z, s.x + 4, 60, s.z - 6, 6 * a, 9 * a, 16 * a, 4.5 * (1 - k * 0.6)); beam(s.x, 0, s.z, s.x + 4, 60, s.z - 6, 16 * a, 16 * a, 16 * a, 1.5);
      if (chance(0.7)) flameLick(s.x + rndS(s.r * 0.6), 0.2, s.z + rndS(s.r * 0.6), 1.6, 1.2);
      if (s.t > 1.6) strikes.splice(i, 1);
    }
  }
}
// Fires whichever abilities the controls ask for and are off cooldown. cmd: { frag: [x,z] | null, lance: [x,z] | null, nova: bool }
export function abilities(dt, cmd) {
  pl.fragT -= dt; pl.lanceT -= dt; pl.novaT -= dt;
  let L = lvl('frag');
  if (L && pl.fragT <= 0 && cmd.frag) {
    pl.fragT = Math.max(2, 5 - 0.6 * L); const n = L >= 3 ? 2 : 1;
    for (let i = 0; i < n; i++) nades.push({ x0: pl.muzzle.x, z0: pl.muzzle.z, x1: cmd.frag[0] + rndS(i * 2.2), z1: cmd.frag[1] + rndS(i * 2.2), t: -i * 0.12, dur: 0.6 });
    sfx('heavy', pl.x, pl.z, 0.7); pl.recoil = 1.6; pl.noise = 1;
  }
  L = lvl('lance');
  if (L && pl.lanceT <= 0 && cmd.lance) { pl.lanceT = Math.max(8, 18 - 2.5 * L); strikes.push({ x: cmd.lance[0], z: cmd.lance[1], r: 6 + 0.6 * L, t: 0, hit: false, tick: -1 }); sfx('charge', cmd.lance[0], cmd.lance[1]); }
  L = lvl('nova');
  if (L && pl.novaT <= 0 && cmd.nova) nova();
  L = lvl('repair'); pl.sinceHit += dt;
  if (!pl.dead) pl.hp = Math.min(pl.maxHp, pl.hp + (L * 1.1 + (pl.sinceHit > 5 ? 2 : 0)) * dt);
}

// ---- pickups ----------------------------------------------------------------------------------------------------------------
const od = new THREE.Object3D();
export function updateOrbs(dt) {
  const mr = 15 + 6 * lvl('magnet'), ms = 1 + 0.35 * lvl('magnet'); let n = 0;
  for (let i = orbs.length - 1; i >= 0; i--) {
    const o = orbs[i]; o.t += dt * 3; o.age = (o.age || 0) + dt; o.vy -= 20 * dt; o.y += o.vy * dt; if (o.y < 0.35) { o.y = 0.35; o.vy = 0; o.vx *= Math.exp(-dt * 6); o.vz *= Math.exp(-dt * 6); }
    const dx = pl.x - o.x, dz = pl.z - o.z, d = Math.hypot(dx, dz) || 0.01;
    // biomass drifts to the marine by itself after a moment, faster the closer it gets
    if (!pl.dead && o.age > 0.7 && (d < mr || o.age > 6)) { const s = (5 + Math.min(14, (o.age - 0.7) * 7) + 16 * sat(1 - d / 5)) * ms; o.vx = damp(o.vx, dx / d * s, 9, dt); o.vz = damp(o.vz, dz / d * s, 9, dt); }
    o.x += o.vx * dt; o.z += o.vz * dt;
    if (!pl.dead && d < 0.8) { gainXp(o.v); orbs.splice(i, 1); sfx('pick', pl.x, pl.z, 1, 0.9 + Math.random() * 0.5); emit(pl.x, 1, pl.z, 0, 1, 0, 0.2, 0.5, 0.1, [0.5, 4, 6, 1], [0.1, 1, 3, 0], 0, 0, SP.SOFT, F.ADD); continue; }
    if (n < 400) { od.position.set(o.x, o.y + Math.sin(o.t) * 0.08, o.z); od.rotation.set(0.3, o.t, 0); od.scale.setScalar(0.8 + Math.min(1, o.v * 0.15)); od.updateMatrix(); orbMesh.setMatrixAt(n++, od.matrix); }
  }
  orbMesh.count = n; orbMesh.instanceMatrix.needsUpdate = true;
  let kn = 0;
  for (let i = kits.length - 1; i >= 0; i--) {
    const k = kits[i]; k.t += dt; const d = Math.hypot(pl.x - k.x, pl.z - k.z);
    if (!pl.dead && d < 1.1) { pl.hp = Math.min(pl.maxHp, pl.hp + pl.maxHp * 0.3); kits.splice(i, 1); sfx('pickUp'); decal(pl.x, pl.z, 1, 5, 0, SP.RING, [0.6, 4, 1, 1], 0.4, 1, 0.4); for (let j = 0; j < 16; j++) emit(pl.x + rndS(0.5), rnd(0.2, 1.6), pl.z + rndS(0.5), 0, rnd(1, 3), 0, 0.7, 0.12, 0.02, [1, 6, 1.5, 1], [0.2, 2, 0.4, 0], 0, 1, SP.DOT, F.ADD); continue; }
    if (k.t > 40) { kits.splice(i, 1); continue; }
    if (kn < 8) { od.position.set(k.x, 0.4 + Math.sin(k.t * 2) * 0.08, k.z); od.rotation.set(0, k.t, 0); od.scale.setScalar(1); od.updateMatrix(); kitMesh.setMatrixAt(kn++, od.matrix); }
    if (chance(dt * 4)) emit(k.x + rndS(0.3), 0.5, k.z + rndS(0.3), 0, rnd(0.8, 1.6), 0, 1, 0.08, 0.02, [0.6, 4, 1, 1], [0.2, 2, 0.4, 0], 0, 0, SP.DOT, F.ADD);
  }
  kitMesh.count = kn; kitMesh.instanceMatrix.needsUpdate = true;
}
