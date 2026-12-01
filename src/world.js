// The endless world: zones (a jittered cell map, the same maths in JS and in the ground shader),
// the textured ground, scattered props with colliders, and the glow they throw.
import * as THREE from 'three';
import { G, hash2i, hashf, vnoise, mulberry, smooth, sat, lerp, clamp } from './core.js';
import { loadImageData, loadGLB, bakeMesh, fitGeometry } from './assets.js';
import { gfx, fxU, holdLight, releaseLight, HOLD } from './gfx.js';
import { beam, emit, initRubble, SP, F } from './fx.js';

export const CELL = 110, BLEND = 12, CH = 26;
const C = (r, g, b) => new THREE.Color(r, g, b);

// One entry per zone. Colours are linear RGB.
export const BIOMES = [
  { key: 'ash', dust: [0.36, 0.31, 0.27], dustK: 1.0, print: [0.21, 0.18, 0.16, 0.42], name: 'Ashfall Wastes', sub: 'Burnt colony perimeter', fog: C(0.055, 0.028, 0.02), fogDen: 0.011, sky: C(0.42, 0.26, 0.2), gnd: C(0.16, 0.06, 0.03), hemi: 0.42, moon: C(1.0, 0.62, 0.45), moonI: 0.55, tint: C(1.06, 0.98, 0.92), lift: C(0.03, 0.012, 0.0), mote: C(3.0, 0.9, 0.15), moteKind: 0, wet: 0.0, blood: C(0.55, 0.16, 0.02), spark: C(4, 1.4, 0.3) },
  { key: 'fungal', dust: [0.16, 0.25, 0.2], dustK: 0.5, print: [0.012, 0.022, 0.016, 0.6], name: 'Spore Hollow', sub: 'Glowing marsh', fog: C(0.012, 0.045, 0.04), fogDen: 0.014, sky: C(0.14, 0.4, 0.36), gnd: C(0.02, 0.09, 0.05), hemi: 0.4, moon: C(0.45, 0.9, 0.8), moonI: 0.42, tint: C(0.94, 1.05, 1.0), lift: C(0.0, 0.02, 0.018), mote: C(0.4, 2.6, 1.6), moteKind: 1, wet: 0.5, blood: C(0.25, 0.5, 0.05), spark: C(0.5, 3.5, 1.5) },
  { key: 'crystal', dust: [0.27, 0.25, 0.44], dustK: 0.9, print: [0.2, 0.19, 0.34, 0.4], name: 'Glass Rift', sub: 'Crystal desert', fog: C(0.035, 0.018, 0.07), fogDen: 0.011, sky: C(0.3, 0.22, 0.6), gnd: C(0.08, 0.03, 0.14), hemi: 0.45, moon: C(0.7, 0.6, 1.0), moonI: 0.6, tint: C(1.0, 0.96, 1.07), lift: C(0.015, 0.0, 0.03), mote: C(2.4, 0.5, 3.0), moteKind: 2, wet: 0.08, blood: C(0.4, 0.05, 0.5), spark: C(3.5, 0.8, 4) },
  { key: 'hive', dust: [0.24, 0.17, 0.19], dustK: 0.35, print: [0.05, 0.025, 0.035, 0.5], name: 'The Brood', sub: 'Hive tunnels', fog: C(0.04, 0.022, 0.034), fogDen: 0.016, sky: C(0.36, 0.25, 0.33), gnd: C(0.11, 0.06, 0.08), hemi: 0.5, moon: C(0.82, 0.64, 0.72), moonI: 0.56, tint: C(1.02, 0.97, 0.99), lift: C(0.012, 0.004, 0.012), mote: C(2.6, 1.6, 0.3), moteKind: 1, wet: 0.18, blood: C(0.5, 0.02, 0.02), spark: C(4, 2.2, 0.4) },
  { key: 'frost', dust: [0.72, 0.8, 0.9], dustK: 1.25, print: [0.09, 0.13, 0.22, 0.55], name: 'Rimefield', sub: 'Frozen graveyard', fog: C(0.03, 0.055, 0.075), fogDen: 0.014, sky: C(0.36, 0.5, 0.68), gnd: C(0.1, 0.14, 0.2), hemi: 0.55, moon: C(0.65, 0.82, 1.0), moonI: 0.7, tint: C(0.95, 1.0, 1.07), lift: C(0.0, 0.012, 0.03), mote: C(1.6, 2.2, 2.8), moteKind: 3, wet: 0.22, blood: C(0.12, 0.3, 0.5), spark: C(1.2, 3, 4) },
];

