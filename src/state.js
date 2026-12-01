// The marine's state, shared by his controls, his body and his weapons.
// He has one facing angle, `aim`. His body, his rifle and his shots all use it, so nothing can turn against anything else.
import * as THREE from 'three';
import { G } from './core.js';

export const pl = {
  x: 0, z: 0, vx: 0, vz: 0,          // position and velocity on the ground
  aim: 0, ax: 0, az: 0,              // the direction he faces (radians, 0 = +z) and the point he is looking at
  speed: 0, moving: false,           // measured this frame
  hp: 100, maxHp: 100, dead: false, deadT: 0, inv: 0, hurtT: 0, sinceHit: 9,
  lvl: 1, xp: 0, need: 8, up: {}, pending: 0, kills: 0, relics: 0, over: 0, time: 0, dist: 0,
  ammo: 30, mag: 30, reloadT: 0, fireT: 0, recoil: 0, noise: 0, arcN: 0, target: null,
  fragT: 2, lanceT: 4, novaT: 0,
  dashT: 0, dashCd: 0, dashX: 0, dashZ: 0,
  stepT: 0, foot: 1, flick: 12,
  auto: true,                        // true while the autopilot is walking him
  muzzle: new THREE.Vector3(),       // where rounds leave the rifle
  port: new THREE.Vector3(),         // where spent casings leave it: the right side of the receiver
  hurt: null, onItem: null,
};
G.player = pl;
export const lvl = k => pl.up[k] || 0;
export const need = n => Math.round(10 + n * 9 + n * n * 1.2);
