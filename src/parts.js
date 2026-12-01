// Body parts as small rigid bodies: they fly, spin, bounce, roll to a stop, bump into props, get kicked
// by the marine and thrown again by later explosions.
import * as THREE from 'three';
import { G, rnd, rndS, chance, TAU } from './core.js';
import { collide } from './world.js';
import { emit, decal, SP, F } from './fx.js';
import { sfx } from './audio.js';

const parts = [], MAXP = 520, UP = new THREE.Vector3(0, 1, 0);
const dq = new THREE.Quaternion(), ax = new THREE.Vector3(), m4 = new THREE.Matrix4(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
let types = [];
export function registerParts(list) { types = list.filter(t => t.parts); }
export function clearParts() { parts.length = 0; }

// Throws every part of creature e. (dx,dz) is the push direction, force in m/s. share<1 keeps only some parts.
export function dismember(e, dx, dz, force, share = 1) {
  const t = e.t; if (!t.parts) return;
  const c = Math.cos(e.rot), s = Math.sin(e.rot);
  for (const P of t.parts) {
    if (share < 1 && !chance(share)) continue;
    if (parts.length >= MAXP) { let k = parts.findIndex(p => p.rest); if (k < 0) k = 0; parts[k] = parts[parts.length - 1]; parts.pop(); }
    const ox = (P.c[0] * c + P.c[2] * s) * e.sc, oz = (-P.c[0] * s + P.c[2] * c) * e.sc, oy = P.c[1] * e.sc + (e.y || 0);
    const ol = Math.hypot(ox, oz) || 1, out = rnd(1.2, 4.5), up = rnd(3.5, 8) + force * 0.22;
    parts.push({
      P, x: e.x + ox, y: oy + 0.05, z: e.z + oz, vx: ox / ol * out + dx * force * rnd(0.55, 1.15) + rndS(1.4), vy: up, vz: oz / ol * out + dz * force * rnd(0.55, 1.15) + rndS(1.4),
      q: new THREE.Quaternion().setFromAxisAngle(UP, e.rot), wx: rndS(9), wy: rndS(5), wz: rndS(9), sc: e.sc, age: 0, life: rnd(9, 14), rest: false, trail: 0,
      blood: t.pal.blood, h: P.h * e.sc, r: Math.max(0.12, P.r * e.sc),
    });
  }
}
function splat(p, imp) {
  const b = p.blood; if (!b) return;
  if (imp > 4) decal(p.x, p.z, p.r * 0.5, p.r * rnd(1.2, 2.2), rnd(TAU), SP.SPLAT + ((Math.random() * 3) | 0), [b[0] * 0.3, b[1] * 0.3, b[2] * 0.3, 0.85], rnd(10, 18), 2);
  const n = Math.min(6, imp * 0.6) | 0;
  for (let i = 0; i < n; i++) emit(p.x, 0.1, p.z, rndS(2.5) + p.vx * 0.3, rnd(1.5, 4), rndS(2.5) + p.vz * 0.3, 0.5, 0.1, 0.04, [b[0], b[1], b[2], 1], [b[0] * 0.6, b[1] * 0.6, b[2] * 0.6, 0.6], -20, 0, SP.DOT, F.LIT | F.FLOOR);
  if (imp > 5) sfx('plop', p.x, p.z, Math.min(1, imp * 0.08));
}
// An explosion (or anything forceful) at x,z throws nearby parts again.
export function blastParts(x, z, radius, force) {
  for (const p of parts) {
    const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d > radius) continue;
    const k = (1 - d / radius) * force; p.rest = false; p.vx += dx / (d + 0.3) * k; p.vz += dz / (d + 0.3) * k; p.vy += k * 0.55 + 2.5;
    p.wx += rndS(12); p.wy += rndS(6); p.wz += rndS(12); p.age = Math.min(p.age, p.life - 5);
  }
}
export function updateParts(dt, pl) {
  for (const t of types) for (const P of t.parts) P.n = 0;
  const pv2 = pl ? pl.vx * pl.vx + pl.vz * pl.vz : 0;
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.age += dt;
    if (p.age > p.life) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
    if (!p.rest) {
      p.vy -= 30 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const wl = Math.hypot(p.wx, p.wy, p.wz);
      if (wl > 1e-3) { ax.set(p.wx / wl, p.wy / wl, p.wz / wl); dq.setFromAxisAngle(ax, wl * dt); p.q.premultiply(dq); }
      if (p.y < p.h) {
        p.y = p.h; const imp = -p.vy;
        if (imp > 2.4) {
          // bounce; ground friction turns the slide into a roll about the axis across the travel direction
          p.vy = imp * 0.36; p.vx *= 0.72; p.vz *= 0.72;
          p.wx = p.wx * 0.35 + (p.vz / p.r) * 0.55; p.wz = p.wz * 0.35 - (p.vx / p.r) * 0.55; p.wy *= 0.5;
          splat(p, imp);
        } else {
          p.vy = 0; const f = Math.exp(-dt * 6.5); p.vx *= f; p.vz *= f;
          const sp = Math.hypot(p.vx, p.vz); p.wx = p.wx * Math.exp(-dt * 5) + (p.vz / p.r) * dt * 4; p.wz = p.wz * Math.exp(-dt * 5) - (p.vx / p.r) * dt * 4; p.wy *= Math.exp(-dt * 8);
          if (sp < 0.3) { p.rest = true; p.wx = p.wy = p.wz = 0; }
        }
      } else if (p.blood && p.age < 1.8) {
        p.trail -= dt; if (p.trail <= 0) { p.trail = 0.04; const b = p.blood; emit(p.x, p.y, p.z, p.vx * 0.2 + rndS(0.4), p.vy * 0.2, p.vz * 0.2 + rndS(0.4), 0.5, p.r * 0.32, p.r * 0.08, [b[0], b[1], b[2], 0.95], [b[0] * 0.6, b[1] * 0.6, b[2] * 0.6, 0.5], -18, 0.5, SP.DOT, F.LIT | F.FLOOR); }
      }
      const c = collide(p.x, p.z, Math.min(0.5, p.r * 0.6));
      if (c.hit) { const nx = c.x - p.x, nz = c.z - p.z, nl = Math.hypot(nx, nz) || 1, vn = (p.vx * nx + p.vz * nz) / nl; if (vn < 0) { p.vx -= 1.5 * vn * nx / nl; p.vz -= 1.5 * vn * nz / nl; p.wy += rndS(6); } p.x = c.x; p.z = c.z; }
    } else if (pv2 > 6) {
      const dx = p.x - pl.x, dz = p.z - pl.z, d2 = dx * dx + dz * dz;
      if (d2 < 0.55) { const d = Math.sqrt(d2) || 0.1; p.rest = false; p.vx = pl.vx * 0.85 + dx / d * 2.5; p.vz = pl.vz * 0.85 + dz / d * 2.5; p.vy = rnd(1.8, 3.6); p.wx = rndS(9); p.wz = rndS(9); }
    }
    const im = p.P.mesh, n = p.P.n;
    if (n < im.instanceMatrix.count) { const k = Math.min(1, (p.life - p.age) * 0.9); pos.set(p.x, p.y - (1 - k) * (p.h + 0.25), p.z); scl.setScalar(p.sc); m4.compose(pos, p.q, scl); im.setMatrixAt(n, m4); p.P.n++; }
  }
  for (const t of types) for (const P of t.parts) { P.mesh.count = P.n; if (P.n) P.mesh.instanceMatrix.needsUpdate = true; }
}
