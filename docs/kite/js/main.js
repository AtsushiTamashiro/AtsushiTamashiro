// 美ら風カイト:ゲーム進行・物理・トリック・カメラ・UI
import * as THREE from '../vendor/three.module.min.js';
import { U } from './toon.js';
import { clamp, lerp, smooth, damp, wrap, TAU, cx, cxd, LEN, HALF, ZL, ZONES, BIG, bigWave, waveH } from './util.js';
import { Env } from './env.js';
import { World } from './world.js';
import { Rider, KITES } from './rider.js';
import { FX, Post } from './fx.js';
import { Audio } from './audio.js';

const $ = (id) => document.getElementById(id), Q = new URLSearchParams(location.search);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('kite.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('kite.' + k, JSON.stringify(v)); } catch { /* 保存できない環境 */ } } };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(pointer: coarse)').matches || Q.has('touch');

// ---- 描画の準備 ----
const R = new THREE.WebGLRenderer({ canvas: $('cv'), antialias: false, powerPreference: 'high-performance' });
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(65, 1, .2, 3200), env = new Env(scene), world = new World(scene), rider = new Rider(scene), fx = new FX(scene), post = new Post(R), snd = new Audio();
// 4K 画面でも重くならないよう描画画素数に上限を設け、遅ければ perf() がさらに下げる
let q0 = 1; const px0 = touch ? 1.3e6 : 2.4e6; let dpr = 1;
function resize() { const w = innerWidth, h = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(px0 / (w * h))) * q0; R.setPixelRatio(dpr); R.setSize(w, h, false); post.size(Math.floor(w * dpr), Math.floor(h * dpr)); cam.aspect = w / h; cam.updateProjectionMatrix(); const px = h * dpr / (2 * Math.tan(cam.fov * Math.PI / 360)); fx.w.u.px.value = fx.l.u.px.value = px; }
addEventListener('resize', resize); resize(); fx.onBurst = () => snd.play('burst');

// ---- 状態 ----
let mode = 'title', cruise = false, T = 0, slow = 0, shake = 0, punch = 0, whiteout = 0; const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const P = {}; const START = 60, ADD = 33;
function spawn(s = 0) {
  Object.assign(P, { s, lat: 0, y: 0, vy: 0, v: 24, head: 0, steer: 0, air: false, airT: 0, charge: 0, held: false, spin: 0, spinV: 0, flip: 0, flipV: 0, grabT: 0, grab: false, looped: false, boost: 0, gauge: 40, dead: 0, inv: 0, score: 0, combo: 1, comboT: 0, time: START, zone: Math.min(4, Math.floor(s / ZL)), top: 0, maxCombo: 1, stars: 0, perfects: 0, best: '', bestPt: 0, rode: 0, crest: 0, pitch: 0, roll: 0, over: false, whaleBonus: false, fin: 0, trickIn: 0, airTop: 0, bridge: false });
  P.y = waveH(cx(s), -s, T); world.reset(); while (world.whaleAt[world.wi] < s) world.wi++; while (world.dolAt[world.di] < s) world.di++;
}
spawn(180);

