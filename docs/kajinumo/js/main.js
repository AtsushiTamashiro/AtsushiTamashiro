import * as THREE from '../vendor/three.module.min.js';
import { U } from './shaders.js';
import { ground, inland, sandAt, slope, bakeMap, gustAt, windOff, START, LIGHT, clamp, lerp, smooth } from './land.js';
import { makeLand, makeSea } from './scenery.js';
import { makeSky, light, cl } from './sky.js';
import { makeShadow, makePost } from './post.js';
import { makeGrass, makeUnder, plant, solids } from './flora.js';
import { collide, blocked, wayOut, rustle } from './houses.js';
import { makeLife } from './life.js';
import { Sound } from './audio.js';

const $ = id => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(pointer: coarse)').matches;

const STOPS = [[6.4, 'あさ'], [10.5, 'ひる'], [18.25, 'ゆうがた'], [22, 'よる']];

function start(saved) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' }); }
  catch { $('go').hidden = true; $('sorry').hidden = false; return; }
  renderer.autoClear = false; renderer.setClearColor(0, 1); renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, 1, .1, 9500);

  const pl = { x: START.x, z: START.z, yaw: Math.atan2(START.x - LIGHT.x, START.z - LIGHT.z) + .05, pitch: -.03, v: 0, bob: 0, eye: 1.62, sit: false, auto: false, hold: 0, turn: 0, ...(saved.pl || {}) };
  const flora = plant(scene, touch); bakeMap();
  const sky = makeSky(renderer, touch), post = makePost(renderer, touch ? 2 : 4), castShadow = makeShadow(renderer, scene), k = touch ? .5 : 1;
  scene.add(sky.dome, makeLand(), makeSea(), ...makeUnder());
  const grass = [
    makeGrass({ tile: 15, count: 62000 * k, wide: .0042, seed: 1, seg: 5 }),
    makeGrass({ tile: 50, count: 105000 * k, wide: .0075, seed: 2, seg: 3, shift: .38, tall: 1.05 }),
    makeGrass({ tile: 210, count: 88000 * k, wide: .017, seed: 3, seg: 1, shift: .42, blades: 6, tall: 1.1, inner: 16 })];
  const full = grass.map(g => g.geometry.instanceCount); scene.add(...grass);
  const life = makeLife(scene, flora, START), snd = new Sound(); life.onTakeoff = () => snd.flutter();
  const S = window.kaji = { pl, tod: saved.tod ?? 9.6, goal: null, begun: false, t: 0, q: 1, adapt: true };

  /* ---------- 画面の大きさと画質 ---------- */
  let W, H, acc = 0, cnt = 0, warm = 0;
  function size() {
    W = innerWidth || 1; H = innerHeight || 1; const cap = Math.sqrt((touch ? 1.1e6 : 2.1e6) / (W * H));
    renderer.setPixelRatio(Math.max(.5, Math.min(devicePixelRatio || 1, cap, 2) * (.55 + .45 * S.q))); renderer.setSize(W, H, false); post.size(renderer.domElement.width, renderer.domElement.height);
    cam.aspect = W / H; cam.fov = clamp(58 + (1.2 - cam.aspect) * 16, 56, 74); cam.updateProjectionMatrix(); life.dots.material.uniforms.uPx.value = H * renderer.getPixelRatio() * .9;
  }
  function quality(q) { S.q = q; grass.forEach((g, i) => g.geometry.instanceCount = full[i] * (.3 + .7 * q) | 0); size(); }
  addEventListener('resize', size); quality(1);

  // 画質:自動(重ければ下げる)→ 高い → 軽い
  const MODES = [['自動', 1, true], ['高い', 1, false], ['軽い', .1, false]]; let mode = 0; try { mode = +localStorage.getItem('kajinumo-q') || 0; } catch {}
  function setMode(i) { mode = i % 3; const [n, q, a] = MODES[mode]; S.adapt = a; warm = acc = cnt = 0; quality(q); $('ql').lastElementChild.textContent = n; try { localStorage.setItem('kajinumo-q', mode); } catch {} }
  $('ql').onclick = () => setMode(mode + 1);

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
  $('go').onclick = begin;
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
      f = 1; s = 0; sp = 1.9; const clear = a => { let c = 0; for (let d = 3; d <= 24; d += 3) { const x = pl.x - Math.sin(a) * d, z = pl.z - Math.cos(a) * d; if (inland(x, z) < 14 || slope(x, z) > .6 || solids.some(o => Math.hypot(o.x - x, o.z - z) < o.r + 1.2) || blocked(x, z, 1.4) || blocked(pl.x - Math.sin(a) * (d - 1.5), pl.z - Math.cos(a) * (d - 1.5), .9)) break; c = d; } return c; };
      let want = .16 * Math.sin(t * .13) + .1 * Math.sin(t * .31 + 2); const c0 = clear(pl.yaw);
      if (c0 < 21) { let best = -1, dir = 0; for (const a of [.5, -.5, 1, -1, 1.6, -1.6, 2.4, -2.4, 3.1]) { const c = clear(pl.yaw + a) - Math.abs(a) * 2 + (Math.sign(a) === Math.sign(pl.turn) ? 3 : 0); if (c > best) { best = c; dir = a; } } want = Math.sign(dir) * (c0 < 9 ? .55 : .3); }
      const exit = wayOut(pl.x, pl.z); if (exit !== null) { const e = exit - pl.yaw; want = clamp(Math.atan2(Math.sin(e), Math.cos(e)) * 1.5, -1.3, 1.3); }
      pl.turn = lerp(pl.turn, pl.hold > 0 ? 0 : want, Math.min(1, dt * 1.2)); pl.yaw += pl.turn * dt; if (!pl.hold) pl.pitch = lerp(pl.pitch, -.02 + .05 * Math.sin(t * .09), dt * .4);
    }
    const l = Math.max(1, Math.hypot(f, s)), sn = Math.sin(pl.yaw), cs = Math.cos(pl.yaw), k = Math.min(1, dt * 5);
    vx = lerp(vx, (-sn * f + cs * s) / l * sp, k); vz = lerp(vz, (-cs * f - sn * s) / l * sp, k);
    let nx = pl.x + vx * dt, nz = pl.z + vz * dt;
    for (const o of solids) { const dx = nx - o.x, dz = nz - o.z, d = Math.hypot(dx, dz), R = o.r + .35; if (d < R && d > 0) { nx = o.x + dx / d * R; nz = o.z + dz / d * R; } }
    [nx, nz] = collide(nx, nz, .35);
    const ox = pl.x, oz = pl.z; if (can(nx, nz)) { pl.x = nx; pl.z = nz; } else if (can(nx, pl.z)) pl.x = nx; else if (can(pl.x, nz)) pl.z = nz;
    const mv = Math.hypot(pl.x - ox, pl.z - oz); pl.v = lerp(pl.v, mv / Math.max(dt, .001), k); pl.bob += mv; foot += mv;
    if (foot > (sp > 3 ? 1.05 : .78)) { foot = 0; snd.step(sandAt(pl.x, pl.z), sp > 3); }
  }

  /* ---------- 時と光 ---------- */
  let ex = 0;
  const lum = a => a[0] * .2126 + a[1] * .7152 + a[2] * .0722;
  function sun(dt) {
    if (S.goal !== null) { S.tod += Math.max(.25, Math.min(5, (S.goal - S.tod) * 1.1)) * dt; if (S.tod >= S.goal) { S.tod = S.goal; S.goal = null; } } else if (S.begun) S.tod += dt * 24 / 1080;   // 一日 = 18分
    const h = S.tod % 24; if (S.goal === null) S.tod = h;
    // 陽は東(+x)から昇り、西の海へ沈む
    const q = (h - 5.9) / 12.8 * Math.PI, m = ((h + 24 - 18.6) % 24) / 11 * Math.PI;
    U.uSunDisc.value.set(Math.cos(q), Math.sin(q) * .95, -.42 + .6 * Math.sin(q)).normalize(); U.uMoon.value.set(Math.cos(m) * .8, .18 + Math.sin(m) * .75, -.55).normalize();
    // 大気を通りぬけた光だけが届く。だから夕日は赤い
    const D = U.uSunDisc.value, ni = smooth(-.03, -.19, D.y), { T, M, C, amb } = light(D, U.uMoon.value, ni), day = lum(T) > lum(M), S0 = day ? T : M, su = U.uSun.value.copy(day ? D : U.uMoon.value); if (su.y < .04) { su.y = .04; su.normalize(); }
    U.uNight.value = ni; if (lum(C) > .02) { cl.sun.copy(D); cl.col.set(...C); } else { cl.sun.copy(U.uMoon.value); cl.col.set(...M).multiplyScalar(.7); } U.uSunCol.value.set(...S0); U.uAmbUp.value.set(...amb).multiplyScalar(1.12);
    const b = [.10, .12, .05].map((a, i) => a * (S0[i] * su.y * .8 + amb[i])); U.uAmbDn.value.set(...b).addScaledVector(U.uAmbUp.value, .12);
    // 目や写真機のように、明るさへ少し遅れて慣れる
    const lit = lum(S0) * (.35 + .65 * su.y) + lum(amb) * 1.3, want = 2.35 * Math.pow(lit, -.82) * (D.y > 0 ? lerp(.40, 1, smooth(.02, .5, D.y)) : lerp(.40, .24, ni) - .12 * Math.sin(ni * Math.PI));
    // ホワイトバランス。昼はほぼ中立に、夕方は赤みを残す
    const all = S0.map((s, i) => s * (.3 + .7 * su.y) + amb[i]), wb = .12 + .58 * smooth(.12, .6, D.y) + .6 * ni; post.wb.set(...all.map(c => Math.pow(lum(all) / c, wb)));
    ex = ex && dt ? lerp(ex, want, Math.min(1, dt * 1.8)) : want; U.uExp.value = ex;
    const L = label(); if ($('time').lastElementChild.textContent !== L) $('time').lastElementChild.textContent = L; $('sundot').style.transform = `rotate(${(h - 12) * 15}deg)`;
    document.body.classList.toggle('dark', U.uNight.value > .4);
  }

  /* ---------- くり返し ---------- */
  let prev = 0;
  function step(dt) {
    S.t += dt; const t = S.t; U.uTime.value = t;
    const wa = .35 + .3 * Math.sin(t * .021), ws = (6.5 + 1.8 * Math.sin(t * .07)) * (calm ? .6 : 1); U.uWind.value.set(Math.cos(wa), Math.sin(wa)); windOff.addScaledVector(U.uWind.value, ws * dt); U.uWindS.value = calm ? .55 : .8 + .15 * Math.sin(t * .05);
    if (S.begun && !pl.sit) walk(dt, t); else pl.v = lerp(pl.v, 0, Math.min(1, dt * 5));
    pl.eye = lerp(pl.eye, pl.sit ? .92 : 1.62, Math.min(1, dt * 2.2)); const bob = calm ? 0 : Math.min(1, pl.v / 2.3);
    const gy = ground(pl.x, pl.z), drift = S.begun || calm ? 0 : Math.sin(t * .12) * .05; pl.y = pl.y === undefined ? gy : lerp(pl.y, gy, Math.min(1, dt * 9));
    cam.position.set(pl.x + Math.cos(pl.yaw) * Math.sin(pl.bob * 4) * .018 * bob, pl.y + pl.eye + Math.sin(pl.bob * 8) * .022 * bob + (pl.sit && !calm ? Math.sin(t * .9) * .008 : 0), pl.z);
    cam.rotation.set(pl.pitch, pl.yaw + drift, 0, 'YXZ'); U.uCam.value.copy(cam.position); { const f = Math.max(0, Math.cos(pl.pitch * 1.15)); U.uFwd.value.set(-Math.sin(pl.yaw + drift) * f, -Math.cos(pl.yaw + drift) * f); }
    U.uCloudOff.value.addScaledVector(U.uWind.value, dt * .007);
    sun(dt); flora.beam.rotation.y = t * .42; flora.beam.visible = U.uNight.value > .02; life.update(dt, t, pl); flora.rocks.update(t, pl); flora.farm.update(t, pl); snd.update(t, gustAt(pl.x, pl.z), inland(pl.x, pl.z), U.uNight.value, rustle(pl.x, pl.z));
    if (S.begun) { busy -= dt; if (busy < 0 && !$('bar').matches(':focus-within,:hover')) document.body.classList.add('idle'); }
  }
  function draw() { sky.update(S.goal !== null); castShadow(); post.render(scene, cam); }
  function frame(now) {
    requestAnimationFrame(frame); const raw = (now - prev) / 1000 || 0; prev = now; step(clamp(raw, .001, .05)); draw();
    // 重い端末では草の量と解像度をそっと下げる
    if (S.adapt && raw < .5 && (warm += raw) > 1.5) { acc += raw; if (++cnt >= 45) { const ms = acc / cnt * 1000; acc = cnt = 0; if (ms > 24 && S.q > 0) quality(Math.max(0, S.q - (ms > 40 ? .35 : .2))); } }
  }
  S.step = step; S.draw = draw; S.info = renderer.info; S.snd = snd; S.sky = sky; S.flora = flora; S.life = life; S.U = U; S.cam = cam; S.scene = scene; S.grass = grass; S.gy = ground;
  // 最初の空を描きあげてから幕を開ける
  setMode(mode); S.t = 40; step(.001); const go = $('go'), begun = saved.begun;
  (function paint() { const k = sky.warm(S.fast || 3); if (k < 1) { go.textContent = `空を描いています ${Math.round(k * 100)}%`; return requestAnimationFrame(paint); } S.ready = true; go.disabled = false; go.textContent = '歩きはじめる'; if (begun) { begin(); addEventListener('pointerdown', () => snd.start(), { once: true }); } requestAnimationFrame(frame); })();
}
const hot = window.claude?.hot;
if (hot?.ready) hot.ready(d => start(d || {})); else start(hot?.data ?? {});
