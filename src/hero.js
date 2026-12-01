// The marine's body: one rigged mesh, a rifle held in both hands, and legs that step the way he is going.
//
// It is posed from three things only: where he stands, the one angle he faces, and his ground velocity.
//   - The whole body turns to the facing angle. Nothing above the hips turns on its own, so nothing can wind up.
//   - Running free, he faces the way he goes and the legs are a jog, a run or a sprint by speed. Aiming, he
//     faces the aim and the legs step forward, backward or sideways under him. Either way the cycle advances
//     with the distance covered, so the feet do not slide.
//   - Both hands hold the rifle's two grips: the fingers are closed round them and the arms bent to bring the
//     palms there (see "hands" below). Aiming, the rifle is level along the facing angle with its stock on the
//     front of his right shoulder, and his chest is turned side-on behind it. Otherwise it is carried across his
//     chest, fixed to the chest, and his torso is left to move with the run.
//   - Nothing passes through anything: not the rifle through his body, nor his arms through the rifle. That is
//     measured, not judged by eye (tools/cliptest.js), in every hold and through a whole stride.
import * as THREE from 'three';
import { G, clamp, sat, smooth, damp, lerp, rnd, rndS } from './core.js';
import { loadGLB, bakeMesh, fitGeometry } from './assets.js';

const V3 = () => new THREE.Vector3(), Q4 = () => new THREE.Quaternion();
const YA = new THREE.Vector3(0, 1, 0), XA = new THREE.Vector3(1, 0, 0), ZA = new THREE.Vector3(0, 0, 1);
const LOCO = ['run', 'walk', 'back', 'left', 'right'];          // the walk clips; the rest are idle and death
const ARM = ['LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand'];

export const hero = {
  ready: false, root: null, mesh: null, bones: {}, rest: {}, restW: {}, clips: {}, actions: {}, mixer: null, info: {},
  rifle: null, port: new THREE.Vector3(), len: 0.76, phase: 0, up: 1, w: { idle: 1, run: 0, walk: 0, back: 0, left: 0, right: 0, death: 0 }, lamp: new THREE.Vector3(),
  alive: 1, idleT: 0, deathT: 0, lastAim: 0, turn: 0, flinch: 0, drop: null, steps: [], prevDown: [false, false],
  // Where the rifle sits and where the hands hold it. Lengths are in metres on a 1.9 m marine.
  tune: {
    // blade: aiming, his chest is turned this far to his right (his left shoulder leads), so the stock sits on the front of
    // his right shoulder and his left hand reaches the front grip. Every number from here to `hands` was settled with
    // tools/cliptest.js, which measures what passes through what: change one and run it again.
    height: 1.9, blade: -1.02, lean: 0.1, runLean: 0.16, headUp: 0.0,
    grip: [-0.17, -0.07, 0.29],         // aimed: the rifle (the top of its rear grip) from the chest joint, in the frame he faces: left(+)/right(-), up, forward
    // Carried, the rifle rides on the chest itself and turns and leans with it: where that same point is in the chest's own
    // frame, then the rifle's turn to his left, muzzle down, and roll. It is held across the chest and clear of it.
    carry: [0.1, -0.03, 0.34, 1.0, 0.1, 0],
    reload: [0.18, -0.2],               // changing the cell, the rifle dips its muzzle and rolls this far (tipped the other way, his right hand could not follow the grip)
    squash: 0.8,                        // the rifle model is shortened to this share of its length (not its height or width), so both arms reach it with the stock outside his chest
    port: [-0.066, 0.035, 0.09],        // the ejection port, measured on the model like the grips: just outside the right face of the receiver, above the trigger
    cell: [0.03, -0.07, 0.16], muzzle: [0, 0.04, 0.62],  // points on the rifle: where the power cell goes in, and the muzzle
    poleR: [-0.77, -0.6, 0.3], poleL: [0.62, -0.55, -0.51], albedo: 0.7,          // which way each elbow points, in the chest's own frame
    // The two grips, measured off the rifle model at a length of 0.86 m, in metres in the rifle's own space (x to his
    // left, y up, z to the muzzle). at: a point on the grip's centre line, at the height the middle of the hand goes. down: which way the
    // grip runs from there. r: half its thickness, which is the bar the fingers close round. fwd: the way the
    // fingers would lie across it if the wrist had no say.
    hands: {
      Right: { at: [0, -0.192, -0.004], down: [0, -0.946, -0.325], r: 0.038, fwd: [0.25, 0.1, 1] },      // the slanted rear grip
      Left: { at: [0, -0.172, 0.318], down: [0, -1, 0], r: 0.04, fwd: [-0.35, 0, 1] },               // the upright front grip
    },
    // The hand itself, in the hand bone's own units (centimetres on the model). knuckle: how far up the bone the
    // fingers start to bend. inner: where the skin of the palm side lies, measured out of the back of the hand.
    // pad: half a finger's thickness. squeeze: how far the spread fingers close up as they bend. thumb, thumbAt:
    // how far the thumb is laid back flat with the palm, and where along the knuckle line it hinges. thumbFwd,
    // thumbY: how far it is then swung forward to lie along the top of the fist, and how far up the bone it pivots.
    // follow: how far the fingers' line follows the forearm (1) rather than `fwd` (0). twist: the share of the
    // hand's turn about the forearm that the forearm takes.
    hand: { knuckle: 13.5, inner: -1.0, pad: 1.3, squeeze: 0.22, thumb: 0.85, thumbAt: 4.5, thumbFwd: 0.5, thumbY: 6, follow: 0.6, twist: 0.5 },
  },
};
const T = hero.tune;