// ---- zone map (mirrored in GLSL below) -------------------------------------------------------------
const biomeOf = (cx, cz) => (cx === 0 && cz === 0 ? 0 : hash2i(cx, cz, G.seed + 7) % 5);
const _b = { id: 0, id2: 0, w: 1 };
// The colour a footprint leaves in a zone: pale scuffed dust on dark ground, a dark dent in snow.
export const tread = id => { const Z = BIOMES[id] || BIOMES[0], d = Z.dust; return Z.key === 'frost' ? [d[0] * 0.3, d[1] * 0.33, d[2] * 0.4, 0.72] : [Math.min(0.75, d[0] * 1.45 + 0.05), Math.min(0.75, d[1] * 1.45 + 0.05), Math.min(0.75, d[2] * 1.45 + 0.05), 0.62]; };
export function biomeAt(x, z, out = _b) {
  const S = G.seed;
  const qx = x + (vnoise(x / 37, z / 37, S + 11) - 0.5) * 30 + (vnoise(x / 9, z / 9, S + 31) - 0.5) * 6;
  const qz = z + (vnoise(x / 37, z / 37, S + 23) - 0.5) * 30 + (vnoise(x / 9, z / 9, S + 47) - 0.5) * 6;
  const icx = Math.floor(qx / CELL), icz = Math.floor(qz / CELL);
  let d1 = 1e9, d2 = 1e9, id1 = 0, id2 = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = icx + i, cz = icz + j;
    const sx = (cx + 0.15 + 0.7 * hashf(cx, cz, S + 1)) * CELL, sz = (cz + 0.15 + 0.7 * hashf(cx, cz, S + 2)) * CELL;
    const d = Math.hypot(qx - sx, qz - sz), b = biomeOf(cx, cz);
    if (d < d1) { d2 = d1; id2 = id1; d1 = d; id1 = b; } else if (d < d2) { d2 = d; id2 = b; }
  }
  const d0 = Math.hypot(qx, qz) * 0.55; if (d0 < d1) { d2 = d1; id2 = id1; d1 = d0; id1 = 0; } else if (d0 < d2) { d2 = d0; id2 = 0; }
  out.id = id1; out.id2 = id2; out.w = id1 === id2 ? 1 : smooth(0, BLEND, d2 - d1);
  return out;
}
// How open the ground is at a point: above zero is floor, below is solid rock. Two webs of winding
// tunnels (the mid-level lines of two noise fields) joined by wider chambers, and a clearing at the landing.
export function caveOpen(x, z) {
  const S = G.seed, d0 = Math.hypot(x, z); if (d0 < 13) return 0.05;
  const a = Math.abs(vnoise(x / 46, z / 46, S + 201) - 0.5), b = Math.abs(vnoise(x / 46 + 17.3, z / 46 - 9.1, S + 203) - 0.5);
  const room = (vnoise(x / 58, z / 58, S + 207) - 0.64) * 0.9;
  return Math.max(0.07 - Math.min(a, b), room, (17 - d0) * 0.01);
}
const HASH_GLSL = /* glsl */`
uniform int uSeed;
uint hash2i(ivec2 p, uint seed){ uint h = (uint(p.x) * 0x27d4eb2du) ^ (uint(p.y) * 0x165667b1u) ^ seed; h = (h ^ (h >> 15u)) * 0x85ebca6bu; h = (h ^ (h >> 13u)) * 0xc2b2ae35u; h ^= h >> 16u; return h; }
float hashf(ivec2 p, uint seed){ return float(hash2i(p, seed) >> 8u) / 16777216.0; }
float vnoise(vec2 p, uint s){ vec2 f = floor(p); ivec2 i = ivec2(f); vec2 u = p - f; u = u * u * (3.0 - 2.0 * u);
  float a = hashf(i, s), b = hashf(i + ivec2(1, 0), s), c = hashf(i + ivec2(0, 1), s), d = hashf(i + ivec2(1, 1), s);
  return a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y; }
float caveOpen(vec2 p){
  uint S = uint(uSeed); float d0 = length(p); if (d0 < 13.0) return 0.05;
  float a = abs(vnoise(p / 46.0, S + 201u) - 0.5), b = abs(vnoise(p / 46.0 + vec2(17.3, -9.1), S + 203u) - 0.5);
  float room = (vnoise(p / 58.0, S + 207u) - 0.64) * 0.9;
  return max(max(0.07 - min(a, b), room), (17.0 - d0) * 0.01);
}
int biomeOf(ivec2 c, uint S){ if (c.x == 0 && c.y == 0) return 0; return int(hash2i(c, S + 7u) % 5u); }
void biomeAt(vec2 p, out int id1, out int id2, out float w){
  uint S = uint(uSeed);
  vec2 q = p + (vec2(vnoise(p / 37.0, S + 11u), vnoise(p / 37.0, S + 23u)) - 0.5) * 30.0 + (vec2(vnoise(p / 9.0, S + 31u), vnoise(p / 9.0, S + 47u)) - 0.5) * 6.0;
  ivec2 ic = ivec2(floor(q / ${CELL}.0)); float d1 = 1e9, d2 = 1e9; id1 = 0; id2 = 0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    ivec2 cc = ic + ivec2(i, j);
    vec2 site = (vec2(cc) + 0.15 + 0.7 * vec2(hashf(cc, S + 1u), hashf(cc, S + 2u))) * ${CELL}.0;
    float d = distance(q, site); int b = biomeOf(cc, S);
    if (d < d1) { d2 = d1; id2 = id1; d1 = d; id1 = b; } else if (d < d2) { d2 = d; id2 = b; }
  }
  float d0 = length(q) * 0.55; if (d0 < d1) { d2 = d1; id2 = id1; d1 = d0; id1 = 0; } else if (d0 < d2) { d2 = d0; id2 = 0; }
  w = id1 == id2 ? 1.0 : smoothstep(0.0, ${BLEND}.0, d2 - d1);
}`;

// ---- ground textures --------------------------------------------------------------------------------
// layer = zone*2 + variant. em: [wr,wg,wb,t0,t1] picks the glowing texels; rough: [base, range]; nrm: bump strength.
const LAYERS = [
  { n: 'g_ash_a', em: [1, 0, -1.5, 0.2, 0.5], rough: [0.9, 0.2], nrm: 5 }, { n: 'g_ash_b', em: null, rough: [0.97, 0.1], nrm: 4 },
  { n: 'g_fungal_a', em: [-1, 0, 1, 0.14, 0.34], rough: [0.5, 0.6], nrm: 4.5 }, { n: 'g_fungal_b', em: [-1, 0, 1, 0.3, 0.5], rough: [0.75, 0.4], nrm: 4.5 },
  { n: 'g_crystal_a', em: [1, -1, 0, 0.09, 0.2], rough: [0.7, 0.5], nrm: 4 }, { n: 'g_crystal_b', em: [1, -1, 0, 0.3, 0.6], rough: [0.3, 0.5], nrm: 4.5 },
  { n: 'g_hive_a', em: [0.5, 0.2, 0.2, 0.34, 0.6], rough: [0.38, 0.5], nrm: 5 }, { n: 'g_hive_b', em: [0.5, 0.2, 0.2, 0.3, 0.55], rough: [0.42, 0.5], nrm: 5 },
  { n: 'g_frost_a', em: [-1, 0, 1, 0.3, 0.52], rough: [0.28, 0.6], nrm: 3.5 }, { n: 'g_frost_b', em: null, rough: [0.8, 0.3], nrm: 3.5 },
];
const FALLBACK = [[60, 50, 46], [70, 66, 64], [30, 44, 26], [20, 70, 56], [44, 46, 86], [30, 24, 40], [110, 24, 20], [80, 30, 50], [110, 160, 190], [130, 140, 160]];
const TS = 1024;
export const groundTex = { alb: null, nrm: null };
async function buildGroundTextures(onStep) {
  const L = LAYERS.length, N = TS * TS;
  const alb = new Uint8Array(N * 4 * L), nrm = new Uint8Array(N * 4 * L);
  const h = new Float32Array(N), mk = new Float32Array(N);
  for (let li = 0; li < L; li++) {
    const lay = LAYERS[li]; const img = await loadImageData(lay.n + '.jpg', TS);
    const A = alb.subarray(li * N * 4, (li + 1) * N * 4), Nm = nrm.subarray(li * N * 4, (li + 1) * N * 4);
    const rng = mulberry(li * 977 + 5);
    const src = img ? img.data : null, half = TS >> 1, Bd = 170, fb = FALLBACK[li];
    for (let y = 0; y < TS; y++) {
      const wy = smooth(0, 1, Math.min(y, TS - 1 - y) / Bd);
      for (let x = 0; x < TS; x++) {
        const i = (y * TS + x) * 4; let r, g, b;
        if (src) {
          const m = 1 - smooth(0, 1, Math.min(x, TS - 1 - x) / Bd) * wy;
          const o = (((y + half) % TS) * TS + ((x + half) % TS)) * 4;
          r = src[i] + (src[o] - src[i]) * m; g = src[i + 1] + (src[o + 1] - src[i + 1]) * m; b = src[i + 2] + (src[o + 2] - src[i + 2]) * m;
        } else { const k = 0.7 + rng() * 0.6; r = fb[0] * k; g = fb[1] * k; b = fb[2] * k; }
        const rf = r / 255, gf = g / 255, bf = b / 255;
        let e = 0; if (lay.em) { const s = rf * lay.em[0] + gf * lay.em[1] + bf * lay.em[2]; e = smooth(lay.em[3], lay.em[4], s); }
        const lum = 0.3 * rf + 0.59 * gf + 0.11 * bf, p = y * TS + x;
        h[p] = lum - e * 0.5; mk[p] = e;
        A[i] = r; A[i + 1] = g; A[i + 2] = b; A[i + 3] = clamp(h[p] * 255, 0, 255);
      }
    }
    const M = TS - 1, st = lay.nrm;
    for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
      const p = y * TS + x, i = p * 4, r0 = y * TS, c0 = x;
      const dx = (h[r0 + ((x + 1) & M)] - h[r0 + ((x - 1) & M)]) + 0.6 * (h[r0 + ((x + 3) & M)] - h[r0 + ((x - 3) & M)]);
      const dy = (h[((y + 1) & M) * TS + c0] - h[((y - 1) & M) * TS + c0]) + 0.6 * (h[((y + 3) & M) * TS + c0] - h[((y - 3) & M) * TS + c0]);
      let nx = -dx * st, ny = -dy * st; const il = 1 / Math.sqrt(nx * nx + ny * ny + 1); nx *= il; ny *= il;
      Nm[i] = nx * 127.5 + 127.5; Nm[i + 1] = ny * 127.5 + 127.5;
      Nm[i + 2] = clamp((lay.rough[0] + (0.5 - h[p]) * lay.rough[1]) * 255, 8, 255); Nm[i + 3] = mk[p] * 255;
    }
    if (onStep) onStep((li + 1) / L);
    await new Promise(r => setTimeout(r, 0));
  }
  const mk2 = (data, srgb) => {
    const t = new THREE.DataArrayTexture(data, TS, TS, L); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true;
    t.anisotropy = Math.min(8, gfx.renderer.capabilities.getMaxAnisotropy()); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
  };
  groundTex.alb = mk2(alb, true); groundTex.nrm = mk2(nrm, false);
}

