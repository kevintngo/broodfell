// Sound: every effect, ambience and the score is a recorded file made with ElevenLabs and embedded in
// the page. Nothing is synthesised in code. Browsers allow no sound before the first key, click or touch,
// so it starts on whichever comes first.
import { assetBytes } from './assets.js';
import { G } from './core.js';

let ac = null, master, sfxBus, verb, lx = 0, lz = 0;
const buf = {}, last = {}, lead = {}; let voices = 0;
export const audio = { on: false, ready: false, muted: false, get running() { return !!ac && ac.state === 'running'; } };
export function setMuted(m) { audio.muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 0.9, ac.currentTime, 0.05); }

// name -> [files, volume, min gap between plays (s), pitch spread, reverb send, priority]
// Gaps are long on purpose: a swarm dying should read as a texture, not as the same squeal thirty times.
const S = {
  shot: [['shot_a', 'shot_b', 'shot_c'], 0.14, 0.105, 0.09, 0.1, 2],          // a real rifle recording: brighter than most of the set, so it plays lower
  heavy: [['launch'], 0.5, 0.2, 0.05, 0.25, 2],
  hit: [['hit_a', 'hit_b'], 0.2, 0.2, 0.14, 0.08, 0], clang: [['clang'], 0.16, 0.35, 0.18, 0.25, 0],
  dieBig: [['slam'], 0.55, 0.6, 0.08, 0.45, 3],
  gore: [['gore_a', 'gore_b'], 0.34, 0.36, 0.14, 0.2, 1], plop: [['plop'], 0.18, 0.4, 0.22, 0.1, 0],
  burst: [['burst'], 0.65, 0.3, 0.08, 0.35, 2], spit: [['spit'], 0.32, 0.4, 0.1, 0.3, 1], burrow: [['burrow'], 0.22, 1.4, 0.14, 0.2, 0],
  thud: [['slam'], 0.7, 0.3, 0.1, 0.35, 2], boom: [['boom_a', 'boom_b'], 0.85, 0.22, 0.1, 0.5, 3],
  charge: [['charge'], 0.5, 0.5, 0, 0.4, 2], lance: [['lance'], 1.1, 0.5, 0, 0.6, 3], zap: [['zap'], 0.3, 0.4, 0.14, 0.35, 1], nova: [['nova'], 0.8, 0.4, 0.05, 0.5, 3],
  hurt: [['hurt'], 0.45, 0.35, 0.12, 0.2, 2], dead: [['dead'], 1.0, 1, 0, 0.5, 3], dash: [['dash'], 0.32, 0.3, 0.08, 0.2, 1],
  level: [['level'], 0.5, 0.5, 0, 0.4, 3], pick: [['pick'], 0.07, 0.3, 0.3, 0.15, 0], pickUp: [['pickup'], 0.45, 0.5, 0, 0.4, 2], banner: [['banner'], 0.6, 2, 0, 0.6, 3],
};
const BEDS = ['amb_ash', 'amb_fungal', 'amb_crystal', 'amb_hive', 'amb_frost'];
const loops = {}; let musicG = null, musicLP = null, bedG = [], curBed = -1;

