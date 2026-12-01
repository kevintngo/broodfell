// Effects: GPU particles (one ring buffer, soft against scene depth), ground decals, gibs and shell
// casings with simple physics, broken ground (cracks that stay, slabs of floor heaved up), beams (lightning,
// sky lance) and the big composite effects.
import * as THREE from 'three';
import { G, TAU, rnd, rndS, chance, clamp, sat, lerp } from './core.js';
import { gfx, fxU, FX_LIGHT_GLSL, light, shake, shockwave, zoomPunch, post } from './gfx.js';
import { sfx } from './audio.js';

// ---- sprite atlas (4x4) -----------------------------------------------------------------------------
export const SP = { SOFT: 0, DOT: 1, SMOKE: 2, SMOKE2: 3, STREAK: 4, FLARE: 5, RING: 6, SPLAT: 7, SPLAT2: 8, SPLAT3: 9, FLAME: 10, CRACK: 11, SHARD: 12, SCORCH: 13, MUZZLE: 14, RAYS: 15 };
function makeAtlas() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S * 4; const g = c.getContext('2d');
  const cell = (i, fn) => { g.save(); g.translate((i % 4) * S, ((i / 4) | 0) * S); g.beginPath(); g.rect(0, 0, S, S); g.clip(); fn(); g.restore(); };
  const blob = (x, y, r, a, hard = 0) => { const gr = g.createRadialGradient(x, y, r * hard, x, y, r); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
  let s = 7; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  cell(0, () => { blob(128, 128, 126, 1); blob(128, 128, 70, 0.6); });
  cell(1, () => blob(128, 128, 112, 1, 0.72));
  for (const i of [2, 3]) cell(i, () => { for (let k = 0; k < 46; k++) { const a = R() * TAU, d = Math.pow(R(), 0.8) * 70; blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 26 + R() * 34, 0.1 + R() * 0.16); } });
  cell(4, () => { g.translate(128, 128); g.scale(0.16, 1); blob(0, 0, 124, 1); blob(0, 0, 60, 1); });
  cell(5, () => { blob(128, 128, 60, 1); for (let k = 0; k < 4; k++) { g.save(); g.translate(128, 128); g.rotate(k * Math.PI / 4); g.scale(1, k % 2 ? 0.035 : 0.06); blob(0, 0, k % 2 ? 84 : 124, 1); g.restore(); } });
  cell(6, () => { const gr = g.createRadialGradient(128, 128, 60, 128, 128, 126); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.03)'); gr.addColorStop(0.86, 'rgba(255,255,255,0.16)'); gr.addColorStop(0.94, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); });
  for (const i of [7, 8, 9]) cell(i, () => {
    g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 5;
    const lobes = 5 + ((R() * 5) | 0);
    g.beginPath(); g.arc(128, 128, 34 + R() * 16, 0, TAU); g.fill();
    for (let k = 0; k < lobes; k++) { const a = R() * TAU, d = 24 + R() * 40, r = 12 + R() * 24; g.beginPath(); g.ellipse(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, r, r * (0.5 + R() * 0.5), a, 0, TAU); g.fill(); }
    const drops = i === 9 ? 34 : 18;
    for (let k = 0; k < drops; k++) { const a = R() * TAU, d = 62 + R() * 56, r = 2 + R() * 7; g.beginPath(); g.ellipse(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, r * (1 + R() * 2), r, a, 0, TAU); g.fill(); }
    if (i === 9) for (let k = 0; k < 7; k++) { const a = R() * TAU; g.save(); g.translate(128, 128); g.rotate(a); g.beginPath(); g.ellipse(60 + R() * 20, 0, 34 + R() * 22, 3 + R() * 4, 0, 0, TAU); g.fill(); g.restore(); }
  });
  for (const i of [10]) cell(i, () => { for (let k = 0; k < 30; k++) { const t = R(), y = 214 - t * 180, w = (1 - t) * 54 + 8; blob(128 + (R() - 0.5) * w * 1.3, y, w * (0.5 + R() * 0.5), 0.2 + R() * 0.2); } blob(128, 190, 56, 0.5); });
  cell(12, () => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(128, 18); g.lineTo(214, 190); g.lineTo(150, 236); g.lineTo(40, 170); g.closePath(); g.fill(); });
  cell(13, () => { for (let k = 0; k < 70; k++) { const a = R() * TAU, d = Math.pow(R(), 0.6) * 84; blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 12 + R() * 30, 0.12 + R() * 0.2); } for (let k = 0; k < 16; k++) { const a = R() * TAU; g.save(); g.translate(128, 128); g.rotate(a); g.scale(1, 0.07); blob(60, 0, 62, 0.4); g.restore(); } });
  cell(14, () => { blob(128, 128, 54, 1); for (let k = 0; k < 7; k++) { g.save(); g.translate(128, 128); g.rotate(k * TAU / 7 + R() * 0.5); g.scale(1, 0.1 + R() * 0.08); blob(40, 0, 60 + R() * 26, 1); g.restore(); } });
  // broken floor, as a struck floor really breaks: straight-ish fractures running out from the blow, widest at the
  // middle and thinning to nothing, joined here and there by cross-breaks so the floor between them is in plates
  cell(11, () => {
    g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
    const n = 9 + ((R() * 3) | 0), rays = [];
    for (let k = 0; k < n; k++) {
      let a = k / n * TAU + (R() - 0.5) * 0.42, x = 128 + (R() - 0.5) * 8, y = 128 + (R() - 0.5) * 8; const len = 58 + R() * 52, m = 6 + ((R() * 3) | 0), pts = [[x, y]];
      for (let i = 0; i < m; i++) {
        const t = i / m, l = len / m * (0.7 + R() * 0.6), b = a + (R() - 0.5) * 0.5, nx = x + Math.cos(b) * l, ny = y + Math.sin(b) * l;
        g.lineWidth = Math.max(0.7, 7.5 * (1 - t) * (1 - t) + 1.2 * (1 - t)); g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); x = nx; y = ny; pts.push([x, y]);
        if (i > 1 && i < m - 1 && R() < 0.22) { const c = b + (R() < 0.5 ? 1 : -1) * (0.55 + R() * 0.4), cl = 10 + R() * 18; g.lineWidth = Math.max(0.6, 2.4 * (1 - t)); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(c) * cl, y + Math.sin(c) * cl); g.stroke(); }
      }
      rays.push(pts);
    }
    // cross-breaks between neighbouring fractures, nearer the middle more often
    for (let k = 0; k < n; k++) { const A = rays[k], B = rays[(k + 1) % n]; for (const f of [0.28, 0.52, 0.78]) { if (R() > 0.92 - f * 0.5) continue; const p = A[Math.min(A.length - 1, Math.round(f * (A.length - 1) + (R() - 0.5)))], q = B[Math.min(B.length - 1, Math.round(f * (B.length - 1) + (R() - 0.5)))], mx = (p[0] + q[0]) / 2 + (R() - 0.5) * 7, my = (p[1] + q[1]) / 2 + (R() - 0.5) * 7; g.lineWidth = 0.8 + 2.6 * (1 - f); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(mx, my); g.lineTo(q[0], q[1]); g.stroke(); } }
    // the hole itself: ragged, not round
    g.beginPath(); for (let k = 0; k < 11; k++) { const a = k / 11 * TAU, r = 11 + R() * 11; k ? g.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r) : g.moveTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } g.closePath(); g.fill();
    blob(128, 128, 34, 0.45);
  });
  // dirt thrown out of a hole: thin rays of it lying on the floor, of every length
  cell(15, () => {
    // (uneven on purpose: thrown dirt lands in a few long tongues and a lot of short ones, with spots beyond them)
    for (let k = 0; k < 70; k++) { const long = R() < 0.16, len = long ? 70 + R() * 50 : 22 + R() * 46, a = R() * TAU; g.save(); g.translate(128, 128); g.rotate(a); g.scale(1, (long ? 0.035 : 0.07) + R() * 0.07); blob(len * 0.5 + 12, 0, len * 0.5, 0.18 + R() * 0.4); g.restore(); }
    for (let k = 0; k < 60; k++) { const a = R() * TAU, d = 40 + R() * 80; blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 1.5 + R() * 4, 0.25 + R() * 0.4); }
    blob(128, 128, 50, 0.5);
  });
  const t = new THREE.CanvasTexture(c); t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 2; return t;
}