// per-zone ground glow colour (rgb) and strength, and the wetness
const EMC = [[2.6, 0.75, 0.12, 1.5], [0.25, 1.6, 1.1, 0.9], [1.6, 0.4, 2.2, 0.55], [1.5, 0.25, 0.12, 0.1], [0.3, 1.3, 1.9, 0.45]];
export const groundU = {
  uAlb: { value: null }, uNrm: { value: null }, uSeed: { value: 0 }, uTime: fxU.uTime,
  uEmC: { value: EMC.map(e => new THREE.Vector4(...e)) },
  // per zone: a tint for the floor, and how much of its colour is drained. The hive's raw-flesh floor is drained most.
  uDes: { value: [[0.9, 0.94, 1, 0.42], [1, 1, 1, 0.22], [0.72, 0.72, 0.8, 0.5], [0.6, 0.6, 0.72, 0.72], [0.9, 0.9, 0.94, 0.25]].map(e => new THREE.Vector4(...e)) }, uWet: { value: BIOMES.map(b => b.wet) },
  uTriScale: { value: 0.16 },
};
const GROUND_PARS = /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray uAlb; uniform sampler2DArray uNrm; uniform float uTime; uniform vec4 uEmC[5]; uniform vec4 uDes[5]; uniform float uWet[5];
varying vec3 vGW;
${HASH_GLSL}
void zoneSample(int id, vec2 p, float mixN, float pud, out vec3 alb, out vec3 nrm, out float rough, out vec3 em, out float hgt){
  float la = float(id * 2);
  vec2 ua = p * 0.105, ub = vec2(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8) * 0.093 + 0.37;
  vec4 a = texture(uAlb, vec3(ua, la), 0.9), an = texture(uNrm, vec3(ua, la), 0.6);
  vec4 b = texture(uAlb, vec3(ub, la + 1.0), 0.9), bn = texture(uNrm, vec3(ub, la + 1.0), 0.6);
  float m = clamp((mixN - 0.5) * 5.0 + 0.5 + (b.a - a.a) * 1.2, 0.0, 1.0);
  vec2 na = an.xy * 2.0 - 1.0, nb = bn.xy * 2.0 - 1.0; nb = vec2(nb.x * 0.8 + nb.y * 0.6, -nb.x * 0.6 + nb.y * 0.8);
  vec4 c = mix(a, b, m); vec2 n2 = mix(na, nb, m) * 0.7; rough = mix(an.b, bn.b, m); float e = mix(an.a, bn.a, m);
  // glowing seams only in scattered patches, so the floor stays a floor
  e *= 0.12 + 0.88 * smoothstep(0.52, 0.74, mixN * 0.6 + pud * 0.4);
  c.rgb = mix(c.rgb, vec3(dot(c.rgb, vec3(0.33))), uDes[id].a) * uDes[id].rgb;
  hgt = c.a;
  float wet = uWet[id] * smoothstep(0.42, 0.62, pud + (0.5 - c.a) * 0.5);
  alb = c.rgb * mix(1.0, 0.45, wet); n2 *= 1.0 - wet * 0.85; rough = mix(rough, 0.07, wet);
  nrm = normalize(vec3(n2.x, sqrt(max(0.05, 1.0 - dot(n2, n2))), n2.y));
  float pulse = 0.72 + 0.28 * sin(uTime * 1.3 + p.x * 0.35 + sin(p.y * 0.4 + uTime * 0.6) * 2.0);
  em = uEmC[id].rgb * uEmC[id].a * e * pulse * (1.0 - wet * 0.5) * 0.5;
}`;
const GROUND_MAIN = /* glsl */`
vec3 gAlb, gN, gEm; float gRough;
{
  vec2 p = vGW.xz; int id1, id2; float w;
  biomeAt(p, id1, id2, w);
  uint S = uint(uSeed);
  float mixN = vnoise(p / 11.0, S + 61u) * 0.7 + vnoise(p / 2.7, S + 67u) * 0.3;
  float pud = vnoise(p / 5.5, S + 71u) * 0.75 + vnoise(p / 1.7, S + 73u) * 0.25;
  vec3 a1, n1, e1; float r1, h1; zoneSample(id1, p, mixN, pud, a1, n1, r1, e1, h1);
  gAlb = a1; gN = n1; gEm = e1; gRough = r1;
  if (w < 0.999) {
    vec3 a2, n2, e2; float r2, h2; zoneSample(id2, p, mixN, pud, a2, n2, r2, e2, h2);
    float sgn = id1 < id2 ? 1.0 : -1.0;
    float k = clamp(0.5 + 0.5 * w + ((h1 - h2) * 0.6 + sgn * (vnoise(p / 1.3, S + 83u) - 0.5) * 0.45) * (1.0 - w), 0.0, 1.0);
    k = smoothstep(0.3, 0.7, k);
    gAlb = mix(a2, a1, k); gN = normalize(mix(n2, n1, k)); gEm = mix(e2, e1, k); gRough = mix(r2, r1, k);
  }
  gAlb *= 0.62;
  { float co = caveOpen(p); float wall = 1.0 - smoothstep(-0.012, 0.004, co); gAlb *= mix(mix(0.42, 1.0, smoothstep(0.0, 0.05, co)), 0.07, wall); gEm *= 1.0 - wall; { float band = smoothstep(-0.002, 0.002, co) * (1.0 - smoothstep(0.003, 0.012, co)); float ln = vnoise(p / 1.3, S + 91u) * (0.3 + 0.7 * vnoise(p / 7.5, S + 93u)); gEm += uEmC[id1].rgb * band * smoothstep(0.3, 0.6, ln) * 0.2 * (0.8 + 0.2 * sin(uTime * 0.9 + p.x * 0.7 + p.y * 0.5)); } gRough = mix(gRough, 1.0, wall); gN = normalize(mix(gN, vec3(0.0, 1.0, 0.0), wall * 0.7)); }
  diffuseColor.rgb = gAlb;
}`;
function makeGroundMaterial() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, groundU);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GROUND_PARS)
      .replace('#include <map_fragment>', GROUND_MAIN)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.0;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = gEm;');
  };
  mat.customProgramCacheKey = () => 'ground';
  return mat;
}

// A material that wraps a zone's ground texture around a mesh from three sides (rocks, boulders).
// `floor`: a zone's [tint r, g, b, how much colour is drained], to colour the mesh exactly as the floor of that zone is.
function makeTriMaterial(layer, tint, floor = null) {
  const mat = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.9, metalness: 0 });
  const u = { uAlb: groundU.uAlb, uNrm: groundU.uNrm, uLayer: { value: layer }, uTriScale: groundU.uTriScale, uFloor: { value: floor || new THREE.Vector4(1, 1, 1, 0) } };
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGW; varying vec3 vWN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec4 wp = vec4(transformed, 1.0); vec3 wn = objectNormal;
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp; wn = mat3(instanceMatrix) * wn;
        #endif
        vGW = (modelMatrix * wp).xyz; vWN = normalize(mat3(modelMatrix) * wn); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      precision highp sampler2DArray; uniform sampler2DArray uAlb; uniform sampler2DArray uNrm; uniform float uLayer; uniform float uTriScale; uniform vec4 uFloor; varying vec3 vGW; varying vec3 vWN;`)
      .replace('#include <map_fragment>', `
      vec3 tbw = pow(abs(normalize(vWN)), vec3(4.0)); tbw /= (tbw.x + tbw.y + tbw.z); vec3 tp = vGW * uTriScale;
      vec4 tc = texture(uAlb, vec3(tp.zy, uLayer)) * tbw.x + texture(uAlb, vec3(tp.xz, uLayer)) * tbw.y + texture(uAlb, vec3(tp.xy, uLayer)) * tbw.z;
      vec4 tn = texture(uNrm, vec3(tp.zy, uLayer)) * tbw.x + texture(uNrm, vec3(tp.xz, uLayer)) * tbw.y + texture(uNrm, vec3(tp.xy, uLayer)) * tbw.z;
      ${floor ? 'diffuseColor.rgb *= mix(tc.rgb, vec3(dot(tc.rgb, vec3(0.33))), uFloor.a) * uFloor.rgb * 0.62;' : 'diffuseColor.rgb *= tc.rgb * (0.55 + tc.a * 0.9);'}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(tn.b + 0.1, 0.1, 1.0);');
  };
  mat.customProgramCacheKey = () => floor ? 'tri-floor' : 'tri';
  return mat;
}

// Makes the bright, saturated parts of a baked colour texture glow (lava seams, spore sacs, eyes).
export const rimU = { value: new THREE.Color(0.2, 0.25, 0.35) };
export function glowify(mat, t0, t1, strength, pulse = 0.15, rim = false, self = 0) {
  const u = { uEmA: { value: new THREE.Vector4(t0, t1, strength, pulse) }, uTime: fxU.uTime, uRim: rimU, uSelf: { value: self } };
  mat.userData.glowU = u;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uEmA; uniform float uTime; uniform float uSelf;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 c0 = diffuseColor.rgb; float mx = max(c0.r, max(c0.g, c0.b)), mn = min(c0.r, min(c0.g, c0.b));
        float gl = smoothstep(uEmA.x, uEmA.y, (mx - mn) * mx * 2.0);
        totalEmissiveRadiance += c0 * gl * uEmA.z * (1.0 + uEmA.w * sin(uTime * 2.3)) + c0 * uSelf; diffuseColor.rgb *= 1.0 - gl * 0.5; }`);
    if (rim) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      { float rm = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.6);
        outgoingLight += uRim * rm * (0.35 + 0.65 * clamp(normalize((vec4(normal, 0.0) * viewMatrix).xyz).y * 0.5 + 0.6, 0.0, 1.0)); }
      #include <opaque_fragment>`).replace('#include <common>', '#include <common>\nuniform vec3 uRim;');
  };
  return mat;
}

