// The marine's controls. Each frame, in order:
//   1. read what is wanted (the person's keys, mouse, pad or thumbs, or the autopilot): a move direction, a point to
//      look at, and triggers;
//   2. decide which way he faces. Running free, he faces the way he is going, like anyone who runs. While he fires
//      (and for a moment after), or while a thumb is on the aim stick, he faces his aim instead and moves slowly;
//   3. move him and slide him along the rock;
//   4. pose the body (hero.js), which says where the muzzle and his chest lamp are;
//   5. fire, reload, abilities, pickups, footprints, his lights.
// He has one facing angle, pl.aim, and it only ever turns at a limited rate.
import * as THREE from 'three';
import { G, rnd, rndS, chance, clamp, damp, angDiff, input, manualControl } from './core.js';
import { pl, lvl, need } from './state.js';
import { loadHero, poseHero, resetHero, hero } from './hero.js';
import { pilot, resetPilot } from './pilot.js';
import { collide, BIOMES, world, sight } from './world.js';
import { gfx, fxU, shake, post } from './gfx.js';
import { emit, sparkHit, dust, gore, scuff, shade, SP, F } from './fx.js';
import { swarm, enemies, targetable } from './enemies.js';
import { sfx } from './audio.js';
import { UP, levelUI, choose, offer, grab, fire, abilities, updateBullets, updateNades, updateStrikes, updateOrbs, initArsenal, resetArsenal, arsenal } from './arsenal.js';

export { UP, levelUI, choose };
export const player = pl;
export const playerStuff = arsenal;

// Metres a second: running free, moving while aiming, and the autopilot's jog. They are set from his clips once he
// is loaded, so his legs always turn over at close to their natural pace.
let RUN = 4.6, AIM = 1.6, JOG = 3.3;
const TURN_AIM = 13, TURN_RUN = 12;   // the fastest he turns, radians a second
let ring = null;
// how much he turns, for tests: total = every radian turned, net = where that left him, flips = changes of turning direction
const turn = G.dbg.turn = { total: 0, net: 0, flips: 0, max: 0, t: 0, last: 0 };
// how far his planted feet slip over the ground, for tests: metres slipped and metres walked
const slip = G.dbg.slip = { slid: 0, walked: 0, lx: [0, 0], lz: [0, 0], on: [false, false] };