// ---- particles ------------------------------------------------------------------------------------------
const PN = 20000, PS = 24;
const pa = new Float32Array(PN * PS); let pcur = 0, pDirtyA = -1, pDirtyB = -1, pWrapped = false;
export const F = { ADD: 1, LIT: 2, STRETCH: 4, FLOOR: 8, HUMP: 16 };
// One particle. c0/c1 are [r,g,b,a] at birth and death.
export function emit(x, y, z, vx, vy, vz, life, s0, s1, c0, c1, grav = 0, drag = 0, sprite = 0, flags = 1, rot = 0, spin = 0) {
  const o = pcur * PS;
  pa[o] = x; pa[o + 1] = y; pa[o + 2] = z; pa[o + 3] = vx; pa[o + 4] = vy; pa[o + 5] = vz;
  pa[o + 6] = G.time; pa[o + 7] = life; pa[o + 8] = s0; pa[o + 9] = s1;
  pa[o + 10] = c0[0]; pa[o + 11] = c0[1]; pa[o + 12] = c0[2]; pa[o + 13] = c0[3];
  pa[o + 14] = c1[0]; pa[o + 15] = c1[1]; pa[o + 16] = c1[2]; pa[o + 17] = c1[3];
  pa[o + 18] = grav; pa[o + 19] = drag; pa[o + 20] = sprite; pa[o + 21] = rot; pa[o + 22] = spin; pa[o + 23] = flags;
  if (pDirtyA < 0) pDirtyA = pcur; pDirtyB = pcur;
  pcur++; if (pcur >= PN) { pcur = 0; pWrapped = true; }
}
let pIB, pMesh;
function initParticles(atlas) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  pIB = new THREE.InstancedInterleavedBuffer(pa, PS, 1); pIB.setUsage(THREE.DynamicDrawUsage);
  const A = (n, size, off) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(pIB, size, off));
  A('iPos', 3, 0); A('iVel', 3, 3); A('iTime', 2, 6); A('iSize', 2, 8); A('iC0', 4, 10); A('iC1', 4, 14); A('iPhys', 4, 18); A('iMisc', 2, 22);
  g.instanceCount = PN;
  const m = new THREE.ShaderMaterial({
    uniforms: { uAtlas: { value: atlas }, ...fxU },
    vertexShader: /* glsl */`
      attribute vec3 iPos; attribute vec3 iVel; attribute vec2 iTime; attribute vec2 iSize; attribute vec4 iC0; attribute vec4 iC1; attribute vec4 iPhys; attribute vec2 iMisc;
      uniform float uTime;
      varying vec2 vUv; varying vec4 vCol; varying float vAdd; varying float vDist; varying float vSoft;
      ${FX_LIGHT_GLSL}
      void main(){
        float t = uTime - iTime.x, a = t / iTime.y;
        if (a < 0.0 || a >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        float f = iMisc.y; float add = mod(f, 2.0), lit = mod(floor(f / 2.0), 2.0), str = mod(floor(f / 4.0), 2.0), flr = mod(floor(f / 8.0), 2.0);
        float k = iPhys.y, grav = iPhys.x, te = t, landed = 0.0;
        if (flr > 0.5) { float gg = max(0.01, -grav); float tl = (iVel.y + sqrt(max(0.0, iVel.y * iVel.y + 2.0 * gg * max(0.0, iPos.y - 0.03)))) / gg; if (t > tl) { te = tl; landed = t - tl; } }
        float e = k > 0.001 ? (1.0 - exp(-k * te)) / k : te;
        vec3 p = iPos + iVel * e; p.y += 0.5 * grav * te * te;
        float s = mix(iSize.x, iSize.y, 1.0 - (1.0 - a) * (1.0 - a));
        vec4 col = mix(iC0, iC1, a); col.a *= clamp(a * 14.0, 0.0, 1.0);
        if (mod(floor(f / 16.0), 2.0) > 0.5) col *= sin(3.14159 * a);
        if (landed > 0.0) { col.a *= 1.0 - clamp(landed * 2.5, 0.0, 1.0); }
        if (lit > 0.5) { vec3 L = min(fxLight(p), vec3(1.25)); col.rgb *= mix(vec3(dot(L, vec3(0.33))), L, 0.55); }
        vec4 mv = viewMatrix * vec4(p, 1.0); vec2 c = position.xy;
        if (str > 0.5) {
          vec3 vel = iVel * exp(-k * te) + vec3(0.0, grav * te, 0.0); vec2 vv = (viewMatrix * vec4(vel, 0.0)).xy; float sp = length(vv);
          vec2 d = sp > 1e-4 ? vv / sp : vec2(0.0, 1.0); float len = s * (1.0 + sp * 0.16);
          c = d * c.y * len + vec2(-d.y, d.x) * c.x * s * 0.42;
        } else { float r = iPhys.w + iMisc.x * t; float cs = cos(r), sn = sin(r); c = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs) * s; }
        mv.xy += c; gl_Position = projectionMatrix * mv;
        float idx = iPhys.z; vec2 cell = vec2(mod(idx, 4.0), floor(idx / 4.0));
        vUv = vec2((cell.x + position.x + 0.5) / 4.0, 1.0 - (cell.y + 0.5 - position.y) / 4.0);
        vCol = col; vAdd = add; vDist = -mv.z; vSoft = clamp(s * 0.55, 0.06, 1.4);
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uAtlas; uniform sampler2D tDepth; uniform vec2 uRes; uniform vec2 uNearFar;
      varying vec2 vUv; varying vec4 vCol; varying float vAdd; varying float vDist; varying float vSoft;
      void main(){
        float al = texture2D(uAtlas, vUv).a * vCol.a; if (al < 0.002) discard;
        float d = texture2D(tDepth, gl_FragCoord.xy / uRes).x;
        float sz = (uNearFar.x * uNearFar.y) / (uNearFar.y - (uNearFar.y - uNearFar.x) * d);
        al *= clamp((sz - vDist) / vSoft, 0.0, 1.0);
        gl_FragColor = vec4(vCol.rgb * al, al * (1.0 - vAdd));
      }`,
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
  });
  pMesh = new THREE.Mesh(g, m); pMesh.frustumCulled = false; pMesh.layers.set(1); pMesh.renderOrder = 10; G.scene.add(pMesh);
}
function flushParticles() {
  if (pDirtyA < 0) return;
  if (pWrapped || pDirtyB < pDirtyA) { pIB.addUpdateRange(pDirtyA * PS, (PN - pDirtyA) * PS); pIB.addUpdateRange(0, (pDirtyB + 1) * PS); }
  else pIB.addUpdateRange(pDirtyA * PS, (pDirtyB - pDirtyA + 1) * PS);
  pIB.needsUpdate = true; pDirtyA = -1; pDirtyB = -1; pWrapped = false;
}