// ---- loading -----------------------------------------------------------------------------------------------------------------
export async function loadHero() {
  const [g, rg] = await Promise.all([loadGLB('hero.glb'), loadGLB('rifle.glb')]);
  if (!g) return null;
  const root = g.scene, H = hero; H.root = root; if (G.q && G.q.get('rlen')) H.len = +G.q.get('rlen'); if (G.q && G.q.get('rsq')) T.squash = +G.q.get('rsq');
  root.traverse(o => { if (o.isBone) H.bones[o.name] = o; if (o.isSkinnedMesh) H.mesh = o; });
  const B = H.bones, m = H.mesh; H.chest = B.LeftShoulder.parent; H.chestName = H.chest.name;
  m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
  if (m.material.map) m.material.map.anisotropy = 4;
  m.material.color.setScalar(T.albedo); m.material.envMapIntensity = 0.5;
  root.updateMatrixWorld(true);
  for (const k in B) { H.rest[k] = B[k].quaternion.clone(); H.restW[k] = B[k].getWorldQuaternion(Q4()); }
  // size: feet on the floor, standing height as set
  const box = new THREE.Box3().setFromObject(m); H.scale = T.height / Math.max(0.01, box.max.y - box.min.y);
  // every clip is sampled by hand: the mixer only blends poses, it never runs time itself
  H.mixer = new THREE.AnimationMixer(root);
  for (const c of g.animations) {
    H.clips[c.name] = c; const a = H.mixer.clipAction(c); a.enabled = true; a.setEffectiveWeight(0); a.timeScale = 0; a.play(); H.actions[c.name] = a;
  }
  for (const n of LOCO) if (H.clips[n]) H.info[n] = measure(n);
  for (const n of ['idle', 'death']) if (H.clips[n]) H.info[n] = { D: H.clips[n].duration };
  for (const k in H.actions) H.actions[k].setEffectiveWeight(0);
  H.footY = box.min.y;
  root.scale.setScalar(H.scale); root.updateMatrixWorld(true);
  curlHands();
  // the rifle: turned so its length runs along +z, with the rear grip at the origin
  H.rifle = new THREE.Group(); H.rifle.name = 'rifle';
  if (rg) {
    const bk = bakeMesh(rg); const ext = fitGeometry(bk.geometry, { size: H.len, yaw: +(G.q && G.q.get('ryaw') || RIFLE.yaw), roll: RIFLE.roll, pitch: RIFLE.pitch });
    bk.geometry.translate(0, -ext.hy * RIFLE.axisY, -H.len * (RIFLE.grip - 0.5)); bk.geometry.scale(1, 1, T.squash);
    const rm = new THREE.Mesh(bk.geometry, bk.material); rm.castShadow = false; rm.receiveShadow = true; bk.material.color.setScalar(T.albedo); bk.material.envMapIntensity = 0.5;
    H.rifle.add(rm); H.rifleMesh = rm;
  }
  H.ready = true; resetHero();
  return H;
}
// How the generated rifle model has to be turned to sit in the hands: found by looking at it once.
const RIFLE = { yaw: Math.PI / 2, roll: 0, pitch: 0, grip: 0.3, axisY: 0.62 };