async function decode(name) {
  const b = assetBytes('snd_' + name + '.mp3'); if (!b) return;
  try {
    const a = await ac.decodeAudioData(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); buf[name] = a;
    // where the sound really starts, so a hit lands on the frame that triggers it
    const d = a.getChannelData(0); let pk = 0; for (let i = 0; i < d.length; i += 4) { const v = Math.abs(d[i]); if (v > pk) pk = v; }
    let s = 0; const th = pk * 0.06; while (s < d.length && Math.abs(d[s]) < th) s++; lead[name] = Math.max(0, s / a.sampleRate - 0.004);
    a._norm = pk > 0.01 ? Math.min(3, 0.89 / pk) : 1;
  } catch (e) { /* a file that will not decode is simply silent */ }
}
export async function enableAudio() {
  if (ac) { ac.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ac = new AC();
  master = ac.createGain(); master.gain.value = 0.9;
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 4.5; comp.attack.value = 0.003; comp.release.value = 0.2;
  master.connect(comp); comp.connect(ac.destination);
  sfxBus = ac.createGain(); sfxBus.gain.value = 1; sfxBus.connect(master);
  // a short dark room tail, made from decaying noise, to glue the dry effects into one space
  const ir = ac.createBuffer(2, ac.sampleRate * 2.2, ac.sampleRate);
  for (let c = 0; c < 2; c++) { const b = ir.getChannelData(c); let lp = 0; for (let i = 0; i < b.length; i++) { const t = i / b.length; lp += ((Math.random() * 2 - 1) - lp) * (0.5 - t * 0.4); b[i] = lp * Math.pow(1 - t, 2.8); } }
  verb = ac.createConvolver(); verb.buffer = ir; const vg = ac.createGain(); vg.gain.value = 0.55; verb.connect(vg); vg.connect(master);
  audio.on = true;
  const names = new Set(); for (const k in S) for (const f of S[k][0]) names.add(f);
  await Promise.all([...names].map(decode)); audio.ready = true; audio.loaded = Object.keys(buf).length;
  // beds and score decode after the one-shots so shooting has sound first
  await Promise.all(BEDS.map(decode));
  BEDS.forEach((n, i) => { const g = ac.createGain(); g.gain.value = 0; g.connect(master); bedG[i] = g; if (buf[n]) loop(n, g, 1.2); });
  if (curBed >= 0) setBed(curBed, true);
  await decode('music');
  audio.loaded = Object.keys(buf).length; audio.music = !!buf.music;
  if (buf.music) { musicLP = ac.createBiquadFilter(); musicLP.type = 'lowpass'; musicLP.frequency.value = 1400; musicG = ac.createGain(); musicG.gain.value = 0; musicLP.connect(musicG); musicG.connect(master); loop('music', musicLP, 5); musicG.gain.linearRampToValueAtTime(0.17, ac.currentTime + 5); }
}
// Plays a file end to end forever, each pass fading into the next (MP3s have a little silence at both ends).
function loop(name, dst, xf) {
  const a = buf[name], n = a._norm || 1, len = a.duration - 0.06; let next = ac.currentTime + 0.05;
  const go = () => {
    const s = ac.createBufferSource(); s.buffer = a; const g = ac.createGain(); s.connect(g); g.connect(dst);
    g.gain.setValueAtTime(0, next); g.gain.linearRampToValueAtTime(n, next + xf); g.gain.setValueAtTime(n, next + len - xf); g.gain.linearRampToValueAtTime(0, next + len);
    s.start(next, 0.03); s.stop(next + len + 0.1); next += len - xf;
    loops[name] = setTimeout(go, Math.max(200, (next - ac.currentTime - 1.5) * 1000));
  };
  go();
}
function setBed(i, force) { if (i === curBed && !force) return; curBed = i; if (!bedG.length) return; const t = ac.currentTime; bedG.forEach((g, k) => g.gain.setTargetAtTime(k === i ? 0.75 : 0, t, 1.2)); }
export function listener(x, z) { lx = x; lz = z; }

// sfx(name, x, z, volume, pitch). Leave x undefined for sounds that are not in the world (interface, score hits).
export function sfx(name, x, z, vol = 1, pitch = 1) {
  if (G.sfxLog) G.sfxLog.push([name, G.wall || 0, x, z, vol, pitch, lx, lz]);   // a recording keeps a list of every sound asked for, to mix afterwards
  if (!ac || !audio.ready || ac.state !== 'running') return;
  const def = S[name]; if (!def) return;
  const t = ac.currentTime; if (last[name] && t - last[name] < def[2] * (0.8 + Math.random() * 0.5)) return;
  if (voices > 12 - (3 - def[5]) * 3) return; // when it is busy only the important sounds get through
  last[name] = t;
  const f = def[0][(Math.random() * def[0].length) | 0], a = buf[f]; if (!a) return;
  let v = vol * def[1] * (a._norm || 1), pan = 0;
  if (x !== undefined) { const dx = x - lx, dz = z - lz, d = Math.hypot(dx, dz); v *= 1 / (1 + (d / 14) * (d / 14)); pan = Math.max(-1, Math.min(1, dx / 16)); if (v < 0.01) return; }
  const s = ac.createBufferSource(); s.buffer = a; s.playbackRate.value = Math.max(0.6, Math.min(1.4, pitch)) * (1 + (Math.random() * 2 - 1) * def[3]);
  const g = ac.createGain(); g.gain.value = v; const p = ac.createStereoPanner(); p.pan.value = pan;
  s.connect(g); g.connect(p); p.connect(sfxBus);
  if (def[4] > 0) { const w = ac.createGain(); w.gain.value = def[4]; p.connect(w); w.connect(verb); }
  voices++; s.onended = () => { voices--; };
  s.start(t, lead[f] || 0);
}
// zone ambience, and the score opening up as the swarm thickens
export function setAudioState(biome, intensity, lowHp) {
  if (!ac) return; setBed(biome);
  if (musicLP) { const t = ac.currentTime; musicLP.frequency.setTargetAtTime(1300 + intensity * 7000 + lowHp * 1500, t, 1.6); musicG.gain.setTargetAtTime(0.17 + intensity * 0.24, t, 2); }
}