// ---- ground decals -----------------------------------------------------------------------------------------
// Two ring buffers: marks (blood, scorch, rings, pools) and scars (cracked floor, which stays far longer), so a
// fight's worth of blood never wipes the craters.
const DS = 16, layers = [];
function makeLayer(N, atlas, order, dim = 1) {
  const arr = new Float32Array(N * DS);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5]), 3));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  const ib = new THREE.InstancedInterleavedBuffer(arr, DS, 1); ib.setUsage(THREE.DynamicDrawUsage);
  const A = (n, size, off) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(ib, size, off));
  A('iA', 4, 0); A('iB', 4, 4); A('iCol', 4, 8); A('iC', 3, 12);
  g.instanceCount = N;
  const m = new THREE.ShaderMaterial({
    uniforms: { uAtlas: { value: atlas }, uDim: { value: dim }, ...fxU },
    vertexShader: /* glsl */`
      attribute vec4 iA; attribute vec4 iB; attribute vec4 iCol; attribute vec3 iC; uniform float uTime;
      varying vec2 vUv; varying vec4 vCol; varying vec3 vW; varying float vFlags;
      void main(){
        float t = uTime - iB.z, a = t / max(0.001, iB.w);
        if (iB.w <= 0.0 || a < 0.0 || a >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        float gk = clamp(t / max(0.001, iC.y), 0.0, 1.0); float s = mix(iA.z, iA.w, 1.0 - (1.0 - gk) * (1.0 - gk));
        float cs = cos(iB.x), sn = sin(iB.x); vec2 c = vec2(position.x * cs - position.z * sn, position.x * sn + position.z * cs) * s;
        vec3 wp = vec3(iA.x + c.x, 0.035 + iC.z, iA.y + c.y); vW = wp;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        float idx = iB.y; vec2 cell = vec2(mod(idx, 4.0), floor(idx / 4.0));
        vUv = vec2((cell.x + position.x + 0.5) / 4.0, 1.0 - (cell.y + 0.5 - position.z) / 4.0);
        float add = mod(iC.x, 2.0);
        vCol = iCol; vCol.a *= add > 0.5 ? (1.0 - a) * (1.0 - a) : 1.0 - smoothstep(0.7, 1.0, a); vFlags = iC.x;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uAtlas; uniform vec3 uFogCol; uniform float uFogDen, uDim;
      varying vec2 vUv; varying vec4 vCol; varying vec3 vW; varying float vFlags;
      ${FX_LIGHT_GLSL}
      void main(){
        float tex = texture2D(uAtlas, vUv).a; float al = tex * vCol.a; if (al < 0.004) discard;
        float add = mod(vFlags, 2.0), lit = mod(floor(vFlags / 2.0), 2.0);
        vec3 col = vCol.rgb;
        if (lit > 0.5) { vec3 L = min(fxLight(vW), vec3(1.3)) * uDim; col = col * L + L * pow(tex, 6.0) * 0.012; }
        float d = distance(cameraPosition, vW); float fg = 1.0 - exp(-uFogDen * uFogDen * d * d);
        col = mix(col, uFogCol * (1.0 - add), fg);
        gl_FragColor = vec4(col * al, al * (1.0 - add));
      }`,
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = order; G.scene.add(mesh);
  const L = { arr, ib, N, cur: 0, dirty: false }; layers.push(L); return L;
}
function put(L, x, z, s0, s1, rot, sprite, col, life, flags, grow) {
  const o = L.cur * DS, a = L.arr;
  a[o] = x; a[o + 1] = z; a[o + 2] = s0; a[o + 3] = s1; a[o + 4] = rot; a[o + 5] = sprite; a[o + 6] = G.time; a[o + 7] = life;
  a[o + 8] = col[0]; a[o + 9] = col[1]; a[o + 10] = col[2]; a[o + 11] = col[3]; a[o + 12] = flags; a[o + 13] = grow; a[o + 14] = (L.cur % 61) * 0.0005;
  L.cur = (L.cur + 1) % L.N; L.dirty = true;
}
let marks = null, scars = null;
// flags: 1 additive glow, 2 lit by the scene lights
export function decal(x, z, s0, s1, rot, sprite, col, life, flags = 2, grow = 0.12) { put(marks, x, z, s0, s1, rot, sprite, col, life, flags, grow); }
// A mark that outlasts the fight (cracks, craters): the same thing, kept in its own buffer.
export function scar(x, z, s0, s1, rot, sprite, col, life, flags = 0, grow = 0.07) { put(scars, x, z, s0, s1, rot, sprite, col, life, flags, grow); }
// (stains are lit at half strength so blood and scorch stay dark on the floor; scars at full so thrown dirt shows pale)
function initDecals(atlas) { scars = makeLayer(900, atlas, 2); marks = makeLayer(1600, atlas, 3, 0.5); }

// ---- contact shadows: a soft dark patch on the ground under every body, so nothing looks as if it floats ----------
const SN = 360; let sMesh = null, sCount = 0, sA = null; const sMat4 = new THREE.Matrix4();
/** Call once a frame for each body: where it stands, how wide the patch is, how dark (0..1). */
export function shade(x, z, r, a = 0.6) { if (!sMesh || sCount >= SN) return; sMat4.makeScale(r * 2, 1, r * 2); sMat4.setPosition(x, 0.03, z); sMesh.setMatrixAt(sCount, sMat4); sA.array[sCount++] = a; }
function initShade() {
  const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); sA = new THREE.InstancedBufferAttribute(new Float32Array(SN), 1); sA.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', sA);
  const m = new THREE.ShaderMaterial({
    vertexShader: 'attribute float iA; varying vec2 vUv; varying float vA; void main() { vUv = uv; vA = iA; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vUv; varying float vA; void main() { float d = length(vUv - 0.5) * 2.0; float k = smoothstep(1.0, 0.15, d); gl_FragColor = vec4(0.0, 0.0, 0.0, k * k * vA); }',
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  sMesh = new THREE.InstancedMesh(g, m, SN); sMesh.frustumCulled = false; sMesh.count = 0; sMesh.renderOrder = 1; sMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); G.scene.add(sMesh);
}

// ---- beams (tracers, lightning, lances) ------------------------------------------------------------------------
const BN = 260, BS = 12; const ba = new Float32Array(BN * BS); let bcount = 0, bIB, bGeo;
export function beam(ax, ay, az, bx, by, bz, r, g, b, width, alpha = 1) {
  if (bcount >= BN) return; const o = bcount++ * BS;
  ba[o] = ax; ba[o + 1] = ay; ba[o + 2] = az; ba[o + 3] = bx; ba[o + 4] = by; ba[o + 5] = bz; ba[o + 6] = r * alpha; ba[o + 7] = g * alpha; ba[o + 8] = b * alpha; ba[o + 9] = width;
}
function initBeams() {
  const g = bGeo = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  bIB = new THREE.InstancedInterleavedBuffer(ba, BS, 1); bIB.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('iA', new THREE.InterleavedBufferAttribute(bIB, 3, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(bIB, 3, 3)); g.setAttribute('iCol', new THREE.InterleavedBufferAttribute(bIB, 4, 6));
  g.instanceCount = 0;
  const m = new THREE.ShaderMaterial({
    uniforms: { ...fxU },
    vertexShader: /* glsl */`
      attribute vec3 iA; attribute vec3 iB; attribute vec4 iCol; varying vec2 vUv; varying vec3 vCol; varying float vDist; varying float vVol;
      void main(){
        vec3 a = (viewMatrix * vec4(iA, 1.0)).xyz, b = (viewMatrix * vec4(iB, 1.0)).xyz;
        vec3 p = mix(a, b, position.y); vec3 dir = b - a; vec3 side = normalize(cross(dir, p) + vec3(1e-5, 0.0, 0.0));
        p += side * position.x * abs(iCol.w); vVol = iCol.w < 0.0 ? 1.0 : 0.0; gl_Position = projectionMatrix * vec4(p, 1.0);
        vUv = vec2(position.x + 0.5, position.y); vCol = iCol.rgb; vDist = -p.z;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tDepth; uniform vec2 uRes; uniform vec2 uNearFar; varying vec2 vUv; varying vec3 vCol; varying float vDist; varying float vVol;
      void main(){
        float x = abs(vUv.x - 0.5) * 2.0; float core = exp(-x * x * 5.0) * (1.0 - x * x) + exp(-x * x * 90.0) * 1.5 * (1.0 - vVol);
        float ends = mix(smoothstep(0.0, 0.1, vUv.y) * smoothstep(1.0, 0.85, vUv.y), smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.6, vUv.y), vVol);
        float d = texture2D(tDepth, gl_FragCoord.xy / uRes).x; float sz = (uNearFar.x * uNearFar.y) / (uNearFar.y - (uNearFar.y - uNearFar.x) * d);
        float vis = clamp((sz - vDist) / 0.25 + 0.6, 0.0, 1.0);
        gl_FragColor = vec4(vCol * core * ends * vis, 0.0);
      }`,
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    side: THREE.DoubleSide,   // the ribbon is built facing away from the camera; one-sided, none of it was ever drawn
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.layers.set(1); mesh.renderOrder = 11; G.scene.add(mesh);
}

// ---- gibs, casings ---------------------------------------------------------------------------------------------
const GN = 260; const gibs = []; let gibMeshes = [];
const gDummy = new THREE.Object3D(), gCol = new THREE.Color();
function initGibs() {
  const chunk = new THREE.IcosahedronGeometry(0.5, 1); { const p = chunk.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.7 + Math.sin(i * 12.9898) * 0.3; p.setXYZ(i, p.getX(i) * k * 1.3, p.getY(i) * k * 0.8, p.getZ(i) * k); } chunk.computeVertexNormals(); }
  const limb = new THREE.CylinderGeometry(0.05, 0.2, 1.1, 6, 3); { const p = limb.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + y * y * 0.35); } limb.computeVertexNormals(); }
  const shell = new THREE.CylinderGeometry(0.022, 0.022, 0.085, 6);          // a spent casing: big enough to catch the light from above, not so big it reads as a round
  const mats = [new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.0 }), new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.0 }), new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 1.0, color: 0xd8a040, emissive: 0x2a1400 })];
  gibMeshes = [chunk, limb, shell].map((geo, i) => { const im = new THREE.InstancedMesh(geo, mats[i], i === 2 ? 90 : GN); im.castShadow = true; im.receiveShadow = false; im.frustumCulled = false; im.count = 0; im.setColorAt(0, gCol.set(0xffffff)); G.scene.add(im); return im; });
}
export function gib(kind, x, y, z, vx, vy, vz, scale, col, blood, life = 7) {
  if (gibs.length > GN * 2) gibs.shift();
  gibs.push({ kind, x, y, z, vx, vy, vz, rx: rnd(TAU), ry: rnd(TAU), rz: rnd(TAU), wx: rndS(14), wy: rndS(14), wz: rndS(14), s: scale, col, blood, life, age: 0, hit: 0, trail: 0 });
}
function updateGibs(dt) {
  const cnt = [0, 0, 0];
  for (let i = gibs.length - 1; i >= 0; i--) {
    const g = gibs[i]; g.age += dt; if (g.age > g.life) { gibs.splice(i, 1); continue; }
    if (g.hit < 4) {
      g.vy -= 26 * dt; g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt; g.rx += g.wx * dt; g.ry += g.wy * dt; g.rz += g.wz * dt;
      const fl = g.kind === 2 ? 0.022 : g.s * 0.28;
      if (g.y < fl) {
        g.y = fl; const sp = Math.hypot(g.vx, g.vz, g.vy);
        if (!g.blood && g.kind === 0 && g.hit === 0 && sp > 3) { const D = G.dust || DUST0; emit(g.x, 0.12, g.z, g.vx * 0.15 + rndS(0.4), rnd(0.3, 0.8), g.vz * 0.15 + rndS(0.4), rnd(0.6, 1.1), 0.2 + g.s, 0.7 + g.s * 3, [D[0] * 1.3, D[1] * 1.3, D[2] * 1.3, 0.28], [D[0], D[1], D[2], 0], 0.1, 2, SP.SMOKE, F.LIT, rnd(TAU), rndS(1)); }
        if (g.blood && g.hit === 0) { decal(g.x, g.z, g.s * 0.5, g.s * rnd(1.3, 2.2), rnd(TAU), SP.SPLAT + ((Math.random() * 3) | 0), [g.blood[0] * 0.3, g.blood[1] * 0.3, g.blood[2] * 0.3, 0.85], rnd(10, 18), 2); if (sp > 6) for (let k = 0; k < 4; k++) emit(g.x, 0.1, g.z, rndS(2.5), rnd(1.5, 4), rndS(2.5), 0.5, 0.1, 0.05, [g.blood[0], g.blood[1], g.blood[2], 1], [g.blood[0], g.blood[1], g.blood[2], 0.6], -20, 0, SP.DOT, F.LIT | F.FLOOR); }
        g.hit++; g.vy = -g.vy * (g.kind === 2 ? 0.45 : 0.3); g.vx *= 0.55; g.vz *= 0.55; g.wx *= 0.5; g.wy *= 0.5; g.wz *= 0.5;
        if (Math.abs(g.vy) < 1.4) { g.hit = 4; g.vy = 0; }
      } else if (g.blood) {
        g.trail -= dt; if (g.trail <= 0) { g.trail = 0.035; emit(g.x, g.y, g.z, g.vx * 0.2 + rndS(0.5), g.vy * 0.2, g.vz * 0.2 + rndS(0.5), 0.5, g.s * 0.38, g.s * 0.1, [g.blood[0], g.blood[1], g.blood[2], 0.95], [g.blood[0] * 0.6, g.blood[1] * 0.6, g.blood[2] * 0.6, 0.5], -18, 0.5, SP.DOT, F.LIT | F.FLOOR); }
      }
    }
    const im = gibMeshes[g.kind]; const n = cnt[g.kind]; if (n >= im.instanceMatrix.count) continue;
    const k = Math.min(1, (g.life - g.age) * 2);
    gDummy.position.set(g.x, g.y - (1 - k) * 0.2, g.z); gDummy.rotation.set(g.rx, g.ry, g.rz); gDummy.scale.setScalar(g.s * k); gDummy.updateMatrix();
    im.setMatrixAt(n, gDummy.matrix); if (g.kind < 2) im.setColorAt(n, gCol.setRGB(g.col[0], g.col[1], g.col[2])); cnt[g.kind]++;
  }
  for (let k = 0; k < 3; k++) { const im = gibMeshes[k]; im.count = cnt[k]; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
}

// ---- broken ground -------------------------------------------------------------------------------------------------
// What a blast or a heavy blow does to a floor. The floor cracks, and the cracks stay. Plates of it round the hole
// are heaved up and left standing at a tilt. Loose rock and dirt are thrown out, fall back and lie there. And the
// dust is the part the eye believes: it rolls out along the ground in a ring, climbs, and hangs for seconds.
const DUST0 = [0.36, 0.31, 0.27], RN = 90, slabs = []; let slabMeshes = [];
const sObj = new THREE.Object3D();
/** world.js hands over one material per zone, each wearing that zone's own floor, so a slab is a piece of the floor it broke from. */
export function initRubble(mats) {
  // one plate of floor: five-sided and ragged in outline, its top not quite level
  const geo = new THREE.CylinderGeometry(0.5, 0.42, 0.3, 5, 1), p = geo.attributes.position, h = a => { const v = Math.sin(a * 12.9898 + 4.1) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z); if (r < 1e-3) continue; const a = Math.round(Math.atan2(z, x) * 100) / 100, k = 0.6 + 0.6 * h(a); p.setX(i, x * k); p.setZ(i, z * k); if (p.getY(i) > 0) p.setY(i, p.getY(i) + (h(a + 2) - 0.5) * 0.16); }
  geo.computeVertexNormals();
  slabMeshes = mats.map(m => { m.flatShading = true; const im = new THREE.InstancedMesh(geo, m, RN); im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; im.count = 0; G.scene.add(im); return im; });
}
function heave(x, z, S, n) {
  const zone = G.zone || 0;
  for (let i = 0; i < n; i++) {
    if (slabs.length >= RN * 2) slabs.shift();
    const a = i / n * TAU + rndS(0.45), d = S * rnd(0.55, 1.3), sx = Math.min(1.15, S) * rnd(0.36, 0.82);          // (a bigger blast breaks more floor, not bigger plates)
    slabs.push({ zone, x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, yaw: -a + rndS(0.6), tilt: rnd(0.2, 0.62) * (chance(0.82) ? 1 : -0.5), sx, sy: rnd(0.5, 1.15) * Math.min(1.3, 0.5 + S * 0.5), sz: sx * rnd(0.6, 1.4), t: -rnd(0, 0.05), life: rnd(26, 40) });
  }
}
function updateRubble(dt) {
  const cnt = slabMeshes.map(() => 0);
  for (let i = slabs.length - 1; i >= 0; i--) {
    const b = slabs[i]; b.t += dt; if (b.t > b.life) { slabs.splice(i, 1); continue; } const im = slabMeshes[b.zone]; if (b.t < 0 || !im || cnt[b.zone] >= RN) continue;
    // it jumps up past where it will lie, drops back, and much later sinks away
    const up = sat(b.t / 0.11), k = up + Math.sin(up * Math.PI) * 0.22, out = sat((b.life - b.t) / 2.5), tilt = b.tilt * k;
    sObj.position.set(b.x, Math.abs(Math.sin(tilt)) * b.sx * 0.4 - 0.06 - (1 - out) * (0.3 + b.sx * 0.4), b.z); sObj.rotation.set(0, b.yaw, -tilt, 'YXZ'); sObj.scale.set(b.sx, b.sy * (0.25 + 0.75 * up), b.sz); sObj.updateMatrix();
    im.setMatrixAt(cnt[b.zone]++, sObj.matrix);
  }
  slabMeshes.forEach((im, k) => { im.count = cnt[k]; if (cnt[k]) im.instanceMatrix.needsUpdate = true; });
}
// Dust driven out along the ground from a point, as a ring that slows and thickens.
// (a blast three times the size does not make puffs three times as wide: they would fill the screen)
const puff = S => S < 1 ? S : Math.pow(S, 0.5);
export function dustRing(x, z, S = 1, D = G.dust || DUST0, a = 0.32) {
  const n = Math.round(12 + 9 * Math.min(2.4, S)), Q = puff(S);
  for (let i = 0; i < n; i++) {
    const an = i / n * TAU + rndS(0.25), v = rnd(5, 11) * Math.sqrt(S), c = Math.cos(an), sn = Math.sin(an), k = rnd(1.05, 1.45);
    emit(x + c * 0.5 * S, rnd(0.12, 0.45), z + sn * 0.5 * S, c * v, rnd(0.1, 0.9), sn * v, rnd(1.3, 2.5), 0.6 * Q, rnd(2.0, 3.3) * Q, W4(D[0] * k, D[1] * k, D[2] * k, a), W4(D[0], D[1], D[2], 0), 0.12, 3.3, chance(0.5) ? SP.SMOKE : SP.SMOKE2, F.LIT, rnd(TAU), rndS(0.7));
  }
}
/** The floor breaking at x,z. S is the size of the blow (1 = a grenade). plates: heave slabs up round it. hot: the cracks glow for a moment. */
export function groundBreak(x, z, S = 1, { plates = true, hot = false, D = G.dust || DUST0 } = {}) {
  const Q = puff(S), rot = rnd(TAU), pale = [Math.min(0.8, D[0] * 1.5 + 0.04), Math.min(0.8, D[1] * 1.5 + 0.04), Math.min(0.8, D[2] * 1.5 + 0.04)];
  // the thrown dirt lies in rays; the cracks go on top of it, chipped pale along their edges
  scar(x, z, 1.5 * S, 6.8 * S, rnd(TAU), SP.RAYS, W4(pale[0], pale[1], pale[2], 0.26), rnd(22, 30), 2, 0.22);
  scar(x + 0.03 * S, z + 0.03 * S, 1.7 * S, 5.45 * S, rot, SP.CRACK, W4(pale[0], pale[1], pale[2], 0.3), rnd(40, 55), 2, 0.07);
  scar(x, z, 1.6 * S, 5.3 * S, rot, SP.CRACK, W4(0.008, 0.007, 0.007, 0.95), rnd(40, 55), 0, 0.07);
  if (S > 0.7) scar(x + rndS(0.5 * S), z + rndS(0.5 * S), 1.2 * S, 3.4 * S, rnd(TAU), SP.CRACK, W4(0.008, 0.007, 0.007, 0.85), rnd(34, 48), 0, 0.09);
  if (hot) decal(x, z, 1.6 * S, 5.3 * S, rot, SP.CRACK, W4(1.7, 0.42, 0.06, 0.9), rnd(1.0, 1.6), 1, 0.07);
  if (plates) heave(x, z, S, Math.round(5 + 5 * Math.min(2.2, S)));
  // dirt: a fountain of it in streaks, and clods that tumble
  const nd = Math.round(16 + 14 * Math.min(2.2, S));
  for (let i = 0; i < nd; i++) { const a = rnd(TAU), el = rnd(0.5, 1.45), v = rnd(5, 15) * Math.sqrt(S), k = rnd(0.55, 1.0); emit(x + rndS(0.3 * S), 0.1, z + rndS(0.3 * S), Math.cos(a) * Math.cos(el) * v, Math.sin(el) * v, Math.sin(a) * Math.cos(el) * v, rnd(0.6, 1.3), rnd(0.05, 0.11) * (0.6 + 0.4 * S), 0.03, W4(D[0] * k, D[1] * k, D[2] * k, 1), W4(D[0] * k, D[1] * k, D[2] * k, 0.8), -24, 0.5, SP.STREAK, F.LIT | F.STRETCH | F.FLOOR); }
  for (let i = 0; i < 6 + 5 * Math.min(2, S); i++) { const a = rnd(TAU), v = rnd(2, 8) * Math.sqrt(S), k = rnd(0.5, 0.9); emit(x + rndS(0.4 * S), 0.15, z + rndS(0.4 * S), Math.cos(a) * v, rnd(3, 10), Math.sin(a) * v, rnd(0.7, 1.3), rnd(0.09, 0.2) * (0.6 + 0.4 * S), rnd(0.07, 0.14), W4(D[0] * k, D[1] * k, D[2] * k, 1), W4(D[0] * k, D[1] * k, D[2] * k, 0.9), -24, 0.2, SP.SHARD, F.LIT | F.FLOOR, rnd(TAU), rndS(12)); }
  // rock: real pieces that fly, bounce, raise a puff where they land, and lie about
  for (let i = 0; i < 3 + 4 * Math.min(2.2, S); i++) { const a = rnd(TAU), v = rnd(3, 10) * Math.sqrt(S), k = rnd(0.4, 0.7); gib(0, x + Math.cos(a) * 0.4 * S, 0.25, z + Math.sin(a) * 0.4 * S, Math.cos(a) * v, rnd(5, 12) * Math.sqrt(S), Math.sin(a) * v, rnd(0.08, 0.2) * (0.6 + 0.4 * S), [D[0] * k, D[1] * k, D[2] * k], null, rnd(5, 9)); }
  // dust: out along the ground, up in the middle, and a haze left hanging
  dustRing(x, z, S, D);
  for (let i = 0; i < 5 + 3 * Math.min(2, S); i++) emit(x + rndS(0.6 * S), rnd(0.3, 0.9), z + rndS(0.6 * S), rndS(1.2), rnd(1.6, 4.2) * Math.sqrt(S), rndS(1.2), rnd(1.6, 2.8), 0.7 * Q, rnd(2.0, 3.0) * Q, W4(D[0] * 1.2, D[1] * 1.2, D[2] * 1.2, 0.36), W4(D[0], D[1], D[2], 0), 0.3, 1.7, chance(0.5) ? SP.SMOKE : SP.SMOKE2, F.LIT, rnd(TAU), rndS(0.8));
  for (let i = 0; i < 3; i++) emit(x + rndS(1.2 * S), rnd(0.5, 1.3), z + rndS(1.2 * S), rndS(0.5), rnd(0.1, 0.4), rndS(0.5), rnd(3.2, 5.2), 2.2 * Q, rnd(4, 5.5) * Q, W4(D[0] * 1.15, D[1] * 1.15, D[2] * 1.15, 0.16), W4(D[0], D[1], D[2], 0.1), 0.03, 0.5, chance(0.5) ? SP.SMOKE : SP.SMOKE2, F.LIT | F.HUMP, rnd(TAU), rndS(0.2));
}

