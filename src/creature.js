// Turns a rigged creature file into something a swarm can use: every clip is played once at load and the
// skinned vertices are stored in a float texture (one row per frame), so hundreds of instances can each
// show their own frame of a real walk, attack or death. Also cuts the body into parts along the bones.
import * as THREE from 'three';
import { loadGLB } from './assets.js';
import { glowify } from './world.js';

const FPS = 22, MAXF = 22;
const partOf = n => /^(Head|Jaw|Neck)/i.test(n) ? 0 : /^Tail/i.test(n) ? 1 : /^Left(Shoulder|Arm|ForeArm|Front)/i.test(n) ? 2 : /^Right(Shoulder|Arm|ForeArm|Front)/i.test(n) ? 3 : /^Left(UpLeg|Leg|Hind)/i.test(n) ? 4 : /^Right(UpLeg|Leg|Hind)/i.test(n) ? 5 : /^Spine[23]/i.test(n) ? 6 : 7;
const NP = 8;
const OCT_GLSL = /* glsl */`
vec3 octDec(float w){ float iv = floor(w / 4096.0); float iu = w - iv * 4096.0; vec2 e = vec2(iu, iv) / 4095.0 * 2.0 - 1.0;
  vec3 v = vec3(e.x, 1.0 - abs(e.x) - abs(e.y), e.y); float t = max(-v.y, 0.0); v.x += v.x >= 0.0 ? -t : t; v.z += v.z >= 0.0 ? -t : t; return normalize(v); }`;
function octEnc(x, y, z) {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; x /= s; y /= s; z /= s;
  if (y < 0) { const ox = (1 - Math.abs(z)) * (x >= 0 ? 1 : -1), oz = (1 - Math.abs(x)) * (z >= 0 ? 1 : -1); x = ox; z = oz; }
  return Math.round((x * 0.5 + 0.5) * 4095) + Math.round((z * 0.5 + 0.5) * 4095) * 4096;
}