// Plays one walk clip through and reads off how fast and which way it travels over the ground, how many strides it
// holds, and when the left foot first lands, so different clips can be kept in step.
// The ground speed is how fast the foot that is carrying him moves back under the body. Only the supporting foot
// counts (the lower one, near the bottom of its travel), and of those moments the faster ones: a foot still
// settling at touchdown, or one swinging forward close to the floor, would otherwise halve the answer.
function measure(name) {
  const H = hero, c = H.clips[name], D = c.duration, N = 72, A = H.actions, P = [[], []];
  for (const k in A) A[k].setEffectiveWeight(k === name ? 1 : 0);
  for (let i = 0; i < N; i++) {
    A[name].time = D * i / N; H.mixer.update(0); H.root.updateMatrixWorld(true);
    P[0].push(H.bones.LeftFoot.getWorldPosition(V3())); P[1].push(H.bones.RightFoot.getWorldPosition(V3()));
  }
  A[name].setEffectiveWeight(0);
  const lo = [1e9, 1e9], hi = [-1e9, -1e9]; for (let k = 0; k < 2; k++) for (const p of P[k]) { lo[k] = Math.min(lo[k], p.y); hi[k] = Math.max(hi[k], p.y); }
  const low = (k, i) => P[k][i].y < lo[k] + (hi[k] - lo[k]) * 0.22, sup = (k, i) => low(k, i) && P[k][i].y <= P[1 - k][i].y + 0.02;
  const vs = [];
  for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) { const j = (i + 1) % N; if (sup(k, i) && sup(k, j)) vs.push([(P[k][j].x - P[k][i].x) * N / D, (P[k][j].z - P[k][i].z) * N / D]); }
  vs.sort((p, q) => Math.hypot(q[0], q[1]) - Math.hypot(p[0], p[1]));
  let vx = 0, vz = 0; const m = Math.max(1, Math.ceil(vs.length * 0.6)); for (let i = 0; i < m && i < vs.length; i++) { vx += vs[i][0]; vz += vs[i][1]; } if (vs.length) { vx /= Math.min(m, vs.length); vz /= Math.min(m, vs.length); }
  let strides = 0, first = -1; for (let i = 0; i < N; i++) if (low(0, i) && !low(0, (i + N - 1) % N)) { strides++; if (first < 0) first = i; }
  strides = Math.max(1, strides);
  let tx = -vx * H.scale, tz = -vz * H.scale, sp = Math.hypot(tx, tz) || 1e-3; const dx = tx / sp, dz = tz / sp;
  // Then the fine setting: try stride lengths either side of that and keep the one at which the supporting foot
  // slips least over the ground. That is the number the eye judges a walk by.
  let len = sp * D / strides, slip = 1e9; const len0 = len;
  for (let f = 0.6; f <= 1.6; f += 0.02) {
    const L = len0 * f, step = strides * L / N; let s = 0;
    for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) { const j = (i + 1) % N; if (sup(k, i) && sup(k, j)) s += Math.hypot((P[k][j].x - P[k][i].x) * H.scale + dx * step, (P[k][j].z - P[k][i].z) * H.scale + dz * step); }
    s /= strides * L; if (s < slip) { slip = s; len = L; }
  }
  sp = len * strides / D; tx = dx * sp; tz = dz * sp;
  return { D, tx, tz, sp, strides, t0: first < 0 ? 0 : first / N * D, len, slip, footY: Math.min(lo[0], lo[1]) };
}
hero.measure = n => measure(n);
export function resetHero() {
  const H = hero; if (!H.ready) return;
  H.phase = 0; H.alive = 1; H.idleT = 0; H.deathT = 0; H.turn = 0; H.flinch = 0; H.drop = null; H.steps.length = 0;
  Object.assign(H.w, { idle: 1, run: 0, walk: 0, back: 0, left: 0, right: 0, death: 0 });
  if (H.rifle.parent !== G.scene) G.scene.add(H.rifle);
  if (H.root.parent !== G.scene) G.scene.add(H.root);
}