// ---- 入力 ----
const K = {}, inp = { x: 0, y: 0, jump: false, boost: false }, joy = { id: null, x: 0, y: 0, ox: 0, oy: 0 }, btn = { jump: false, boost: false };
const MAP = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'j', KeyZ: 'j', KeyJ: 'j', ShiftLeft: 'b', ShiftRight: 'b', KeyX: 'b', KeyK: 'b' };
addEventListener('keydown', (e) => {
  const k = MAP[e.code]; if (k && mode === 'play') { K[k] = true; e.preventDefault(); } if (e.repeat) return;
  if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'play') pause(); else if (mode === 'pause') resume(); } if (e.code === 'KeyM') mute(); if (e.code === 'KeyR' && (mode === 'result' || mode === 'pause')) start(cruise);
});
addEventListener('keyup', (e) => { const k = MAP[e.code]; if (k) K[k] = false; });
addEventListener('blur', () => { for (const k in K) K[k] = false; btn.jump = btn.boost = false; if (mode === 'play' && !Q.has('bot')) pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') pause(); });
const pad = $('pad'), knob = $('knob'), stick = $('stick');
pad.addEventListener('pointerdown', (e) => { if (joy.id !== null) return; joy.id = e.pointerId; pad.setPointerCapture(e.pointerId); joy.ox = e.clientX; joy.oy = e.clientY; stick.style.left = joy.ox + 'px'; stick.style.top = joy.oy + 'px'; stick.classList.add('on'); });
pad.addEventListener('pointermove', (e) => { if (e.pointerId !== joy.id) return; const x = e.clientX - joy.ox, y = e.clientY - joy.oy, l = Math.hypot(x, y) || 1, k = Math.min(l, 52) / l; joy.x = clamp(x / 46, -1, 1); joy.y = clamp(-y / 46, -1, 1); knob.style.transform = `translate(${x * k}px,${y * k}px)`; });
const jend = (e) => { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; knob.style.transform = ''; stick.classList.remove('on'); }; pad.addEventListener('pointerup', jend); pad.addEventListener('pointercancel', jend);
for (const [id, k] of [['bj', 'jump'], ['bb', 'boost']]) { const b = $(id); b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); btn[k] = true; b.classList.add('on'); }); for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, () => { btn[k] = false; b.classList.remove('on'); }); }
function readInput() {
  let x = (K.r ? 1 : 0) - (K.l ? 1 : 0), y = (K.u ? 1 : 0) - (K.d ? 1 : 0), j = !!K.j || btn.jump, b = !!K.b || btn.boost; if (joy.id !== null) { x = Math.abs(joy.x) > .16 ? joy.x : 0; y = Math.abs(joy.y) > .5 ? joy.y : 0; }
  const g = navigator.getGamepads?.().find?.((q) => q); if (g) { if (Math.abs(g.axes[0]) > .2) x = g.axes[0]; if (Math.abs(g.axes[1]) > .4) y = -g.axes[1]; const B = g.buttons; if (B[14]?.pressed) x = -1; if (B[15]?.pressed) x = 1; if (B[12]?.pressed) y = 1; if (B[13]?.pressed) y = -1; j ||= B[0]?.pressed; b ||= B[1]?.pressed || B[7]?.pressed || B[2]?.pressed; }
  inp.x = x; inp.y = y; inp.jump = j; inp.boost = b;
}
// 自動操縦(タイトルの背景と動作確認用)
function bot() {
  let tx = 0, best = 1e9; for (const q of world.waves) { const d = q.s + q.off - P.s; if (d > 4 && d < 130 && d < best) { best = d; tx = q.lat; } } for (const q of world.stars) { const d = q.s + (q.w ? q.w.off : 0) - P.s; if (!q.got && d > 8 && d < best && d < 90 && q.y < 5) { best = d; tx = q.lat; } }
  for (const r of world.rocks) { const d = r.s - P.s; if (d > 0 && d < 55 && Math.abs(r.lat - P.lat) < r.r + 3) tx = P.lat + (P.lat > r.lat ? 12 : -12); } inp.x = clamp((tx - P.lat) / 7 - P.head * 1.4, -1, 1); inp.y = 0;
  const w = BIG.find((q) => q.z < -P.s && -P.s - q.z < 26 && Math.abs(q.lat - P.lat) < 24), b = world.boats.find((q) => q.s - P.s > 12 && q.s - P.s < 34 && Math.abs(q.cl - P.lat) < 6); inp.jump = !P.air ? !!(w || b) && P.charge < .98 : P.airT > .35 && P.airT < 1.1; inp.boost = P.gauge > 70 || (P.boost > .1 && P.gauge > 5);
  if (P.air && P.airTop > 7 && P.vy > -5) { const k = Math.floor(P.s / 200) % 3; inp.x = k === 0 ? 1 : 0; inp.y = k === 0 ? 0 : k === 1 ? -1 : 1; }
}

// ---- 表示 ----
const pops = $('pops');
function pop(t, cls = '', sub = '') { const e = document.createElement('div'); e.className = 'pop ' + cls; const a = document.createElement('b'); a.textContent = t; e.append(a); if (sub) { const s = document.createElement('span'); s.textContent = sub; e.append(s); } pops.prepend(e); while (pops.children.length > 3) pops.lastChild.remove(); setTimeout(() => e.remove(), 1700); }
function add(pt, mult = true) { const v = Math.round(pt * (mult ? P.combo : 1)); P.score += v; return v; }
function gain(g) { P.gauge = Math.min(100, P.gauge + g); }
function banner(z) { const b = $('banner'); $('bk').textContent = ZONES[z].kana; $('bn').textContent = ZONES[z].name; $('bl').textContent = ZONES[z].line; b.classList.remove('on'); void b.offsetWidth; b.classList.add('on'); }
const playing = () => mode === 'play';

