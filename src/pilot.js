// The autopilot that walks the marine when nobody is playing. It is deliberately plain:
//   1. pick one place to go (the nearest glowing thing, else the nearest stretch of cave he has not walked);
//   2. walk the shortest route there, turning at a limited rate;
//   3. when something hostile is in sight, stop, face it and shoot; back away only when it gets close.
// It keeps a goal until it gets there or finds it cannot, so it does not change its mind mid-stride.
import { G, clamp, angDiff, rnd } from './core.js';
import { pl, lvl } from './state.js';
import { collide, caveOpen, sight, world } from './world.js';
import { enemies, swarm, targetable, densest, forNear } from './enemies.js';
import { arsenal } from './arsenal.js';
import { makeNav, NV, CS } from './nav.js';

const nav = makeNav(), dist = nav.dist;
// where he has been, in coarse squares, so "new ground" means something
const seen = new Map(), VS = 6, vkey = (x, z) => Math.floor(x / VS) * 73856093 ^ Math.floor(z / VS) * 19349663;
const P = { goal: null, path: null, pi: 0, planT: 0, goalT: 0, dir: 0, stuckT: 0, lx: 0, lz: 0, target: null, holdT: 0, restT: 0, nextRest: 14, waitT: 0 };
G.dbg.pilot = P; G.dbg.nav = nav;
export function resetPilot() { seen.clear(); Object.assign(P, { goal: null, path: null, pi: 0, planT: 0, goalT: 0, dir: pl.aim, stuckT: 0, lx: 0, lz: 0, target: null, holdT: 0, restT: 0, nextRest: rnd(10, 18), waitT: 0 }); }

function chooseGoal() {
  nav.flood(pl.x, pl.z);
  // a glowing thing he can walk right up to, nearest first
  let best = null, bd = 60;
  for (const it of world.items) { if (it.taken || it.skip > 2) continue; const c = nav.near(it.x, it.z, 1); if (c < 0) continue; const d = dist[c] * CS; if (d < bd) { bd = d; best = { x: it.x, z: it.z, it }; } }
  if (pl.hp < pl.maxHp * 0.6) for (const k of arsenal.kits) { const c = nav.near(k.x, k.z, 1); if (c >= 0 && dist[c] * CS < 40) { best = { x: k.x, z: k.z }; break; } }
  if (best) return best;
  // else new ground: far enough to be a walk, not yet walked, and preferably ahead of him and further from the start
  const fx = Math.sin(P.dir), fz = Math.cos(P.dir), home = Math.hypot(pl.x, pl.z); let bs = -1e9;
  for (let z = 1; z < NV - 1; z += 2) for (let x = 1; x < NV - 1; x += 2) {
    const n = z * NV + x, d = dist[n]; if (d > 1e8 || d < 14) continue;
    const wx = nav.cx(n), wz = nav.cz(n), dx = wx - pl.x, dz = wz - pl.z, l = Math.hypot(dx, dz) || 1;
    const s = -Math.min(6, seen.get(vkey(wx, wz)) || 0) * 3 + Math.min(d, 42) * 0.12 + (dx * fx + dz * fz) / l * 2.2 + (Math.hypot(wx, wz) - home) * 0.05 + caveOpen(wx, wz) * 8;
    if (s > bs) { bs = s; best = { x: wx, z: wz }; }
  }
  return best;
}
// Gives up on the current goal for good: a thing he cannot get to is never tried again.
function drop() { const g = P.goal; if (g) { if (g.it) g.it.skip = 9; seen.set(vkey(g.x, g.z), 8); } P.goal = null; P.path = null; P.waitT = 0.3; }

