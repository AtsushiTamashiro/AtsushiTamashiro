import * as THREE from '../vendor/three.module.min.js';
import { U } from './shaders.js';
import { ground, inland, sandAt, slope, bakeMap, gustAt, windOff, START, LIGHT, clamp, lerp, smooth } from './land.js';
import { makeLand, makeSea, makeSky, makeClouds } from './scenery.js';
import { makeGrass, plant, solids } from './flora.js';
import { makeLife } from './life.js';
import { Sound } from './audio.js';

const $ = id => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(pointer: coarse)').matches;

/* ---------- 一日の色 ---------- */
//  時刻, 天頂, 水平線, 陽の色, 環境光, 夜
const DAY = [
  [0, '#0d1b3a', '#26426b', '#3b4f70', '#2b3d5e', 1], [4.6, '#0d1b3a', '#2b466e', '#3b4f70', '#2b3d5e', 1], [5.6, '#4d6ea6', '#e9b3a4', '#000000', '#62698c', .35],
  [6.5, '#79abda', '#ffd9b5', '#9a6a4a', '#8d8f9f', 0], [8.5, '#55a9e0', '#d5eff0', '#a8946c', '#93a1a8', 0], [12, '#3f9be0', '#cbeef0', '#a59a7c', '#96a6ad', 0],
  [15.5, '#4ea2dc', '#dcefe6', '#ac9468', '#919ca2', 0], [17.6, '#6d98cf', '#ffcf94', '#bd7c48', '#8f8492', 0], [18.5, '#5a6db0', '#ff9f7a', '#6e3a2a', '#75678a', .05],
  [19.4, '#2b3b78', '#c27a92', '#000000', '#4d4c78', .5], [20.6, '#0d1b3a', '#26426b', '#3b4f70', '#2b3d5e', 1], [24, '#0d1b3a', '#26426b', '#3b4f70', '#2b3d5e', 1],
].map(k => [k[0], ...k.slice(1, 5).map(c => new THREE.Color(c)), k[5]]);
const STOPS = [[6.4, 'あさ'], [10.5, 'ひる'], [17.8, 'ゆうがた'], [22, 'よる']];

