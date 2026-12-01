// The interface: armour globe and system icons, round map top right, zone cards, upgrade cards, the
// end-of-run summary, and on a touch screen the thumb buttons. Sentence case, no shouting.
import { UP, levelUI, choose, player as pl } from './player.js';
import { swarm, enemies } from './enemies.js';
import { world, biomeAt, caveOpen } from './world.js';
import { input, touchButton, layoutTouch, clamp, damp } from './core.js';
import { assetURL } from './assets.js';
const $ = id => document.getElementById(id);
let acc = 0, mapAcc = 0, banT = 0, lastHp = -1, slotKey = '', hintT = 0;
const urls = {}; const icon = k => (k in urls ? urls[k] : (urls[k] = assetURL('ic_' + k + '.webp')));
const bg = k => { const u = icon(k); return u ? `style="background-image:url(${u})"` : ''; };
export function banner(small, big, secs = 3.2) { $('bsm').textContent = small; $('btx').textContent = big; $('banner').classList.add('on'); banT = secs; }

// ---- fitting the screen ---------------------------------------------------------------------------------------------
// The interface is laid out on a virtual screen at least 860 x 620 and scaled down to fit, never below
// 62% so text stays readable; on a phone held upright that makes the virtual screen narrow, and the
// stylesheet rearranges for it.
function fit() {
  const cs = getComputedStyle($('safe')), sl = parseFloat(cs.paddingLeft) || 0, sr = parseFloat(cs.paddingRight) || 0, st = parseFloat(cs.paddingTop) || 0, sb = parseFloat(cs.paddingBottom) || 0;
  const W = innerWidth - sl - sr, H = innerHeight - st - sb, s = clamp(Math.min(W / 860, H / 620), 0.62, 1), R = document.documentElement.style;
  R.setProperty('--hs', s); R.setProperty('--hw', W / s + 'px'); R.setProperty('--hh', H / s + 'px'); R.setProperty('--sl', sl + 'px'); R.setProperty('--st', st + 'px');
  const T = $('touch'); T.style.setProperty('--sr', sr + 'px'); T.style.setProperty('--sb', sb + 'px');
  document.documentElement.classList.toggle('portrait', innerHeight > innerWidth * 1.1);
  layoutTouch(); slotKey = '';
}

