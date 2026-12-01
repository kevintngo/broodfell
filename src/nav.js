// A square map of the ground around a point, closed where there is rock or a prop. Flooding it outward from
// the middle gives the walking distance from there to every square it can reach. Two things use it:
// the autopilot, to find a route to a goal, and the creatures, to come round the rock toward the marine
// instead of pressing into it.
import { nearCols, caveOpen } from './world.js';

export const NV = 80, CS = 1.3;
const NN = NV * NV;
export function makeNav() {
  const blk = new Uint8Array(NN), dist = new Float32Array(NN).fill(1e9), from = new Int32Array(NN), done = new Uint8Array(NN), hN = new Int32Array(NN * 8), hF = new Float32Array(NN * 8), cols = [];
  let ox = 0, oz = 0, hn = 0;
  const push = (n, f) => { let i = hn++; while (i > 0) { const p = (i - 1) >> 1; if (hF[p] <= f) break; hN[i] = hN[p]; hF[i] = hF[p]; i = p; } hN[i] = n; hF[i] = f; };
  const pop = () => { const top = hN[0], n = hN[--hn], f = hF[hn]; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= hn) break; if (c + 1 < hn && hF[c + 1] < hF[c]) c++; if (hF[c] >= f) break; hN[i] = hN[c]; hF[i] = hF[c]; i = c; } hN[i] = n; hF[i] = f; return top; };
  const cellOf = (x, z) => { const cx = Math.floor((x - ox) / CS), cz = Math.floor((z - oz) / CS); return cx < 0 || cz < 0 || cx >= NV || cz >= NV ? -1 : cz * NV + cx; };
  const nav = {
    blk, dist, from, ready: false, cellOf,
    /** Flood from (px, pz). `margin` is how far from a prop a square must be to count as open. */
    flood(px, pz, margin = 0.85) {
      ox = px - NV * CS / 2; oz = pz - NV * CS / 2; blk.fill(0);
      nearCols(px, pz, NV * CS * 0.72, cols);
      for (const c of cols) {
        const r = c.r + margin, x0 = Math.max(0, ((c.x - r - ox) / CS) | 0), x1 = Math.min(NV - 1, ((c.x + r - ox) / CS) | 0), z0 = Math.max(0, ((c.z - r - oz) / CS) | 0), z1 = Math.min(NV - 1, ((c.z + r - oz) / CS) | 0);
        for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const qx = ox + (x + 0.5) * CS - c.x, qz = oz + (z + 0.5) * CS - c.z; if (qx * qx + qz * qz < r * r) blk[z * NV + x] = 1; }
      }
      for (let z = 0; z < NV; z++) for (let x = 0; x < NV; x++) if (caveOpen(ox + (x + 0.5) * CS, oz + (z + 0.5) * CS) < 0.014) blk[z * NV + x] = 1;
      const c = NV >> 1, s0 = c * NV + c; blk[s0] = 0; dist.fill(1e9); done.fill(0); dist[s0] = 0; from[s0] = -1; hn = 0; push(s0, 0);
      // The middle may sit somewhere the map calls closed (tight against rock or a wreck), so the open squares
      // right around it are starting points too; if there are none, look a little wider.
      for (let r = 2, open = 0; r <= 5 && !open; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const n = (c + j) * NV + c + i; if (n !== s0 && !blk[n]) { const d = Math.hypot(i, j); if (d < dist[n]) { dist[n] = d; from[n] = s0; push(n, d); } open++; } }
      while (hn) {
        const cur = pop(); if (done[cur]) continue; done[cur] = 1; const cx = cur % NV, cz = (cur / NV) | 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          if (!i && !j) continue; const nx = cx + i, nz = cz + j; if (nx < 0 || nz < 0 || nx >= NV || nz >= NV) continue; const n = nz * NV + nx; if (blk[n] || done[n]) continue;
          if (i && j && (blk[cz * NV + nx] || blk[nz * NV + cx])) continue;
          // squares that touch rock cost more, so routes keep to the middle of a tunnel
          let edge = 0; if (nx > 0 && blk[n - 1] || nx < NV - 1 && blk[n + 1] || nz > 0 && blk[n - NV] || nz < NV - 1 && blk[n + NV]) edge = 0.8;
          const ng = dist[cur] + (i && j ? 1.414 : 1) + edge; if (ng < dist[n] && hn < NN * 8 - 1) { dist[n] = ng; from[n] = cur; push(n, ng); }
        }
      }
      nav.ready = true;
    },
    cx: n => ox + (n % NV + 0.5) * CS, cz: n => oz + (((n / NV) | 0) + 0.5) * CS,
    /** The reachable square at a point, or the nearest reachable one within `reach` squares; -1 if none. */
    near(x, z, reach = 3) {
      const c = cellOf(x, z); if (c < 0) return -1; if (dist[c] < 1e9) return c;
      const cx = c % NV, cz = (c / NV) | 0; let best = -1, bd = 1e9;
      for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) { const nx = cx + i, nz = cz + j; if (nx < 0 || nz < 0 || nx >= NV || nz >= NV) continue; const n = nz * NV + nx, d = i * i + j * j; if (dist[n] < 1e9 && d < bd) { bd = d; best = n; } }
      return best;
    },
    /** The points of the shortest walk from the middle to a square. */
    route(cell) { const p = []; for (let n = cell; n >= 0; n = from[n]) p.push([nav.cx(n), nav.cz(n)]); return p.reverse(); },
    /** Which way to step from (x, z) to walk toward the middle: fills out[0..1] with a unit direction. False when it cannot tell. */
    toward(x, z, out) {
      const c = cellOf(x, z); if (c < 0) return false; const cx = c % NV, cz = (c / NV) | 0; let best = -1, bd = dist[c];
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { if (!i && !j) continue; const nx = cx + i, nz = cz + j; if (nx < 0 || nz < 0 || nx >= NV || nz >= NV) continue; const n = nz * NV + nx; if (dist[n] < bd) { bd = dist[n]; best = n; } }
      if (best < 0) return false; const dx = nav.cx(best) - x, dz = nav.cz(best) - z, l = Math.hypot(dx, dz) || 1; out[0] = dx / l; out[1] = dz / l; return true;
    },
  };
  return nav;
}