// ---- props -------------------------------------------------------------------------------------------
// size: longest horizontal side in metres [min,max]; col: collider radius as a share of that size (or
// 'long' for three circles along the long side); glow: [r,g,b, pool radius, light strength, height share].
const PROP_DEFS = {
  ash_rock: { size: [3.2, 5.6], col: 0.38, em: [0.45, 0.9, 3.2], glow: [1, 0.35, 0.06, 4.5, 26, 0.3] },
  ash_tree: { size: [2.8, 4.4], col: 0.13, em: [0.45, 0.9, 2.4] },
  ash_wreck: { size: [7, 8], col: 'long', em: [0.95, 1.3, 6], solid: true },
  fungal_shroom: { size: [4, 6.5], col: 0.1, em: [0.4, 0.85, 3.4], glow: [0.1, 1, 0.7, 6.5, 34, 0.6] },
  fungal_pods: { size: [2.4, 3.4], col: 0.4, em: [0.3, 0.75, 2.4], glow: [0.6, 1, 0.1, 5, 26, 0.5], hp: 70, burst: 'spore' },
  crystal_cluster: { size: [2.8, 5.2], col: 0.36, em: [0.35, 0.85, 3.0], glow: [0.9, 0.2, 1, 6, 34, 0.5] },
  crystal_shard: { size: [3.2, 5.6], col: 0.3, em: [0.45, 0.9, 3.4], glow: [1, 0.1, 0.6, 3.5, 14, 0.3] },
  hive_rib: { size: [4.5, 7.5], col: 'long', em: [2, 3, 0], tone: [0.5, 0.56, 0.62] },
  hive_eggs: { size: [2.2, 3.2], col: 0.42, em: [0.3, 0.75, 2.2], glow: [1, 0.6, 0.1, 5, 26, 0.5], hp: 70, burst: 'egg' },
  frost_container: { size: [6.5, 7.5], col: 'long', em: [0.95, 1.3, 6], solid: true },
  frost_spikes: { size: [2.8, 4.8], col: 0.36, em: [0.75, 1.15, 2.2], glow: [0.2, 0.9, 1, 5.5, 28, 0.4] },
  dropship: { size: [14, 14], col: 'long', em: [0.95, 1.3, 4], solid: true },
};
// what grows where: [prop, weight]
// the small glowing thing each zone grows at the foot of its walls: [prop, smallest, largest (metres)]
const LAMP = [['ash_rock', 1.0, 1.7], ['fungal_shroom', 1.5, 2.8], ['crystal_shard', 1.2, 2.2], ['hive_eggs', 1.0, 1.6], ['frost_spikes', 1.2, 2.1]];
const SCATTER = [
  [['ash_rock', 5], ['ash_tree', 6], ['ash_wreck', 1.2]],
  [['fungal_shroom', 6], ['fungal_pods', 4]],
  [['crystal_cluster', 6], ['crystal_shard', 5]],
  [['hive_rib', 4], ['hive_eggs', 6]],
  [['frost_spikes', 6], ['frost_container', 1.6]],
];
export const world = { props: {}, rocks: [], chunks: new Map(), active: [], ccx: 1e9, ccz: 1e9, glows: [], ready: false, yaw: {}, items: [], itemMesh: {} };
// things worth walking to: [colour, light strength]
export const ITEMS = { cell: [[0.2, 0.85, 1.0], 20], med: [[0.25, 1.0, 0.4], 18], over: [[1.0, 0.55, 0.1], 22], relic: [[0.75, 0.35, 1.0], 24] };
// what each zone builds its walls and nests from: [wall, inside, big]
const SITE = [['ash_rock', 'ash_tree', 'ash_wreck'], ['fungal_pods', 'fungal_shroom', 'fungal_shroom'], ['crystal_shard', 'crystal_cluster', 'crystal_cluster'], ['hive_rib', 'hive_eggs', 'hive_eggs'], ['frost_spikes', 'frost_container', 'frost_container']];
const PCAP = 300, RCAP = 400;
const dummy = new THREE.Object3D();