// ---- lightning bolts -----------------------------------------------------------------------------------------------
const bolts = [];
export function bolt(ax, ay, az, bx, by, bz, col = [3, 6, 14], width = 0.22, life = 0.16) { bolts.push({ ax, ay, az, bx, by, bz, col, width, life, t: 0, seed: Math.random() * 1000 }); }
function drawBolts(dt) {
  for (let i = bolts.length - 1; i >= 0; i--) {
    const b = bolts[i]; b.t += dt; if (b.t > b.life) { bolts.splice(i, 1); continue; }
    const a = 1 - b.t / b.life, segs = 7, len = Math.hypot(b.bx - b.ax, b.by - b.ay, b.bz - b.az); let px = b.ax, py = b.ay, pz = b.az;
    for (let s = 1; s <= segs; s++) {
      const t = s / segs, j = s < segs ? len * 0.09 : 0;
      const x = lerp(b.ax, b.bx, t) + rndS(j), y = lerp(b.ay, b.by, t) + rndS(j * 0.6), z = lerp(b.az, b.bz, t) + rndS(j);
      beam(px, py, pz, x, y, z, b.col[0], b.col[1], b.col[2], b.width * (0.6 + a), a * (0.6 + Math.random() * 0.8));
      if (s === 3 || s === 5) beam(x, y, z, x + rndS(len * 0.2), y + rnd(0.2, 0.8), z + rndS(len * 0.2), b.col[0], b.col[1], b.col[2], b.width * 0.5, a * 0.6);
      px = x; py = y; pz = z;
    }
  }
}

