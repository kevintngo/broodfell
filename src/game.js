// Ties the systems together: one run after another, forever.
import { G, damp, sat, input, pollInput } from './core.js';
import { gfx, fxU, post, updateCamera, updateLights, shake } from './gfx.js';
import { updateWorld, resetWorld, biomeAt, BIOMES, world } from './world.js';
import * as FX from './fx.js';
import { updateFx, ambient, clearFx, explosion } from './fx.js';
import { initEnemies, updateEnemies, resetSwarm, swarm, enemies, ET, spawn } from './enemies.js';
import { initPlayer, updatePlayer, resetPlayer, player as pl, levelUI } from './player.js';
import { initHud, updateHud, resetHud, banner, showOver } from './hud.js';
import { sfx, listener, setAudioState, audio } from './audio.js';
import { revive, initRevive, startRevive, updateRevive } from './revive.js';

let zoneId = -1, fade = 0, restartT = 0, runs = 0, zoneT = 0;
const tb = { id: 0, id2: 0, w: 1 };
export async function initGame(onStep, env) {
  envFn = env;
  await initEnemies(p => onStep(p * 0.8)); await initPlayer(); onStep(1); initHud(); initRevive();
  revive.done = () => banner('Revived', 'Fries delivered', 2.6);
  fxU.uFlashCone.value.set(0.868, 0.978); fxU.uFlashCol.value.setRGB(1.0, 0.9, 0.74);
  swarm.onEvent = ev => {
    if (ev === 'boss') { banner('Hive lord detected', 'Harbinger', 4); shake(0.5); }
    if (ev === 'bossdown') banner('Hive lord down', 'Target destroyed', 3.5);
  };
  start();
  Object.assign(G.dbg, { pl, swarm, enemies, gfx, post, G, world, biomeAt, levelUI, FX, ET, spawn, audio });
  // test hook: run the game forward without drawing
  G.dbg.step = dt => frame(dt, envFn); G.dbg.input = input; G.dbg.sim = sec => { for (let i = 0; i < sec * 60; i++) { pollInput(); frame(1 / 60, envFn); } return { t: pl.time | 0, kills: pl.kills, hp: pl.hp | 0, lvl: pl.lvl, alive: swarm.alive, up: pl.up, dead: pl.dead, x: pl.x | 0, z: pl.z | 0 }; };
  window.__bf = G.dbg;
}
function start() {
  runs++; if (runs > 1) G.seed = (Math.random() * 1e9) | 0;
  resetWorld(); resetSwarm(); resetPlayer(); resetHud(); clearFx(); zoneId = -1; fade = 0; restartT = 0; G.slowmo = 1; levelUI.open = false;
  gfx.cam.tx = 0; gfx.cam.tz = 0; gfx.cam.trauma = 0;
  setTimeout(() => banner('Drop zone', 'Broodfall', 3.6), 500);
}
let envFn = null;
export function frame(realDt, updateEnv) {
  envFn = updateEnv;
  // time: hit-stop freezes for a few frames, slow-motion eases back to normal
  const targetSlow = levelUI.open ? 0.12 : (pl.dead ? 0.22 : 1);
  G.slowmo = damp(G.slowmo, targetSlow, levelUI.open ? 10 : 3.5, realDt);
  let dt = realDt * G.slowmo;
  if (G.hitStop > 0) { G.hitStop -= realDt; dt *= 0.06; }
  G.dt = dt; G.realDt = realDt; G.wall = (G.wall || 0) + realDt; G.time += dt; G.frame++; fxU.uTime.value = G.time;

  updatePlayer(dt);
  updateEnemies(dt, pl);
  updateWorld(pl.x, pl.z, gfx.cam.tx, gfx.cam.tz);
  G.zone = zoneId < 0 ? 0 : zoneId; G.dust = BIOMES[G.zone].dust;
  const zone = updateEnv(dt, pl.x, pl.z);
  biomeAt(pl.x, pl.z, tb);
  if (tb.id !== zoneId && tb.w > 0.55) { zoneT += dt; if (zoneT > 0.4 || zoneId < 0) { if (zoneId >= 0) { banner('Entering', BIOMES[tb.id].name); sfx('banner'); } zoneId = tb.id; zoneT = 0; } } else zoneT = 0;
  ambient(dt, gfx.cam.tx, gfx.cam.tz, zone, 1);
  const ax = Math.sin(pl.aim), az = Math.cos(pl.aim);
  updateCamera(realDt, pl.x, pl.z, ax * 1.2 + pl.vx * 0.3, az * 1.2 + pl.vz * 0.3);
  updateLights(dt); updateFx(dt);
  // screen feedback
  post.uHurt.value *= Math.exp(-realDt * 3.2);
  post.uLowHp.value = damp(post.uLowHp.value, pl.dead ? 0 : sat(1 - pl.hp / pl.maxHp / 0.35), 4, realDt);
  gfx.cam.zoomT = pl.dead ? 0.74 : swarm.boss ? 1.14 : (levelUI.open ? 0.93 : 1);
  listener(gfx.cam.tx, gfx.cam.tz); setAudioState(zoneId < 0 ? 0 : zoneId, swarm.intensity, post.uLowHp.value);
  // He cannot lose: going down starts the revival (revive.js), and the same run carries on afterwards.
  if (pl.dead && !revive.on) startRevive();
  updateRevive(realDt);
  fade = Math.max(0, fade - realDt * 1.2);
  post.uFade.value = 1 - fade;
  updateHud(realDt, BIOMES[zoneId < 0 ? 0 : zoneId]);
}