export async function initPlayer() {
  await loadHero(); initArsenal();
  { const I = hero.info; if (I.run) RUN = clamp(I.run.sp * 1.04, 3.7, 5.2); JOG = RUN * 0.66; if (I.left && I.right && I.back) AIM = clamp((I.left.sp + I.right.sp + I.back.sp) / 3 * 1.3, 1.3, 2); pl.jogK = JOG / RUN; G.dbg.speeds = { RUN, JOG, AIM }; }
  ring = new THREE.Mesh(new THREE.RingGeometry(0.78, 0.84, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.75, 0.2), transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  ring.renderOrder = 4; G.scene.add(ring);
  G.dbg.hero = hero;
}
export function resetPlayer() {
  Object.assign(pl, {
    x: 0, z: 0, vx: 0, vz: 0, aim: 0.6, ax: 0, az: 0, speed: 0, moving: false, hp: 140, maxHp: 140, dead: false, deadT: 0, inv: 1.5, hurtT: 0, sinceHit: 9,
    lvl: 1, xp: 0, need: need(1), up: {}, pending: 0, kills: 0, relics: 0, over: 0, time: 0, dist: 0, ammo: 30, mag: 30, reloadT: 0, fireT: -9, recoil: 0, noise: 0, arcN: 0, target: null,
    fragT: 2, lanceT: 4, novaT: 0, dashT: 0, dashCd: 0, stepT: 0, flick: 12, hitNow: false, aiming: false, aimT: 0, stopT: 0,
  });
  turn.last = pl.aim; resetArsenal(); resetHero(); resetPilot();
}

pl.hurt = function (dmg, sx, sz, knock = 3) {
  if (pl.dead || pl.inv > 0 || pl.dashT > 0) return;
  const d = dmg * (1 - Math.min(0.5, lvl('plating') * 0.06));
  pl.hp -= d; pl.hurtT = 0.4; pl.inv = 0.2; pl.sinceHit = 0; pl.hitNow = true;
  let dx = pl.x - sx, dz = pl.z - sz; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  pl.vx += dx * knock; pl.vz += dz * knock;
  post.uHurt.value = Math.min(0.9, post.uHurt.value + 0.25 + d * 0.012); shake(0.16 + d * 0.006); sfx('hurt', pl.x, pl.z, 0.8);
  for (let i = 0; i < 5; i++) emit(pl.x, 1.1, pl.z, dx * rnd(2, 6) + rndS(2), rnd(1, 5), dz * rnd(2, 6) + rndS(2), 0.5, 0.1, 0.04, [0.6, 0.02, 0.02, 1], [0.4, 0.01, 0.01, 0.6], -22, 0, SP.DOT, F.LIT | F.FLOOR);
  sparkHit(pl.x - dx * 0.4, 1.1, pl.z - dz * 0.4, dx, dz, [8, 5, 2], 4);
  if (pl.hp <= 0) { pl.hp = 0; pl.dead = true; pl.deadT = 0; pl.rise = 0; G.slowmo = 0.25; sfx('dead'); shake(0.6); }
};

function startDash(dx, dz) {
  if (pl.dashCd > 0 || pl.dead) return; const l = Math.hypot(dx, dz);
  if (l < 0.1) { dx = Math.sin(pl.aim); dz = Math.cos(pl.aim); } else { dx /= l; dz /= l; }
  pl.dashT = 0.2; pl.dashCd = 2.4 * (1 - lvl('servo') * 0.12); pl.dashX = dx; pl.dashZ = dz; sfx('dash', pl.x, pl.z); dust(pl.x, pl.z, 4, 1.2);
}

// Where the pointer falls on the ground, at gun height.
const ray = new THREE.Vector3();
function pointerOnGround(sx, sy, out) {
  const cam = gfx.camera; ray.set(sx / innerWidth * 2 - 1, -(sy / innerHeight) * 2 + 1, 0.5).unproject(cam).sub(cam.position).normalize();
  const t = (1.0 - cam.position.y) / (ray.y || -1e-3); out[0] = cam.position.x + ray.x * t; out[1] = cam.position.z + ray.z * t;
}
// What a person at the controls is asking for, in the same shape the autopilot returns:
//   mx, mz   which way to go (length up to 1)
//   lookX/Z  the point he would aim at; `aim` says he wants to face it now (firing, or a thumb on the aim stick);
//            `glance` says he may turn to it while standing still (the mouse moved since he stopped)
const hc = { mx: 0, mz: 0, lookX: 0, lookZ: 0, aim: false, glance: false, fire: false, dash: false, reload: false, frag: null, lance: null, nova: false }, pt = [0, 0];
function human() {
  hc.mx = input.mx; hc.mz = input.mz; hc.dash = input.dash; hc.reload = input.reload; hc.fire = input.fire || !!input.padFire || input.stickFire; hc.aim = hc.fire; hc.glance = false;
  hc.lookX = pl.x + Math.sin(pl.aim) * 8; hc.lookZ = pl.z + Math.cos(pl.aim) * 8;
  const stick = input.stickAim !== null ? input.stickAim : input.padAim;
  if (stick !== null) {
    // a thumb is not a mouse: if something hostile is close to where the stick points, aim at it
    let best = null, bo = 0.26;
    for (const e of enemies) { if (!targetable(e) || e.state === 'dormant') continue; const dx = e.x - pl.x, dz = e.z - pl.z, d = Math.hypot(dx, dz); if (d > 17) continue; const off = Math.abs(angDiff(stick, Math.atan2(dx, dz))); if (off < bo && sight(pl.x, pl.z, e.x, e.z)) { bo = off; best = e; } }
    hc.aim = true; if (best) { hc.lookX = best.x; hc.lookZ = best.z; } else { hc.lookX = pl.x + Math.sin(stick) * 9; hc.lookZ = pl.z + Math.cos(stick) * 9; }
  } else if (input.hasMouse && !input.touch) {
    pointerOnGround(input.msx, input.msy, pt); hc.lookX = pt[0]; hc.lookZ = pt[1];
    hc.glance = input.lookT > pl.stopT + 0.15;
  }
  hc.frag = input.alt ? [hc.lookX, hc.lookZ] : null; hc.lance = input.e ? [hc.lookX, hc.lookZ] : null; hc.nova = input.q;
  return hc;
}

const pose = { x: 0, z: 0, aim: 0, vx: 0, vz: 0, dead: false, recoil: 0, reload: 0, hurt: false, ready: 1, aiming: false, rise: 0 };
const fw = new THREE.Vector3();
function body(dt) {
  pose.x = pl.x; pose.z = pl.z; pose.aim = pl.aim; pose.vx = pl.dead ? 0 : pl.vx; pose.vz = pl.dead ? 0 : pl.vz; pose.dead = pl.dead; pose.recoil = pl.recoil;
  pose.reload = pl.reloadT > 0 ? 1 - pl.reloadT / 1.3 : 0; pose.hurt = pl.hitNow; pl.hitNow = false;
  pose.aiming = pl.aiming; pose.ready = pl.aiming || pl.reloadT > 0 ? 1 : 0;       // rifle up to aim or reload, across the chest otherwise
  pose.rise = pl.dead ? (pl.rise || 0) : 0;
  const steps = poseHero(dt, pose, pl.muzzle); pl.port.copy(hero.ready && !pl.dead ? hero.port : pl.muzzle);
  shade(pl.x, pl.z, pl.dead ? 0.95 : 0.66, 0.62);
  // test: how far each planted foot slips while it is down
  if (hero.ready && !pl.dead && dt > 0) for (let i = 0; i < 2; i++) {
    const f = hero.bones[i ? 'RightFoot' : 'LeftFoot'].getWorldPosition(fw), on = f.y < 0.2 * hero.scale + 0.03 && pl.speed > 0.8;
    if (on && slip.on[i]) slip.slid += Math.hypot(f.x - slip.lx[i], f.z - slip.lz[i]); slip.on[i] = on; slip.lx[i] = f.x; slip.lz[i] = f.z;
  }
  return steps;
}

export function updatePlayer(dt) {
  pl.time += pl.dead ? 0 : dt; pl.inv -= dt; pl.hurtT -= dt; pl.dashCd -= dt; pl.recoil = Math.max(0, pl.recoil - dt * 14); pl.fireT -= dt; pl.noise -= dt;
  const manual = manualControl(); pl.auto = !manual;
  if (G.parade) { pl.vx = pl.vz = 0; pl.inv = 9; pl.target = null; body(dt); gfx.flash.intensity = 0; return; }
  // down: the fall and the getting up run on real time (the world is slowed while revive.js does its work)
  if (pl.dead) { ring.material.opacity = 0; pl.deadT += dt; pl.vx *= Math.exp(-dt * 6); pl.vz *= Math.exp(-dt * 6); pl.aiming = false; body(G.realDt || dt); updateBullets(dt); updateNades(dt); updateStrikes(dt); updateOrbs(dt); gfx.suit.position.set(pl.x, 2.2, pl.z); return; }

  // 1. what is wanted
  const c = G.cmd ? G.cmd(dt) : manual ? human() : pilot(dt);          // G.cmd: a recording driving him to a script
  if (manual) pl.target = null;
  input.dash = false; input.reload = false; input.alt = false; input.q = false; input.e = false;
  let mx = c.mx, mz = c.mz; const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
  const going = ml > 0.15;

  // 2. which way he faces
  // He is aiming while he wants to fire or holds the aim stick, and for a moment after his last shot.
  if (c.aim) pl.aimT = 0.4; else pl.aimT -= dt;
  pl.aiming = pl.aimT > 0;
  let want = pl.aim, rate = 0;
  const lx = c.lookX - pl.x, lz = c.lookZ - pl.z, lookOk = lx * lx + lz * lz > 0.5, lookA = lookOk ? Math.atan2(lx, lz) : pl.aim;
  if (pl.aiming && lookOk) { want = lookA; rate = c.turn || TURN_AIM; pl.ax = c.lookX; pl.az = c.lookZ; }
  else if (going) { want = Math.atan2(mx, mz); rate = c.turn || TURN_RUN; }
  else if (c.glance && lookOk) { want = lookA; rate = 7; }
  if (rate) { const d = angDiff(pl.aim, want); if (Math.abs(d) > 0.004) pl.aim += clamp(d * 14, -rate, rate) * dt; }   // eases in, never faster than `rate`
  if (!pl.aiming) { pl.ax = pl.x + Math.sin(pl.aim) * 9; pl.az = pl.z + Math.cos(pl.aim) * 9; }
  { const d = angDiff(turn.last, pl.aim); turn.last = pl.aim; turn.total += Math.abs(d); turn.net += d; turn.t += dt; if (dt > 0 && Math.abs(d) / dt > turn.max) turn.max = Math.abs(d) / dt; const sg = Math.abs(d) > 1e-4 ? Math.sign(d) : 0; if (sg && turn.sg && sg !== turn.sg) turn.flips++; if (sg) turn.sg = sg; }

  // 3. move: at a run when free, slowly when aiming
  const top = (pl.aiming ? AIM : RUN) * (1 + 0.08 * lvl('servo'));
  if (c.dash) startDash(mx, mz);
  let tvx = mx * top, tvz = mz * top;
  if (pl.dashT > 0) { pl.dashT -= dt; tvx = pl.dashX * 22; tvz = pl.dashZ * 22; pl.vx = tvx; pl.vz = tvz; if (chance(0.6)) emit(pl.x, 1, pl.z, 0, 0, 0, 0.22, 1.0, 0.4, [0.1, 0.4, 0.6, 0.5], [0.02, 0.1, 0.3, 0], 0, 0, SP.SOFT, F.ADD); }
  pl.vx = damp(pl.vx, tvx, 9, dt); pl.vz = damp(pl.vz, tvz, 9, dt);
  const px = pl.x, pz = pl.z; pl.x += pl.vx * dt; pl.z += pl.vz * dt;
  const hit = collide(pl.x, pl.z, 0.5); pl.x = hit.x; pl.z = hit.z;
  const moved = Math.hypot(pl.x - px, pl.z - pz); pl.speed = moved / Math.max(1e-4, dt); pl.moving = pl.speed > 0.8; pl.dist += moved; slip.walked += moved;
  if (pl.moving) pl.stopT = performance.now() / 1000;
  // the body is posed from how he really moved, so walking into a wall does not run on the spot
  if (dt > 0) { pl.vx = damp(pl.vx, (pl.x - px) / dt, 20, dt); pl.vz = damp(pl.vz, (pl.z - pz) / dt, 20, dt); }

  // 4. the body, and from it the muzzle and the lamp
  const steps = body(dt);
  if (steps.length) {
    const Z = BIOMES[G.zone || 0], h = Math.atan2(pl.vx, pl.vz), fx = Math.sin(h), fz = Math.cos(h);
    for (const s of steps) { scuff(s.x, s.z, fx, fz, 1.0, Z.dust, 0.3); if (pl.speed > 3.2) scuff(s.x - fx * 0.3, s.z - fz * 0.3, fx, fz, 1.3, Z.dust, 0.22); }   // a puff of dust at each footfall; no prints
  }

  // 5. the rifle: a magazine, and a pause to change it. He fires only once he has come round on to his aim.
  const onAim = lookOk && Math.abs(angDiff(pl.aim, lookA)) < 0.3;
  if (pl.reloadT > 0) { pl.reloadT -= dt; if (pl.reloadT <= 0) { pl.ammo = pl.mag; sfx('clang', pl.x, pl.z, 0.5, 0.7); } }
  else if ((c.reload && pl.ammo < pl.mag) || pl.ammo <= 0) { pl.reloadT = 1.3; sfx('clang', pl.x, pl.z, 0.4, 1.2); }
  else if (c.fire && onAim && pl.fireT <= 0) { pl.fireT = 1 / (7.2 * (1 + 0.22 * lvl('rapid')) * (pl.over > 0 ? 1.6 : 1)); pl.ammo--; pl.noise = 0.7; fire(); }
  abilities(dt, c); updateBullets(dt); updateNades(dt); updateStrikes(dt); updateOrbs(dt);
  for (const it of world.items) if (!it.taken && (it.x - pl.x) ** 2 + (it.z - pl.z) ** 2 < 1.7) grab(it);
  if (pl.over > 0) { pl.over -= dt; if (chance(dt * 30)) emit(pl.x + rndS(0.5), rnd(0.2, 1.8), pl.z + rndS(0.5), 0, rnd(1, 3), 0, 0.5, 0.1, 0.02, [6, 3, 0.5, 1], [2, 0.5, 0, 0], 0, 1, SP.DOT, F.ADD); }
  lights(dt);
  ring.position.set(pl.x, 0.04, pl.z); ring.material.opacity = 0.16 + 0.04 * Math.sin(G.time * 3); ring.visible = !G.staged;
  if (pl.pending > 0 && !levelUI.open && swarm.awake === 0) offer();
}

// The torch is the lamp on his chest: one cone of light on the ground, pointing the way he faces (no beam drawn in
// the air). A faint glow lights him and the ground at his feet.
function lights(dt) {
  const ax = Math.sin(pl.aim), az = Math.cos(pl.aim), f = gfx.flash, m = hero.ready ? hero.lamp : pl.muzzle;
  f.position.set(m.x + ax * 0.1, m.y, m.z + az * 0.1); f.target.position.set(pl.x + ax * 11, 0.2, pl.z + az * 11); f.target.updateMatrixWorld();
  pl.flick -= dt; if (pl.flick < -0.5) pl.flick = rnd(7, 22);
  f.intensity = 85 * (0.94 + 0.06 * Math.sin(G.time * 31) * Math.sin(G.time * 7.3)) * (pl.flick < 0 ? (Math.sin(G.time * 70) > 0.2 ? 0.15 : 0.9) : 1);
  gfx.suit.position.set(pl.x + ax * 0.6, 2.4, pl.z + az * 0.6);
  fxU.uFlashPos.value.copy(f.position); fxU.uFlashDir.value.set(ax * 11, -1.2, az * 11).normalize();
}