// ---- composite effects -------------------------------------------------------------------------------------------------
const W4 = (r, g, b, a) => [r, g, b, a];
const FIRE0 = W4(3.4, 1.25, 0.22, 1), FIRE1 = W4(0.7, 0.07, 0.0, 0), SMK0 = W4(0.2, 0.18, 0.17, 0.75), SMK1 = W4(0.07, 0.07, 0.07, 0);
// A rifle's muzzle flash, as it really is: over in about a frame, never twice the same. A hot jet straight out of
// the barrel, two shorter ones sideways from the brake, a white core, then a thin puff of grey gas that the next
// shot blows through. Now and then a grain of burning powder.
export function muzzleFlash(x, y, z, dx, dz, hot = 1) {
  const k = hot * (chance(0.16) ? rnd(1.25, 1.5) : rnd(0.72, 1.1)), sx = dz, sz = -dx, mx = x + dx * 0.12, mz = z + dz * 0.12;
  // forward jet: two stretched flames, the longer one thinner
  emit(mx, y, mz, dx * rnd(20, 27), rndS(0.6), dz * rnd(20, 27), rnd(0.04, 0.055), 0.46 * k, 0.2 * k, W4(11, 8.5, 5.2, 1), W4(6, 1.8, 0.25, 0), 0, 0, SP.STREAK, F.ADD | F.STRETCH);
  emit(mx, y, mz, dx * rnd(11, 15) + rndS(1.2), rndS(0.8), dz * rnd(11, 15) + rndS(1.2), rnd(0.04, 0.05), 0.5 * k, 0.3 * k, W4(9, 5.5, 1.8, 1), W4(4, 0.9, 0.1, 0), 0, 0, SP.FLAME, F.ADD | F.STRETCH, rnd(TAU));
  // side jets from the brake, and a lick upward
  for (const sd of [1, -1]) { const v = rnd(7, 11), fwd = rnd(1, 3.5); emit(mx, y, mz, sx * sd * v + dx * fwd, rnd(0.2, 1.6), sz * sd * v + dz * fwd, rnd(0.032, 0.042), 0.26 * k, 0.12 * k, W4(9, 6, 2.4, 1), W4(4, 1, 0.1, 0), 0, 0, SP.STREAK, F.ADD | F.STRETCH); }
  emit(mx, y, mz, dx * 2, rnd(5, 8), dz * 2, 0.034, 0.2 * k, 0.1 * k, W4(8, 5, 1.8, 1), W4(3, 0.8, 0.1, 0), 0, 0, SP.STREAK, F.ADD | F.STRETCH);
  // the core and its glow
  emit(mx, y, mz, dx * 3, 0, dz * 3, 0.042, 0.62 * k, 0.3 * k, W4(12, 10.5, 8, 1), W4(7, 3, 0.6, 0), 0, 0, SP.MUZZLE, F.ADD, rnd(TAU));
  emit(mx, y, mz, 0, 0, 0, 0.05, 1.3 * k, 0.7 * k, W4(1.9, 1.15, 0.45, 1), W4(0.8, 0.25, 0.04, 0), 0, 0, SP.SOFT, F.ADD);
  // gas: a small grey puff carried forward, slowing fast and thinning as it rises
  emit(mx + dx * 0.15, y, mz + dz * 0.15, dx * rnd(3, 5.5) + rndS(0.5), rnd(0.25, 0.8), dz * rnd(3, 5.5) + rndS(0.5), rnd(0.5, 0.95), 0.14, rnd(0.6, 0.95), W4(0.62, 0.6, 0.57, 0.17), W4(0.4, 0.4, 0.4, 0), 0.5, 4.5, chance(0.5) ? SP.SMOKE : SP.SMOKE2, F.LIT, rnd(TAU), rndS(1.2));
  if (chance(0.3)) emit(mx, y, mz, dx * rnd(9, 20) + rndS(3), rnd(0, 3.5), dz * rnd(9, 20) + rndS(3), rnd(0.1, 0.22), 0.04, 0.015, W4(9, 5.5, 1.6, 1), W4(4, 1, 0.1, 0), -9, 2, SP.STREAK, F.ADD | F.STRETCH | F.FLOOR);
  // and the blast lifts a little dust off the floor in front of him
  if (chance(0.45)) { const D = G.dust || DUST0, f = rnd(0.7, 1.5); emit(x + dx * f + rndS(0.25), 0.1, z + dz * f + rndS(0.25), dx * rnd(1, 2.6) + sx * rndS(1.2), rnd(0.15, 0.55), dz * rnd(1, 2.6) + sz * rndS(1.2), rnd(0.7, 1.2), 0.3, rnd(0.9, 1.5), W4(D[0] * 1.3, D[1] * 1.3, D[2] * 1.3, 0.13), W4(D[0], D[1], D[2], 0), 0.1, 2.4, chance(0.5) ? SP.SMOKE : SP.SMOKE2, F.LIT, rnd(TAU), rndS(0.8)); }
  light(x + dx * 0.5, y + 0.35, z + dz * 0.5, 0xffc48a, 44 * k, 11, 0.055, 2, 1);
}
// A round striking rock or metal: a hard white spark and a few that skip away, chips of stone, a puff of dust,
// and a pock mark if it struck low.
export function impact(x, y, z, dx, dz, dustCol = [0.42, 0.38, 0.34]) {
  const back = Math.atan2(-dx, -dz);
  emit(x, y, z, 0, 0, 0, 0.045, 0.5, 0.14, W4(12, 10, 7, 1), W4(7, 3, 0.5, 0), 0, 0, SP.FLARE, F.ADD, rnd(TAU));
  const n = 3 + ((Math.random() * 4) | 0);
  for (let i = 0; i < n; i++) { const a = back + rndS(1.25), s = rnd(5, 17); emit(x, y, z, Math.sin(a) * s, rnd(0.5, 7), Math.cos(a) * s, rnd(0.14, 0.42), rnd(0.04, 0.085), 0.015, W4(9, 5.5, 1.8, 1), W4(3, 0.6, 0.05, 0), -22, 1, SP.STREAK, F.ADD | F.STRETCH | F.FLOOR); }
  for (let i = 0; i < 4; i++) { const a = back + rndS(1.4), s = rnd(2, 7); emit(x, y, z, Math.sin(a) * s, rnd(1, 5.5), Math.cos(a) * s, rnd(0.5, 0.95), rnd(0.035, 0.08), rnd(0.03, 0.06), W4(dustCol[0] * 0.6, dustCol[1] * 0.6, dustCol[2] * 0.6, 1), W4(dustCol[0] * 0.5, dustCol[1] * 0.5, dustCol[2] * 0.5, 0.9), -20, 0.4, SP.SHARD, F.LIT | F.FLOOR, rnd(TAU), rndS(14)); }
  for (let i = 0; i < 2; i++) emit(x - dx * 0.1, y, z - dz * 0.1, -dx * rnd(0.6, 2.2) + rndS(0.7), rnd(0.2, 1.1), -dz * rnd(0.6, 2.2) + rndS(0.7), rnd(0.6, 1.1), 0.2, rnd(0.75, 1.25), W4(dustCol[0] * 1.4, dustCol[1] * 1.4, dustCol[2] * 1.4, 0.3), W4(dustCol[0], dustCol[1], dustCol[2], 0), 0.15, 2.4, chance(0.5) ? SP.SMOKE : SP.SMOKE2, F.LIT, rnd(TAU), rndS(1));
  light(x, y + 0.2, z, 0xffb070, 12, 4.5, 0.06, 0.5);
}
// A round going into something big: it should look like it hurt. More blood out of both sides, a wet flash at
// the wound, bits of hide thrown off, and a ring of dust as the thing rocks on its feet.
export function heavyHit(x, y, z, dx, dz, bc, hide, r = 1, crit = false) {
  const k = crit ? 1.5 : 1;
  emit(x, y, z, 0, 0, 0, 0.07, 1.25 * k, 0.5, W4(3 + bc[0] * 5, 1.5 + bc[1] * 5, 1 + bc[2] * 5, 1), W4(bc[0] * 3, bc[1] * 3, bc[2] * 3, 0), 0, 0, SP.FLARE, F.ADD, rnd(TAU));
  emit(x, y, z, -dx * 1.5, 0.4, -dz * 1.5, 0.3, 0.5 * k, 1.5 * k, W4(bc[0] * 1.6, bc[1] * 1.6, bc[2] * 1.6, 0.7), W4(bc[0] * 0.5, bc[1] * 0.5, bc[2] * 0.5, 0), 0, 2.5, SP.SMOKE2, F.LIT, rnd(TAU));
  decal(x, z, 0.5, 2.2 * r, 0, SP.RING, W4(0.5, 0.45, 0.4, 0.35), 0.3, 2, 0.3);
  // the spray back toward the shooter, and the heavier one out of the far side
  for (let i = 0; i < 11 * k; i++) { const s = rnd(3, 9); emit(x, y, z, -dx * s + rndS(3), rnd(1, 6), -dz * s + rndS(3), rnd(0.5, 0.9), rnd(0.07, 0.15), 0.05, W4(bc[0], bc[1], bc[2], 1), W4(bc[0] * 0.6, bc[1] * 0.6, bc[2] * 0.6, 0.7), -22, 0, SP.DOT, F.LIT | F.FLOOR); }
  for (let i = 0; i < 16 * k; i++) { const s = rnd(4, 13); emit(x + dx * r * 0.8, y, z + dz * r * 0.8, dx * s + rndS(3.5), rnd(0.5, 6.5), dz * s + rndS(3.5), rnd(0.5, 1.0), rnd(0.08, 0.2), 0.05, W4(bc[0], bc[1], bc[2], 1), W4(bc[0] * 0.6, bc[1] * 0.6, bc[2] * 0.6, 0.7), -22, 0, SP.DOT, F.LIT | F.FLOOR); }
  emit(x + dx * r * 0.6, y, z + dz * r * 0.6, dx * 4, 0.8, dz * 4, 0.36, 0.4, 1.6 * k, W4(bc[0], bc[1], bc[2], 0.6), W4(bc[0] * 0.5, bc[1] * 0.5, bc[2] * 0.5, 0), 0, 2, SP.SMOKE, F.LIT, rnd(TAU));
  // chips of hide and plate
  for (let i = 0; i < 5 + (crit ? 4 : 0); i++) { const a = Math.atan2(-dx, -dz) + rndS(1.5), s = rnd(3, 8); emit(x, y, z, Math.sin(a) * s, rnd(2, 7), Math.cos(a) * s, rnd(0.6, 1.1), rnd(0.06, 0.13), rnd(0.05, 0.1), W4(hide[0], hide[1], hide[2], 1), W4(hide[0] * 0.8, hide[1] * 0.8, hide[2] * 0.8, 0.9), -20, 0.3, SP.SHARD, F.LIT | F.FLOOR, rnd(TAU), rndS(16)); }
  if (chance(crit ? 0.9 : 0.3)) gib(0, x + dx * r * 0.5, y, z + dz * r * 0.5, dx * rnd(2, 6) + rndS(2), rnd(3, 6), dz * rnd(2, 6) + rndS(2), rnd(0.1, 0.2), hide, bc, 5);
  if (chance(0.5)) decal(x + dx * rnd(r, r + 1.6), z + dz * rnd(r, r + 1.6), 0.25, rnd(0.6, 1.3), Math.atan2(dx, dz) + rndS(0.4), SP.SPLAT3, W4(bc[0] * 0.3, bc[1] * 0.3, bc[2] * 0.3, 0.8), rnd(9, 16), 2);
  light(x, y + 0.3, z, new THREE.Color(0.5 + bc[0], 0.25 + bc[1], 0.15 + bc[2]), 16 * k, 5, 0.07, 0.6);
}
export function bloodHit(x, y, z, dx, dz, bc, amt = 1) {
  const n = (5 + Math.random() * 5) * amt | 0;
  for (let i = 0; i < n; i++) { const s = rnd(2, 9); emit(x, y, z, dx * s + rndS(2.5), rnd(0.5, 5), dz * s + rndS(2.5), rnd(0.5, 0.9), rnd(0.07, 0.17), 0.05, W4(bc[0], bc[1], bc[2], 1), W4(bc[0] * 0.6, bc[1] * 0.6, bc[2] * 0.6, 0.7), -22, 0, SP.DOT, F.LIT | F.FLOOR); }
  emit(x, y, z, dx * 2.5, 0.6, dz * 2.5, 0.28, 0.25, 1.0 * amt, W4(bc[0], bc[1], bc[2], 0.55), W4(bc[0] * 0.5, bc[1] * 0.5, bc[2] * 0.5, 0), 0, 2, SP.SMOKE, F.LIT, rnd(TAU));
  if (chance(0.12 * amt)) decal(x + dx * rnd(0.4, 1.6), z + dz * rnd(0.4, 1.6), 0.2, rnd(0.4, 0.9), Math.atan2(dx, dz) + rndS(0.5), SP.SPLAT3, W4(bc[0] * 0.3, bc[1] * 0.3, bc[2] * 0.3, 0.8), rnd(8, 14), 2);
}
export function sparkHit(x, y, z, dx, dz, col = [8, 4.5, 1.4], n = 9) {
  for (let i = 0; i < n; i++) { const s = rnd(4, 15), a = Math.atan2(-dx, -dz) + rndS(1.2); emit(x, y, z, Math.sin(a) * s, rnd(1, 7), Math.cos(a) * s, rnd(0.18, 0.5), rnd(0.05, 0.1), 0.02, W4(col[0], col[1], col[2], 1), W4(col[0] * 0.3, col[1] * 0.12, col[2] * 0.05, 0), -22, 1, SP.STREAK, F.ADD | F.STRETCH | F.FLOOR); }
  emit(x, y, z, 0, 0, 0, 0.07, 0.9, 0.3, W4(col[0], col[1], col[2], 1), W4(col[0], col[1] * 0.4, 0, 0), 0, 0, SP.FLARE, F.ADD, rnd(TAU));
  emit(x, y, z, rndS(0.6), 0.8, rndS(0.6), 0.6, 0.3, 1.1, W4(0.5, 0.47, 0.44, 0.3), SMK1, 0.4, 1.5, SP.SMOKE2, F.LIT, rnd(TAU), rndS(1));
  light(x, y + 0.2, z, new THREE.Color(col[0], col[1], col[2]).multiplyScalar(0.12), 14, 5, 0.09, 0.5);
}
export function dust(x, z, n = 3, size = 1, col = [0.42, 0.38, 0.34]) {
  for (let i = 0; i < n; i++) emit(x + rndS(0.3 * size), 0.15, z + rndS(0.3 * size), rndS(1.2), rnd(0.3, 1.1), rndS(1.2), rnd(0.6, 1.2), 0.3 * size, rnd(1, 1.7) * size, W4(col[0], col[1], col[2], 0.3), W4(col[0], col[1], col[2], 0), 0.2, 1.5, chance(0.5) ? SP.SMOKE : SP.SMOKE2, F.LIT, rnd(TAU), rndS(0.8));
}
export function scuff(x, z, dx, dz, size, col, a = 0.2) {
  emit(x + rndS(0.15), 0.12, z + rndS(0.15), -dx * 0.9 + rndS(0.4), rnd(0.3, 0.9), -dz * 0.9 + rndS(0.4), rnd(0.7, 1.3), 0.26 * size, rnd(0.9, 1.5) * size, W4(col[0] * 1.5, col[1] * 1.5, col[2] * 1.5, a), W4(col[0] * 1.5, col[1] * 1.5, col[2] * 1.5, 0), 0.12, 1.6, chance(0.5) ? SP.SMOKE : SP.SMOKE2, F.LIT, rnd(TAU), rndS(0.8));
}
// A creature coming apart. scale ~ body size; (dx,dz) is the push direction; force in m/s.
export function gore(x, z, scale, pal, dx = 0, dz = 0, force = 6, big = false, parts = false) {
  const bc = pal.blood, n = parts ? (big ? 4 : 2) : (big ? 9 : 5 + ((Math.random() * 3) | 0));
  for (let i = 0; i < n; i++) {
    const a = rnd(TAU), s = rnd(2, 7) * (big ? 1.5 : 1);
    gib(i % 3 === 2 ? 1 : 0, x + rndS(0.3 * scale), rnd(0.3, 0.9) * scale, z + rndS(0.3 * scale), Math.cos(a) * s + dx * force, rnd(4, 10) * (big ? 1.3 : 1), Math.sin(a) * s + dz * force, rnd(0.16, 0.36) * scale * (i % 3 === 2 ? 1.4 : 1), i % 3 === 2 ? pal.bone : pal.flesh, bc, rnd(5, 9));
  }
  const m = big ? 46 : 22;
  for (let i = 0; i < m; i++) { const a = rnd(TAU), s = rnd(1, 8) * (big ? 1.4 : 1); emit(x, rnd(0.2, 0.8) * scale, z, Math.cos(a) * s + dx * force * 0.7, rnd(2, 9), Math.sin(a) * s + dz * force * 0.7, rnd(0.6, 1.1), rnd(0.09, 0.24) * scale, 0.06, W4(bc[0], bc[1], bc[2], 1), W4(bc[0] * 0.6, bc[1] * 0.6, bc[2] * 0.6, 0.7), -24, 0, SP.DOT, F.LIT | F.FLOOR); }
  for (let i = 0; i < (big ? 6 : 3); i++) emit(x + rndS(0.3), rnd(0.3, 0.8) * scale, z + rndS(0.3), rndS(2.5) + dx * 2, rnd(0.5, 2.5), rndS(2.5) + dz * 2, rnd(0.3, 0.55), 0.5 * scale, rnd(1.4, 2.4) * scale, W4(bc[0], bc[1], bc[2], 0.7), W4(bc[0] * 0.4, bc[1] * 0.4, bc[2] * 0.4, 0), -1, 2.5, chance(0.5) ? SP.SMOKE : SP.SMOKE2, F.LIT, rnd(TAU), rndS(2));
  decal(x, z, 0.4 * scale, rnd(1.3, 1.9) * scale * (big ? 1.5 : 1), rnd(TAU), SP.SPLAT + ((Math.random() * 2) | 0), W4(bc[0] * 0.3, bc[1] * 0.3, bc[2] * 0.3, 0.88), rnd(14, 24), 2);
  if (dx || dz) decal(x + dx * scale * 1.2, z + dz * scale * 1.2, 0.4, rnd(1.4, 2.2) * scale, Math.atan2(dx, dz) + rndS(0.3), SP.SPLAT3, W4(bc[0] * 0.3, bc[1] * 0.3, bc[2] * 0.3, 0.8), rnd(12, 20), 2);
  if (pal.glow) { emit(x, 0.5 * scale, z, 0, 0, 0, 0.12, 1.2 * scale, 2.6 * scale, W4(pal.glow[0], pal.glow[1], pal.glow[2], 1), W4(pal.glow[0] * 0.3, pal.glow[1] * 0.3, pal.glow[2] * 0.3, 0), 0, 0, SP.SOFT, F.ADD); }
}
const PAL = {
  fire: { f0: FIRE0, f1: FIRE1, sp: [9, 5, 1.4], lt: 0xff8a30, ring: [5, 2.4, 0.6] },
  acid: { f0: W4(0.8, 3.2, 0.3, 1), f1: W4(0.05, 0.6, 0.02, 0), sp: [3, 9, 1.5], lt: 0x70ff40, ring: [1.4, 5, 0.6] },
  spore: { f0: W4(0.3, 3.0, 2.0, 1), f1: W4(0.0, 0.5, 0.4, 0), sp: [1.5, 8, 6], lt: 0x40ffc0, ring: [0.6, 4, 3] },
  crystal: { f0: W4(2.8, 0.5, 3.6, 1), f1: W4(0.5, 0.0, 0.8, 0), sp: [8, 3, 10], lt: 0xd060ff, ring: [4, 1, 5] },
  frost: { f0: W4(0.8, 2.6, 3.8, 1), f1: W4(0.05, 0.4, 0.9, 0), sp: [4, 8, 11], lt: 0x70d0ff, ring: [1.5, 4, 6] },
  plasma: { f0: W4(1.4, 2.6, 5.0, 1), f1: W4(0.1, 0.25, 1.1, 0), sp: [6, 9, 14], lt: 0x80b0ff, ring: [2.5, 4, 7] },
  egg: { f0: W4(3.2, 1.7, 0.25, 1), f1: W4(0.7, 0.12, 0.0, 0), sp: [9, 6, 1.5], lt: 0xffb040, ring: [5, 3, 0.5] },
};
// An explosion, in the order it happens. A white flash, two frames. A fireball that is over in a third of a second and
// rolls up into dark smoke as it goes. Sparks and burning bits. And, if it went off on the ground, the ground:
// groundBreak() cracks it, heaves it up and throws the dirt and dust that make the blast look heavy.
export function explosion(x, z, size = 1, kind = 'fire', y = 0.6) {
  const P = PAL[kind] || PAL.fire, S = size, hot = kind === 'fire' || kind === 'egg' || kind === 'plasma', low = y < 1.6;
  emit(x, y + 0.3, z, 0, 0, 0, 0.07, 2.2 * S, 3.6 * S, W4(9, 7.5, 5, 1), W4(P.f0[0] * 2, P.f0[1] * 2, P.f0[2] * 2, 0), 0, 0, SP.SOFT, F.ADD);
  emit(x, y + 0.2, z, 0, 0, 0, 0.12, 2.0 * S, 7.5 * S, W4(P.f0[0] * 1.6, P.f0[1] * 1.6, P.f0[2] * 1.6, 1), W4(P.f1[0], P.f1[1], P.f1[2], 0), 0, 0, SP.FLARE, F.ADD, rnd(TAU));
  const nf = Math.round(24 * Math.min(2, S) + 8);
  for (let i = 0; i < nf; i++) {
    const a = rnd(TAU), el = rnd(0.1, 1.35), s = rnd(1.5, 9) * S, heat = rnd(0.6, 1.5);
    emit(x + Math.cos(a) * 0.3 * S, y + rnd(0, 0.5), z + Math.sin(a) * 0.3 * S, Math.cos(a) * Math.cos(el) * s, Math.sin(el) * s * 0.9 + 1, Math.sin(a) * Math.cos(el) * s, rnd(0.22, 0.6), rnd(0.35, 0.8) * S, rnd(1.1, 2.1) * S, W4(P.f0[0] * heat, P.f0[1] * heat, P.f0[2] * heat, 1), P.f1, 2.5, 3.6, i % 3 === 0 ? SP.SMOKE2 : SP.FLAME, F.ADD, rnd(TAU), rndS(3));
  }
  // the smoke the fire turns into: born inside it, dark, thrown out fast and then slow, and rising
  const nk = Math.round((hot ? 13 : 7) * Math.min(2, S) + 4);
  for (let i = 0; i < nk; i++) {
    const a = rnd(TAU), s = rnd(2, 8) * S, k = hot ? rnd(0.5, 1) : 1.6;
    emit(x + Math.cos(a) * 0.3 * S, y + rnd(0.1, 0.9), z + Math.sin(a) * 0.3 * S, Math.cos(a) * s, rnd(2.2, 6) * Math.sqrt(S), Math.sin(a) * s, rnd(1.5, 3.2), rnd(0.6, 1.0) * puff(S), rnd(2.4, 4.0) * puff(S), W4(0.16 * k, 0.14 * k, 0.13 * k, 0.8), W4(0.07, 0.07, 0.07, 0), 0.8, 2.6, chance(0.5) ? SP.SMOKE : SP.SMOKE2, F.LIT, rnd(TAU), rndS(0.9));
  }
  const ns = Math.round(26 * Math.min(2.2, S));
  for (let i = 0; i < ns; i++) { const a = rnd(TAU), el = rnd(0.1, 1.4), s = rnd(7, 24) * Math.sqrt(S); emit(x, y, z, Math.cos(a) * Math.cos(el) * s, Math.sin(el) * s, Math.sin(a) * Math.cos(el) * s, rnd(0.4, 1.1), rnd(0.06, 0.13), 0.02, W4(P.sp[0], P.sp[1], P.sp[2], 1), W4(P.sp[0] * 0.3, P.sp[1] * 0.1, P.sp[2] * 0.05, 0), -20, 0.8, SP.STREAK, F.ADD | F.STRETCH | F.FLOOR); }
  for (let i = 0; i < 12 * S; i++) emit(x + rndS(1.5 * S), y + rnd(0, 1.5), z + rndS(1.5 * S), rndS(1.5), rnd(0.5, 2.5), rndS(1.5), rnd(1.2, 2.8), 0.09, 0.03, W4(P.sp[0], P.sp[1], P.sp[2], 1), W4(P.sp[0] * 0.5, P.sp[1] * 0.2, 0, 0), 0.6, 0.6, SP.DOT, F.ADD);
  if (kind !== 'fire' && kind !== 'egg') decal(x, z, 1.2 * S, 10.5 * S, 0, SP.RING, W4(P.ring[0] * 0.5, P.ring[1] * 0.5, P.ring[2] * 0.5, 0.45), 0.32, 1, 0.32);      // (a fire's ring is its dust)
  if (low) {
    decal(x, z, 2.2 * S, 3.6 * S, rnd(TAU), SP.SCORCH, W4(0.012, 0.01, 0.01, 0.85), rnd(30, 45), 0, 0.1);
    decal(x, z, 1.5 * S, 2.4 * S, rnd(TAU), SP.SOFT, W4(P.ring[0] * 0.22, P.ring[1] * 0.16, P.ring[2] * 0.14, 1), 1.8, 1, 0.1);
    groundBreak(x, z, S, { hot });
  }
  light(x, y + 1.2, z, P.lt, 260 * S, 14 * Math.sqrt(S) + 4, 0.5, 4, 2.2);
  shockwave(x, y, z, 0.9 * Math.min(1.6, S), 0.85 + S * 0.25, 0.5);
  shake(0.42 * Math.min(1.8, S), x, z); zoomPunch(0.012 * S);
  post.uFlash.value = Math.max(post.uFlash.value, 0.025 * S * sat(1.3 - Math.hypot(x - gfx.cam.tx, z - gfx.cam.tz) / 24));
  sfx('boom', x, z, Math.min(1.4, 0.6 + S * 0.4), 1.15 - S * 0.2);
}
export function burrow(x, z, col = [0.3, 0.27, 0.24], size = 1) {
  dust(x, z, 4, 1.2 * size, col);
  for (let i = 0; i < 7; i++) { const a = rnd(TAU), s = rnd(2, 6); emit(x, 0.1, z, Math.cos(a) * s, rnd(3, 8), Math.sin(a) * s, rnd(0.5, 0.9), rnd(0.1, 0.22) * size, 0.08, W4(col[0], col[1], col[2], 1), W4(col[0], col[1], col[2], 0.8), -22, 0, SP.SHARD, F.LIT | F.FLOOR, rnd(TAU), rndS(10)); }
  decal(x, z, 0.5, rnd(1.6, 2.2) * size, rnd(TAU), SP.SCORCH, W4(0.02, 0.016, 0.014, 0.7), rnd(10, 16), 0, 0.2);
}
export function flameLick(x, y, z, size = 1, hot = 1) {
  emit(x + rndS(0.2), y, z + rndS(0.2), rndS(0.6), rnd(1.5, 3.2), rndS(0.6), rnd(0.25, 0.5), 0.5 * size, 0.12 * size, W4(8 * hot, 3.6 * hot, 0.8 * hot, 1), W4(2, 0.3, 0.02, 0), 2, 1, chance(0.5) ? SP.FLAME : SP.FLAME, F.ADD, rndS(0.4), rndS(2));
}
// drifting things in the air around the camera: embers, spores, crystal dust, snow, and ground mist
let moteAcc = 0, mistAcc = 0;
export function ambient(dt, cx, cz, biome, amount = 1) {
  moteAcc += dt * 11 * amount; mistAcc += dt * 2.2;
  const m = biome.mote, k = biome.moteKind;
  while (moteAcc > 1) {
    moteAcc -= 1; const x = cx + rndS(24), z = cz + rnd(-18, 15);
    if (k === 0) emit(x, rnd(0.1, 1.5), z, rndS(0.8) + 0.6, rnd(0.6, 2.2), rndS(0.8), rnd(2, 4.5), rnd(0.05, 0.1), 0.02, W4(m.r * 2.4, m.g * 2.4, m.b * 2.4, 1), W4(m.r, m.g * 0.4, 0, 0), 0.3, 0.2, SP.DOT, F.ADD);
    else if (k === 1) emit(x, rnd(0.2, 3), z, rndS(0.4), rnd(-0.1, 0.4), rndS(0.4), rnd(3, 6), rnd(0.05, 0.11), 0.05, W4(m.r * 1.6, m.g * 1.6, m.b * 1.6, 1), W4(m.r, m.g, m.b, 0), 0, 0.3, SP.SOFT, F.ADD);
    else if (k === 2) emit(x, rnd(0.2, 3.5), z, rndS(0.3), rnd(-0.2, 0.2), rndS(0.3), rnd(1.5, 3.5), rnd(0.04, 0.1), 0.02, W4(m.r * 2, m.g * 2, m.b * 2, 1), W4(m.r, m.g, m.b, 0), 0, 0.2, SP.FLARE, F.ADD, rnd(TAU), rndS(2));
    else emit(x, rnd(3, 7), z, 1.6 + rndS(0.5), rnd(-2.6, -1.6), 0.8 + rndS(0.5), rnd(2.5, 4), rnd(0.05, 0.09), 0.05, W4(1.5, 1.6, 1.8, 0.9), W4(1.5, 1.6, 1.8, 0.6), 0, 0, SP.DOT, F.LIT | F.FLOOR);
  }
  while (mistAcc > 1) {
    mistAcc -= 1; const f = biome.fog;
    const c = W4(0.5 + f.r * 5, 0.5 + f.g * 5, 0.5 + f.b * 5, 0.055);
    emit(cx + rndS(26), rnd(0.5, 1.4), cz + rnd(-19, 15), rndS(0.5) + 0.3, 0.02, rndS(0.4), rnd(6, 10), rnd(5, 7), rnd(8, 11), c, c, 0, 0, chance(0.5) ? SP.SMOKE : SP.SMOKE2, F.LIT | F.HUMP, rnd(TAU), rndS(0.06));
  }
}

export function initFx() {
  const atlas = makeAtlas();
  initParticles(atlas); initDecals(atlas); initBeams(); initGibs(); initShade();
}
export function updateFx(dt) {
  updateGibs(dt); updateRubble(dt); drawBolts(dt);
  flushParticles();
  for (const L of layers) if (L.dirty) { L.ib.addUpdateRange(0, L.N * DS); L.ib.needsUpdate = true; L.dirty = false; }
  bGeo.instanceCount = bcount; if (bcount) { bIB.addUpdateRange(0, bcount * BS); bIB.needsUpdate = true; } bcount = 0;
  sMesh.count = sCount; if (sCount) { sMesh.instanceMatrix.needsUpdate = true; sA.needsUpdate = true; } sCount = 0;
  post.uFlash.value *= Math.exp(-dt * 14);
}
export function clearFx() { gibs.length = 0; bolts.length = 0; slabs.length = 0; for (const L of layers) { L.arr.fill(0); L.dirty = true; } }