// ---- hands -------------------------------------------------------------------------------------------------------------------
// The model has no finger bones: its hands were made open, and an open hand beside a grip is not holding it. So the
// hold is made in two steps. Once, here, each hand's fingers are bent round a bar as thick as the grip that hand
// holds, and its thumb is laid back flat: this is done to the mesh itself, in the hand bone's own space, so it
// goes wherever the hand goes. Then every frame arm() turns the hand so that bar lies along the rifle's grip,
// thumb uppermost, and puts the wrist where the bar and the grip are the same thing.
hero.hand = {};
function curlHands() {
  const H = hero, m = H.mesh, at = m.geometry.attributes, sk = m.skeleton, pos = at.position, K = T.hand;
  const dirs = [at.normal, at.tangent].filter(Boolean);
  if (!H.geo0) H.geo0 = [pos, ...dirs].map(a => a.array.slice()); else [pos, ...dirs].forEach((a, i) => a.array.set(H.geo0[i]));
  const toB = new THREE.Matrix4(), toM = new THREE.Matrix4(), dB = new THREE.Matrix3(), dM = new THREE.Matrix3(), v = V3();
  for (const side of ['Left', 'Right']) {
    const bone = H.bones[side + 'Hand'], bi = sk.bones.indexOf(bone); if (bi < 0) continue;
    toB.multiplyMatrices(sk.boneInverses[bi], m.bindMatrix); toM.copy(toB).invert(); dB.setFromMatrix4(toB); dM.setFromMatrix4(toM);
    // the hand's vertices in the bone's space: x, y, z, and how much of each vertex is the hand's
    const ids = [], L = [];
    for (let i = 0; i < pos.count; i++) {
      let w = 0; for (let k = 0; k < 4; k++) if (at.skinIndex.getComponent(i, k) === bi) w += at.skinWeight.getComponent(i, k);
      if (w < 0.02) continue; v.fromBufferAttribute(pos, i).applyMatrix4(toB); ids.push(i); L.push(v.x, v.y, v.z, w);
    }
    // The hand's own directions. The fingers run along the bone (+y). U runs along the knuckles toward the thumb: it
    // is the long way through a slice of the fingers. N is out of the back of the hand: the side the thumb is not on.
    const y0 = K.knuckle; let mx = 0, mz = 0, c = 0, sxx = 0, sxz = 0, szz = 0;
    for (let j = 0; j < L.length; j += 4) if (L[j + 1] > y0 + 1.5) { mx += L[j]; mz += L[j + 2]; c++; }
    mx /= c; mz /= c;
    for (let j = 0; j < L.length; j += 4) if (L[j + 1] > y0 + 1.5) { const dx = L[j] - mx, dz = L[j + 2] - mz; sxx += dx * dx; sxz += dx * dz; szz += dz * dz; }
    const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz); let ux = Math.cos(ang), uz = Math.sin(ang), far = 0;
    for (let j = 0; j < L.length; j += 4) if (L[j + 1] < y0 - 1.5) { const u = (L[j] - mx) * ux + (L[j + 2] - mz) * uz; if (Math.abs(u) > Math.abs(far)) far = u; }
    if (far < 0) { ux = -ux; uz = -uz; far = -far; }
    let nx = -uz, nz = ux, tn = 0, tc = 0, fn = 0, fc = 0;
    for (let j = 0; j < L.length; j += 4) {
      const u = (L[j] - mx) * ux + (L[j + 2] - mz) * uz, n = L[j] * nx + L[j + 2] * nz;
      if (L[j + 1] < y0 - 1.5 && u > far * 0.75) { tn += n; tc++; } else if (L[j + 1] > y0) { fn += n; fc++; }
    }
    if (tn / Math.max(1, tc) > fn / Math.max(1, fc)) { nx = -nx; nz = -nz; }
    const uc = mx * ux + mz * uz, s = bone.getWorldScale(v).y, r = T.hands[side].r * H.len / 0.86 / s, Rn = r + K.pad, nin = K.inner;
    for (let q = 0, j = 0; q < ids.length; q++, j += 4) {
      const i = ids[q], x = L[j], y = L[j + 1], z = L[j + 2], w = L[j + 3];
      let u = x * ux + z * uz, n = x * nx + z * nz, yy = y, bend = 0, lay = 0, fwd = 0;
      if (y > y0) {
        // a finger: wound round the bar, the palm-side skin on the bar's surface
        bend = (y - y0) / Rn; const rho = r + (n - nin);
        yy = y0 + rho * Math.sin(bend); n = nin - r + rho * Math.cos(bend); u = uc + (u - uc) * (1 - K.squeeze * sat((y - y0) / 8));
      } else {
        // the thumb: hinged back out of the palm until it lies flat with it, then swung forward along the top of the fist
        const k = smooth(K.thumbAt - 1, K.thumbAt + 1.5, u) * (1 - smooth(y0 - 1.5, y0, y)); lay = K.thumb * k; fwd = K.thumbFwd * k;
        if (k > 0) {
          let du = u - K.thumbAt, dn = n - nin, ca = Math.cos(lay), sa = Math.sin(lay); u = K.thumbAt + du * ca - dn * sa; n = nin + du * sa + dn * ca;
          du = u - K.thumbAt; const dy = y - K.thumbY; ca = Math.cos(fwd); sa = Math.sin(fwd); u = K.thumbAt + du * ca - dy * sa; yy = K.thumbY + du * sa + dy * ca;
        }
      }
      v.set(lerp(x, u * ux + n * nx, w), lerp(y, yy, w), lerp(z, u * uz + n * nz, w)).applyMatrix4(toM); pos.setXYZ(i, v.x, v.y, v.z);
      if (!bend && !lay) continue;
      for (const a of dirs) {       // the surface directions turn with it
        v.fromBufferAttribute(a, i).applyMatrix3(dB); let du = v.x * ux + v.z * uz, dn = v.x * nx + v.z * nz, dy = v.y;
        if (bend) { const cb = Math.cos(bend * w), sb = Math.sin(bend * w), t = dy * cb + dn * sb; dn = -dy * sb + dn * cb; dy = t; }
        else { let ca = Math.cos(lay * w), sa = Math.sin(lay * w), t = du * ca - dn * sa; dn = du * sa + dn * ca; du = t; ca = Math.cos(fwd * w); sa = Math.sin(fwd * w); t = du * ca - dy * sa; dy = du * sa + dy * ca; du = t; }
        v.set(du * ux + dn * nx, dy, du * uz + dn * nz).applyMatrix3(dM).normalize(); a.setXYZ(i, v.x, v.y, v.z);
      }
    }
    // what arm() needs: the bone's turn that brings (U, fingers, U x fingers) to where they should point, the bar's
    // centre line in the bone's space, and the bone's size in the world
    const U = new THREE.Vector3(ux, 0, uz), X = new THREE.Vector3().crossVectors(U, YA);
    H.hand[side] = {
      inv: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(U, YA, X)).invert(),
      bar: new THREE.Vector3(uc * ux + (nin - r) * nx, y0, uc * uz + (nin - r) * nz), s, U, N: new THREE.Vector3(nx, 0, nz), uc,
    };
  }
  pos.needsUpdate = true; for (const a of dirs) a.needsUpdate = true;
}
hero.curl = curlHands;