// Fills t with: im (instanced mesh), fa (per-instance vec4: row, flash, -, dark), clips{name:{row0,F,dur,D}},
// ext (half sizes at scale 1), parts[{mesh, c:[x,y,z], r, h}]. Returns false when the file has no rig.
export async function buildCreature(t, scene) {
  const tA = performance.now();
  const g = await loadGLB(t.model + '.glb'); if (!g) return false;
  t.parseMs = Math.round(performance.now() - tA);
  let sm = null; g.scene.traverse(o => { if (o.isSkinnedMesh && !sm) sm = o; });
  if (!sm || !g.animations.length) { console.warn('no rig for', t.model); return false; }
  g.scene.updateMatrixWorld(true);
  const geo = sm.geometry, n = geo.attributes.position.count, sk = sm.skeleton, bones = sk.bones;
  const A = geo.attributes, sets = [[A.skinIndex, A.skinWeight]]; if (A.joints_1 && A.weights_1) sets.push([A.joints_1, A.weights_1]);
  const NI = sets.length * 4, jI = new Uint16Array(n * NI), jW = new Float32Array(n * NI);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let s = 0; s < sets.length; s++) for (let k = 0; k < 4; k++) { const w = sets[s][1].getComponent(i, k); jI[i * NI + s * 4 + k] = sets[s][0].getComponent(i, k); jW[i * NI + s * 4 + k] = w; sum += w; }
    if (sum > 0) for (let k = 0; k < NI; k++) jW[i * NI + k] /= sum;
  }
  // bind-space positions and normals
  const PB = new Float32Array(n * 3), NB = new Float32Array(n * 3), v = new THREE.Vector3(), bm3 = new THREE.Matrix3().setFromMatrix4(sm.bindMatrix);
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(A.position, i).applyMatrix4(sm.bindMatrix); PB[i * 3] = v.x; PB[i * 3 + 1] = v.y; PB[i * 3 + 2] = v.z;
    if (A.normal) v.fromBufferAttribute(A.normal, i).applyMatrix3(bm3).normalize(); else v.set(0, 1, 0); NB[i * 3] = v.x; NB[i * 3 + 1] = v.y; NB[i * 3 + 2] = v.z;
  }
  const mixer = new THREE.AnimationMixer(g.scene); const out = new Float32Array(n * 3), outN = new Float32Array(n * 3);
  const skin = () => {
    g.scene.updateMatrixWorld(true); sk.update(); const bm = sk.boneMatrices;
    for (let i = 0; i < n; i++) {
      const x = PB[i * 3], y = PB[i * 3 + 1], z = PB[i * 3 + 2], nx = NB[i * 3], ny = NB[i * 3 + 1], nz = NB[i * 3 + 2]; let px = 0, py = 0, pz = 0, qx = 0, qy = 0, qz = 0;
      for (let k = 0; k < NI; k++) {
        const w = jW[i * NI + k]; if (w === 0) continue; const o = jI[i * NI + k] * 16;
        px += w * (bm[o] * x + bm[o + 4] * y + bm[o + 8] * z + bm[o + 12]); py += w * (bm[o + 1] * x + bm[o + 5] * y + bm[o + 9] * z + bm[o + 13]); pz += w * (bm[o + 2] * x + bm[o + 6] * y + bm[o + 10] * z + bm[o + 14]);
        qx += w * (bm[o] * nx + bm[o + 4] * ny + bm[o + 8] * nz); qy += w * (bm[o + 1] * nx + bm[o + 5] * ny + bm[o + 9] * nz); qz += w * (bm[o + 2] * nx + bm[o + 6] * ny + bm[o + 10] * nz);
      }
      out[i * 3] = px; out[i * 3 + 1] = py; out[i * 3 + 2] = pz; outN[i * 3] = qx; outN[i * 3 + 1] = qy; outN[i * 3 + 2] = qz;
    }
  };
  // rest pose gives the fit: face +Z (hips -> head), feet on the ground, longest side = 1
  skin();
  const bn = name => bones.find(b => new RegExp('^' + name + '$', 'i').test(b.name));
  const hips = bn('Hips'), head = bn('Head') || bn('Neck1') || bn('Neck'); const hp = new THREE.Vector3(), hd = new THREE.Vector3();
  let yaw = t.yaw || 0;
  if (hips && head) { hips.getWorldPosition(hp); head.getWorldPosition(hd); if (Math.hypot(hd.x - hp.x, hd.z - hp.z) > 0.02) yaw = -Math.atan2(hd.x - hp.x, hd.z - hp.z); }
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < n; i++) { const x = out[i * 3] * cy + out[i * 3 + 2] * sy, z = -out[i * 3] * sy + out[i * 3 + 2] * cy, y = out[i * 3 + 1]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const K = 1 / Math.max(x1 - x0, z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  t.ext = { hx: (x1 - x0) * K / 2, hy: (y1 - y0) * K, hz: (z1 - z0) * K / 2 };
  const fit = (src, i, dst, o, pos) => { const x = src[i * 3] * cy + src[i * 3 + 2] * sy, z = -src[i * 3] * sy + src[i * 3 + 2] * cy, y = src[i * 3 + 1]; if (pos) { dst[o] = (x - cx) * K; dst[o + 1] = (y - y0) * K; dst[o + 2] = (z - cz) * K; } else { dst[o] = x; dst[o + 1] = y; dst[o + 2] = z; } };
  const rest = new Float32Array(n * 3), restN = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { fit(out, i, rest, i * 3, true); fit(outN, i, restN, i * 3, false); }

  // bake clips
  const feet = bones.filter(b => /ToeBase$/i.test(b.name)); const fp = new THREE.Vector3();
  const plan = []; let rows = 0;
  for (const clip of g.animations) { const F = Math.max(8, Math.min(MAXF, Math.round(clip.duration * FPS))); plan.push({ clip, F, row0: rows }); rows += F + 1; }
  const data = new Float32Array(n * rows * 4); t.clips = {};
  for (const p of plan) {
    const act = mixer.clipAction(p.clip); mixer.stopAllAction(); act.reset(); act.play();
    const loop = /move|charge/.test(p.clip.name), track = feet.map(() => []);
    for (let f = 0; f <= p.F; f++) {
      const tt = loop ? (f % p.F) / p.F * p.clip.duration : Math.min(p.clip.duration - 1e-3, f / p.F * p.clip.duration);
      act.time = tt; mixer.update(0); skin();
      const base = (p.row0 + f) * n * 4;
      for (let i = 0; i < n; i++) { const o = base + i * 4; fit(out, i, data, o, true); const nx = outN[i * 3] * cy + outN[i * 3 + 2] * sy, nz = -outN[i * 3] * sy + outN[i * 3 + 2] * cy; data[o + 3] = octEnc(nx, outN[i * 3 + 1], nz); }
      if (loop && f < p.F) feet.forEach((b, k) => { b.getWorldPosition(fp); track[k].push([(-fp.x * sy + fp.z * cy) * K, fp.y * K]); });
    }
    // distance covered per cycle, read off how fast the planted feet travel backwards
    let D = 0, cnt = 0;
    if (loop) for (const tr of track) {
      let lo = 1e9, hi = -1e9; for (const q of tr) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); }
      const back = []; for (let f = 0; f < tr.length; f++) { const a = tr[f], b = tr[(f + 1) % tr.length]; if (a[1] < lo + (hi - lo) * 0.35 && b[1] < lo + (hi - lo) * 0.35 && a[0] - b[0] > 0.004) back.push(a[0] - b[0]); }
      if (back.length >= 2) { back.sort((a, b) => b - a); const m = Math.max(1, Math.ceil(back.length / 2)); let S = 0; for (let k = 0; k < m; k++) S += back[k]; D += S / m * p.F; cnt++; }
    }
    t.clips[p.clip.name] = { row0: p.row0, F: p.F, dur: p.clip.duration, D: cnt ? Math.min(4, Math.max(0.5, D / cnt)) : 1.3, loop };
    await new Promise(r => setTimeout(r, 0));
  }
  mixer.stopAllAction();
  const vat = new THREE.DataTexture(data, n, rows, THREE.RGBAFormat, THREE.FloatType); vat.minFilter = vat.magFilter = THREE.NearestFilter; vat.generateMipmaps = false; vat.needsUpdate = true;

  // render geometry
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.BufferAttribute(rest, 3)); rg.setAttribute('normal', new THREE.BufferAttribute(restN, 3));
  const uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) { uv[i * 2] = A.uv.getX(i); uv[i * 2 + 1] = A.uv.getY(i); } rg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const idx = geo.index ? Array.from(geo.index.array) : Array.from({ length: n }, (_, i) => i); rg.setIndex(idx);
  const fa = new THREE.InstancedBufferAttribute(new Float32Array(t.cap * 4), 4); fa.setUsage(THREE.DynamicDrawUsage); rg.setAttribute('aFx', fa);
  const mat = sm.material; mat.side = THREE.FrontSide; mat.color.setScalar(0.42); mat.metalness = Math.min(mat.metalness, 0.3); mat.envMapIntensity = 0.5; if (mat.map) mat.map.anisotropy = 4;
  const U = { uVat: { value: vat } };
  const vtx = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFx; uniform highp sampler2D uVat; varying vec3 vFx;' + OCT_GLSL)
      .replace('#include <beginnormal_vertex>', `float vr = aFx.x; int r0 = int(floor(vr)); float vf = vr - float(r0);
        vec4 va = texelFetch(uVat, ivec2(gl_VertexID, r0), 0), vb = texelFetch(uVat, ivec2(gl_VertexID, r0 + 1), 0);
        vec3 objectNormal = normalize(mix(octDec(va.w), octDec(vb.w), vf));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = mix(va.xyz, vb.xyz, vf); vFx = vec3(aFx.y, aFx.w, 0.0);');
  };
  glowify(mat, t.em[0], t.em[1], t.em[2], 0.25, true);
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev(sh, r); vtx(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFx;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance = totalEmissiveRadiance * (1.0 - vFx.y) + vec3(1.0, 0.75, 0.5) * vFx.x * vFx.x * 0.3; diffuseColor.rgb *= 1.0 - vFx.y * 0.7;`);
  };
  mat.customProgramCacheKey = () => 'vat-creature';
  const dm = new THREE.MeshDepthMaterial();
  dm.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFx; uniform highp sampler2D uVat;')
      .replace('#include <begin_vertex>', `float vr = aFx.x; int r0 = int(floor(vr)); float vf = vr - float(r0);
        vec3 transformed = mix(texelFetch(uVat, ivec2(gl_VertexID, r0), 0).xyz, texelFetch(uVat, ivec2(gl_VertexID, r0 + 1), 0).xyz, vf);`);
  };
  dm.customProgramCacheKey = () => 'vat-depth';
  const im = new THREE.InstancedMesh(rg, mat, t.cap); im.customDepthMaterial = dm;
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; im.count = 0; scene.add(im);
  t.im = im; t.fa = fa;

  // body parts: every triangle goes with the bone group that owns most of it
  const vp = new Uint8Array(n);
  for (let i = 0; i < n; i++) { let best = 0, bw = -1; const acc = new Float32Array(NP); for (let k = 0; k < NI; k++) { const w = jW[i * NI + k]; if (w > 0) acc[partOf(bones[jI[i * NI + k]].name)] += w; } for (let p = 0; p < NP; p++) if (acc[p] > bw) { bw = acc[p]; best = p; } vp[i] = best; }
  const tris = Array.from({ length: NP }, () => []);
  for (let f = 0; f < idx.length; f += 3) { const a = idx[f], b = idx[f + 1], c = idx[f + 2]; const p = vp[a] === vp[b] || vp[a] === vp[c] ? vp[a] : vp[b]; tris[p].push(a, b, c); }
  // tiny groups join the hips so there are no specks
  for (let p = 0; p < NP - 1; p++) if (tris[p].length && tris[p].length < 60 * 3) { tris[NP - 1].push(...tris[p]); tris[p] = []; }
  const pm = mat.clone(); pm.side = THREE.DoubleSide; pm.color.copy(mat.color); pm.metalness = mat.metalness; pm.onBeforeCompile = () => {}; pm.customProgramCacheKey = () => '';
  glowify(pm, t.em[0], t.em[1], t.em[2], 0.0, false);
  const pprev = pm.onBeforeCompile; const inside = new THREE.Color(t.pal.blood[0] * 0.5, t.pal.blood[1] * 0.5, t.pal.blood[2] * 0.5);
  pm.onBeforeCompile = (sh, r) => {
    pprev(sh, r); sh.uniforms.uInside = { value: inside };
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uInside;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (!gl_FrontFacing) { diffuseColor.rgb = uInside; totalEmissiveRadiance *= 0.0; }');
  };
  pm.customProgramCacheKey = () => 'part';
  t.parts = [];
  for (let p = 0; p < NP; p++) {
    const tl = tris[p]; if (!tl.length) continue;
    const map = new Map(), pos = [], nor = [], uvs = [], ind = []; let mx = 0, my = 0, mz = 0;
    for (const vi of tl) { let ni = map.get(vi); if (ni === undefined) { ni = pos.length / 3; map.set(vi, ni); pos.push(rest[vi * 3], rest[vi * 3 + 1], rest[vi * 3 + 2]); nor.push(restN[vi * 3], restN[vi * 3 + 1], restN[vi * 3 + 2]); uvs.push(uv[vi * 2], uv[vi * 2 + 1]); mx += rest[vi * 3]; my += rest[vi * 3 + 1]; mz += rest[vi * 3 + 2]; } ind.push(ni); }
    const m = pos.length / 3; mx /= m; my /= m; mz /= m; let r2 = 0, lo = 1e9, hi = -1e9, sx = 0, sz = 0;
    for (let i = 0; i < m; i++) { pos[i * 3] -= mx; pos[i * 3 + 1] -= my; pos[i * 3 + 2] -= mz; r2 = Math.max(r2, pos[i * 3] ** 2 + pos[i * 3 + 1] ** 2 + pos[i * 3 + 2] ** 2); lo = Math.min(lo, pos[i * 3 + 1]); hi = Math.max(hi, pos[i * 3 + 1]); sx = Math.max(sx, Math.abs(pos[i * 3])); sz = Math.max(sz, Math.abs(pos[i * 3 + 2])); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); pg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3)); pg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2)); pg.setIndex(ind);
    const cap = Math.min(150, Math.max(10, t.cap));
    const mesh = new THREE.InstancedMesh(pg, pm, cap); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0; scene.add(mesh);
    t.parts.push({ mesh, c: [mx, my, mz], r: Math.sqrt(r2), h: Math.max(0.03, Math.min(sx, sz, (hi - lo) / 2) * 0.8), n: 0 });
  }
  return true;
}