function rockGeometry() {
  const g0 = new THREE.IcosahedronGeometry(1, 1); const p = g0.attributes.position; const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = hashf(Math.round(v.x * 50), Math.round(v.y * 50 + v.z * 31), 91) * 0.55;
    v.multiplyScalar(0.7 + n); v.y = Math.max(-0.2, v.y * 0.62) + 0.14;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  const g = g0.index ? g0.toNonIndexed() : g0; g.computeVertexNormals(); return g;
}

export async function initWorld(onStep) {
  await buildGroundTextures(p => onStep && onStep(p * 0.6));
  groundU.uAlb.value = groundTex.alb; groundU.uNrm.value = groundTex.nrm; groundU.uSeed.value = G.seed;
  const ground = world.ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300, 1, 1).rotateX(-Math.PI / 2), makeGroundMaterial());
  ground.receiveShadow = true; ground.frustumCulled = false; G.scene.add(ground);

  const keys = Object.keys(PROP_DEFS); let done = 0;
  await Promise.all(keys.map(async k => {
    const def = PROP_DEFS[k]; const gltf = await loadGLB('p_' + k + '.glb'); done++;
    if (onStep) onStep(0.6 + 0.4 * done / keys.length);
    if (!gltf) return;
    const bk = bakeMesh(gltf); if (!bk) return;
    const ext = fitGeometry(bk.geometry, { size: 1, yaw: world.yaw[k] || 0 });
    const mat = bk.material; mat.envMapIntensity = 0.6; mat.color.setScalar(0.62); mat.metalness = Math.min(mat.metalness, 0.4);
    if (mat.map) mat.map.anisotropy = 4;
    glowify(mat, def.em[0], def.em[1], def.em[2]); if (def.tone) mat.color.setRGB(def.tone[0], def.tone[1], def.tone[2]);
    const im = new THREE.InstancedMesh(bk.geometry, mat, k === 'dropship' ? 2 : PCAP);
    im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; im.count = 0;
    G.scene.add(im);
    world.props[k] = { def, im, ext, key: k, tinted: k === 'ash_rock' }; if (k === 'ash_rock') im.setColorAt(0, new THREE.Color(1, 1, 1));
  }));
  const rg = rockGeometry();
  for (let b = 0; b < 5; b++) {
    const im = new THREE.InstancedMesh(rg, makeTriMaterial(b * 2, new THREE.Color(1, 1, 1)), RCAP);
    im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; im.count = 0; G.scene.add(im); world.rocks.push(im);
  }
  // the slabs a blast heaves out of the floor wear the same floor (fx.js, "broken ground")
  initRubble([0, 1, 2, 3, 4].map(b => makeTriMaterial(b * 2, new THREE.Color(1.12, 1.12, 1.12), groundU.uDes.value[b])));
  // pools of light on the ground under glowing props
  const gc = document.createElement('canvas'); gc.width = gc.height = 128; const g2 = gc.getContext('2d');
  const gr = g2.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.42)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g2.fillStyle = gr; g2.fillRect(0, 0, 128, 128);
  const gt = new THREE.CanvasTexture(gc);
  const gm = new THREE.MeshBasicMaterial({ map: gt, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const pool = world.pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), gm, 160);
  pool.frustumCulled = false; pool.count = 0; pool.renderOrder = 2; G.scene.add(pool);
  // glowing pickups
  const ig = { cell: new THREE.IcosahedronGeometry(0.34, 0), med: new THREE.BoxGeometry(0.46, 0.46, 0.46), over: new THREE.OctahedronGeometry(0.36, 0).scale(0.75, 1.5, 0.75), relic: new THREE.TorusKnotGeometry(0.24, 0.085, 48, 8) };
  for (const k in ITEMS) { const c = ITEMS[k][0]; const im = new THREE.InstancedMesh(ig[k], new THREE.MeshStandardMaterial({ color: 0x050608, emissive: new THREE.Color(c[0] * 3.2, c[1] * 3.2, c[2] * 3.2), roughness: 0.3 }), 40); im.frustumCulled = false; im.count = 0; G.scene.add(im); world.itemMesh[k] = im; }
  world.ready = true;
}
export function takeItem(it) { it.taken = true; refreshProps(); }

