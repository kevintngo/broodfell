// Entry point: loads everything, then runs the frame loop.
import * as THREE from 'three';
import { G, pollInput, damp, lerp, sat, clamp } from './core.js';
import { gfx, initGfx, render, resize, updateCamera, updateLights, fxU, post } from './gfx.js';
import { initWorld, updateWorld, biomeAt, BIOMES, world, rimU } from './world.js';
import { initFx, updateFx, ambient } from './fx.js';
import { enableAudio, audio, setMuted } from './audio.js';
import { loadGLB, bakeMesh, fitGeometry } from './assets.js';

const $ = id => document.getElementById(id);
const Q = new URLSearchParams(location.search); G.q = Q;
G.seed = Q.has('seed') ? +Q.get('seed') : (Math.random() * 1e9) | 0;
if (Q.has('q')) G.quality = +Q.get('q');
if (Q.has('parade')) { G.parade = Q.get('parade') || 'move'; if (Q.has('rot')) G.paradeRot = Q.get('rot'); }

const env = { fog: new THREE.Color(), sky: new THREE.Color(), gnd: new THREE.Color(), moon: new THREE.Color(), tint: new THREE.Color(1, 1, 1), lift: new THREE.Color(), den: 0.012, hemi: 0.4, moonI: 0.5, first: true };
const tb = { id: 0, id2: 0, w: 1 }, tc = new THREE.Color();
function updateEnv(dt, x, z) {
  biomeAt(x, z, tb); const A = BIOMES[tb.id], B = BIOMES[tb.id2], k = tb.w * 0.5 + 0.5, s = env.first ? 1 : 1 - Math.exp(-dt * 1.6); env.first = false;
  const mixc = (dst, a, b) => dst.lerp(tc.copy(b).lerp(a, k), s);
  mixc(env.fog, A.fog, B.fog); mixc(env.sky, A.sky, B.sky); mixc(env.gnd, A.gnd, B.gnd); mixc(env.moon, A.moon, B.moon); mixc(env.tint, A.tint, B.tint); mixc(env.lift, A.lift, B.lift);
  env.den = lerp(env.den, lerp(B.fogDen, A.fogDen, k), s); env.hemi = lerp(env.hemi, lerp(B.hemi, A.hemi, k), s); env.moonI = lerp(env.moonI, lerp(B.moonI, A.moonI, k), s);
  const sc = G.scene; sc.fog.color.copy(env.fog).multiplyScalar(0.8); sc.fog.density = env.den * 1.25; gfx.clear = sc.fog.color;
  gfx.hemi.color.copy(env.sky); gfx.hemi.groundColor.copy(env.gnd); const lit = 1 - 0.94 * (G.dim || 0);          // the cave falls dark while he is being revived
  gfx.hemi.intensity = env.hemi * 0.4 * lit;          // low fill, so the key light's shadows read
  // The key light: pale and cool with only a hint of the zone's colour, and strong enough that every body, rock
  // and growth throws a long shadow across the floor.
  gfx.moon.color.copy(env.moon).lerp(tc.set(0.8, 0.86, 1.0), 0.7); gfx.moon.intensity = env.moonI * 7.5 * lit;
  if (G.parade) { gfx.hemi.intensity = 2.4; gfx.moon.intensity = 2.6; gfx.hemi.color.set(0xffffff); gfx.moon.color.set(0xffffff); }
  post.uTint.value.copy(env.tint); post.uLift.value.copy(env.lift);
  gfx.suit.color.copy(env.moon).lerp(tc.set(0xffffff), 0.25);
  rimU.value.copy(env.moon).multiplyScalar(0.16).add(tc.copy(env.sky).multiplyScalar(0.12));
  fxU.uFogCol.value.copy(env.fog); fxU.uFogDen.value = env.den;
  // dust, smoke and footprints are lit to match the floor under the key light, or they vanish against it
  fxU.uAmb.value.copy(gfx.moon.color).multiplyScalar(env.moonI * 0.95 * lit).add(tc.copy(env.sky).multiplyScalar(env.hemi * 0.1 * lit));
  return A;
}

async function boot() {
  const T0 = performance.now(); G.dbg.t = {};
  initGfx(); initFx();
  await initWorld(p => { $('ldb').style.transform = `scaleX(${p * 0.7})`; });
  G.dbg.t.world = Math.round(performance.now() - T0);
  if (Q.has('viewer')) return viewer();
  const game = await import('./game.js');
  await game.initGame(p => { $('ldb').style.transform = `scaleX(${0.7 + p * 0.3})`; }, updateEnv);
  G.dbg.t.total = Math.round(performance.now() - T0); G.dbg.t.nav = Math.round(T0);
  $('load').style.opacity = 0; setTimeout(() => $('load').remove(), 900);
  // Sound starts with the first key, click or touch anywhere; the button then turns it off and on.
  const label = () => { $('snd').textContent = !audio.on ? 'Sound starts on your first key or tap' : audio.muted ? 'Sound off' : 'Sound on'; };
  let onAt = 0; const wake = () => { if (!audio.running) { enableAudio(); onAt = performance.now(); setTimeout(label, 50); } };
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click']) addEventListener(ev, wake, { passive: true, capture: true });
  $('snd').onclick = () => { if (audio.on && performance.now() - onAt > 400) setMuted(!audio.muted); label(); };
  label();
  G.dbg.draw = () => render(1 / 60); G.dbg.render = dt => render(dt); G.dbg.resize = resize;
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const realDt = Math.min(0.05, (now - last) / 1000); last = now;
    if (G.dbg.hold) return;                 // tests freeze the game and step it by hand
    pollInput();
    game.frame(realDt, updateEnv);
    render(realDt);
  }
  requestAnimationFrame(frame);
}