// ---- 物理 ----
const CREST_T = .9;
function launch(vy, big) { P.air = true; P.airT = 0; P.vy = vy; P.y += .1; P.spin = P.flip = P.spinV = P.flipV = 0; P.grabT = 0; P.looped = false; P.airTop = 0; P.y0 = P.y; P.over = false; P.whaleBonus = false; P.jumpHeld = inp.jump; P.trickIn = 0; const x = cx(P.s) + P.lat; fx.splash(x, P.y, -P.s, big ? 70 : 34, big ? 11 : 7, 1, -P.v * .45); snd.play('jump', big ? 1.2 : .8); snd.play('splash', .7); punch = big ? 1 : .5; }
function wipe(msg = 'ざっぱーん!') { if (P.inv > 0 || P.dead > 0) return; P.dead = 1.15; P.inv = 2.6; P.v = 9; P.combo = 1; P.comboT = 0; P.boost = 0; P.charge = 0; P.air = false; P.vy = 0; shake = 1; const x = cx(P.s) + P.lat; fx.splash(x, P.y + .3, -P.s, 110, 12, 1.5); snd.play('crash'); if (playing()) pop(msg, 'bad'); }
function land() {
  const es = Math.abs(wrap(P.spin)), ef = Math.abs(wrap(P.flip)), err = Math.max(es, ef), x = cx(P.s) + P.lat; const big = P.airTop > 7; P.air = false; const vy = P.vy; P.vy = 0;
  if (err > 1.2 && !cruise && playing()) { P.spin = P.flip = 0; wipe('着水しっぱい!'); return; }
  const sp = Math.round(Math.abs(P.spin) / TAU), fl = Math.round(Math.abs(P.flip) / TAU), back = P.flip > 0; P.spin = P.flip = P.spinV = P.flipV = 0; fx.splash(x, P.y + .1, -P.s, big ? 90 : 30, big ? 11 : 6, big ? 1.4 : 1, -P.v * .5); snd.play('splash', big ? 1.1 : .6); shake = Math.max(shake, clamp(-vy / 34, 0, .6));
  const N = []; let pt = 0; if (P.looped) { N.push('カイトループ'); pt += 300; } if (fl) { N.push((back ? 'バックフリップ' : 'フロントフリップ') + (fl > 1 ? '×' + fl : '')); pt += 400 * fl * (1 + (fl - 1) * .5); } if (sp) { N.push(String(sp * 360)); pt += 300 * sp * (1 + (sp - 1) * .5); } if (P.grabT > .35) { N.push('グラブ'); pt += 350 * P.grabT; }
  if (P.airT > .9) pt += P.airTop * 18; const good = err < .45 && P.airT > .8;
  if (N.length) { P.combo = Math.min(10, P.combo + N.length); P.maxCombo = Math.max(P.maxCombo, P.combo); } if (P.combo > 1) P.comboT = 6; gain(N.length * 11 + P.airTop * .8);
  if (good && N.length) { pt *= 1.3; P.perfects++; P.boost = Math.max(P.boost, 1.1); P.v = Math.max(P.v, 44); if (!cruise) P.time += 1; fx.ring(x, -P.s, 7); fx.spark(x, P.y + 1, -P.s, 40, KITES[rider.ki].trail, 13, .7); snd.play('perfect'); whiteout = .12; }
  if (pt > 60 && playing()) { const v = add(pt); if (N.length) { const c = v > 9000 ? 'かりゆしー!!' : v > 5000 ? 'しに上等ー!!' : v > 2200 ? 'でーじ上等!' : good ? 'じょーとー!' : 'いいね!'; pop(c, v > 5000 ? 'gold' : 'good', `${N.join('・')}  +${v.toLocaleString()}`); if (v > 2200) setTimeout(() => snd.play('whistle'), 180); if (v > P.bestPt) { P.bestPt = v; P.best = N.join('・'); } } else if (P.airTop > 8) pop('ビッグエアー!', 'good', `${P.airTop.toFixed(1)}m  +${v.toLocaleString()}`); }
}
function step(dt) {
  const auto = mode !== 'play'; if (P.dead > 0) { P.dead -= dt; inp.x = inp.y = 0; inp.jump = inp.boost = false; } P.inv = Math.max(0, P.inv - dt);
  P.steer = damp(P.steer, inp.x, 9, dt); const tan = Math.atan(cxd(P.s));
  // 加速
  if (inp.boost && P.gauge > (P.boosting ? 0 : 12) && !P.dead) { if (!P.boosting) { P.boosting = true; snd.play('boost'); punch = 1; } P.boost = Math.max(P.boost, .12); P.gauge = Math.max(0, P.gauge - dt * 27); } else P.boosting = false;
  P.boost = Math.max(0, P.boost - dt); const vt = P.fin ? 20 : P.boost > 0 ? 50 : 31 - Math.abs(P.steer) * 2; P.v = damp(P.v, vt, P.dead > 0 ? .3 : P.v < vt ? (P.boost > 0 ? 3.2 : 1.1) : .7, dt);
  P.head = damp(P.head, P.air ? P.steer * .16 : P.steer * .8, P.air ? 2 : 3.4, dt); const th = tan + P.head;
  P.s += Math.cos(th) * P.v * dt; const x1 = cx(P.s) + P.lat; let dx = Math.sin(th) * P.v * dt - Math.sin(tan) / Math.cos(tan) * Math.cos(th) * P.v * dt; if (P.air) dx += P.steer * 7 * dt; P.lat += dx; if (Math.abs(P.lat) > HALF) { P.lat = damp(P.lat, Math.sign(P.lat) * HALF, 5, dt); if (Math.sign(P.head) === Math.sign(P.lat)) P.head = damp(P.head, 0, 7, dt); }
  const x = cx(P.s) + P.lat, z = -P.s, h = waveH(x, z, T); world.plat = P.lat;
  if (!P.air) {
    P.y = h; if (inp.jump) P.charge = Math.min(1, P.charge + dt / .55);
    let jumped = false; P.crest = Math.max(0, P.crest - dt);
    for (const w of BIG) { if (w.done) continue; const b = bigWave(w, x, z); if (b.d < .2 && b.d > -5 && b.L > .45) { w.done = true; const c = P.charge, pf = inp.jump && c > .25; launch(8.6 + w.amp * .75 + (pf ? 3.4 + c * 3 : 0) + (P.boost > 0 ? 2 : 0), true); P.charge = 0; jumped = true; if (pf) { slow = calm ? 0 : .32; if (playing()) { pop('ナイスジャンプ!', 'cool'); gain(8); } fx.ring(x, z, 9); } break; } }
    if (!jumped && !inp.jump && P.charge > 0) { launch(6.8 + P.charge * 6.6 + (P.boost > 0 ? 1.5 : 0), P.charge > .8); P.charge = 0; }
    if (!P.air && P.v > 12) { const n = Math.abs(P.steer), sd = P.steer >= 0 ? -1 : 1, fwx = -Math.sin(-th), fwz = -Math.cos(th), rx = Math.cos(th), rz = Math.sin(th); fx.acc += dt * (22 + n * 95 + (P.boost > 0 ? 60 : 0)); while (fx.acc > 1) { fx.acc--; const k = Math.random() < .5 + n * .5 ? sd : -sd; fx.spray(x + rx * k * .3 - fwx * .5, h, z + rz * k * .3 - fwz * .5, rx * k + fwx * .9, rz * k + fwz * .9, (2.4 + n * 4.2) * P.v / 30, 1); } }
  } else {
    P.airT += dt; if (!inp.jump) P.jumpHeld = false; const g = P.vy > 0 ? 12.5 : 10.5; P.vy -= g * dt * (P.vy < 0 && inp.jump && !P.jumpHeld ? .82 : 1); P.y += P.vy * dt; P.airTop = Math.max(P.airTop, P.y - Math.max(h, 0)); P.top = Math.max(P.top, P.airTop);
    if (inp.jump && !P.jumpHeld && !P.looped && P.airT > .18) { P.looped = true; P.vy = Math.max(P.vy, 0) + 6.4; P.v = Math.min(54, P.v + 6); rider.loopT = .8; snd.play('jump', 1); snd.play('boost'); punch = .8; fx.spark(x, P.y + 1, z, 18, KITES[rider.ki].trail, 8, .5); }
    P.grab = inp.jump && !P.jumpHeld && P.looped && P.airT > .4; if (P.grab) P.grabT += dt;
    // 回転:入力を離すと次の1回転まで自動で回りきる。着水直前も自動で整える
    const tl = (P.vy + Math.sqrt(Math.max(P.vy * P.vy + 2 * 10.5 * Math.max(P.y - h, 0), 0))) / 10.5, near = tl < .34; const rot = (a, v, i) => { if (i && !near) { const t = i * 7.6; return [a + v * dt, damp(v, t, 9, dt)]; } const lead = near ? 0 : v * .26, tg = Math.round((a + lead) / TAU) * TAU, k = near ? 150 : 46; v += ((tg - a) * k - v * 2 * Math.sqrt(k) * .82) * dt; return [a + v * dt, v]; };
    [P.spin, P.spinV] = rot(P.spin, P.spinV, Math.abs(inp.x) > .5 ? -Math.sign(inp.x) : 0); [P.flip, P.flipV] = rot(P.flip, P.flipV, Math.abs(inp.y) > .4 ? -Math.sign(inp.y) : 0);
    if (P.y <= h && P.airT > .1) { P.y = h; land(); }
  }
  collide(x, z, h, dt); if (P.comboT > 0 && !P.air) { P.comboT -= dt; if (P.comboT <= 0) P.combo = 1; }
  const e = 1.2, fw = [Math.sin(th), -Math.cos(th)], sl = P.air ? clamp(P.vy * .022, -.35, .4) : Math.atan((waveH(x + fw[0] * e, z + fw[1] * e, T) - waveH(x - fw[0] * e, z - fw[1] * e, T)) / (2 * e)) + .06; P.pitch = damp(P.pitch, sl, P.air ? 5 : 14, dt); P.roll = damp(P.roll, -P.steer * (P.air ? .15 : .42) + (P.dead > 0 ? Math.sin(P.dead * 9) * .5 : 0), 9, dt); P.yaw = -th; P.pos = P.pos || V3(); P.pos.set(x, P.y + .06 - (P.dead > 0 ? .55 : 0), z); P.h = h;
}
function collide(x, z, h, dt) {
  const s = P.s, py = P.y + .9; for (const q of world.stars) { if (q.got || !q.pos) continue; const d = q.s + (q.w ? q.w.off : 0) - s; if (d < -8 || d > 18) continue; const p = q.pos, dx = x - p.x, dy = py - p.y, dz = z - p.z, r = Math.hypot(dx, dy, dz); if (r < 5.4 + (P.boost > 0 ? 1.8 : 0)) q.pull ||= p.clone(); if (q.pull) { q.pull.lerp(P.pull || (P.pull = V3()).set(x, py, z), 1 - Math.exp(-14 * dt)); P.pull.set(x, py, z); if (r < 2.3 || q.pull.distanceTo(P.pull) < 1.6) { q.got = true; q.pull = null; if (playing()) { P.stars++; add(50); gain(2); snd.play('star'); if (P.comboT > 0) P.comboT = Math.min(6, P.comboT + .25); } fx.spark(p.x, p.y, p.z, 7, '#ffd84a', 6, .42); } } }
  for (const q of world.rings) { if (q.hit || q.cs === undefined) continue; const d = q.cs - s; if (d < .5 && d > -3 && Math.hypot(P.lat - q.lat, py - q.y) < q.r + .9) { q.hit = true; P.boost = Math.max(P.boost, 1.3); P.v = Math.max(P.v, 42); punch = 1; if (playing()) { add(300); gain(10); P.combo = Math.min(10, P.combo + 1); P.maxCombo = Math.max(P.maxCombo, P.combo); P.comboT = 6; pop('風の輪!', 'cool'); } snd.play('ring'); fx.spark(x, py, z, 34, '#7df6ff', 12, .6); } }
  for (const u of world.ups) if (Math.abs(u.s - s) < 5 && Math.abs(u.lat - P.lat) < 6.5 && P.y < 14 && P.lastUp !== u) { P.lastUp = u; launch(28.5, true); P.charge = 0; P.jumpHeld = inp.jump; if (playing()) pop('上昇気流!', 'cool'); snd.play('boost'); slow = calm ? 0 : .2; }
  for (const r of world.rocks) { const d = r.s - s; if (Math.abs(d) > 12) continue; const l = Math.hypot(d, r.lat - P.lat); if (l < r.r * .92 + .5 && P.y < r.h * .9) { if (P.inv <= 0) { P.lat += Math.sign(P.lat - r.lat || 1) * 2; wipe('ごっつん!'); } else P.lat += Math.sign(P.lat - r.lat || 1) * 14 * dt; r.near = true; } else if (!r.near && d < -1 && d > -5 && P.dead <= 0) { r.near = true; if (!playing()) continue; if (Math.abs(r.lat - P.lat) < r.r && P.air) { pop('岩越え!', 'good', '+' + add(500)); gain(8); } else if (l < r.r + 5.5 && !P.air) { pop('ぎりぎり!', 'cool', '+' + add(200)); gain(8); } } }
  for (const b of world.boats) { const d = b.s - s; if (b.cl === undefined || Math.abs(d) > 9 || b.jumped) continue; const l = Math.abs(b.cl - P.lat); if (Math.abs(d) < 2 && l < 5) { if (P.y - h < 2.2) wipe('ごめんなさーい!'); else if (playing()) { pop('サバニ越え!', 'good', '+' + add(800)); gain(12); snd.play('whistle'); } b.jumped = true; } }
  if (P.air && Math.abs(s - world.bridge) < 2 && !P.bridge) { P.bridge = true; if (P.y > 15 && playing()) { pop('古宇利大橋 越え!!', 'gold', '+' + add(3000, false).toLocaleString()); snd.play('whistle'); slow = calm ? 0 : .5; } }
}