// wall rock per zone: [prop, tint]. Ash rock stands in where a zone has no wall piece of its own.
// what lines the tunnels: [prop, tint] and, optionally, a second prop and how often it stands in. The hive is
// mostly dark rock with the odd rib showing, rather than wall-to-wall flesh.
const WALL = [['ash_rock', null], ['ash_rock', [0.5, 0.85, 0.6]], ['crystal_shard', null], ['ash_rock', [0.5, 0.4, 0.5], 'hive_rib', 0.16], ['frost_spikes', null]];
function genChunk(cx, cz) {
  const rng = mulberry(hash2i(cx, cz, G.seed + 99)); const ch = { cx, cz, props: [], rocks: [], cols: [], items: [], lairs: [], spawned: false };
  const b = {};
  const mk = (key, x, z, rot, sc0, biome, solid, tint, fixed) => {
    const P = world.props[key]; if (!P) return null; const def = P.def, size = fixed || lerp(def.size[0], def.size[1], sc0);
    const pr = { key, x, z, rot, size, hp: solid ? (def.hp || 0) : 0, dead: false, cols: [], biome, tilt: (rng() - 0.5) * 0.08, tint };
    pr.rad = Math.max((def.col === 'long' ? 0.4 : def.col) * size, size * 0.3);
    if (solid) {
      for (const q of ch.props) if (q.cols.length && Math.hypot(q.x - x, q.z - z) < q.rad + pr.rad + 1.4) return null;
      if (def.col === 'long') {
        // a long thing (a wreck, a container, a rib) is three circles along its length, not one in the middle
        const lx = P.ext.hx >= P.ext.hz, hl = (lx ? P.ext.hx : P.ext.hz) * size, hs = Math.max(0.45, (lx ? P.ext.hz : P.ext.hx) * size * 0.85), m = Math.max(0, hl - hs), c = Math.cos(rot), s = Math.sin(rot);
        for (const k of [-1, 0, 1]) { const o = k * m, ox = lx ? o : 0, oz = lx ? 0 : o; pr.cols.push({ x: x + ox * c + oz * s, z: z - ox * s + oz * c, r: hs, p: pr }); }
        pr.rad = hl;
      } else pr.cols.push({ x, z, r: def.col * size, p: pr });
      ch.cols.push(...pr.cols);
    }
    ch.props.push(pr); return pr;
  };
  // rock lining the tunnels: a row of wall pieces just inside the solid side of every edge
  const step = 2.5;
  for (let j = 0; j < CH / step; j++) for (let i = 0; i < CH / step; i++) {
    const x = cx * CH + (i + 0.2 + rng() * 0.6) * step, z = cz * CH + (j + 0.2 + rng() * 0.6) * step, o = caveOpen(x, z);
    if (o > -0.01 || o < -0.085) continue;
    // how many metres of rock lie between this spot and where a body can stand: the piece is sized to end there,
    // so nothing that walks the tunnel passes through it
    const gr = Math.hypot(caveOpen(x + 0.5, z) - caveOpen(x - 0.5, z), caveOpen(x, z + 0.5) - caveOpen(x, z - 0.5)) || 1e-4, room = (0.004 - o) / gr * 2.3;
    if (room < 1.1) continue;
    biomeAt(x, z, b); const id = rng() < b.w * 0.5 + 0.5 ? b.id : b.id2, W = WALL[id];
    const alt = W[2] && rng() < W[3], wk = alt ? W[2] : W[0], wd = world.props[wk] && world.props[wk].def; if (!wd) continue;
    mk(wk, x, z, rng() * 6.283, 0, id, false, alt ? null : W[1], Math.min(lerp(wd.size[0], wd.size[1], 0.1 + rng() * 0.7), room));
  }
  // light that belongs there: small glowing growths, crystals and embers at the foot of the walls
  for (let t = 0, made = 0; t < 26 && made < 4; t++) {
    const x = (cx + rng()) * CH, z = (cz + rng()) * CH, o = caveOpen(x, z); if (o < -0.003 || o > 0.012 || Math.hypot(x, z) < 9) continue;
    if (ch.props.some(p => p.lamp && Math.hypot(p.x - x, p.z - z) < 7)) continue;
    biomeAt(x, z, b); const L = LAMP[b.id], pr = mk(L[0], x, z, rng() * 6.283, 0, b.id, false, null, L[1] + rng() * (L[2] - L[1])); if (pr) { pr.lamp = true; pr.cols.push({ x, z, r: Math.max(0.35, pr.size * 0.3), p: pr }); ch.cols.push(pr.cols[0]); made++; }   // solid: nobody walks through it
  }
  const free = (x, z, m) => caveOpen(x, z) > m && Math.hypot(x, z) > 12;
  const spot = (m) => { for (let t = 0; t < 14; t++) { const x = (cx + 0.08 + rng() * 0.84) * CH, z = (cz + 0.08 + rng() * 0.84) * CH; if (free(x, z, m)) return [x, z]; } return null; };
  const item = (x, z, kind) => ch.items.push({ x, z, kind, col: ITEMS[kind][0], taken: false, ph: rng() * 6.28 });
  // a little set dressing on the floor: the odd tree, pod or wreck, never blocking a tunnel
  const n = (rng() * 3) | 0;
  for (let i = 0; i < n; i++) {
    const q = spot(0.035); if (!q) continue; biomeAt(q[0], q[1], b); const id = b.id, tab = SCATTER[id]; const key = tab[(rng() * tab.length) | 0][0];
    if (key === 'ash_rock' || key === 'crystal_shard' || key === 'frost_spikes') continue;
    mk(key, q[0], q[1], rng() * 6.283, rng() * 0.5, id, true, null);
  }
  // something worth finding, now and then, usually where the cave widens
  // (never under or behind a wreck or a tree: it has to be somewhere he can walk to)
  if (rng() < 0.42) {
    let q = null; for (let t = 0; t < 4 && !q; t++) { const s = spot(0.03); if (s && !ch.props.some(p => p.cols.length && Math.hypot(p.x - s[0], p.z - s[1]) < p.rad + 2.2)) q = s; }
    if (q) { const r = rng(); item(q[0], q[1], r < 0.3 ? 'relic' : r < 0.6 ? 'cell' : r < 0.82 ? 'med' : 'over'); }
  }
  // what lives here: most stretches are empty. Sometimes a few lie still in the dark; rarely they wait under the floor.
  const far = Math.hypot((cx + 0.5) * CH, (cz + 0.5) * CH);
  if (far > 34) {
    const r = rng();
    if (r < 0.42) { const q = spot(0.02); if (q) ch.lairs.push({ x: q[0], z: q[1], n: 2 + ((rng() * 4) | 0), special: rng() < 0.2, ambush: false }); }
    else if (r < 0.54) { const q = spot(0.03); if (q) ch.lairs.push({ x: q[0], z: q[1], n: 3 + ((rng() * 3) | 0), special: false, ambush: true }); }
    else if (r < 0.56 && far > 150) { const q = spot(0.05); if (q) ch.lairs.push({ x: q[0], z: q[1], n: 0, boss: true }); }
  }
  for (let i = 0; i < 7; i++) {
    const x = (cx + rng()) * CH, z = (cz + rng()) * CH; if (!free(x, z, 0.012)) continue; biomeAt(x, z, b);
    ch.rocks.push({ x, z, s: 0.12 + Math.pow(rng(), 2.4) * 0.4, rot: rng() * 6.283, sy: 0.6 + rng() * 0.7, biome: b.id });
  }
  return ch;
}
// the crashed dropship beside the landing point
function landmark(ch) {
  if (ch.cx !== -1 || ch.cz !== -1 || !world.props.dropship) return;
  const P = world.props.dropship, x = -11.5, z = -9, rot = 0.5, size = 14;
  const pr = { key: 'dropship', x, z, rot, size, hp: 0, dead: false, cols: [], biome: 0, tilt: 0.03, rad: 7 };
  const lx = P.ext.hx >= P.ext.hz, hl = (lx ? P.ext.hx : P.ext.hz) * size, hs = (lx ? P.ext.hz : P.ext.hx) * size * 0.62, m = hl - hs;
  for (let k = -2; k <= 2; k++) { const o = (k / 2) * m, ox = lx ? o : 0, oz = lx ? 0 : o; pr.cols.push({ x: x + ox * Math.cos(rot) + oz * Math.sin(rot), z: z - ox * Math.sin(rot) + oz * Math.cos(rot), r: hs, p: pr }); }
  ch.props = ch.props.filter(q => Math.hypot(q.x - x, q.z - z) > 9); ch.cols = []; for (const q of ch.props) ch.cols.push(...q.cols);
  ch.props.push(pr); ch.cols.push(...pr.cols);
}
const key = (cx, cz) => cx + ',' + cz;
function getChunk(cx, cz) { let c = world.chunks.get(key(cx, cz)); if (!c) { c = genChunk(cx, cz); landmark(c); world.chunks.set(key(cx, cz), c); } return c; }