/** One step of the autopilot. Returns what the controls would have said: move direction, where to look, and triggers. */
const cmd = { mx: 0, mz: 0, lookX: 0, lookZ: 0, aim: false, glance: false, turn: 3, fire: false, dash: false, reload: false, frag: null, lance: null, nova: false };
export function pilot(dt) {
  cmd.mx = cmd.mz = 0; cmd.aim = false; cmd.fire = false; cmd.dash = false; cmd.reload = false; cmd.frag = null; cmd.lance = null; cmd.nova = false; cmd.turn = 3;
  cmd.lookX = pl.x + Math.sin(pl.aim) * 8; cmd.lookZ = pl.z + Math.cos(pl.aim) * 8;
  const k = vkey(pl.x, pl.z); seen.set(k, Math.min(8, (seen.get(k) || 0) + dt * 0.6));
  // --- what he can see that is hostile
  let tg = P.target; P.holdT -= dt;
  if (tg && (!targetable(tg) || Math.hypot(tg.x - pl.x, tg.z - pl.z) > 19 || !sight(pl.x, pl.z, tg.x, tg.z))) tg = null;
  if (!tg || P.holdT <= 0) {
    let bs = tg ? Math.hypot(tg.x - pl.x, tg.z - pl.z) - 2.5 : 1e9, nb = tg;
    for (const e of enemies) {
      if (!targetable(e) || e === tg) continue; const d = Math.hypot(e.x - pl.x, e.z - pl.z) - e.r;
      if (d > (e.state === 'dormant' ? 9 : 16) || d >= bs || !sight(pl.x, pl.z, e.x, e.z)) continue; bs = d; nb = e;
    }
    if (nb !== tg) { tg = nb; P.holdT = 0.7; }
  }
  P.target = tg; pl.target = tg;
  let near = 0, close = 0, cx = 0, cz = 0;
  for (const e of enemies) { if (!targetable(e) || e.state === 'dormant') continue; const d = Math.hypot(e.x - pl.x, e.z - pl.z) - e.r; if (d < 7) { near++; cx += e.x; cz += e.z; } if (d < 2.4) close++; }
  if (tg) {
    // stand and shoot; give ground, facing it, when it is close
    cmd.aim = true; cmd.lookX = tg.x; cmd.lookZ = tg.z; const da = Math.abs(angDiff(pl.aim, Math.atan2(tg.x - pl.x, tg.z - pl.z)));
    cmd.turn = Math.min(7, 2 + da * 5); cmd.fire = da < 0.12;
    const d = Math.hypot(tg.x - pl.x, tg.z - pl.z) - tg.r;
    if (near && (d < 6.5 || near > 2)) {
      let ax = pl.x - cx / near, az = pl.z - cz / near; const l = Math.hypot(ax, az) || 1; ax /= l; az /= l;
      // back straight off if there is room; else along whichever side is open
      let ok = false;
      for (const t of [0, 0.7, -0.7, 1.3, -1.3]) { const c = Math.cos(t), s = Math.sin(t), bx = ax * c - az * s, bz = ax * s + az * c; if (!collide(pl.x + bx * 1.8, pl.z + bz * 1.8, 0.55).hit) { cmd.mx = bx; cmd.mz = bz; ok = true; break; } }
      if (close >= 2 && pl.dashCd <= 0 && ok) cmd.dash = true;
    }
    if (lvl('frag') && near >= 3) { const e = densest(pl.x, pl.z, 4.5, 15, 3.5); if (e) cmd.frag = [e.x, e.z]; }
    if (lvl('lance')) { const e = swarm.boss || (swarm.awake >= 5 ? densest(pl.x, pl.z, 6, 20, 6) : null); if (e) cmd.lance = [e.x, e.z]; }
    if (lvl('nova')) { let c = 0; forNear(pl.x, pl.z, 3.6, () => c++); cmd.nova = c >= 3; }
    P.planT = 0; P.restT = 0; return cmd;
  }
  if (pl.ammo < pl.mag * 0.5) cmd.reload = true;
  // --- nothing in sight: walk the route
  P.goalT += dt; P.planT -= dt;
  const g = P.goal;
  if (g && (g.it && g.it.taken || Math.hypot(g.x - pl.x, g.z - pl.z) < 2.2 && !g.it || P.goalT > 40)) P.goal = null;
  if (!P.goal) { P.waitT -= dt; if (P.waitT > 0) return cmd; P.goal = chooseGoal(); P.goalT = 0; P.planT = 0; P.stuckT = 0; P.lx = pl.x; P.lz = pl.z; if (!P.goal) { P.waitT = 1; return cmd; } }
  if (P.planT <= 0) {
    P.planT = 1.4; nav.flood(pl.x, pl.z); const c = nav.near(P.goal.x, P.goal.z, P.goal.it ? 1 : 3);
    if (c < 0) { drop(); return cmd; }
    P.path = nav.route(c); P.pi = 0; if (P.goal.it) P.path.push([P.goal.x, P.goal.z]);
  }
  // a moment standing still now and then, listening
  P.nextRest -= dt; if (P.nextRest <= 0) { P.restT = rnd(1.2, 2.6); P.nextRest = rnd(14, 30); }
  if (P.restT > 0) { P.restT -= dt; return cmd; }
  const R = P.path; if (!R || R.length < 2) { drop(); return cmd; }
  while (P.pi < R.length - 1 && Math.hypot(R[P.pi][0] - pl.x, R[P.pi][1] - pl.z) < 1.6) P.pi++;
  // at the end of the route and the thing is still not in reach: it cannot be got, leave it
  if (P.pi >= R.length - 1 && Math.hypot(R[R.length - 1][0] - pl.x, R[R.length - 1][1] - pl.z) < 0.7) { drop(); return cmd; }
  // head for the furthest point of the route he can reach in a straight line
  let j = Math.min(R.length - 1, P.pi + 1);
  for (let q = Math.min(R.length - 1, P.pi + 7); q > j; q--) {
    const dx = R[q][0] - pl.x, dz = R[q][1] - pl.z, d = Math.hypot(dx, dz), n = Math.ceil(d / 0.7); let clear = true;
    for (let i = 1; i <= n; i++) if (collide(pl.x + dx * i / n, pl.z + dz * i / n, 0.62).hit) { clear = false; break; }
    if (clear) { j = q; break; }
  }
  const want = Math.atan2(R[j][0] - pl.x, R[j][1] - pl.z), off = angDiff(P.dir, want);
  if (Math.abs(off) > 0.05) P.dir += clamp(off * 3.2, -2.2, 2.2) * dt;          // ease on to the new line; small corrections are left alone
  // slow right down for a sharp corner instead of swinging wide
  const jog = pl.jogK || 0.6, pace = Math.abs(off) > 1.2 ? jog * 0.4 : Math.abs(off) > 0.5 ? jog * 0.75 : jog;   // a steady jog
  cmd.mx = Math.sin(P.dir) * pace; cmd.mz = Math.cos(P.dir) * pace;
  cmd.turn = 2.6;          // he faces the way he walks, coming round no faster than this
  // not getting anywhere: give up on this goal
  P.stuckT += dt;
  if (P.stuckT > 1.5) { if (Math.hypot(pl.x - P.lx, pl.z - P.lz) < 0.8) drop(); P.stuckT = 0; P.lx = pl.x; P.lz = pl.z; }
  return cmd;
}