// ?viewer : every model on a grid, lit plainly, to check facing and scale. ?viewer&fly moves the camera.
async function viewer() {
  $('load').remove(); $('hud').style.display = 'none'; $('snd').style.display = 'none';
  const names = ['ash_skitter', 'ash_brute', 'fungal_tick', 'fungal_bloat', 'crystal_shardback', 'crystal_stalker', 'hive_ripper', 'hive_matron', 'frost_mite', 'frost_leaper', 'boss_harbinger', 'hero', 'rifle'];
  const page = +(Q.get('viewer') || 0);
  gfx.hemi.intensity = 2.2; gfx.moon.intensity = 2.5; G.scene.fog.density = 0; gfx.flash.intensity = 0; gfx.suit.intensity = 0; post.uVig.value = 0; post.uDof.value = 0; post.uExposure.value = 1;
  gfx.hemi.color.set(0xffffff); gfx.hemi.groundColor.set(0x444444); gfx.moon.color.set(0xffffff);
  world.ground.visible = page === 2;
  if (page === 0 || page === 1) {
    const list = page === 0 ? names : Object.keys(world.props).map(k => 'p_' + k);
    let i = 0;
    for (const n of list) {
      let geo, mat;
      if (n.startsWith('p_')) { const P = world.props[n.slice(2)]; geo = P.im.geometry; mat = P.im.material; }
      else { const g = await loadGLB(n + '.glb'); if (!g) { i++; continue; } const bk = bakeMesh(g); fitGeometry(bk.geometry, { size: 1 }); geo = bk.geometry; mat = bk.material; }
      const m = new THREE.Mesh(geo, mat); m.scale.setScalar(3.4); m.position.set((i % 4 - 1.5) * 5, 0, ((i / 4) | 0) * 5.4 - 5.4); G.scene.add(m);
      const ar = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), m.position.clone().setY(0.05), 2.4, 0x00ff66, 0.5, 0.3); G.scene.add(ar); i++;
    }
    for (const k in world.props) world.props[k].im.visible = false; for (const r of world.rocks) r.visible = false; world.pool.visible = false;
    gfx.cam.dist = 34; gfx.cam.pitch = Q.has('top') ? 1.5 : 0.98;
  }
  // ?viewer=3 : the marine alone, lit plainly. aim, vx, vz, reload, dead, dist, pitch and t (frozen time) come from the address.
  let H = null, hs = null; const hm = new THREE.Vector3();
  if (page === 3) {
    const hero = await import('./hero.js'); H = await hero.loadHero();
    hs = { x: 0, z: 0, aim: +(Q.get('aim') || 0), vx: +(Q.get('vx') || 0), vz: +(Q.get('vz') || 0), dead: Q.has('dead'), recoil: +(Q.get('recoil') || 0), reload: +(Q.get('reload') || 0), hurt: false };
    gfx.cam.dist = +(Q.get('dist') || 6.5); gfx.cam.pitch = +(Q.get('pitch') || 0.45); G.scene.environmentIntensity = 1.2;
    for (const k in world.props) world.props[k].im.visible = false; for (const r of world.rocks) r.visible = false; world.pool.visible = false;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.03), new THREE.MeshBasicMaterial({ color: 0xff3030 })); G.scene.add(dot);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x555555, roughness: 1 })); fl.receiveShadow = true; G.scene.add(fl);
    post.uExposure.value = +(Q.get('exp') || 2.2); gfx.cam.lookY = 1; window.__h = { H, hs, hm, dot, gfx, G, post, pose: hero.poseHero, step(sec, n = 60) { for (let i = 0; i < n; i++) hero.poseHero(sec / n, hs, hm); dot.position.copy(hm); return H.info; } };
  }
  let t = 0, last = performance.now();
  const loop = now => {
    requestAnimationFrame(loop); const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt; G.time = t; fxU.uTime.value = t;
    const px = page === 2 ? (Q.has('fly') ? t * 9 : +(Q.get('x') || 0)) : 0, pz = page === 2 ? +(Q.get('z') || 0) : 0;
    if (page === 2) { const b = updateEnv(dt, px, pz); ambient(dt, px, pz, b); gfx.flash.intensity = 0; }
    if (H && !Q.has("t")) { window.__h.pose(dt, hs, hm); window.__h.dot.position.copy(hm); }
    updateWorld(px, pz, px, pz); updateCamera(dt, px, pz, 0, 0); updateLights(dt); updateFx(dt); render(dt);
  };
  requestAnimationFrame(loop);
}
boot().catch(e => { console.error(e); const l = $('ldt'); if (l) l.textContent = 'Error: ' + e.message; });