// ---- 進行 ----
function start(c) { cruise = c; snd.init(); snd.pause(false); snd.mode = 'play'; snd.play('ui'); spawn(0); mode = 'play'; for (const i of ['title', 'result', 'pause', 'help']) $(i).classList.remove('on'); document.body.classList.add('playing'); $('timer').style.display = c ? 'none' : ''; pops.textContent = ''; banner(0); snap = true; rider.first = true; rider.rel = null; hint(0); last = performance.now(); }
function pause() { mode = 'pause'; $('pause').classList.add('on'); snd.pause(true); for (const k in K) K[k] = false; $('resume').focus(); }
function resume() { mode = 'play'; $('pause').classList.remove('on'); snd.pause(false); last = performance.now(); }
function toTitle() { mode = 'title'; snd.pause(false); snd.mode = 'title'; for (const i of ['result', 'pause', 'help']) $(i).classList.remove('on'); $('title').classList.add('on'); document.body.classList.remove('playing'); spawn(180); snap = true; rider.rel = null; showBest(); }
function mute() { snd.setMute(!snd.mute); store.set('mute', snd.mute); $('mute').textContent = snd.mute ? '音 OFF' : '音 ON'; }
function finish(goal) {
  mode = 'result'; P.fin = goal ? 1 : 0; $('timer').classList.remove('low'); document.body.classList.remove('playing'); const tb = goal && !cruise ? Math.floor(P.time) * 200 : 0; P.score += tb; const sc = P.score, g = !goal ? 'C' : sc > 300000 ? 'S' : sc > 160000 ? 'A' : sc > 60000 ? 'B' : 'C'; const key = cruise ? 'cruise' : 'best', old = store.get(key, 0), nw = sc > old; if (nw) store.set(key, sc);
  $('rt').textContent = goal ? 'ゴール!' : '風がやんだ…'; $('rm').textContent = goal ? { S: 'かりゆし!伝説の海人(うみんちゅ)', A: 'しに上等!風と友だち', B: 'でーじ上等!いい風、つかんでる', C: 'なんくるないさ!もう一本いこう' }[g] : `${ZONES[P.zone].name}まで ${(P.s / 1000).toFixed(1)}km。なんくるないさ、もう一本!`; $('rank').textContent = goal ? g : '−'; $('rank').className = 'r' + g; $('rs').textContent = sc.toLocaleString(); $('rn').textContent = nw && sc ? '自己ベスト更新!' : `自己ベスト ${Math.max(old, sc).toLocaleString()}`;
  const L = [['星', P.stars + ' こ'], ['最高ジャンプ', P.top.toFixed(1) + ' m'], ['最大コンボ', '×' + P.maxCombo], ['きれいな着水', P.perfects + ' 回'], ...(tb ? [['残り時間ボーナス', '+' + tb.toLocaleString()]] : []), ['最高の技', P.best || 'まだ なし']]; $('rl').replaceChildren(...L.flatMap(([a, b]) => { const d = document.createElement('dt'), e = document.createElement('dd'); d.textContent = a; e.textContent = b; return [d, e]; }));
  setTimeout(() => { if (mode === 'result') { $('result').classList.add('on'); $('again').focus(); } }, goal ? 2600 : 1300); if (goal) { snd.play('gate'); snd.play('whistle'); pop('ゴール!!', 'gold'); }
}
const HINTS = touch ? ['左がわをドラッグで曲がる', '「ジャンプ」を長押し → はなして大ジャンプ', '大波のてっぺんで押しっぱなしだと、もっと高く!', '空中でスティックを倒すと回転、もう一度「ジャンプ」でカイトループ', '風がたまったら「風」で加速!'] : ['← → で曲がる', 'スペース長押し → はなして大ジャンプ', '大波のてっぺんで押しっぱなしだと、もっと高く!', '空中で ← → ↑ ↓ 回転、もう一度スペースでカイトループ', '風がたまったら Shift で加速!'];
let hintI = 0, hintT = 0; function hint(i) { hintI = i; hintT = 0; }
function hints(dt) { const e = $('hint'); if (mode !== 'play' || hintI >= HINTS.length) { e.classList.remove('on'); return; } hintT += dt; e.textContent = HINTS[hintI]; e.classList.toggle('on', hintT > .6 && hintT < 4.6); if (hintT > 5) { hintI++; hintT = 0; } }
function progress(dt) {
  if (mode !== 'play') return; if (!cruise) { const a = Math.ceil(P.time); P.time -= dt; if (P.time < 10 && Math.ceil(P.time) !== a && P.time > 0) snd.play('tick'); if (P.time <= 0) { P.time = 0; finish(false); return; } }
  const z = Math.floor(P.s / ZL); if (z > P.zone) { if (z >= 5) { finish(true); return; } P.zone = z; if (!cruise) P.time += ADD; add(1000, false); gain(30); snd.play('gate'); banner(z); if (!cruise) pop(`+${ADD}びょう`, 'cool'); const x = cx(P.s); for (const l of [-20, 20]) fx.spark(x + l, 16, -P.s, 60, '#ffd84a', 20, 1); whiteout = .16; }
}