function start(saved) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' }); }
  catch { $('go').hidden = true; $('sorry').hidden = false; return; }
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, 1, .08, 4200);

  const pl = { x: START.x, z: START.z, yaw: Math.atan2(START.x - LIGHT.x, START.z - LIGHT.z) - .3, pitch: -.03, v: 0, bob: 0, eye: 1.62, sit: false, auto: false, hold: 0, turn: 0, ...(saved.pl || {}) };
  const flora = plant(scene); bakeMap();
  const land = makeLand(), clouds = makeClouds();
  scene.add(makeSky(), clouds, land, makeSea());
  const grass = [makeGrass(26, touch ? 36000 : 52000, .011, 1), makeGrass(92, touch ? 48000 : 72000, .02, 2)], full = grass.map(g => g.geometry.instanceCount); scene.add(...grass);
  const life = makeLife(scene, flora, START), snd = new Sound(); life.onTakeoff = () => snd.flutter();
  const S = window.kaji = { pl, tod: saved.tod ?? 9.6, goal: null, begun: false, t: 0, q: 1, adapt: true };

  /* ---------- 画面の大きさと画質 ---------- */
  let W, H;
  function size() {
    W = innerWidth || 1; H = innerHeight || 1; const cap = Math.sqrt(2.6e6 / (W * H));
    renderer.setPixelRatio(Math.max(.5, Math.min(devicePixelRatio || 1, cap, 2) * (.55 + .45 * S.q))); renderer.setSize(W, H, false);
    cam.aspect = W / H; cam.fov = clamp(58 + (1.2 - cam.aspect) * 16, 56, 74); cam.updateProjectionMatrix(); life.dots.material.uniforms.uPx.value = H * renderer.getPixelRatio() * .9;
  }
  function quality(q) { S.q = q; grass.forEach((g, i) => g.geometry.instanceCount = full[i] * (.3 + .7 * q) | 0); size(); }
  addEventListener('resize', size); quality(1);

  /* ---------- 操作 ---------- */
  const keys = new Set(), stick = { id: null, x: 0, y: 0, ox: 0, oy: 0 }, look = { id: null, x: 0, y: 0 };
  let busy = 0; const wake = () => { busy = 4.5; document.body.classList.remove('idle'); };
  const K = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', KeyD: 'r', ArrowLeft: 'tl', ArrowRight: 'tr', ShiftLeft: 'run', ShiftRight: 'run' };
  addEventListener('keydown', e => {
    if (!S.begun || e.ctrlKey || e.metaKey || e.altKey) return;
    if (K[e.code]) { keys.add(K[e.code]); e.preventDefault(); if ('fblr'.includes(K[e.code])) { setAuto(false); setSit(false); } }
    else if (e.repeat || (e.target.tagName === 'BUTTON' && e.code === 'Space')) return;
    else if (e.code === 'Space' || e.code === 'KeyC') { e.preventDefault(); setSit(!pl.sit); }
    else if (e.code === 'KeyR') setAuto(!pl.auto); else if (e.code === 'KeyT') nextTime(); else if (e.code === 'KeyM') toggle('snd');
  });
  addEventListener('keyup', e => keys.delete(K[e.code])); addEventListener('blur', () => keys.clear());
  const cv = $('view');
  cv.addEventListener('pointerdown', e => {
    if (!S.begun) return; wake(); cv.setPointerCapture(e.pointerId); $('hint').classList.add('gone'); document.activeElement?.blur();
    if (e.pointerType !== 'mouse' && e.clientX < W * .45 && stick.id === null) { Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 }); $('stick').style.cssText = `display:block;left:${e.clientX}px;top:${e.clientY}px`; }
    else if (look.id === null) Object.assign(look, { id: e.pointerId, x: e.clientX, y: e.clientY });
  });
  cv.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') wake();
    if (e.pointerId === stick.id) {
      let x = (e.clientX - stick.ox) / 52, y = (e.clientY - stick.oy) / 52; const l = Math.max(1, Math.hypot(x, y)); stick.x = x / l; stick.y = y / l;
      $('stick').firstElementChild.style.transform = `translate(${stick.x * 30}px,${stick.y * 30}px)`; if (Math.hypot(x, y) > .25) { setAuto(false); setSit(false); }
    } else if (e.pointerId === look.id) { const k = (e.pointerType === 'mouse' ? 2.6 : 3.6) / Math.max(700, Math.min(W, 1400)); pl.yaw += (e.clientX - look.x) * k; pl.pitch = clamp(pl.pitch + (e.clientY - look.y) * k, -1.1, 1.2); look.x = e.clientX; look.y = e.clientY; pl.hold = 3; }
  });
  const up = e => { if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; $('stick').style.display = 'none'; $('stick').firstElementChild.style.transform = ''; } if (e.pointerId === look.id) look.id = null; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

  const press = (id, v) => $(id).setAttribute('aria-pressed', v);
  function setAuto(v) { if (pl.auto !== v) { pl.auto = v; press('auto', v); if (v) setSit(false); } }
  function setSit(v) { if (pl.sit !== v) { pl.sit = v; press('sit', v); if (v) setAuto(false); } }
  function toggle(id) { if (id === 'snd') { snd.setOn(!snd.on); press('snd', snd.on); } else { snd.setMusic(!snd.music); press('mus', snd.music); } }
  const label = () => { const h = S.goal === null ? S.tod : S.goal % 24; return h < 4.8 || h >= 19.5 ? 'よる' : h < 8.5 ? 'あさ' : h < 16.3 ? 'ひる' : 'ゆうがた'; };
  function nextTime() { const h = S.goal ?? S.tod, n = STOPS.find(s => s[0] > (h % 24) + .6 && s[1] !== label()) || STOPS[0]; S.goal = n[0] + (n[0] <= S.tod ? 24 : 0); }
  $('auto').onclick = () => setAuto(!pl.auto); $('sit').onclick = () => setSit(!pl.sit); $('time').onclick = nextTime; $('snd').onclick = () => toggle('snd'); $('mus').onclick = () => toggle('mus');
  $('bar').addEventListener('pointermove', wake); $('bar').addEventListener('pointerdown', wake); $('bar').addEventListener('focusin', wake);
  function begin() { S.begun = true; document.body.classList.add('play'); $('title').inert = true; $('bar').inert = false; snd.start(); wake(); cv.focus(); setTimeout(() => $('hint').classList.add('gone'), 11000); }
  $('go').onclick = begin; $('go').disabled = false; $('go').textContent = '歩きはじめる';
  if (saved.begun) { begin(); addEventListener('pointerdown', () => snd.start(), { once: true }); }
  addEventListener('visibilitychange', () => { if (snd.c) document.hidden ? snd.c.suspend() : snd.c.resume(); });
  window.claude?.hot?.snapshot?.(() => ({ pl: { x: pl.x, z: pl.z, yaw: pl.yaw, pitch: pl.pitch }, tod: S.tod, begun: S.begun }));

  /* ---------- 歩く ---------- */
  const can = (x, z) => ground(x, z) > .12 && inland(x, z) > .5 && (slope(x, z) < 1 || ground(x, z) > ground(pl.x, pl.z)) && !(z < -40 && inland(x, z) < 8);
  let vx = 0, vz = 0, foot = 0;
  function walk(dt, t) {
    let f = (keys.has('f') ? 1 : 0) - (keys.has('b') ? 1 : 0) - stick.y, s = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0) + stick.x;
    pl.yaw += ((keys.has('tl') ? 1 : 0) - (keys.has('tr') ? 1 : 0)) * dt * 1.3; pl.hold = Math.max(0, pl.hold - dt);
    let sp = keys.has('run') || Math.hypot(stick.x, stick.y) > .97 ? 4.4 : 2.3;
    if (pl.auto) {
      // おまかせ散歩:気ままに曲がり、海や岩が近づけば向きを変える
      f = 1; s = 0; sp = 1.9; const clear = a => { let c = 0; for (let d = 3; d <= 24; d += 3) { const x = pl.x - Math.sin(a) * d, z = pl.z - Math.cos(a) * d; if (inland(x, z) < 14 || slope(x, z) > .6 || solids.some(o => Math.hypot(o.x - x, o.z - z) < o.r + 1.2)) break; c = d; } return c; };
      let want = .16 * Math.sin(t * .13) + .1 * Math.sin(t * .31 + 2); const c0 = clear(pl.yaw);
      if (c0 < 21) { let best = -1, dir = 0; for (const a of [.5, -.5, 1, -1, 1.6, -1.6, 2.4, -2.4, 3.1]) { const c = clear(pl.yaw + a) - Math.abs(a) * 2 + (Math.sign(a) === Math.sign(pl.turn) ? 3 : 0); if (c > best) { best = c; dir = a; } } want = Math.sign(dir) * (c0 < 9 ? .55 : .3); }
      pl.turn = lerp(pl.turn, pl.hold > 0 ? 0 : want, Math.min(1, dt * 1.2)); pl.yaw += pl.turn * dt; if (!pl.hold) pl.pitch = lerp(pl.pitch, -.02 + .05 * Math.sin(t * .09), dt * .4);
    }
    const l = Math.max(1, Math.hypot(f, s)), sn = Math.sin(pl.yaw), cs = Math.cos(pl.yaw), k = Math.min(1, dt * 5);
    vx = lerp(vx, (-sn * f + cs * s) / l * sp, k); vz = lerp(vz, (-cs * f - sn * s) / l * sp, k);
    let nx = pl.x + vx * dt, nz = pl.z + vz * dt;
    for (const o of solids) { const dx = nx - o.x, dz = nz - o.z, d = Math.hypot(dx, dz), R = o.r + .35; if (d < R && d > 0) { nx = o.x + dx / d * R; nz = o.z + dz / d * R; } }
    const ox = pl.x, oz = pl.z; if (can(nx, nz)) { pl.x = nx; pl.z = nz; } else if (can(nx, pl.z)) pl.x = nx; else if (can(pl.x, nz)) pl.z = nz;
    const mv = Math.hypot(pl.x - ox, pl.z - oz); pl.v = lerp(pl.v, mv / Math.max(dt, .001), k); pl.bob += mv; foot += mv;
    if (foot > (sp > 3 ? 1.05 : .78)) { foot = 0; snd.step(sandAt(pl.x, pl.z), sp > 3); }
  }

  /* ---------- 時と光 ---------- */
  const names = ['uZen', 'uHor', 'uSunCol', 'uAmb'];
  function sun(dt) {
    if (S.goal !== null) { S.tod += Math.max(.25, Math.min(5, (S.goal - S.tod) * 1.1)) * dt; if (S.tod >= S.goal) { S.tod = S.goal; S.goal = null; } } else if (S.begun) S.tod += dt * 24 / 1080;   // 一日 = 18分
    const h = S.tod % 24; if (S.goal === null) S.tod = h;
    let i = 0; while (DAY[i + 1][0] <= h) i++; const a = DAY[i], b = DAY[i + 1], k = (h - a[0]) / (b[0] - a[0]);
    names.forEach((n, j) => U[n].value.copy(a[j + 1]).lerp(b[j + 1], k)); U.uNight.value = lerp(a[5], b[5], k);
    // 陽は東(+x)から昇り、西の海へ沈む
    const q = (h - 5.9) / 12.8 * Math.PI, m = ((h + 24 - 18.6) % 24) / 11 * Math.PI;
    U.uSunDisc.value.set(Math.cos(q), Math.sin(q) * .95, -.42 + .6 * Math.sin(q)).normalize(); U.uMoon.value.set(Math.cos(m) * .8, .15 + Math.sin(m) * .55, -.75).normalize();
    U.uSun.value.copy(h > 5.6 && h < 19.4 ? U.uSunDisc.value : U.uMoon.value); if (U.uSun.value.y < .06) { U.uSun.value.y = .06; U.uSun.value.normalize(); }
    const L = label(); if ($('time').lastElementChild.textContent !== L) $('time').lastElementChild.textContent = L; $('sundot').style.transform = `rotate(${(h - 12) * 15}deg)`;
    document.body.classList.toggle('dark', U.uNight.value > .4);
  }

  /* ---------- くり返し ---------- */
  let prev = 0, acc = 0, cnt = 0, warm = 0;
  function step(dt) {
    S.t += dt; const t = S.t; U.uTime.value = t;
    const wa = .35 + .3 * Math.sin(t * .021), ws = (6.5 + 1.8 * Math.sin(t * .07)) * (calm ? .6 : 1); U.uWind.value.set(Math.cos(wa), Math.sin(wa)); windOff.addScaledVector(U.uWind.value, ws * dt); U.uWindS.value = calm ? .55 : .8 + .15 * Math.sin(t * .05);
    if (S.begun && !pl.sit) walk(dt, t); else pl.v = lerp(pl.v, 0, Math.min(1, dt * 5));
    pl.eye = lerp(pl.eye, pl.sit ? .92 : 1.62, Math.min(1, dt * 2.2)); const bob = calm ? 0 : Math.min(1, pl.v / 2.3);
    const gy = ground(pl.x, pl.z), drift = S.begun || calm ? 0 : Math.sin(t * .12) * .05; pl.y = pl.y === undefined ? gy : lerp(pl.y, gy, Math.min(1, dt * 9));
    cam.position.set(pl.x + Math.cos(pl.yaw) * Math.sin(pl.bob * 4) * .018 * bob, pl.y + pl.eye + Math.sin(pl.bob * 8) * .022 * bob + (pl.sit && !calm ? Math.sin(t * .9) * .008 : 0), pl.z);
    cam.rotation.set(pl.pitch, pl.yaw + drift, 0, 'YXZ'); U.uCam.value.copy(cam.position);
    sun(dt); clouds.rotation.y = -t * .0012; flora.beam.rotation.y = t * .42; flora.beam.visible = U.uNight.value > .02; life.update(dt, t, pl); snd.update(t, gustAt(pl.x, pl.z), inland(pl.x, pl.z), U.uNight.value);
    if (S.begun) { busy -= dt; if (busy < 0 && !$('bar').matches(':focus-within,:hover')) document.body.classList.add('idle'); }
  }
  function frame(now) {
    requestAnimationFrame(frame); const raw = (now - prev) / 1000 || 0; prev = now; step(clamp(raw, .001, .05)); renderer.render(scene, cam);
    // 重い端末では草の量と解像度をそっと下げる
    if (S.adapt && raw < .5 && (warm += raw) > 1.5) { acc += raw; if (++cnt >= 45) { const ms = acc / cnt * 1000; acc = cnt = 0; if (ms > 24 && S.q > 0) quality(Math.max(0, S.q - (ms > 40 ? .35 : .2))); } }
  }
  S.step = step; S.draw = () => renderer.render(scene, cam); S.info = renderer.info; S.snd = snd;
  sun(0); requestAnimationFrame(frame);
}
const hot = window.claude?.hot;
if (hot?.ready) hot.ready(d => start(d || {})); else start(hot?.data ?? {});