// ---- the armour globe: red liquid behind glass -------------------------------------------------------------------
// One small shader. A sphere of glass, part filled; the liquid darkens with depth, has a lit surface seen
// from just above, slow swirls and a few rising bubbles, and it tilts and sloshes when he moves or is hit.
const orb = { gl: null, u: {}, level: 1, ghost: 1, tilt: 0, tiltV: 0, slosh: 0, hit: 0, lvx: 0, t: 0 };
const ORB_FS = `precision highp float;
varying vec2 v; uniform float uT, uLevel, uGhost, uTilt, uSlosh, uHit;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 p = v; float r = length(p); if (r > 1.0) { gl_FragColor = vec4(0.0); return; }
  float z = sqrt(1.0 - r * r); vec3 n = vec3(p, z);
  // where the surface is at this x: tilted by his movement, rippling, higher when it sloshes
  float lv = mix(-1.04, 1.04, uLevel), gv = mix(-1.04, 1.04, uGhost);
  float wave = sin(p.x * 5.0 + uT * 2.1) * 0.014 + sin(p.x * 9.3 - uT * 3.4) * 0.008 + sin(p.x * 3.1 + uT * 7.0) * 0.07 * uSlosh;
  float front = lv + uTilt * p.x + wave;
  // the surface is a disc seen from slightly above: its far edge sits higher than its near edge
  float hw = sqrt(max(0.0, 1.0 - lv * lv)), xr = clamp(p.x / max(hw, 0.001), -1.0, 1.0);
  float back = front + 0.2 * hw * sqrt(1.0 - xr * xr) * (0.4 + 0.6 * smoothstep(-1.0, 1.0, lv));
  // empty glass: smoked and dark, with a red film where the liquid has just drained from
  vec3 col = mix(vec3(0.012, 0.014, 0.018), vec3(0.05, 0.055, 0.065), smoothstep(-1.0, 1.0, p.y));
  float film = smoothstep(gv + 0.03, gv - 0.03, p.y) * step(front, p.y);
  col = mix(col, vec3(0.34, 0.012, 0.012), film * 0.55);
  float body = smoothstep(front + 0.012, front - 0.012, p.y), top = (1.0 - body) * smoothstep(back + 0.012, back - 0.012, p.y);
  // the body of the liquid: light is absorbed along the way through it, so the thick middle is nearly black-red
  float thick = z * 2.0, depth = clamp((front - p.y) * 1.3, 0.0, 1.0);
  float sw = ns(p * 2.6 + vec2(uT * 0.12, -uT * 0.2)) * 0.6 + ns(p * 6.0 - vec2(uT * 0.3, uT * 0.1)) * 0.4;
  vec3 deep = vec3(0.86, 0.045, 0.035) * exp(-vec3(0.85, 4.0, 4.6) * (0.42 + thick * 0.78 + depth * 0.75));
  deep *= 0.8 + 0.4 * sw;
  deep += vec3(0.6, 0.022, 0.016) * exp(-max(front - p.y, 0.0) * 8.0) * 0.6;                    // light coming in through the surface
  deep += vec3(0.5, 0.02, 0.015) * pow(max(dot(normalize(vec2(-0.6, 0.8)), p), 0.0), 3.0) * 0.28; // and through the lit side of the glass
  // light that has crossed the liquid gathers into a glowing crescent on the far side, as it does in a filled glass ball
  float ca = pow(max(dot(normalize(p + 1e-4), normalize(vec2(0.62, -0.74))), 0.0), 2.4) * smoothstep(0.3, 0.84, r) * smoothstep(1.0, 0.84, r);
  deep += vec3(1.0, 0.1, 0.045) * ca * 0.8 * (0.8 + 0.4 * sw);
  // bubbles drifting up
  for (int i = 0; i < 5; i++) {
    float fi = float(i), bx = (h21(vec2(fi, 3.0)) - 0.5) * 1.1, sp = 0.09 + h21(vec2(fi, 7.0)) * 0.1, ph = fract(uT * sp + h21(vec2(fi, 11.0)));
    vec2 bp = vec2(bx + sin(uT * 1.7 + fi) * 0.03, mix(-0.95, front - 0.03, ph)); float bd = length(p - bp), br = 0.018 + h21(vec2(fi, 5.0)) * 0.022;
    float ring = smoothstep(br, br * 0.75, bd) - smoothstep(br * 0.7, br * 0.3, bd) * 0.7;
    deep += vec3(0.9, 0.25, 0.2) * ring * 0.5 * smoothstep(0.0, 0.1, ph) * smoothstep(1.0, 0.9, ph);
  }
  col = mix(col, deep, body);
  // the surface itself: paler, with a bright line along the near edge where it meets the glass
  vec3 surf = vec3(0.5, 0.03, 0.026) * (0.7 + 0.6 * ns(vec2(p.x * 7.0 + uT * 0.8, p.y * 30.0 - uT * 0.5)));
  surf += vec3(0.75, 0.8, 0.9) * pow(max(1.0 - abs(xr + 0.35) * 1.6, 0.0), 3.0) * 0.16;          // the room's light lying on it
  surf += vec3(1.0, 0.45, 0.35) * smoothstep(0.05, 0.0, abs(p.y - (front + (back - front) * 0.72))) * 0.25;
  col = mix(col, surf, top);
  col += vec3(1.0, 0.42, 0.34) * smoothstep(0.016, 0.0, abs(p.y - front)) * 0.6 * step(-0.99, lv);
  col *= 1.0 + uHit * 0.9; col += vec3(0.5, 0.05, 0.04) * uHit * body;
  // glass: darker and thicker toward the rim, sky reflected at grazing angles, one soft window light and its small echo
  float fr = pow(1.0 - z, 3.0);
  col *= mix(1.0, 0.3, smoothstep(0.7, 1.0, r));
  col += vec3(0.5, 0.58, 0.68) * fr * 0.7;
  vec3 L = normalize(vec3(-0.5, 0.62, 0.6)); float nl = max(dot(n, L), 0.0);
  col += vec3(1.0, 0.97, 0.92) * (pow(nl, 120.0) * 1.5 + pow(nl, 16.0) * 0.14);
  { vec2 q = (p - vec2(-0.36, 0.46)) * mat2(0.78, 0.62, -0.62, 0.78); col += vec3(0.9, 0.94, 1.0) * smoothstep(0.2, 0.14, abs(q.x)) * smoothstep(0.075, 0.045, abs(q.y)) * 0.2; }   // a window, bent across the curve
  float arc = smoothstep(0.58, 0.68, r) * smoothstep(0.9, 0.8, r) * smoothstep(0.55, 0.95, dot(normalize(p + 1e-4), normalize(vec2(-0.72, 0.7))));
  col += vec3(0.85, 0.9, 1.0) * arc * 0.22;
  col += vec3(1.0, 0.5, 0.4) * pow(max(dot(n, normalize(vec3(0.52, -0.6, 0.35))), 0.0), 22.0) * 0.2;
  col *= mix(0.55, 1.0, smoothstep(1.0, 0.55, p.y * 0.5 + r * 0.6));        // the frame's shadow across the top
  gl_FragColor = vec4(col, 1.0) * smoothstep(1.0, 0.975, r);
}`;
function initOrb() {
  const cv = $('orbgl'); let gl = null; try { gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false }); } catch (e) { /* none */ }
  if (!gl) return;
  const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
  const vs = mk(gl.VERTEX_SHADER, 'attribute vec2 a; varying vec2 v; void main() { v = a; gl_Position = vec4(a, 0.0, 1.0); }'), fs = mk(gl.FRAGMENT_SHADER, ORB_FS);
  if (!vs || !fs) return; const pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
  gl.useProgram(pr); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  for (const k of ['uT', 'uLevel', 'uGhost', 'uTilt', 'uSlosh', 'uHit']) orb.u[k] = gl.getUniformLocation(pr, k);
  orb.gl = gl; $('orbglass').classList.add('gl');
}
function drawOrb(dt) {
  const gl = orb.gl; if (!gl) return; const hp = clamp(pl.hp / pl.maxHp, 0, 1); orb.t += dt;
  if (hp < orb.level - 0.004) { orb.hit = Math.min(1, orb.hit + (orb.level - hp) * 6); orb.slosh = Math.min(1, orb.slosh + 0.5 + (orb.level - hp) * 4); orb.tiltV += (Math.random() < 0.5 ? -1 : 1) * 2.2; }
  orb.level = damp(orb.level, hp, 9, dt); orb.ghost = hp > orb.ghost ? hp : damp(orb.ghost, hp, 1.1, dt);
  // the liquid lags behind him: speeding up tips it back, stopping tips it forward; a spring brings it level
  const ax = dt > 0 ? (pl.vx - orb.lvx) / dt : 0; orb.lvx = pl.vx;
  orb.tiltV += (-clamp(ax, -40, 40) * 0.02 - orb.tilt * 46 - orb.tiltV * 5) * dt; orb.tilt = clamp(orb.tilt + orb.tiltV * dt, -0.5, 0.5);
  orb.slosh = damp(orb.slosh, Math.min(1, Math.abs(orb.tiltV) * 0.5), 3, dt); orb.hit = damp(orb.hit, 0, 7, dt);
  const u = orb.u; gl.uniform1f(u.uT, orb.t); gl.uniform1f(u.uLevel, orb.level); gl.uniform1f(u.uGhost, orb.ghost); gl.uniform1f(u.uTilt, orb.tilt); gl.uniform1f(u.uSlosh, orb.slosh); gl.uniform1f(u.uHit, orb.hit);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

export function initHud() {
  // painted frames (made with the image model), handed to the stylesheet as variables
  for (const k of ['bar', 'ring', 'plate', 'badge']) { const u = assetURL('hud_' + k + '.webp'); if (u) document.documentElement.style.setProperty('--art-' + k, `url(${u})`); }
  levelUI.onOpen = ch => {
    const c = $('cards'); c.innerHTML = '';
    ch.forEach((k, i) => {
      const u = UP[k], lv = pl.up[k] || 0; const d = document.createElement('div'); d.className = 'card plate';
      const how = input.touch ? (k === 'frag' ? 'The grenade button lobs one where you aim.' : k === 'lance' ? 'The lance button calls a beam from orbit onto where you aim.' : k === 'nova' ? 'The nova button throws back everything close to you.' : u.d) : u.d;
      d.innerHTML = `<div class="h"><div class="ic" ${bg(k)}></div><div><div class="k">${lv ? 'Upgrade' : 'New system'}</div><div class="n">${u.n}</div></div></div><div class="d">${how}</div><div class="p"><span>Level ${lv + 1} of ${u.max}</span>${input.touch ? '' : '<kbd>' + (i + 1) + '</kbd>'}</div>`;
      d.onclick = () => choose(i); c.appendChild(d);
    });
    $('lvl').style.display = 'block';
  };
  levelUI.onClose = () => { $('lvl').style.display = 'none'; };
  pl.onItem = (small, big) => banner(small, big, 2.2);
  // touch buttons: each wears the same icon as its slot in the tray
  for (const [id, ic] of [['tb_dash', 'dash'], ['tb_reload', 'magazine'], ['tb_frag', 'frag'], ['tb_nova', 'nova'], ['tb_lance', 'lance']]) { const el = $(id), u = icon(ic); if (u) el.style.backgroundImage = `url(${u})`; touchButton(el, el.dataset.k); }
  initOrb(); fit(); addEventListener('resize', fit); addEventListener('orientationchange', () => setTimeout(fit, 250));
}
export function resetHud() { $('over').style.display = 'none'; $('lvl').style.display = 'none'; $('boss').style.display = 'none'; slotKey = ''; }
export function showOver() {
  $('over').style.display = 'flex'; const t = pl.time | 0;
  $('ovs').innerHTML = `Survived <b>${(t / 60) | 0}:${String(t % 60).padStart(2, '0')}</b> · <b>${pl.kills}</b> kills · rank <b>${pl.lvl}</b> · <b>${pl.relics}</b> relics · <b>${pl.dist | 0} m</b> crossed`;
  $('ovr').textContent = 'Sending in the next marine…';
}
// ---- the map: zones as colour, props as dark specks, pickups as lights, the swarm in red
const MAPC = ['#5c3626', '#1f4c3d', '#3e2c6b', '#5e2023', '#3d5c75'], tb = { id: 0, id2: 0, w: 1 };
function drawMap() {
  const cv = $('map'), g = cv.getContext('2d'), W = cv.width, R = W / 2, span = 46, k = R / span, N = 40, cs = W / N;
  g.save(); g.beginPath(); g.arc(R, R, R, 0, 6.2832); g.clip();
  g.fillStyle = '#050607'; g.fillRect(0, 0, W, W);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const wx = pl.x + (i + 0.5 - N / 2) * (span * 2 / N), wz = pl.z + (j + 0.5 - N / 2) * (span * 2 / N); if (caveOpen(wx, wz) < 0) continue; biomeAt(wx, wz, tb); g.fillStyle = MAPC[tb.id]; g.fillRect(i * cs, j * cs, cs + 1, cs + 1); }
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, 0, W, W);
  g.fillStyle = 'rgba(6,8,10,0.85)';
  for (const ch of world.active) for (const c of ch.cols) { if (!c.p || c.p.dead) continue; const x = R + (c.x - pl.x) * k, y = R + (c.z - pl.z) * k; if (x < 0 || y < 0 || x > W || y > W) continue; g.beginPath(); g.arc(x, y, Math.max(2, c.r * k), 0, 6.2832); g.fill(); }
  for (const it of world.items) { if (it.taken) continue; const x = R + (it.x - pl.x) * k, y = R + (it.z - pl.z) * k, c = it.col; g.fillStyle = `rgb(${c[0] * 255 | 0},${c[1] * 255 | 0},${c[2] * 255 | 0})`; g.shadowColor = g.fillStyle; g.shadowBlur = 12; g.beginPath(); g.arc(x, y, 5, 0, 6.2832); g.fill(); }
  g.shadowBlur = 0; g.fillStyle = '#ff4a3d';
  for (let i = 0; i < enemies.length; i++) { const e = enemies[i]; if (e.dead || e.state === 'corpse' || e.state === 'dormant') continue; const x = R + (e.x - pl.x) * k, y = R + (e.z - pl.z) * k; const s = e.t.mass > 20 ? 9 : e.t.mass > 3 ? 5 : 3; g.fillRect(x - s / 2, y - s / 2, s, s); }
  // the marine, pointing where he aims
  g.translate(R, R); g.rotate(-pl.aim + Math.PI); g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -11); g.lineTo(7, 8); g.lineTo(0, 4); g.lineTo(-7, 8); g.closePath(); g.fill(); g.stroke();
  g.restore();
}
function drawSlots() {
  const keys = Object.keys(pl.up), key = keys.map(k => k + pl.up[k]).join(',') + '|' + (pl.over > 0 ? 1 : 0);
  if (key !== slotKey) {
    const fresh = key.split('|')[0].split(',').filter(x => x && !slotKey.includes(x));
    $('slots').innerHTML = `<div class="slot" id="dash" title="Dash" ${bg('dash')}><div class="cd"></div><span class="key">Space</span></div>` + keys.map(k => `<div class="slot${slotKey && fresh.includes(k + pl.up[k]) ? ' new' : ''}" id="s_${k}" title="${UP[k].n}" ${bg(k)}>${icon(k) ? '' : UP[k].n.slice(0, 2)}${UP[k].key ? '<div class="cd"></div><span class="key">' + UP[k].key + '</span>' : ''}<b>${pl.up[k]}</b></div>`).join('') + (pl.over > 0 ? `<div class="slot buff" title="Overcharge" ${bg('over')}><b id="ovt"></b></div>` : '');
    slotKey = key;
    const n = $('slots').children.length, w = $('tray').clientWidth || 480; $('slots').style.setProperty('--sz', Math.max(26, Math.min(46, Math.floor((w - (n - 1) * 7) / n))) + 'px');
    for (const k of ['frag', 'nova', 'lance']) $('tb_' + k).style.display = pl.up[k] ? 'block' : 'none';
  }
  const p = (t, full) => Math.max(0, Math.min(1, t / full)) * 100 + '%';
  const cd = (id, v) => { const el = $(id); if (el && el.firstElementChild) el.firstElementChild.style.setProperty('--p', v); };
  cd('dash', p(pl.dashCd, 2.4)); cd('s_frag', p(pl.fragT, 4)); cd('s_lance', p(pl.lanceT, 14)); cd('s_nova', p(pl.novaT, 7));
  if (input.touch) { cd('tb_dash', p(pl.dashCd, 2.4)); cd('tb_reload', p(pl.reloadT, 1.3)); cd('tb_frag', p(pl.fragT, 4)); cd('tb_lance', p(pl.lanceT, 14)); cd('tb_nova', p(pl.novaT, 7)); }
  const o = $('ovt'); if (o) o.textContent = Math.ceil(pl.over) + 's';
}
export function updateHud(realDt, zone) {
  drawOrb(realDt);
  // upgrade cards: the autopilot picks after a short beat; the player can click, tap or press 1-3
  if (levelUI.open) {
    levelUI.t += realDt; const wait = pl.auto ? 2.2 : 12, left = Math.max(0, wait - levelUI.t);
    if (!levelUI.pick && levelUI.t > 0.2) { let b = 0, bs = -1; levelUI.choices.forEach((k, i) => { const s = UP[k].w / (1 + (pl.up[k] || 0) * 0.7) + Math.random() * 0.9; if (s > bs) { bs = s; b = i; } }); levelUI.pick = b + 1; }
    const cards = $('cards').children; for (let i = 0; i < cards.length; i++) cards[i].classList.toggle('sel', pl.auto && levelUI.pick === i + 1 && levelUI.t > 0.9);
    $('lvt').textContent = pl.auto ? `Autopilot chooses in ${left.toFixed(1)} s. ${input.touch ? 'Tap a card' : 'Press 1, 2 or 3'} to choose yourself.` : input.touch ? 'Tap a card' : 'Press 1, 2 or 3';
    if (input.pick) { choose(input.pick - 1); levelUI.pick = 0; } else if (levelUI.t >= wait) { choose((levelUI.pick || 1) - 1); levelUI.pick = 0; }
  }
  input.pick = 0;
  if (banT > 0) { banT -= realDt; if (banT <= 0) $('banner').classList.remove('on'); }
  mapAcc += realDt; if (mapAcc > 0.2) { mapAcc = 0; drawMap(); }
  acc += realDt; if (acc < 0.1) return; acc = 0;
  const hp = Math.max(0, pl.hp) / pl.maxHp;
  if (hp !== lastHp) { lastHp = hp; $('gfill').style.height = hp * 100 + '%'; $('hpn').textContent = Math.ceil(Math.max(0, pl.hp)); }
  $('xp').firstElementChild.style.transform = `scaleX(${Math.min(1, pl.xp / pl.need)})`;
  $('lv').textContent = pl.lvl; $('kills').textContent = pl.kills; $('relics').textContent = pl.relics;
  const t = pl.time | 0; $('time').textContent = ((t / 60) | 0) + ':' + String(t % 60).padStart(2, '0');
  if (zone) { $('zone').textContent = zone.name; $('zsub').textContent = zone.sub; }
  drawSlots();
  $('ammo').textContent = pl.reloadT > 0 ? 'Reloading' : pl.ammo + ' / ' + pl.mag; $('ammo').classList.toggle('low', pl.reloadT <= 0 && pl.ammo <= pl.mag * 0.25);
  // the line that says who is at the controls; on a touch screen it steps aside once he has been driven for a while
  const m = $('mode');
  if (input.touch) { m.innerHTML = pl.auto ? '<b>Autopilot</b> · touch the screen to take over' : '<b>You have control</b> · left thumb moves, right thumb aims, push it out to fire'; hintT = pl.auto ? 0 : hintT + 0.1; m.classList.toggle('gone', hintT > 7); }
  else m.innerHTML = pl.auto ? '<b>Autopilot</b> · press WASD or click to take over' : '<b>You have control</b> · mouse aims, click fires, R reloads, Space dashes';
  const b = swarm.boss; $('boss').style.display = b ? 'block' : 'none'; if (b) $('bhp').style.transform = `scaleX(${Math.max(0, b.hp / b.maxHp)})`;
}