const colr = new THREE.Color();
export function refreshProps() {
  const vx = gfx.cam.tx, vz = gfx.cam.tz - 3; world.rx = gfx.cam.tx; world.rz = gfx.cam.tz;
  for (const k in world.props) world.props[k].im.count = 0;
  for (const r of world.rocks) r.count = 0;
  world.glows.length = 0; world.items.length = 0; let pc = 0;
  for (const ch of world.active) {
    for (const it of ch.items) {
      if (it.taken) continue; world.items.push(it); const c = it.col;
      const gl = { x: it.x, z: it.z, y: 0.9, r: c[0], g: c[1], b: c[2], rad: 4.2, inten: ITEMS[it.kind][1] }; world.glows.push(gl);
      if (pc < 160) { dummy.position.set(it.x, 0.05, it.z); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(7.5); dummy.updateMatrix(); world.pool.setMatrixAt(pc, dummy.matrix); world.pool.setColorAt(pc, colr.setRGB(c[0] * 0.1, c[1] * 0.1, c[2] * 0.1)); pc++; }
    }
    for (const p of ch.props) {
      if (p.dead || Math.abs(p.x - vx) > 40 + p.rad || Math.abs(p.z - vz) > 34 + p.rad) continue; const P = world.props[p.key]; if (!P || P.im.count >= P.im.instanceMatrix.count) continue;
      dummy.position.set(p.x, -0.04 * p.size, p.z); dummy.rotation.set(p.tilt, p.rot, p.tilt * 0.7); dummy.scale.setScalar(p.size); dummy.updateMatrix();
      if (P.tinted) P.im.setColorAt(P.im.count, p.tint ? colr.setRGB(p.tint[0], p.tint[1], p.tint[2]) : colr.setRGB(1, 1, 1));
      P.im.setMatrixAt(P.im.count++, dummy.matrix);
      const g = p.cols.length || p.lamp ? P.def.glow : null;
      if (g) {
        const gl = { x: p.x, z: p.z, y: P.ext.hy * p.size * g[5], r: g[0], g: g[1], b: g[2], rad: p.lamp ? g[3] * 0.72 : g[3] * (p.size / P.def.size[1] + 0.3), inten: p.lamp ? g[4] * 0.2 : g[4] * 0.6, p };
        world.glows.push(gl);
        if (pc < 160) { dummy.position.set(p.x, 0.05, p.z); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(gl.rad * (p.lamp ? 2.4 : 1.9)); dummy.updateMatrix(); world.pool.setMatrixAt(pc, dummy.matrix); const pk = p.lamp ? 0.03 : 0.05; world.pool.setColorAt(pc, colr.setRGB(g[0] * pk, g[1] * pk, g[2] * pk)); pc++; }
      }
    }
    for (const r of ch.rocks) {
      if (Math.abs(r.x - vx) > 36 || Math.abs(r.z - vz) > 30) continue; const im = world.rocks[r.biome]; if (im.count >= RCAP) continue;
      dummy.position.set(r.x, 0, r.z); dummy.rotation.set(0, r.rot, 0); dummy.scale.set(r.s, r.s * r.sy, r.s); dummy.updateMatrix(); im.setMatrixAt(im.count++, dummy.matrix);
    }
  }
  world.pool.count = pc; world.pool.instanceMatrix.needsUpdate = true; if (world.pool.instanceColor) world.pool.instanceColor.needsUpdate = true;
  for (const k in world.props) { const im = world.props[k].im; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
  for (const r of world.rocks) r.instanceMatrix.needsUpdate = true;
}

export function updateWorld(px, pz, camX, camZ) {
  const g = world.ground; g.position.set(Math.round(camX / 4) * 4, 0, Math.round(camZ / 4) * 4);
  const cx = Math.floor(px / CH), cz = Math.floor(pz / CH);
  if (cx !== world.ccx || cz !== world.ccz) {
    world.ccx = cx; world.ccz = cz; world.active.length = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) world.active.push(getChunk(cx + i, cz + j));
    if (world.chunks.size > 220) for (const [k, c] of world.chunks) if (Math.abs(c.cx - cx) > 6 || Math.abs(c.cz - cz) > 6) world.chunks.delete(k);
    refreshProps();
  } else if (Math.abs(gfx.cam.tx - world.rx) > 5 || Math.abs(gfx.cam.tz - world.rz) > 5) refreshProps();
  const cnt = { cell: 0, med: 0, over: 0, relic: 0 };
  for (const it of world.items) {
    if (Math.abs(it.x - camX) > 34 || Math.abs(it.z - camZ) > 28) continue; const im = world.itemMesh[it.kind], n = cnt[it.kind]; if (n >= 40) continue;
    const t = G.time * 1.6 + it.ph, y = 0.85 + Math.sin(t) * 0.14, c = it.col;
    dummy.position.set(it.x, y, it.z); dummy.rotation.set(t * 0.4, t, 0); dummy.scale.setScalar(1 + Math.sin(t * 2) * 0.06); dummy.updateMatrix(); im.setMatrixAt(n, dummy.matrix); cnt[it.kind]++;
    const k = 0.05 + 0.015 * Math.sin(t * 3); beam(it.x, 0.2, it.z, it.x, 9, it.z, c[0] * k * 6, c[1] * k * 6, c[2] * k * 6, -0.9); beam(it.x, 0.3, it.z, it.x, 3.2, it.z, c[0] * 0.5, c[1] * 0.5, c[2] * 0.5, -0.35);
    if (Math.random() < G.dt * 5) emit(it.x + (Math.random() - 0.5) * 0.8, 0.3 + Math.random() * 1.4, it.z + (Math.random() - 0.5) * 0.8, 0, 0.5 + Math.random(), 0, 0.9, 0.09, 0.02, [c[0] * 5, c[1] * 5, c[2] * 5, 1], [c[0], c[1], c[2], 0], 0, 0.5, SP.DOT, F.ADD);
  }
  for (const k in cnt) { const im = world.itemMesh[k]; im.count = cnt[k]; if (cnt[k]) im.instanceMatrix.needsUpdate = true; }
  // the three nearest glowing props get a real light
  const gl = world.glows; let used = 0;
  if (gl.length) {
    for (const q of gl) q.d = (q.x - px) * (q.x - px) + (q.z - pz) * (q.z - pz);
    for (let s = 0; s < HOLD; s++) {
      let best = null; for (const q of gl) if (!q.used && q.d < 26 * 26 && (!best || q.d < best.d)) best = q;
      if (!best) break; best.used = true; used++;
      const fl = 0.86 + 0.14 * Math.sin(G.time * 2.1 + best.x);
      holdLight(s, best.x, best.y + 0.6, best.z, colr.setRGB(best.r, best.g, best.b), best.inten * fl, best.rad * 2.4);
    }
    for (const q of gl) q.used = false;
  }
  for (let s = used; s < HOLD; s++) releaseLight(s);
}