// ---- カメラ ----
const cp = V3(0, 6, 10), ct = V3(); let snap = true, cyaw = 0, orbit = 0;
function camera(dt) {
  const p = P.pos, y = P.yaw; cyaw = snap ? y : cyaw + wrap(y - cyaw) * (1 - Math.exp(-4.2 * dt)); const near = cam.aspect < 1 ? 1.32 : 1;
  if (mode === 'title' || mode === 'result') { orbit += dt * (calm ? .04 : .13); const wide = cam.aspect > 1.1, a = mode === 'title' ? -.55 + Math.sin(orbit) * .5 : -1.3 + Math.sin(orbit) * .3, d = (mode === 'title' ? 9.5 : 12) * near; const c = V3(p.x + Math.sin(a + cyaw) * d, p.y * .8 + 2.1 + Math.sin(orbit * .7) * .6, p.z + Math.cos(a + cyaw) * d); const fw = V3(-Math.sin(cyaw), 0, -Math.cos(cyaw)), rt = V3(-fw.z, 0, fw.x); const t = V3().copy(p).addScaledVector(fw, mode === 'title' ? 5 : wide ? -1 : 1.6).add(V3(0, mode === 'title' ? (wide ? 3.6 : 1.4) : wide ? 4.2 : -2.6, 0)); if (wide && mode === 'title') t.addScaledVector(rt, -4.2); if (snap) { cp.copy(c); ct.copy(t); } cp.lerp(c, 1 - Math.exp(-6 * dt)); ct.lerp(t, 1 - Math.exp(-7 * dt)); cp.x += p.x - (camera.px ?? p.x); cp.z += p.z - (camera.pz ?? p.z); ct.x += p.x - (camera.px ?? p.x); ct.z += p.z - (camera.pz ?? p.z); }
  else { const fw = V3(-Math.sin(cyaw), 0, -Math.cos(cyaw)); const h = Math.max(P.y - P.h, 0), d = (7.3 + Math.min(h, 16) * .26 + (P.boost > 0 ? .8 : 0)) * near; const wantY = P.h * .5 + (P.y - P.h * .5) * .84 + 3.3 - Math.min(h, 12) * .06; camera.y = snap ? wantY : damp(camera.y, wantY, P.air ? 7 : 9, dt); camera.ty = snap ? P.y : damp(camera.ty, P.y, 11, dt); cp.set(p.x - fw.x * d, camera.y, p.z - fw.z * d); ct.set(p.x + fw.x * 9, camera.ty + 2.9 - Math.min(h, 14) * .12, p.z + fw.z * 9); }
  camera.px = p.x; camera.pz = p.z; snap = false; cam.position.copy(cp); const m = waveH(cp.x, cp.z, T) + .7; if (cam.position.y < m) cam.position.y = m;
  shake = Math.max(0, shake - dt * 2.2); if (!calm && shake > 0) { const k = shake * shake * .55; cam.position.x += Math.sin(T * 71) * k; cam.position.y += Math.sin(T * 83) * k; }
  punch = Math.max(0, punch - dt * 1.7); const fv = (P.boost > 0 ? 80 : 63 + (P.v - 28) * .45) + (calm ? 0 : punch * 7); cam.fov = damp(cam.fov, clamp(fv, 58, 90), 6, dt); cam.updateProjectionMatrix(); cam.lookAt(ct); cam.rotateZ(clamp(P.steer * (mode === 'play' ? -.05 : 0), -.1, .1));
}