// ---- arm reach ---------------------------------------------------------------------------------------------------------------
const a_ = V3(), b_ = V3(), c_ = V3(), d_ = V3(), e_ = V3(), p_ = V3(), t_ = V3(), u_ = V3(), v_ = V3(), q_ = Q4(), pq_ = Q4(), wq_ = Q4();
// Turns a bone so that the world direction `from` (out of its joint) comes to lie along `to`.
function point(bone, from, to) {
  q_.setFromUnitVectors(from, to); bone.getWorldQuaternion(wq_).premultiply(q_);
  bone.parent.getWorldQuaternion(pq_).invert(); bone.quaternion.copy(pq_.multiply(wq_)); bone.updateWorldMatrix(false, true);
}
// Sets a bone's world rotation part of the way toward `wq`.
function turnTo(bone, wq, weight) {
  bone.parent.getWorldQuaternion(pq_).invert(); q_.copy(pq_).multiply(wq); bone.quaternion.slerp(q_, weight); bone.updateWorldMatrix(false, true);
}
// Two-bone reach: bends shoulder and elbow so the wrist lands on `target`, with the elbow swung toward `pole`.
function reach(upper, lower, hand, target, pole) {
  upper.getWorldPosition(a_); lower.getWorldPosition(b_); hand.getWorldPosition(c_);
  const l1 = a_.distanceTo(b_), l2 = b_.distanceTo(c_);
  d_.subVectors(target, a_); const d = clamp(d_.length(), Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.998); d_.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  p_.copy(pole).addScaledVector(d_, -pole.dot(d_)); if (p_.lengthSq() < 1e-6) p_.set(0, -1, 0); p_.normalize();
  e_.copy(a_).addScaledVector(d_, x).addScaledVector(p_, h);
  u_.subVectors(b_, a_).normalize(); v_.subVectors(e_, a_).normalize(); point(upper, u_, v_);
  lower.getWorldPosition(b_); hand.getWorldPosition(c_); t_.copy(a_).addScaledVector(d_, d);
  u_.subVectors(c_, b_).normalize(); v_.subVectors(t_, b_).normalize(); point(lower, u_, v_);
}

// ---- posing ------------------------------------------------------------------------------------------------------------------
const rq = Q4(), cq = Q4(), tq = Q4(), bq = Q4(), g0 = V3(), g1 = V3(), gp = V3(), hp = V3(), fp = V3(), wp = V3(), pole = V3(), keep = ARM.map(() => Q4()), rr = Q4(), e1 = new THREE.Euler();
const local = (o, out) => out.set(o[0], o[1], o[2] * T.squash).multiplyScalar(hero.len / 0.92);
const onGrip = (o, out) => out.set(o[0], o[1], o[2] * T.squash).multiplyScalar(hero.len / 0.86);      // a point measured on the rifle model
/**
 * Poses the body for this frame.
 *   s: { x, z, aim, vx, vz, dead, recoil (0..1+), reload (0..1, 0 = not reloading), hurt (true on the frame he is hit),
 *        aiming (true = he faces his aim and steps under it; false = he is running the way he faces),
 *        ready (1 = rifle up and level, 0 = carried across his chest),
 *        rise (0..1 while dead: he is getting back up; the fall plays backwards and the rifle returns to his hands) }
 * Fills `muzzle` (a Vector3) and returns the list of footfalls this frame: [{ x, z, side }].
 */
