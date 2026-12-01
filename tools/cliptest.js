// A test, not part of the game. It measures what passes through what on the marine: the rifle through the body,
// the arms through the rifle, the arms through the body. It works on the real meshes in the pose now showing.
// Load test.html?viewer=3 and, in the console:  eval(await (await fetch('/tools/cliptest.js')).text())
//   clip()            the pose now showing: for each kind of overlap, how many vertices are inside and how deep (cm)
//   clipRun(s, n)     the worst of n moments through a stride of pose s = { ready, aiming, vx, vz, reload }
//   arms()            how far each arm is stretched and how bent its elbow is
//   front(xs, ys)     how far the front of the torso stands out from the chest joint, at those offsets (m)
(() => {
  const h = window.__h, H = h.H, V = h.hm.constructor; window.h = h;
  const tri = (P, I, filt) => { const out = []; for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t + 1], c = I[t + 2]; if (filt && !filt(a, b, c)) continue; out.push([P[a * 3], P[a * 3 + 1], P[a * 3 + 2], P[b * 3], P[b * 3 + 1], P[b * 3 + 2], P[c * 3], P[c * 3 + 1], P[c * 3 + 2]]); } return out; };
  // x where a ray along +x from (y, z) crosses triangle t, or null
  const cross = (t, y, z) => { const y0 = t[1] - y, z0 = t[2] - z, y1 = t[4] - y, z1 = t[5] - z, y2 = t[7] - y, z2 = t[8] - z, d0 = y0 * z1 - y1 * z0, d1 = y1 * z2 - y2 * z1, d2 = y2 * z0 - y0 * z2; if (!((d0 > 0 && d1 > 0 && d2 > 0) || (d0 < 0 && d1 < 0 && d2 < 0))) return null; return (t[6] * d0 + t[0] * d1 + t[3] * d2) / (d0 + d1 + d2); };
  // Inside a surface: an odd number of crossings along a ray. The models are not perfectly closed (the rifle's
  // barrel is open at the muzzle), and one ray through a gap would call a far-off point "inside". So three rays must
  // agree: out to +x, out to -x, and up.
  const inside = (px, py, pz, T) => { let a = 0, b = 0, c = 0; for (const t of T) { const x = cross(t, py, pz); if (x !== null) { if (x > px) a++; else b++; } if (!t.s) t.s = [t[1], t[0], t[2], t[4], t[3], t[5], t[7], t[6], t[8]]; const y = cross(t.s, px, pz); if (y !== null && y > py) c++; } return (a & 1) === 1 && (b & 1) === 1 && (c & 1) === 1; };
  // distance from a point to a triangle
  const dist = (px, py, pz, t) => { const ax = t[0], ay = t[1], az = t[2], abx = t[3] - ax, aby = t[4] - ay, abz = t[5] - az, acx = t[6] - ax, acy = t[7] - ay, acz = t[8] - az, apx = px - ax, apy = py - ay, apz = pz - az;
    const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz, d00 = abx * abx + aby * aby + abz * abz, d01 = abx * acx + aby * acy + abz * acz, d11 = acx * acx + acy * acy + acz * acz, den = d00 * d11 - d01 * d01 || 1e-12;
    let u = (d11 * d1 - d01 * d2) / den, w = (d00 * d2 - d01 * d1) / den;
    if (u < 0 || w < 0 || u + w > 1) { let best = 1e9; for (const [ox, oy, oz, ex, ey, ez] of [[ax, ay, az, abx, aby, abz], [ax, ay, az, acx, acy, acz], [t[3], t[4], t[5], t[6] - t[3], t[7] - t[4], t[8] - t[5]]]) { const k = Math.max(0, Math.min(1, ((px - ox) * ex + (py - oy) * ey + (pz - oz) * ez) / (ex * ex + ey * ey + ez * ez || 1e-12))), d = Math.hypot(px - ox - ex * k, py - oy - ey * k, pz - oz - ez * k); if (d < best) best = d; } return best; }
    return Math.hypot(apx - abx * u - acx * w, apy - aby * u - acy * w, apz - abz * u - acz * w); };
  const depth = (px, py, pz, T) => { let b = 1e9; for (const t of T) { if (Math.abs(t[0] - px) > 0.25 || Math.abs(t[1] - py) > 0.25 || Math.abs(t[2] - pz) > 0.25) continue; const d = dist(px, py, pz, t); if (d < b) b = d; } return b; };
  const m = H.mesh, g = m.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, I = g.index.array, names = m.skeleton.bones.map(b => b.name), part = new Uint8Array(pos.count);
  // 1 right hand, 2 right forearm, 3 left hand, 4 left forearm, 5 right upper arm, 8 left upper arm, 6 head, 7 legs, 0 torso (with the collar bones)
  for (let i = 0; i < pos.count; i++) { let bw = 0, bn = ''; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; bn = names[si.getComponent(i, k)]; } } part[i] = bn === 'RightHand' ? 1 : bn === 'RightForeArm' ? 2 : bn === 'LeftHand' ? 3 : bn === 'LeftForeArm' ? 4 : bn === 'RightArm' ? 5 : bn === 'LeftArm' ? 8 : /Head|neck|head/.test(bn) ? 6 : /Leg|Foot|Toe/.test(bn) ? 7 : 0; }
  const rg = H.rifleMesh.geometry, rp = rg.attributes.position, RI = rg.index ? rg.index.array : Array.from({ length: rp.count }, (_, i) => i), v = new V();
  const wp = n => { H.bones[n].getWorldPosition(v); return [v.x, v.y, v.z]; };
  const skin = () => { m.updateMatrixWorld(true); H.rifle.updateMatrixWorld(true); const P = new Float32Array(pos.count * 3); for (let i = 0; i < pos.count; i++) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; } return P; };
  // the body without one arm (R: parts 1, 2, 5; L: parts 3, 4, 8), or without either forearm and hand
  const RA = p => p === 1 || p === 2 || p === 5, LA = p => p === 3 || p === 4 || p === 8, FH = p => p >= 1 && p <= 4;
  const without = (P, f) => tri(P, I, (a, b, c) => !f(part[a]) && !f(part[b]) && !f(part[c]));
  window.marks = window.marks || [];
  window.clip = (show = false) => {
    const P = skin(), R = new Float32Array(rp.count * 3); for (let i = 0; i < rp.count; i++) { v.fromBufferAttribute(rp, i).applyMatrix4(H.rifleMesh.matrixWorld); R[i * 3] = v.x; R[i * 3 + 1] = v.y; R[i * 3 + 2] = v.z; }
    // (an arm is tested against the body without its own forearm and hand; the forearm's first 9 cm from the elbow are
    // left out, since there it is inside its own upper arm by nature)
    const all = tri(P, I), noR = without(P, p => p === 1 || p === 2), noL = without(P, p => p === 3 || p === 4), rifle = tri(R, RI), eR = wp('RightForeArm'), eL = wp('LeftForeArm'), res = {}, bad = [], add = (key, d, x, y, z, col) => { const r = res[key] || (res[key] = [0, 0]); r[0]++; if (d > r[1]) r[1] = d; if (col) bad.push([x, y, z, col]); };
    const NAME = ['Torso', '', 'RFore', '', 'LFore', 'RUpper', 'Head', 'Legs', 'LUpper'];
    // the rifle in the body: which part, by the nearest body vertex (inside a fist is where a grip belongs, so hands do not count)
    for (let i = 0; i < rp.count; i++) { const x = R[i * 3], y = R[i * 3 + 1], z = R[i * 3 + 2]; if (!inside(x, y, z, all)) continue; let bd = 1e9, bp = 0; for (let j = 0; j < pos.count; j++) { const d = (P[j * 3] - x) ** 2 + (P[j * 3 + 1] - y) ** 2 + (P[j * 3 + 2] - z) ** 2; if (d < bd) { bd = d; bp = part[j]; } } if (bp === 1 || bp === 3) continue; add('rifleIn' + NAME[bp], depth(x, y, z, all), x, y, z, 0xff3030); }
    for (let i = 0; i < pos.count; i++) { const p = part[i]; if (p < 1 || p > 4) continue; const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      if (inside(x, y, z, rifle)) { const d = depth(x, y, z, rifle); add(['', 'rHandInRifle', 'rForeInRifle', 'lHandInRifle', 'lForeInRifle'][p], d, x, y, z, p === 2 || p === 4 ? 0xffe000 : d > 0.008 ? 0xff8800 : 0); if ((p === 1 || p === 3) && d > 0.008) add(p === 1 ? 'rHandDeep' : 'lHandDeep', d); }          // (a hand's skin a few millimetres into its grip is contact; over 8 mm is counted apart)
      const el = p < 3 ? eR : eL; if ((p === 2 || p === 4) && Math.hypot(x - el[0], y - el[1], z - el[2]) < 0.09) continue;
      const rest = p < 3 ? noR : noL; if (inside(x, y, z, rest)) add(p < 3 ? 'rArmInBody' : 'lArmInBody', depth(x, y, z, rest), x, y, z, 0x30a0ff); }
    for (const d of window.marks) d.parent && d.parent.remove(d); window.marks.length = 0;
    if (show) for (const b of bad.filter((_, i) => i % Math.ceil(bad.length / 250) === 0)) { const d = h.dot.clone(); d.material = h.dot.material.clone(); d.material.color.setHex(b[3]); d.material.depthTest = false; d.renderOrder = 99; d.scale.setScalar(0.22); d.position.set(b[0], b[1], b[2]); h.G.scene.add(d); window.marks.push(d); }
    for (const k in res) res[k][1] = +(res[k][1] * 100).toFixed(1);          // [vertices inside, deepest in cm]
    return res;
  };
  const settle = s => { Object.assign(h.hs, { reload: 0, recoil: 0 }, s); for (let i = 0; i < 80; i++) h.pose(1 / 60, h.hs, h.hm); };
  window.settle = settle;
  window.clipRun = (s, n = 8) => { settle(s); const tot = {}; for (let k = 0; k < n; k++) { for (let i = 0; i < 4; i++) h.pose(1 / 60, h.hs, h.hm); const r = window.clip(false); for (const key in r) { const t = tot[key] || (tot[key] = [0, 0]); t[0] = Math.max(t[0], r[key][0]); t[1] = Math.max(t[1], r[key][1]); } } return tot; };
  const dd = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  window.arms = () => { const o = {}; for (const s of ['Left', 'Right']) { const a = wp(s + 'Arm'), b = wp(s + 'ForeArm'), c = wp(s + 'Hand'), l1 = dd(a, b), l2 = dd(b, c), r = dd(a, c); o[s] = [+(r / (l1 + l2)).toFixed(2), Math.round(Math.acos((l1 * l1 + l2 * l2 - r * r) / (2 * l1 * l2)) * 180 / Math.PI)]; } return o; };   // [reach, elbow degrees]
  // her own frame: x to her left, z the way she faces, measured from the chest joint
  const own = p => { const c = wp(H.chestName), a = h.hs.aim, dx = p[0] - c[0], dz = p[2] - c[2]; return [+(dx * Math.cos(a) - dz * Math.sin(a)).toFixed(3), +(p[1] - c[1]).toFixed(3), +(dx * Math.sin(a) + dz * Math.cos(a)).toFixed(3)]; };
  window.own = n => own(wp(n));
  window.front = (xs, ys) => { const P = skin(), body = without(P, FH), c = wp(H.chestName), a = h.hs.aim, ca = Math.cos(a), sa = Math.sin(a), rows = [];
    // turn the body into her frame, with z along the ray, and take the furthest crossing
    const T = body.map(t => { const o = []; for (let k = 0; k < 9; k += 3) { const dx = t[k] - c[0], dz = t[k + 2] - c[2]; o.push(dx * sa + dz * ca, t[k + 1] - c[1], dx * ca - dz * sa); } return o; });   // (forward, up, left) as (x, y, z) so the ray runs along +x = forward
    for (const y of ys) rows.push(y.toFixed(2) + ': ' + xs.map(x => { let best = -9; for (const t of T) { const f = cross(t, y, x); if (f !== null && f > best) best = f; } return best < -8 ? '  -  ' : best.toFixed(3); }).join(' ')); return 'left ' + xs.map(x => x.toFixed(2)).join('  ') + '\n' + rows.join('\n'); };
  // try a rifle of another length without reloading: the model is scaled, and the fists are closed again to fit its grips
  const L0 = H.len; window.setLen = L => { H.len = L; H.rifle.scale.setScalar(L / L0); H.curl(); };
  // score one pose: worst overlaps over n moments of a stride, and the arms
  window.score = (s, n = 1) => { const r = n > 1 ? clipRun(s, n) : (settle(s), clip()); const a = arms(); return Object.entries(r).map(([k, v]) => k + ' ' + v[0] + '/' + v[1]).join(', ') + ' | L ' + a.Left.join('/') + ' R ' + a.Right.join('/'); };
  window.view = (yaw, pitch, dist, tgt, fov = 30) => { const t = tgt || [0, 1.2, 0]; h.gfx.cam.cine = { px: t[0] + Math.sin(yaw) * Math.cos(pitch) * dist, py: t[1] + Math.sin(pitch) * dist, pz: t[2] + Math.cos(yaw) * Math.cos(pitch) * dist, tx: t[0], ty: t[1], tz: t[2], fov }; };
  h.post.uDof.value = 0; h.post.uVig.value = 0;
  return 'ready';
})()
