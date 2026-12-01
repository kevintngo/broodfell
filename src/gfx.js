// Renderer, lights, camera rig and the post-processing chain (HDR, soft particles, bloom, grade).
import * as THREE from 'three';
import { G, clamp, damp, lerp, sat } from './core.js';

export const gfx = {};
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// Lighting data that unlit effects (particles, decals) read so they still sit in the scene's light.
export const fxU = {
  uTime: { value: 0 },
  uAmb: { value: new THREE.Color(0.05, 0.06, 0.08) },
  uFlashPos: { value: V() }, uFlashDir: { value: V(0, 0, 1) }, uFlashCol: { value: new THREE.Color(1, 0.9, 0.75) },
  uFlashCone: { value: new THREE.Vector2(0.8, 0.95) },
  uPL: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },   // xyz + radius
  uPLc: { value: Array.from({ length: 8 }, () => V()) },
  uRes: { value: new THREE.Vector2(1, 1) },
  tDepth: { value: null }, uNearFar: { value: new THREE.Vector2(1, 200) },
  uFogCol: { value: new THREE.Color(0, 0, 0) }, uFogDen: { value: 0.01 },
};
export const FX_LIGHT_GLSL = /* glsl */`
uniform vec3 uAmb; uniform vec3 uFlashPos; uniform vec3 uFlashDir; uniform vec3 uFlashCol; uniform vec2 uFlashCone;
uniform vec4 uPL[8]; uniform vec3 uPLc[8];
vec3 fxLight(vec3 wp){
  vec3 l = uAmb;
  vec3 d = wp - uFlashPos; float dl = length(d) + 1e-4; d /= dl;
  float c = smoothstep(uFlashCone.x, uFlashCone.y, dot(d, uFlashDir));
  l += uFlashCol * c / (1.0 + 0.012 * dl * dl) * smoothstep(34.0, 20.0, dl);
  for (int i = 0; i < 8; i++) { vec3 q = wp - uPL[i].xyz; float r = uPL[i].w; float a = max(0.0, 1.0 - dot(q, q) / (r * r)); l += uPLc[i] * a * a; }
  return l;
}`;

const FSV = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const fsGeo = new THREE.BufferGeometry();
fsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
fsGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const fsMesh = new THREE.Mesh(fsGeo, null); fsMesh.frustumCulled = false;
function pass(mat, target) { fsMesh.material = mat; gfx.renderer.setRenderTarget(target); gfx.renderer.render(fsMesh, fsCam); }
const SM = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: FSV, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });

const copyMat = SM(/* glsl */`varying vec2 vUv; uniform sampler2D t; void main(){ gl_FragColor = texture2D(t, vUv); }`, { t: { value: null } });
const downMat = SM(/* glsl */`
varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
float kw(vec3 c){ return 1.0 / (1.0 + max(c.r, max(c.g, c.b))); }
void main(){
  vec3 a = texture2D(t, vUv + px * vec2(-2.0, 2.0)).rgb, b = texture2D(t, vUv + px * vec2(0.0, 2.0)).rgb, c = texture2D(t, vUv + px * vec2(2.0, 2.0)).rgb;
  vec3 d = texture2D(t, vUv + px * vec2(-2.0, 0.0)).rgb, e = texture2D(t, vUv).rgb, f = texture2D(t, vUv + px * vec2(2.0, 0.0)).rgb;
  vec3 g = texture2D(t, vUv + px * vec2(-2.0, -2.0)).rgb, h = texture2D(t, vUv + px * vec2(0.0, -2.0)).rgb, i = texture2D(t, vUv + px * vec2(2.0, -2.0)).rgb;
  vec3 j = texture2D(t, vUv + px * vec2(-1.0, 1.0)).rgb, k = texture2D(t, vUv + px * vec2(1.0, 1.0)).rgb, l = texture2D(t, vUv + px * vec2(-1.0, -1.0)).rgb, m = texture2D(t, vUv + px * vec2(1.0, -1.0)).rgb;
  vec3 col;
  if (first > 0.5) {
    vec3 g0 = (a + b + d + e) * 0.25, g1 = (b + c + e + f) * 0.25, g2 = (d + e + g + h) * 0.25, g3 = (e + f + h + i) * 0.25, g4 = (j + k + l + m) * 0.25;
    float w0 = kw(g0), w1 = kw(g1), w2 = kw(g2), w3 = kw(g3), w4 = kw(g4) * 4.0;
    col = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4);
  } else {
    col = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  }
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
const upMat = SM(/* glsl */`
varying vec2 vUv; uniform sampler2D t; uniform sampler2D tPrev; uniform vec2 px; uniform float mixk;
void main(){
  vec3 s = texture2D(t, vUv).rgb * 4.0;
  s += (texture2D(t, vUv + px * vec2(-1.0, 0.0)).rgb + texture2D(t, vUv + px * vec2(1.0, 0.0)).rgb + texture2D(t, vUv + px * vec2(0.0, -1.0)).rgb + texture2D(t, vUv + px * vec2(0.0, 1.0)).rgb) * 2.0;
  s += texture2D(t, vUv + px * vec2(-1.0, -1.0)).rgb + texture2D(t, vUv + px * vec2(1.0, -1.0)).rgb + texture2D(t, vUv + px * vec2(-1.0, 1.0)).rgb + texture2D(t, vUv + px * vec2(1.0, 1.0)).rgb;
  gl_FragColor = vec4(mix(texture2D(tPrev, vUv).rgb, s / 16.0, mixk), 1.0);
}`, { t: { value: null }, tPrev: { value: null }, px: { value: new THREE.Vector2() }, mixk: { value: 0.6 } });

export const post = {
  uBloom: { value: 0.075 }, uBloomAdd: { value: 0.02 }, uExposure: { value: 1.3 }, uVig: { value: 0.58 }, uGrain: { value: 0.03 }, uCA: { value: 0.2 },
  uSat: { value: 1.08 }, uContrast: { value: 1.08 }, uTint: { value: new THREE.Color(1, 1, 1) }, uLift: { value: new THREE.Color(0, 0, 0) },
  uFlash: { value: 0 }, uHurt: { value: 0 }, uLowHp: { value: 0 }, uDof: { value: 0.75 }, uFade: { value: 1 }, uFocusY: { value: 0.5 },
  uShock: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0)) }, uAspect: { value: 1 }, uTime: fxU.uTime,
  tScene: { value: null }, tBloom: { value: null }, tBlur: { value: null },
};
const compMat = SM(/* glsl */`
varying vec2 vUv;
uniform sampler2D tScene, tBloom, tBlur;
uniform float uBloom, uBloomAdd, uExposure, uVig, uGrain, uCA, uSat, uContrast, uFlash, uHurt, uLowHp, uDof, uFade, uFocusY, uAspect, uTime;
uniform vec3 uTint, uLift; uniform vec4 uShock[4];
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main(){
  vec2 uv = vUv;
  for (int i = 0; i < 4; i++) {
    vec4 s = uShock[i]; if (s.w <= 0.0) continue;
    vec2 d = (uv - s.xy) * vec2(uAspect, 1.0); float dist = length(d) + 1e-5;
    float w = exp(-pow((dist - s.z) / 0.035, 2.0)) * s.w;
    uv += (d / dist) / vec2(uAspect, 1.0) * w * -0.03;
  }
  vec2 dc = uv - 0.5; float r2 = dot(dc, dc);
  vec2 off = dc * r2 * uCA * 0.03;
  vec3 col = vec3(texture2D(tScene, uv + off).r, texture2D(tScene, uv).g, texture2D(tScene, uv - off).b);
  float coc = smoothstep(0.16, 0.52, abs(uv.y - uFocusY)) * uDof;
  col = mix(col, texture2D(tBlur, uv).rgb, coc);
  vec3 bl = texture2D(tBloom, uv).rgb;
  col = mix(col, bl, uBloom) + bl * uBloomAdd;
  col *= uExposure;
  col += uFlash * vec3(1.0, 0.92, 0.8);
  col = aces(col);
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSat * (1.0 - 0.55 * uLowHp));
  col = (col - 0.5) * uContrast + 0.5;
  col = col * uTint + uLift * (1.0 - col);
  float v = smoothstep(0.25, 1.05, length(dc * vec2(1.0, 0.82)) * 1.35);
  col *= 1.0 - v * uVig;
  col = mix(col, vec3(0.55, 0.0, 0.0), sat((uHurt + uLowHp * (0.35 + 0.15 * sin(uTime * 6.0))) * smoothstep(0.15, 0.75, length(dc)) ));
  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  col += (h12(gl_FragCoord.xy + fract(uTime) * 100.0) - 0.5) * uGrain;
  gl_FragColor = vec4(col * uFade, 1.0);
}`.replace(/sat\(/g, 'clamp01('), post);
compMat.fragmentShader = 'float clamp01(float x){ return clamp(x, 0.0, 1.0); }\n' + compMat.fragmentShader;

let W = 2, H = 2, rtScene, rtFX, mips = [], resScale = 1, maxScale = 1;
const NM = 6;
function makeTargets() {
  const r = gfx.renderer;
  if (rtScene) { rtScene.dispose(); rtFX.dispose(); for (const m of mips) { m.d.dispose(); m.u.dispose(); } }
  const dt = new THREE.DepthTexture(W, H); dt.type = THREE.UnsignedIntType; dt.minFilter = dt.magFilter = THREE.NearestFilter;
  rtScene = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: G.quality > 0 ? 4 : 0, depthTexture: dt, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
  rtFX = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
  mips = []; let w = W, h = H;
  for (let i = 0; i < NM; i++) {
    w = Math.max(2, w >> 1); h = Math.max(2, h >> 1);
    const o = { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter };
    mips.push({ d: new THREE.WebGLRenderTarget(w, h, o), u: new THREE.WebGLRenderTarget(w, h, o), w, h });
  }
  fxU.tDepth.value = dt; fxU.uRes.value.set(W, H);
  post.uAspect.value = W / H;
  void r;
}
export function resize() {
  // (a recording sets G.capture to an exact picture size, whatever the window is)
  const r = gfx.renderer, cw = G.capture ? G.capture[0] : innerWidth, ch = G.capture ? G.capture[1] : innerHeight;
  const base = G.capture ? 1 : Math.min(devicePixelRatio || 1, 1.5) * resScale;
  let w = Math.round(cw * base), h = Math.round(ch * base);
  const cap = 2200 * 1240; if (w * h > cap) { const k = Math.sqrt(cap / (w * h)); w = Math.round(w * k); h = Math.round(h * k); }
  W = Math.max(2, w); H = Math.max(2, h);
  r.setSize(W, H, false);
  gfx.camera.aspect = cw / ch; gfx.camera.updateProjectionMatrix();
  makeTargets();
}

export function initGfx() {
  const canvas = document.getElementById('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false, alpha: false });
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = false;
  renderer.info.autoReset = false;
  gfx.renderer = G.renderer = renderer;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x05070a, 0.012);
  gfx.scene = G.scene = scene;
  const camera = new THREE.PerspectiveCamera(30, 1, 2, 220);
  camera.layers.enable(1);
  gfx.camera = G.camera = camera;

  // a small studio-like environment so metal and wet surfaces have something to reflect
  const pm = new THREE.PMREMGenerator(renderer);
  const env = new THREE.Scene();
  const eg = new THREE.SphereGeometry(10, 16, 8);
  env.add(new THREE.Mesh(eg, new THREE.MeshBasicMaterial({ color: 0x0a0d12, side: THREE.BackSide })));
  const blob = (c, x, y, z, s) => { const m = new THREE.Mesh(new THREE.SphereGeometry(s, 12, 8), new THREE.MeshBasicMaterial({ color: c })); m.position.set(x, y, z); env.add(m); };
  blob(new THREE.Color(1.6, 1.7, 2.0), 0, 8, 2, 3); blob(new THREE.Color(1.2, 0.8, 0.5), 7, 3, -4, 1.6); blob(new THREE.Color(0.4, 0.6, 1.0), -7, 2, 5, 2.0);
  scene.environment = pm.fromScene(env, 0.04).texture; scene.environmentIntensity = 0.3;
  pm.dispose();

  gfx.hemi = new THREE.HemisphereLight(0x3a4658, 0x0a0806, 0.35); scene.add(gfx.hemi);
  const moon = gfx.moon = new THREE.DirectionalLight(0x8fa6d8, 0.55);
  // The moon is the key light: everything that stands up throws a long soft shadow from it.
  const coarse = matchMedia('(pointer: coarse)').matches, SM = coarse ? 2048 : 4096; gfx.shadowPx = SM;
  moon.castShadow = true; moon.shadow.mapSize.set(SM, SM);
  const sc = moon.shadow.camera; sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26; sc.near = 1; sc.far = 140; sc.updateProjectionMatrix();
  moon.shadow.bias = -0.0005; moon.shadow.normalBias = 0.05; moon.shadow.radius = coarse ? 3 : 4.5;
  scene.add(moon, moon.target);

  const spot = gfx.flash = new THREE.SpotLight(0xfff0d8, 85, 40, 0.5, 0.65, 0.65);
  spot.castShadow = true; spot.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048); spot.shadow.camera.near = 0.6; spot.shadow.camera.far = 36;
  spot.shadow.bias = -0.0012; spot.shadow.normalBias = 0.03; spot.shadow.radius = 2.5;
  scene.add(spot, spot.target);
  gfx.suit = new THREE.PointLight(0xffe2c4, 2.2, 6, 1.4); scene.add(gfx.suit);
  gfx.pls = [];
  for (let i = 0; i < 11; i++) { const p = new THREE.PointLight(0xffffff, 0, 10, 2); p.userData = { life: 0, dur: 1, peak: 0, pow: 1, prio: 0, hold: false }; scene.add(p); gfx.pls.push(p); }

  gfx.cam = { tx: 0, tz: 0, dist: 24, pitch: 0.98, trauma: 0, kick: V(), kickV: V(), zoom: 1, zoomT: 1, roll: 0, lookX: 0, lookZ: 0 };
  resize(); addEventListener('resize', resize);
}

// ---- pooled dynamic point lights ------------------------------------------------------------------
// Flashes (muzzle, explosions): light(x,y,z, colour, peak, radius, seconds). Returns the light.
const tmpC = new THREE.Color();
export const HOLD = 6;
export function light(x, y, z, color, peak, radius, dur = 0.15, prio = 1, pow = 1.6) {
  let best = null, bs = 1e9;
  for (let i = HOLD; i < gfx.pls.length; i++) { const p = gfx.pls[i], u = p.userData; const s = u.life <= 0 ? -1 : p.intensity * u.prio; if (s < bs) { bs = s; best = p; } }
  if (!best || bs > peak * prio * 3) return null;
  best.position.set(x, y, z); best.color.set(color); best.intensity = peak; best.distance = radius;
  const u = best.userData; u.life = dur; u.dur = dur; u.peak = peak; u.prio = prio; u.pow = pow; u.hold = false;
  return best;
}
export function updateLights(dt) {
  for (let i = 0; i < gfx.pls.length; i++) {
    const p = gfx.pls[i], u = p.userData;
    if (!u.hold) { if (u.life > 0) { u.life -= dt; p.intensity = u.life > 0 ? u.peak * Math.pow(u.life / u.dur, u.pow) : 0; } else p.intensity = 0; }
    // smoke and dust are lit by eight of them: the three nearest glows and the five effect lights
    const j = i < 3 ? i : i >= HOLD ? 3 + i - HOLD : -1; if (j < 0 || j > 7) continue;
    const k = p.intensity * 0.005;
    fxU.uPL.value[j].set(p.position.x, p.position.y, p.position.z, Math.max(0.01, p.distance));
    fxU.uPLc.value[j].set(p.color.r * k, p.color.g * k, p.color.b * k);
  }
}
// A light that stays until released (glowing props near the player).
export function holdLight(i, x, y, z, color, inten, radius) {
  const p = gfx.pls[i], u = p.userData;
  u.hold = true; p.position.set(x, y, z); tmpC.set(color); p.color.copy(tmpC); p.intensity = inten; p.distance = radius;
}
export function releaseLight(i) { const u = gfx.pls[i].userData; if (u.hold) { u.hold = false; u.life = 0; gfx.pls[i].intensity = 0; } }

// ---- camera ---------------------------------------------------------------------------------------
export function shake(amount, x, z) {
  const c = gfx.cam; let k = 1;
  if (x !== undefined) { const d = Math.hypot(x - c.tx, z - c.tz); k = sat(1.25 - d / 26); }
  c.trauma = Math.min(0.8, c.trauma + amount * k * 0.6);
}
export function kick(dx, dz, amt) { const c = gfx.cam; c.kickV.x += dx * amt; c.kickV.z += dz * amt; }
export function zoomPunch(a) { gfx.cam.zoom = Math.max(0.9, gfx.cam.zoom - a); }
const shocks = [];
export function shockwave(x, y, z, strength = 1, speed = 0.9, life = 0.55) { shocks.push({ p: V(x, y, z), t: 0, life, strength, speed }); if (shocks.length > 4) shocks.shift(); }
const tmpV = V();
let nt = 0;
const n1 = (t, s) => Math.sin(t * 1.0 + s) * 0.5 + Math.sin(t * 2.3 + s * 1.7) * 0.3 + Math.sin(t * 4.1 + s * 0.3) * 0.2;
export function updateCamera(dt, px, pz, lookX, lookZ) {
  const c = gfx.cam, cam = gfx.camera;
  c.lookX = damp(c.lookX, lookX, 2.2, dt); c.lookZ = damp(c.lookZ, lookZ, 2.2, dt);
  c.tx = damp(c.tx, px + c.lookX, 5.5, dt); c.tz = damp(c.tz, pz + c.lookZ, 5.5, dt);
  c.trauma = Math.max(0, c.trauma - dt * 1.35);
  c.kickV.x += (-c.kick.x * 180 - c.kickV.x * 16) * dt; c.kickV.z += (-c.kick.z * 180 - c.kickV.z * 16) * dt;
  c.kick.x += c.kickV.x * dt; c.kick.z += c.kickV.z * dt;
  c.zoom = damp(c.zoom, c.zoomT, 4, dt);
  nt += dt * 34;
  const s = c.trauma * c.trauma;
  const sx = n1(nt, 1.3) * s * 0.9, sz = n1(nt, 7.7) * s * 0.9, sy = n1(nt, 3.1) * s * 0.4;
  const d = c.dist * c.zoom, cy = Math.sin(c.pitch) * d, cz = Math.cos(c.pitch) * d;
  const tx = c.tx + c.kick.x + sx, tz = c.tz + c.kick.z + sz;
  // A film camera, when one is set: placed and pointed outright (c.cine = { px, py, pz, tx, ty, tz, fov }); shake still applies.
  if (c.cine) { const k = c.cine; cam.position.set(k.px + sx, k.py + sy, k.pz + sz); cam.lookAt(k.tx + sx * 0.5, k.ty, k.tz + sz * 0.5); c.tx = k.tx; c.tz = k.tz; if (k.fov && Math.abs(cam.fov - k.fov) > 0.01) { cam.fov = k.fov; cam.updateProjectionMatrix(); } }
  else {
  cam.position.set(tx, cy + sy + (c.lookY || 0), tz + cz);
  cam.lookAt(tx, c.lookY === undefined ? 0.8 : c.lookY, tz);
  }
  cam.rotateZ(n1(nt * 0.8, 5.2) * s * 0.035);
  cam.updateMatrixWorld();
  fxU.uNearFar.value.set(cam.near, cam.far);
  // keep the moon's shadow box centred on the view (snapped so the shadow edges do not crawl)
  const m = gfx.moon, snap = 52 / gfx.shadowPx * 8;
  const mx = Math.round(c.tx / snap) * snap, mz = Math.round(c.tz / snap) * snap;
  m.target.position.set(mx, 0, mz); m.position.set(mx + 46, 50, mz + 26); m.target.updateMatrixWorld();
  // screen-space shockwaves
  for (let i = shocks.length - 1; i >= 0; i--) { shocks[i].t += dt; if (shocks[i].t >= shocks[i].life) shocks.splice(i, 1); }
  for (let i = 0; i < 4; i++) {
    const u = post.uShock.value[i], sh = shocks[i];
    if (!sh) { u.w = 0; continue; }
    const a = sh.t / sh.life;
    tmpV.copy(sh.p).project(cam);
    u.set(tmpV.x * 0.5 + 0.5, tmpV.y * 0.5 + 0.5, a * sh.speed * 0.5, (1 - a) * (1 - a) * sh.strength);
  }
  if (c.cine) tmpV.set(c.cine.fx === undefined ? c.cine.tx : c.cine.fx, 0.8, c.cine.fz === undefined ? c.cine.tz : c.cine.fz); else tmpV.set(px, 0.8, pz);
  tmpV.project(cam); post.uFocusY.value = tmpV.y * 0.5 + 0.5;
}

// ---- frame ----------------------------------------------------------------------------------------
let ftAcc = 0, ftN = 0, lastStep = 0;
export function render(realDt) {
  const r = gfx.renderer, cam = gfx.camera, scene = gfx.scene;
  r.info.reset();
  // 1) the lit world (layer 0) into an MSAA HDR target with depth
  cam.layers.set(0);
  r.setRenderTarget(rtScene); r.setClearColor(gfx.clear || 0x000000, 1); r.clear(true, true, false); r.render(scene, cam);
  // 2) copy, then draw effects (layer 1) on top; they test against the scene depth themselves
  copyMat.uniforms.t.value = rtScene.texture; pass(copyMat, rtFX);
  cam.layers.set(1);
  const sh = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
  r.setRenderTarget(rtFX); r.render(scene, cam);
  r.shadowMap.autoUpdate = sh; cam.layers.set(0);
  // 3) bloom pyramid
  let src = rtFX.texture, sw = W, shh = H;
  for (let i = 0; i < NM; i++) {
    downMat.uniforms.t.value = src; downMat.uniforms.px.value.set(1 / sw, 1 / shh); downMat.uniforms.first.value = i === 0 ? 1 : 0;
    pass(downMat, mips[i].d); src = mips[i].d.texture; sw = mips[i].w; shh = mips[i].h;
  }
  let up = mips[NM - 1].d.texture;
  for (let i = NM - 2; i >= 0; i--) {
    upMat.uniforms.t.value = up; upMat.uniforms.tPrev.value = mips[i].d.texture; upMat.uniforms.px.value.set(1 / mips[i + 1].w, 1 / mips[i + 1].h);
    upMat.uniforms.mixk.value = 0.62;
    pass(upMat, mips[i].u); up = mips[i].u.texture;
  }
  // 4) grade to the screen
  post.tScene.value = rtFX.texture; post.tBloom.value = up; post.tBlur.value = mips[1].d.texture;
  pass(compMat, null);
  // adaptive resolution: step down when frames run long
  ftAcc += realDt; ftN++;
  if (ftN >= 45) {
    const avg = ftAcc / ftN; ftAcc = 0; ftN = 0; const now = performance.now();
    if (avg > 0.0195 && resScale > 0.5 && now - lastStep > 1500) { resScale = Math.max(0.5, resScale - 0.1); maxScale = Math.min(maxScale, resScale + 0.1); lastStep = now; resize(); }
    else if (avg < 0.0172 && resScale < maxScale && now - lastStep > 12000) { resScale = Math.min(maxScale, resScale + 0.1); lastStep = now; resize(); }
    gfx.avgMs = avg * 1000; gfx.resScale = resScale;
  }
}
export const viewSize = () => ({ W, H });