// ---- collision helpers ----------------------------------------------------------------------------------
// Pushes a circle out of every prop it overlaps. Returns the collider it touched, if any.
const _o = { x: 0, z: 0, hit: null }, ROCK = { x: 0, z: 0, r: 0, p: null, wall: true };
export function collide(x, z, r) {
  _o.x = x; _o.z = z; _o.hit = null;
  const cx = Math.floor(x / CH), cz = Math.floor(z / CH);
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const ch = world.chunks.get(key(cx + i, cz + j)); if (!ch) continue;
    for (const c of ch.cols) {
      if (c.p && c.p.dead) continue;
      const dx = _o.x - c.x, dz = _o.z - c.z, rr = c.r + r, d2 = dx * dx + dz * dz;
      if (d2 < rr * rr) { const d = Math.sqrt(d2) || 0.001; _o.x = c.x + dx / d * rr; _o.z = c.z + dz / d * rr; _o.hit = c; }
    }
  }
  // the rock itself: step back up the slope of the field until there is room for this body
  const need = 0.004 + r * 0.006;
  for (let it = 0; it < 4; it++) {
    const o = caveOpen(_o.x, _o.z); if (o >= need) break;
    const gx = caveOpen(_o.x + 0.5, _o.z) - caveOpen(_o.x - 0.5, _o.z), gz = caveOpen(_o.x, _o.z + 0.5) - caveOpen(_o.x, _o.z - 0.5), gl = Math.hypot(gx, gz) || 1e-6;
    const st = Math.min(0.6, (need - o) / gl + 0.03); _o.x += gx / gl * st; _o.z += gz / gl * st; _o.hit = ROCK;
  }
  return _o;
}
// First prop hit by a short segment (bullets). Returns the collider or null.
export function segHit(x0, z0, x1, z1) {
  if (caveOpen(x1, z1) < -0.002 || caveOpen((x0 + x1) / 2, (z0 + z1) / 2) < -0.002) return ROCK;
  const cx = Math.floor(x1 / CH), cz = Math.floor(z1 / CH); const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz || 1e-6;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const ch = world.chunks.get(key(cx + i, cz + j)); if (!ch) continue;
    for (const c of ch.cols) {
      if (c.p && c.p.dead) continue;
      const t = sat(((c.x - x0) * dx + (c.z - z0) * dz) / l2), qx = x0 + dx * t - c.x, qz = z0 + dz * t - c.z;
      if (qx * qx + qz * qz < c.r * c.r) return c;
    }
  }
  return null;
}
export function nearCols(x, z, range, out) {
  out.length = 0; const cx = Math.floor(x / CH), cz = Math.floor(z / CH);
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const ch = world.chunks.get(key(cx + i, cz + j)); if (!ch) continue;
    for (const c of ch.cols) { if (c.p && c.p.dead) continue; const d = Math.hypot(c.x - x, c.z - z) - c.r; if (d < range) out.push(c); }
  }
  return out;
}
export function sight(x0, z0, x1, z1) { const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 1.6); for (let i = 1; i < n; i++) if (caveOpen(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n) < 0) return false; return true; }
export function resetWorld() { world.chunks.clear(); world.ccx = 1e9; groundU.uSeed.value = G.seed; }