// ---- HUD ----
const H = { score: $('score'), time: $('time'), speed: $('speed'), gauge: $('gf'), combo: $('combo'), cb: $('cbar'), prog: $('pf'), dot: $('pd'), alt: $('alt'), ch: $('chf'), star: $('stars') }; let shown = 0; const put = (e, v) => { if (e._v !== v) e.textContent = e._v = v; };
function hud(dt) {
  shown = P.score < shown ? P.score : shown + (P.score - shown) * Math.min(1, dt * 9); put(H.score, Math.round(shown).toLocaleString()); put(H.star, '' + P.stars); put(H.speed, '' + Math.round(P.v * 2)); if (!cruise) { put(H.time, P.time < 10 ? P.time.toFixed(1) : '' + Math.ceil(P.time)); $('timer').classList.toggle('low', P.time < 10); }
  H.gauge.style.transform = `scaleX(${P.gauge / 100})`; $('gauge').classList.toggle('full', P.gauge > 70); H.combo.classList.toggle('on', P.combo > 1); put($('cn'), '×' + P.combo); H.cb.style.transform = `scaleX(${clamp(P.comboT / 6)})`; H.dot.style.left = clamp(P.s / LEN) * 100 + '%'; H.prog.style.transform = `scaleX(${clamp(P.s / LEN)})`;
  const a = P.air ? P.y - Math.max(P.h, 0) : 0; H.alt.classList.toggle('on', a > 3); put($('an'), a.toFixed(0)); $('charge').classList.toggle('on', P.charge > .05); H.ch.style.transform = `scaleX(${P.charge})`;
}