export function poseHero(dt, s, muzzle) {
  const H = hero, A = H.actions, I = H.info, B = H.bones, W = H.w; H.steps.length = 0;
  const ca = Math.cos(s.aim), sa = Math.sin(s.aim);
  if (!H.ready) { muzzle.set(s.x + sa * 0.9, 1.15, s.z + ca * 0.9); return H.steps; }
  // --- legs: how he moves relative to where he faces
  const speed = Math.hypot(s.vx, s.vz), vf = s.vx * sa + s.vz * ca, vl = s.vx * ca - s.vz * sa;   // forward and leftward parts
  const yawRate = dt > 0 ? Math.abs(Math.atan2(Math.sin(s.aim - H.lastAim), Math.cos(s.aim - H.lastAim))) / dt : 0; H.lastAim = s.aim;
  H.turn = damp(H.turn, smooth(1.2, 4, yawRate), 10, dt);
  const go = s.dead ? 0 : Math.max(smooth(0.25, 1.1, speed), 0.4 * H.turn);     // how much of a walk is showing; turning on the spot shuffles the feet
  const k = speed > 0.05 ? 1 / speed : 0; let cf = vf * k, cl = vl * k;
  if (!s.aiming) { cf = 1; cl = 0; }                                             // running free: it is always a forward gait
  // Forward is a walk or a run by speed. Aiming, the walk is shared out by direction: the squares of a direction's
  // forward and sideways parts add to one.
  const want = { idle: 1 - go, run: 0, walk: 0, back: 0, left: 0, right: 0, death: 0 };
  {
    const still = speed < 0.3, f = still ? 1 : (cf > 0 ? cf * cf : 0), ws = I.walk ? I.walk.sp : 1.5, rs = I.run ? I.run.sp : 4.5;
    const r = I.run ? (I.walk ? smooth(ws * 1.2, rs * 0.62, speed) : 1) : 0;
    want.run = go * f * r; want.walk = go * f * (1 - r);
    if (!still) { want.back = go * (cf < 0 ? cf * cf : 0); want.left = go * (cl > 0 ? cl * cl : 0); want.right = go * (cl < 0 ? cl * cl : 0); }
    for (const n of ['back', 'left', 'right']) if (!I[n]) { want.walk += want[n]; want[n] = 0; }
  }
  const rise = s.dead ? (s.rise || 0) : 0;
  if (s.dead) { for (const n in want) want[n] = 0; want.death = rise > 0 ? 1 - smooth(0.84, 1, rise) : 1; want.idle = 1 - want.death; }
  const rate = s.dead ? 14 : 9; let sum = 0;
  for (const n in W) { W[n] = damp(W[n], want[n], rate, dt); if (!A[n]) W[n] = 0; sum += W[n]; }
  if (sum < 1e-4) { W.idle = 1; sum = 1; }
  // one walk cycle for all the clips: it advances by distance covered over the blended stride length
  let stride = 0, lw = 0; for (const n of LOCO) if (I[n] && W[n] > 0.001) { stride += W[n] * I[n].len; lw += W[n]; }
  stride = lw > 0 ? stride / lw : 1;
  if (!s.dead) H.phase += dt * (speed / Math.max(0.3, stride) + H.turn * 1.1 * (speed < 0.3 ? 1 : 0));
  for (const n of LOCO) if (A[n]) { const i = I[n]; A[n].time = ((i.t0 + H.phase * i.D / i.strides) % i.D + i.D) % i.D; A[n].setEffectiveWeight(W[n] / sum); }
  if (A.idle) { H.idleT = (H.idleT + dt) % I.idle.D; A.idle.time = H.idleT; A.idle.setEffectiveWeight(W.idle / sum); }
  if (A.death) {
    const end = I.death.D - 0.02;
    if (!s.dead) H.deathT = 0; else if (rise > 0) H.deathT = Math.min(H.downAt === undefined ? end : H.downAt, end) * (1 - smooth(0, 0.9, rise)); else { H.deathT = Math.min(end, H.deathT + dt * 1.9); H.downAt = H.deathT; }
    A.death.time = H.deathT; A.death.setEffectiveWeight(W.death / sum);
  }
  H.mixer.update(0);
  H.root.position.set(s.x, -H.footY * H.scale, s.z); H.root.rotation.set(0, s.aim, 0); H.root.updateMatrixWorld(true);
  // footfalls, read from the feet themselves
  if (!s.dead && go > 0.4 && speed > 0.6) for (let i = 0; i < 2; i++) {
    const f = B[i ? 'RightFoot' : 'LeftFoot'].getWorldPosition(wp), down = f.y < 0.2 * H.scale + 0.08;
    if (down && !H.prevDown[i]) H.steps.push({ x: f.x, z: f.z, side: i ? -1 : 1 }); H.prevDown[i] = down;
  }
  // --- upper body: alive, it is held to the facing angle; dead, the clip has it
  H.alive = s.dead && rise > 0 ? smooth(0.7, 1, rise) : damp(H.alive, s.dead ? 0 : 1, s.dead ? 12 : 6, dt); const al = H.alive;
  const rdy = s.ready === undefined ? 1 : s.ready; H.up = damp(H.up, rdy, rdy > H.up ? 26 : 4.5, dt);
  if (s.hurt) H.flinch = 1; H.flinch = damp(H.flinch, 0, 7, dt);
  rq.setFromAxisAngle(YA, s.aim);
  if (al > 0.01) {
    for (let i = 0; i < ARM.length; i++) keep[i].copy(B[ARM[i]].quaternion);
    // Rifle up: the chest is held square to the aim, a little side-on. Carried: the run's own lean, bounce and
    // counter-swing come through, which is most of what makes a run look like a run.
    const fast = W.run / sum, lean = T.lean + T.runLean * fast * H.up - 0.22 * H.flinch;
    cq.copy(rq).multiply(q_.setFromAxisAngle(YA, T.blade * H.up)).multiply(tq.setFromAxisAngle(XA, lean)).multiply(H.restW[H.chestName]); turnTo(H.chest, cq.clone(), (0.18 + 0.67 * H.up) * al);
    cq.copy(rq).multiply(tq.setFromAxisAngle(XA, 0.1 - T.headUp)).multiply(H.restW.Head); turnTo(B.Head, cq.clone(), (0.45 + 0.4 * H.up) * al);
  }
  // --- rifle: in front of the chest, pointing along the facing angle
  const R = H.rifle, back = s.dead && rise > 0.3;          // rising: the rifle comes back off the floor into his hands
  if (back && H.drop && !H.drop.from) H.drop.from = { p: R.position.clone(), q: R.quaternion.clone() };
  if (!s.dead || back) {
    if (!s.dead) H.drop = null; R.visible = true;
    H.chest.getWorldPosition(g0);
    const rl = s.reload > 0 ? Math.sin(Math.PI * s.reload) : 0, rc = Math.min(1.6, s.recoil);
    // Aimed, it is level in front of the chest. Carried, it lies across the chest, muzzle down and to his left,
    // and bobs a little with his stride.
    // Two holds, and the rifle eases from one to the other. Aimed, it is set by the facing angle alone, so it points
    // exactly where he aims whatever his chest is doing. Carried, it is fixed to the chest: it turns, leans and
    // bounces with his torso as he runs, so it keeps its distance from his body through the whole stride.
    const low = 1 - H.up, ph = H.phase * 6.2832, sw = go, sc = H.sc(), C = T.carry;
    g1.set(T.grip[0] * sc, T.grip[1] * sc - 0.02 * rl, T.grip[2] * sc - 0.035 * rc).applyQuaternion(rq).add(g0);          // (the kick is short: the stock is already against his shoulder)
    e1.set(-0.035 * rc + T.reload[0] * rl, 0, T.reload[1] * rl, 'YXZ'); R.quaternion.copy(rq).multiply(rr.setFromEuler(e1)); R.position.copy(g1);
    H.chest.getWorldQuaternion(bq).multiply(tq.copy(H.restW[H.chestName]).invert());          // the chest's turn away from standing square
    if (low > 0.001) {
      cq.copy(bq);
      gp.set(C[0] * sc, C[1] * sc - 0.02 * rl + Math.sin(ph * 2) * 0.008 * sw, C[2] * sc).applyQuaternion(cq).add(g0);
      e1.set(C[4] + T.reload[0] * rl, C[3], C[5] + T.reload[1] * rl, 'YXZ'); cq.multiply(rr.setFromEuler(e1));
      R.position.lerp(gp, low); R.quaternion.slerp(cq, low);
    }
    if (back && H.drop && H.drop.from) { const kk = smooth(0.3, 0.88, rise); g1.copy(R.position); rr.copy(R.quaternion); R.position.lerpVectors(H.drop.from.p, g1, kk); R.position.y += Math.sin(kk * Math.PI) * 0.5; R.quaternion.slerpQuaternions(H.drop.from.q, rr, kk); }
    R.updateMatrixWorld(true);
    // Rounds leave from where the muzzle is when the rifle is aimed, whatever the arms are doing this instant.
    { const L = H.len / 0.92, mx = T.grip[0] * sc + T.muzzle[0] * L, my = T.grip[1] * sc + T.muzzle[1] * L, mz = T.grip[2] * sc + T.muzzle[2] * L * T.squash; muzzle.set(s.x + ca * mx + sa * mz, Math.max(0.95, g0.y + my), s.z - sa * mx + ca * mz); }
    { const k = H.len / 0.86, px = T.grip[0] * sc + T.port[0] * k, pz = T.grip[2] * sc + T.port[2] * k * T.squash; H.port.set(g0.x + ca * px + sa * pz, g0.y + T.grip[1] * sc + T.port[1] * k, g0.z - sa * px + ca * pz); }   // casings, likewise, from where the port is when aimed
    H.lamp.set(g0.x + sa * 0.2, g0.y + 0.04, g0.z + ca * 0.2);          // the lamp on his chest, which the torch beam comes from
    if (al > 0.01) {
      for (const n of ['LeftShoulder', 'RightShoulder', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftHand', 'RightHand']) B[n].quaternion.copy(H.rest[n]);
      H.chest.updateWorldMatrix(false, true);
      // right hand on the rear grip; left hand on the front grip, or down at the power cell while reloading
      const HR = T.hands.Right, HL = T.hands.Left;
      onGrip(HR.at, hp).applyMatrix4(R.matrixWorld);
      const lk = s.reload > 0 ? smooth(0.08, 0.3, s.reload) * (1 - smooth(0.7, 0.92, s.reload)) : 0;
      onGrip(HL.at, fp).lerp(local(T.cell, gp).add(v_.set(0, -0.07 * Math.sin(Math.PI * sat((s.reload - 0.3) / 0.4)), 0)), lk).applyMatrix4(R.matrixWorld);
      arm('Right', hp, HR, R.quaternion, T.poleR); arm('Left', fp, HL, R.quaternion, T.poleL);
      if (al < 0.99) for (let i = 0; i < ARM.length; i++) { const b = B[ARM[i]]; q_.copy(b.quaternion); b.quaternion.copy(keep[i]).slerp(q_, al); }
    }
  } else {
    // dead: the rifle leaves his hands and comes to rest on the floor
    if (!H.drop) H.drop = { vx: s.vx * 0.5 + sa * 1.2 + rndS(0.6), vy: 2.6, vz: s.vz * 0.5 + ca * 1.2 + rndS(0.6), spin: rnd(3, 6) * (Math.random() < 0.5 ? -1 : 1), rest: false };
    const d = H.drop;
    if (!d.rest) {
      d.vy -= 18 * dt; R.position.x += d.vx * dt; R.position.y += d.vy * dt; R.position.z += d.vz * dt; R.rotateOnWorldAxis(YA, d.spin * dt); R.rotateZ(4 * dt);
      if (R.position.y < 0.07) { R.position.y = 0.07; if (Math.abs(d.vy) < 1.5) { d.rest = true; e1.set(0, R.rotation.y, Math.PI / 2, 'YXZ'); R.quaternion.setFromEuler(e1); } else { d.vy *= -0.3; d.vx *= 0.5; d.vz *= 0.5; d.spin *= 0.4; } }
    }
    R.updateMatrixWorld(true); muzzle.set(s.x + sa * 0.9, 1.1, s.z + ca * 0.9); H.lamp.set(s.x, 0.4, s.z);
  }
  return H.steps;
}
hero.sc = () => hero.tune.height / 1.9; hero.pose = poseHero;
// One arm, holding a grip. `gripW` is the point on the grip's centre line the middle of the hand goes to; `g` says
// which way the grip runs and how the fingers would lie across it; `rifleQ` is the rifle's turn in the world.
// The hand is set thumb-side up the grip. That leaves one thing free, which way round the grip the palm sits, and it
// is settled by the forearm: the fingers lie as near the forearm's own line as the grip allows, so the wrist stays
// close to straight. The wrist is then put where that brings the bar in the fist (curlHands) on to the grip.
const Uw = V3(), Fw = V3(), Xw = V3(), fa = V3(), fd = V3(), wr = V3(), hq = Q4(), tw = Q4(), bm = new THREE.Matrix4();
function arm(side, gripW, g, rifleQ, poleL) {
  const B = hero.bones, up = B[side + 'Arm'], lo = B[side + 'ForeArm'], hd = B[side + 'Hand'], hi = hero.hand[side], K = T.hand;
  pole.set(poleL[0], poleL[1], poleL[2]).applyQuaternion(bq);          // (elbows hang from the chest, whichever way it is turned)
  Uw.set(g.down[0], g.down[1], g.down[2] * T.squash).normalize().applyQuaternion(rifleQ).negate(); fd.fromArray(g.fwd).normalize().applyQuaternion(rifleQ);
  for (let it = 0; it < 3; it++) {
    if (it === 0) fa.copy(fd); else { lo.getWorldPosition(b_); hd.getWorldPosition(c_); fa.subVectors(c_, b_).normalize().lerp(fd, 1 - K.follow).normalize(); }
    Fw.copy(fa).addScaledVector(Uw, -fa.dot(Uw)); if (Fw.lengthSq() < 1e-4) Fw.copy(fd).addScaledVector(Uw, -fd.dot(Uw)); Fw.normalize();
    Xw.crossVectors(Uw, Fw); hq.setFromRotationMatrix(bm.makeBasis(Uw, Fw, Xw)).multiply(hi.inv);
    wr.copy(hi.bar).applyQuaternion(hq).multiplyScalar(-hi.s).add(gripW);
    reach(up, lo, hd, wr.clone(), pole);
  }
  // The hand's turn about the forearm's length is shared with the forearm, as a real forearm's is, so the wrist is
  // not wrung like a cloth.
  lo.getWorldQuaternion(wq_); q_.copy(wq_).invert().multiply(hq).multiply(pq_.copy(hero.rest[side + 'Hand']).invert());
  if (q_.w < 0) q_.set(-q_.x, -q_.y, -q_.z, -q_.w);
  tw.set(0, q_.y, 0, q_.w); if (tw.lengthSq() > 1e-6) { tw.normalize(); lo.quaternion.multiply(q_.identity().slerp(tw, K.twist)); lo.updateWorldMatrix(false, true); }
  turnTo(hd, hq, 1);
}