// ---- ループ ----
let last = performance.now(), fps = 60, slowT = 0, fw = 0; const N = V3(), M = V3();
function sim(dt) {
  if (mode === 'title' || mode === 'result') { inp.x = Math.sin(T * .5) * .35; inp.y = 0; inp.jump = inp.boost = false; if (mode === 'title') { bot(); if (P.s > LEN - 300) { spawn(180); snap = true; } } } else if (Q.has('bot')) bot(); else readInput();
  let t = dt; while (t > 1e-6) { const q = Math.min(t, 1 / 120); T += q; world.update(q, T, P.s, BIG, fx, (e) => { if (!playing()) return; if (e === 0) pop('クジラだ!', 'cool'); else { snd.play('splash', 1.6); shake = Math.max(shake, .5); if (P.air && P.airTop > 4) { pop('クジラと大ジャンプ!!', 'gold', '+' + add(2500, false).toLocaleString()); snd.play('whistle'); } } }); step(q); t -= q; }
  progress(dt);
}
function frame(now) {
  requestAnimationFrame(frame); let dt = Math.min((now - last) / 1000, .05); last = now; if (mode === 'pause') return; tickFrame(dt); perf(dt);
}
function perf(dt) { if (dt <= 0) return; fps = lerp(fps, 1 / dt, .04); slowT = fps < 48 ? slowT + dt : 0; if (slowT > 1.2 && !Q.has('hq')) { slowT = 0; fps = 60; if (q0 > .72) { q0 -= .14; resize(); } else if (post.on) post.on = false; else if (q0 > .5) { q0 -= .1; resize(); } } }
function tickFrame(dt, draw = true) {
  slow = Math.max(0, slow - dt); const sdt = dt * (slow > 0 ? .35 : 1); sim(sdt);
  const st = { pos: P.pos, yaw: P.yaw, pitch: P.pitch, roll: P.roll, spin: P.spin, flip: P.flip, air: P.air, charge: P.charge, grab: P.grab, trick: Math.abs(P.flipV) + Math.abs(P.spinV) > 2, steer: P.steer, boost: P.boost > 0, dead: P.dead > 0, look: mode === 'title' ? .25 * Math.sin(T * .7) : 0 };
  rider.update(sdt, T, st); rider.flash(P.inv > 0 && P.dead <= 0 && Math.sin(T * 30) > .3 ? .35 : 0);
  // 航跡と軌跡
  const rt = N.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw)), w = P.air ? .1 : .55 + Math.abs(P.steer) * .5; const a = M.copy(P.pos).addScaledVector(rt, -w), b = P.pos.clone().addScaledVector(rt, w); fx.wake.push(a, b, P.air || P.dead > 0 ? 0 : 1); fx.wake.q.forEach((q, i) => { const e = sdt * (1.5 - i * .012) * .8; const dx = q[3] - q[0], dz = q[5] - q[2], l = Math.hypot(dx, dz) || 1; q[0] -= dx / l * e; q[2] -= dz / l * e; q[3] += dx / l * e; q[5] += dz / l * e; });
  const on = (P.air && P.airT > .1) || P.boost > 0 ? 1 : 0; [-.8, .8].forEach((k, i) => { const c = V3(0, .05, k); rider.board.localToWorld(c); const tr = fx.tr[i]; tr.push(c, c.clone().add(V3(0, .17, 0)), on); tr.u.col.value.set(KITES[rider.ki].trail); tr.flush(); });
  fx.update(sdt, T); if (P.s > 4950 || P.fin) { fw -= sdt; if (fw < 0) { fw = P.fin ? .35 : .75 + Math.random() * .8; const d = 260 + Math.random() * 260; if (mode === 'result') fx.firework(P.pos.x + d, P.pos.z + (Math.random() - .5) * 420, 80 + Math.random() * 60); else fx.firework(P.pos.x + (Math.random() - .5) * 420, P.pos.z - d, 85 + Math.random() * 75); } }
  camera(dt); const wv = env.w; wv.pl.value.set(P.pos.x, P.pos.z, Math.max(P.y - P.h, 0), 0); wv.kt.value.set(rider.kp.x, rider.kp.z, 0, 0); env.update(T, P.s, P.pos.x, cam);
  const sp = clamp((P.v - 34) / 16) * (P.boost > 0 ? 1 : .6); post.fu.sp.value = damp(post.fu.sp.value, mode === 'play' && !calm ? sp : 0, 6, dt); whiteout = Math.max(0, whiteout - dt); post.fu.fl.value = calm ? 0 : whiteout * 1.6; const fc = P.pos.clone().add(V3(0, 1.5, 0)).project(cam); post.fu.ctr.value.set(clamp(fc.x * .5 + .5, .2, .8), clamp(fc.y * .5 + .5, .3, .7));
  snd.env(P.v, P.air, P.y - P.h, P.air ? 0 : Math.abs(P.steer)); if (mode === 'play') hud(dt); hints(dt); if (draw) post.render(scene, cam);
}

// ---- UI ----
function showBest() { const b = store.get('best', 0); $('tb').textContent = b ? `自己ベスト ${b.toLocaleString()}` : '読谷から宜野湾まで、6kmの夏休み'; }
function pick(i) { rider.setKite(i); store.set('kite', i); document.querySelectorAll('.kite').forEach((e, k) => e.setAttribute('aria-checked', k === i)); }
KITES.forEach((k, i) => { const b = document.createElement('button'); b.className = 'kite'; b.setAttribute('role', 'radio'); const c = document.createElement('canvas'); c.width = 160; c.height = 80; const g = c.getContext('2d'); g.beginPath(); g.moveTo(4, 74); g.quadraticCurveTo(80, -58, 156, 74); g.quadraticCurveTo(80, 28, 4, 74); g.clip(); g.drawImage(rider.tex[i].image, 0, 0, 160, 80); const s = document.createElement('span'); s.textContent = k.name; b.append(c, s); b.onclick = () => { pick(i); snd.play('ui'); }; $('kites').append(b); });
pick(clamp(store.get('kite', 0) | 0, 0, 2)); if (store.get('mute', false)) mute(); showBest();
$('go').onclick = () => start(false); $('cr').onclick = () => start(true); $('again').onclick = () => start(cruise); $('home').onclick = toTitle; $('home2').onclick = toTitle; $('resume').onclick = resume; $('retry').onclick = () => start(cruise); $('pz').onclick = () => mode === 'play' && pause(); $('mute').onclick = mute; $('hb').onclick = () => { $('help').classList.add('on'); $('hc').focus(); }; $('hc').onclick = () => $('help').classList.remove('on');
if (touch) document.body.classList.add('touch');
document.addEventListener('contextmenu', (e) => e.preventDefault());
if (Q.has('debug')) window.G = { P, K, world, cam, post, env, rider, fx, R, start, tickFrame, spawn, finish, inp, get mode() { return mode; }, set mode(v) { mode = v; }, go(s) { spawn(s); snap = true; rider.rel = null; }, run(sec, d = 1 / 60) { for (let t = 0; t < sec; t += d) tickFrame(d, false); } };
const ready = () => { $('load').classList.add('gone'); $('title').classList.add('on'); }; P.pos = V3(); tickFrame(.016); ready(); if (!Q.has('debug')) requestAnimationFrame((t) => { last = t; frame(t); });
