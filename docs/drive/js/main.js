import * as THREE from 'three';
import { P, N, RH, EDGE, U } from './common.js';
import { bakeTextures } from './textures.js';
import { makeSky, TIMES } from './sky.js';
import { buildCity, collide, groundY } from './city.js';
import { carGeometry, carMaterials, makePlayer, AXF, AXR, WR } from './car.js';
import { makeTraffic } from './traffic.js';
import { Post } from './post.js';
import { Sound } from './audio.js';

const $ = (i) => document.getElementById(i), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const store = { get: (k) => { try { return localStorage.getItem('drive.' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('drive.' + k, v); } catch { /* 保存できない環境 */ } } };
const step = (t, p) => { $('load').textContent = t; $('bar').style.width = p + '%'; return new Promise((r) => setTimeout(r, 30)); };
const PAINTS = [['青磁', 0x1f6f78], ['緋', 0x9c1a14], ['紺', 0x16305e], ['芥子', 0xc98a16], ['墨', 0x17181a]];

async function boot(saved) {
  const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.info.autoReset = true;
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'), gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  const mobile = matchMedia('(pointer:coarse)').matches && !matchMedia('(pointer:fine)').matches;
  const guess = mobile ? 'low' : /Intel.*(U?HD Graphics)/i.test(gpu) ? 'low' : /NVIDIA|GeForce|RTX|Radeon (RX|Pro)|Apple M|Arc/i.test(gpu) ? 'high' : 'mid';
  const pref = store.get('q') || 'auto', q = pref === 'auto' ? guess : pref;
  const Q = { low: { tex: 512, sky: 512, sh: 2048, shN: 2, ms: 2, ao: false, blur: false, ref: mobile ? 0 : .3, cube: 0, cars: 6, px: 1.1e6 }, mid: { tex: 1024, sky: 1024, sh: 3072, shN: 2, ms: 4, ao: true, blur: true, ref: .42, cube: 3, cars: 12, px: 2.1e6 }, high: { tex: 2048, sky: 1024, sh: 4096, shN: 1, ms: 4, ao: true, blur: true, ref: .6, cube: 1, cars: 16, px: 4.2e6 } }[q];
  $('q').value = pref; $('qn').textContent = { low: '軽量', mid: '標準', high: '高画質' }[q];
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  await step('路面と外壁の質感を焼き込み中', 12); U.uTex.value = bakeTextures(renderer, Q.tex);
  await step('空と雲を描画中', 26); const sky = makeSky(renderer, Q.sky);
  const scene = new THREE.Scene(); scene.background = sky.texture; scene.fog = new THREE.FogExp2(0xffffff, .002);
  await step('街を建設中', 40); const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy()); const city = buildCity(scene, q, aniso);
  await step('車体を組み立て中', 66); const geo = carGeometry(), geoL = carGeometry(true), pm = carMaterials(true, city.signT), tm = carMaterials(false, city.signT);
  const car = makePlayer(geo, pm); scene.add(car.root);
  // 車体の下の接地影
  const bc = document.createElement('canvas'); bc.width = 64; bc.height = 128; { const g = bc.getContext('2d'); g.filter = 'blur(7px)'; g.fillStyle = '#000'; g.fillRect(12, 14, 40, 100); }
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 5).rotateX(-Math.PI / 2).translate(0, .02, 0), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(bc), transparent: true, opacity: .8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, fog: false })); blob.layers.set(1); scene.add(blob);
  const traffic = makeTraffic(scene, geoL, tm, Q.cars, blob);

  const sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.mapSize.set(Q.sh, Q.sh); sun.shadow.bias = -.0004; sun.shadow.normalBias = .09; sun.shadow.radius = 1.6; scene.add(sun, sun.target);
  const beam = new THREE.SpotLight(0xffe0b0, 0, 70, .52, .75, 1.7); beam.position.set(0, .62, -2.1); beam.target.position.set(0, -.6, -16); car.body.add(beam, beam.target);

  const cam = new THREE.PerspectiveCamera(50, 1, .25, 900); cam.layers.enable(1);
  const mir = new THREE.PerspectiveCamera(50, 1, .25, 420); // 路面の下から見上げる鏡像カメラ
  const refRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); U.uRef.value = refRT.texture;
  const cubeRT = new THREE.WebGLCubeRenderTarget(q === 'high' ? 256 : 128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); const cube = new THREE.CubeCamera(.3, 500, cubeRT); cube.children.forEach((c) => c.layers.enable(1)); U.uCube.value = sky.texture;
  const post = new Post(renderer, { samples: Q.ms, ao: Q.ao, blur: Q.blur && !matchMedia('(prefers-reduced-motion:reduce)').matches });
  const pmrem = new THREE.PMREMGenerator(renderer); let envRT = null;

  // --- 時間帯 ---
  let time = saved.time || store.get('time') || 'dusk', T; if (!TIMES[time]) time = 'dusk';
  const cubeFace = (i) => { const vis = car.root.visible; car.root.visible = blob.visible = false; const on = U.uRefOn.value; U.uRefOn.value = 0; const keep = U.uCube.value; U.uCube.value = sky.texture; cube.position.set(S.x, 1.1, S.z); cube.updateMatrixWorld(true); if (cube.coordinateSystem !== renderer.coordinateSystem) { cube.coordinateSystem = renderer.coordinateSystem; cube.updateCoordinateSystem(); cube.updateMatrixWorld(true); }
    const cams = i === undefined ? [0, 1, 2, 3, 4, 5] : [i]; for (const k of cams) { cubeRT.texture.generateMipmaps = k === cams[cams.length - 1]; renderer.setRenderTarget(cubeRT, k); renderer.clear(); renderer.render(scene, cube.children[k]); } renderer.setRenderTarget(null); car.root.visible = vis; blob.visible = true; U.uRefOn.value = on; U.uCube.value = keep; };
  function setTime(k) {
    time = k; T = TIMES[k]; store.set('time', k); sky.render(T);
    U.uSunDir.value.copy(T.sun); U.uSunCol.value.copy(T.sunCol); U.uFogSun.value.copy(T.fogSun); U.uLamp.value.setRGB(1, .70, .40).multiplyScalar(T.lamp); U.uLit.value = T.lit; U.uGlow.value = T.glowK; U.uSign.value = T.sign;
    scene.fog.color.copy(T.fog); scene.fog.density = T.dens; city.bulb.color.setRGB(1, .74, .45).multiplyScalar(T.lamp ? 9 : .5);
    sun.color.copy(T.sunCol); sun.intensity = 1; beam.intensity = T.head; const hl = T.head ? 5 : .15; pm.head.emissiveIntensity = tm.head.emissiveIntensity = hl; tm.tail.emissiveIntensity = T.head ? .9 : .2;
    // 影の範囲を街全体に合わせる
    sun.position.copy(T.sun).multiplyScalar(400); sun.target.position.set(0, 0, 0); sun.updateMatrixWorld(); sun.target.updateMatrixWorld(); const sc = sun.shadow.camera, m = new THREE.Matrix4().lookAt(sun.position, sun.target.position, sc.up).setPosition(sun.position).invert(), b = new THREE.Box3();
    for (const x of [-190, 190]) for (const z of [-190, 190]) for (const y of [0, 32]) b.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(m)); Object.assign(sc, { left: b.min.x, right: b.max.x, bottom: b.min.y, top: b.max.y, near: Math.max(1, -b.max.z - 160), far: -b.min.z + 40 }); sc.updateProjectionMatrix(); renderer.shadowMap.needsUpdate = true;
    // 環境光: まず空だけ、次に街を含めて撮り直す
    scene.environment = null; envRT?.dispose(); envRT = pmrem.fromCubemap(sky.texture); scene.environment = envRT.texture; scene.environmentIntensity = T.env;
    const er = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }), ec = new THREE.CubeCamera(.5, 800, er); ec.children.forEach((c) => c.layers.enable(1)); ec.position.set(0, 7, 0); scene.add(ec); const on = U.uRefOn.value; U.uRefOn.value = 0; car.root.visible = false; ec.update(renderer, scene); car.root.visible = true; scene.remove(ec); U.uRefOn.value = on; const old = envRT; envRT = pmrem.fromCubemap(er.texture); scene.environment = envRT.texture; old.dispose(); er.dispose();
    U.uCube.value = cubeRT.texture; cubeFace(); post.exposure = T.exp; document.querySelectorAll('[data-t]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.t === k));
  }

  // --- 車の状態 ---
  const S = Object.assign({ x: -1.75, z: 118, yaw: 0, vx: 0, vz: 0, yr: 0, steer: 0, rpm: 800, gear: 1, km: 0, thr: 0, brk: 0, hb: 0, y: 0, pitch: 0, roll: 0, vy: 0, vp: 0, vr: 0, spin: 0, slip: 0, speed: 0, ax: 0 }, saved.car);
  const GR = [0, 3.7, 2.15, 1.38, 1.0], FD = 3.9; let shift = 0;
  function drive(dt, I) {
    const fx = -Math.sin(S.yaw), fz = -Math.cos(S.yaw), rx = -fz, rz = fx; let v = S.vx * fx + S.vz * fz, l = S.vx * rx + S.vz * rz; const av = Math.abs(v);
    S.thr = lerp(S.thr, I.gas, 1 - Math.exp(-dt * 7)); S.brk = lerp(S.brk, I.brake, 1 - Math.exp(-dt * 10)); S.hb = I.hand;
    const max = .56 / (1 + av * av * .0052), tgt = I.steer * max; S.steer += clamp(tgt - S.steer, -dt * (I.steer ? 1.5 : 2.4), dt * (I.steer ? 1.5 : 2.4));
    let a = 0; const rev = v < 1 && S.brk > .1 && I.gas < .1; if (rev) { S.gear = -1; if (v > -7) a = -2.6 * S.brk; } else { if (S.gear < 0) S.gear = 1; a = -S.brk * 8.2 * Math.sign(v || 1) * Math.min(1, av); }
    // 自動変速
    const g = Math.max(1, S.gear); shift -= dt; const wr = av / WR * 60 / (2 * Math.PI) * FD; if (shift < 0 && S.gear > 0) { if (wr * GR[g] > 3700 + 1500 * S.thr && g < 4) { S.gear++; shift = .55; } else if (g > 1 && wr * GR[g] < 1500 + 900 * S.thr && wr * GR[g - 1] < 4600) { S.gear--; shift = .45; } }
    const er = Math.max(780 + S.thr * 1500 * Math.max(0, 1 - av / 6), wr * GR[Math.max(1, S.gear)]); S.rpm = lerp(S.rpm, Math.min(er, 5900), 1 - Math.exp(-dt * (shift > 0 ? 7 : 12)));
    const tq = .72 + .28 * Math.sin(clamp((S.rpm - 900) / 4600, 0, 1) * Math.PI); if (S.gear > 0) a += S.thr * tq * [0, 4.9, 3.7, 2.7, 1.95][S.gear] * (shift > .3 ? .15 : 1);
    a -= (.10 + .22 * (1 - S.thr)) * clamp(v, -1, 1) + .00125 * v * av; if (S.hb) a -= 4.4 * clamp(v, -1, 1); v += a * dt; if (I.gas < .05 && !rev && Math.abs(v) < .12) v = 0;
    const under = 1 / (1 + av * av * .0011), want = -v / (AXF - AXR) * Math.tan(S.steer) * under * (S.hb && av > 4 ? 1.55 : 1); S.yr = lerp(S.yr, want, 1 - Math.exp(-dt * 9)); S.yaw += S.yr * dt;
    const grip = S.hb ? 1.5 : 7.5 / (1 + Math.max(0, Math.abs(l) - 1.6) * .5) * (S.thr > .9 && S.gear < 3 ? .8 : 1); l *= Math.exp(-grip * dt); S.slip = clamp((Math.abs(l) - 1.1) * .4, 0, 1) + (S.brk > .9 && av > 9 ? .25 : 0);
    // 車の速度は世界座標で保つので、向きが変わると横滑りが生まれる
    const nfx = fx, nfz = fz; S.vx = nfx * v + rx * l; S.vz = nfz * v + rz * l; S.x += S.vx * dt; S.z += S.vz * dt; S.speed = v; S.km += av * dt / 1000; S.spin += v * dt / WR; S.ax = lerp(S.ax, a, .15); const lat = v * S.yr;
    hitTest();
    // 車高と傾き (4 輪の接地高さ + 荷重移動)
    const c = Math.cos(S.yaw), s = Math.sin(S.yaw), gy = (lx, lz) => groundY(S.x + lx * c + lz * s, S.z - lx * s + lz * c); const w = [gy(-.67, -AXF), gy(.67, -AXF), gy(-.67, -AXR), gy(.67, -AXR)]; S.w = w.map((h, i) => lerp(S.w?.[i] ?? h, h, 1 - Math.exp(-dt * 26)));
    const ty = (w[0] + w[1] + w[2] + w[3]) / 4, tp = (w[0] + w[1] - w[2] - w[3]) / 2 / 2.44 + S.ax * .0062, tr = (w[1] + w[3] - w[0] - w[2]) / 2 / 1.33 - lat * .0078; const sp = (x, vv, t, k, d) => { const A = (t - x) * k - vv * d; return vv + A * dt; };
    S.vy = sp(S.y, S.vy, ty, 190, 15); S.y += S.vy * dt; S.vp = sp(S.pitch, S.vp, tp, 120, 11); S.pitch += S.vp * dt; S.vr = sp(S.roll, S.vr, tr, 120, 11); S.roll += S.vr * dt;
  }
  const near = []; let nearT = 0;
  function hitTest() {
    if (--nearT < 0) { nearT = 8; near.length = 0; for (const b of collide.boxes) if (S.x > b.x0 - 9 && S.x < b.x1 + 9 && S.z > b.z0 - 9 && S.z < b.z1 + 9) near.push(b); for (const c of collide.circles) if (Math.hypot(S.x - c.x, S.z - c.z) < 10) near.push(c); }
    const fx = -Math.sin(S.yaw), fz = -Math.cos(S.yaw);
    const push = (nx, nz, d, o, soft) => { S.x += nx * d; S.z += nz * d; const vn = S.vx * nx + S.vz * nz; if (vn < 0) { const k = 1.25; S.vx -= vn * nx * k; S.vz -= vn * nz * k; const t = 1 - Math.min(.35, -vn * .02); S.vx *= t; S.vz *= t; S.yaw += clamp((fx * nz - fz * nx) * o * -vn * (soft ? .006 : .010), -.12, .12); S.vp += -vn * .03; S.vr += -vn * .02 * Math.sign(o); if (vn < -1.2) { sound.hit(-vn); shake = Math.min(1, -vn * .06); } } };
    for (const o of [1.45, 0, -1.45]) { const x = () => S.x + fx * o, z = () => S.z + fz * o, r = .82;
      for (const b of near) { if (b.r) { const dx = x() - b.x, dz = z() - b.z, d = Math.hypot(dx, dz); if (d < r + b.r && d > 0) push(dx / d, dz / d, r + b.r - d, o); } else { const px = clamp(x(), b.x0, b.x1), pz = clamp(z(), b.z0, b.z1); let dx = x() - px, dz = z() - pz, d = Math.hypot(dx, dz); if (d < 1e-6) { const e = [[x() - b.x0, -1, 0], [b.x1 - x(), 1, 0], [z() - b.z0, 0, -1], [b.z1 - z(), 0, 1]].sort((a, c) => a[0] - c[0])[0]; push(e[1], e[2], e[0] + r, o); } else if (d < r) push(dx / d, dz / d, r - d, o, b.soft); } }
      for (const k of traffic.cars) for (const e of [1.35, 0, -1.35]) { const dx = x() - (k.x - Math.sin(k.yaw) * e), dz = z() - (k.z - Math.cos(k.yaw) * e), d = Math.hypot(dx, dz); if (d < 1.62 && d > 0) { push(dx / d, dz / d, 1.62 - d, o); k.v *= .6; } }
      const B = EDGE + RH + 4.1; if (x() < -B) push(1, 0, -B - x(), o); if (x() > B) push(-1, 0, x() - B, o); if (z() < -B - 16) push(0, 1, -B - 16 - z(), o); if (z() > B) push(0, -1, z() - B, o); }
  }

  // --- 入力 ---
  const keys = new Set(), touch = { l: 0, r: 0, gas: 0, brake: 0 }; const map = { ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', Space: 'b', KeyH: 'h' }; let playing = false, view = 0, orbit = { a: 0, e: 0, t: 0 }, zoom = 1, shake = 0;
  const sound = new Sound(), reset = () => { S.x = -1.75; S.z = 118; S.yaw = 0; S.vx = S.vz = S.yr = S.steer = 0; post.fresh = true; snap = true; }; let snap = true;
  addEventListener('keydown', (e) => { if (e.target.tagName === 'SELECT') return; if (map[e.code]) { keys.add(map[e.code]); if (playing || e.code !== 'Space') e.preventDefault(); } if (e.repeat) return; if (e.code === 'KeyC') view = (view + 1) % 3; if (e.code === 'KeyR') reset(); if (e.code === 'KeyT') setTime({ day: 'dusk', dusk: 'night', night: 'day' }[time]); if (e.code === 'KeyU') document.body.classList.toggle('clean'); if (e.code === 'KeyM') mute(); });
  addEventListener('keyup', (e) => keys.delete(map[e.code])); addEventListener('blur', () => keys.clear());
  const mute = () => { sound.on = !sound.on; $('mute').textContent = sound.on ? '音 入' : '音 切'; $('mute').setAttribute('aria-pressed', sound.on); };
  let drag = null; $('view').addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; $('view').setPointerCapture(e.pointerId); }); $('view').addEventListener('pointermove', (e) => { if (!drag) return; orbit.a -= (e.clientX - drag[0]) * .005; orbit.e = clamp(orbit.e + (e.clientY - drag[1]) * .004, -.25, 1.1); orbit.t = 2.5; drag = [e.clientX, e.clientY]; }); for (const k of ['pointerup', 'pointercancel']) $('view').addEventListener(k, () => { drag = null; });
  $('view').addEventListener('wheel', (e) => { e.preventDefault(); zoom = clamp(zoom * Math.exp(e.deltaY * .0008), .6, 1.8); }, { passive: false });
  document.querySelectorAll('[data-k]').forEach((b) => { const k = b.dataset.k; b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); touch[k] = 1; }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, () => { touch[k] = 0; }); b.addEventListener('contextmenu', (e) => e.preventDefault()); });
  if (mobile) document.body.classList.add('touch');
  document.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => { setTime(b.dataset.t); b.blur(); }));
  $('mute').addEventListener('click', (e) => { mute(); e.currentTarget.blur(); }); $('viewb').addEventListener('click', (e) => { view = (view + 1) % 3; e.currentTarget.blur(); }); $('resetb').addEventListener('click', (e) => { reset(); e.currentTarget.blur(); });
  const snapState = () => ({ car: S, time, playing }); $('q').addEventListener('change', (e) => { store.set('q', e.target.value); try { sessionStorage.setItem('drive.resume', JSON.stringify({ car: S, time })); } catch { /* 復元なし */ } location.reload(); });
  window.claude?.hot?.snapshot?.(snapState);
  const paint = (i) => { pm.paint.color.set(PAINTS[i][1]); store.set('paint', i); document.querySelectorAll('[data-c]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.c === i)); };
  $('paints').innerHTML = PAINTS.map(([n, c], i) => `<button data-c="${i}" aria-label="車体色 ${n}" title="${n}" style="--c:#${c.toString(16).padStart(6, '0')}"></button>`).join(''); $('paints').addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) paint(+b.dataset.c); }); paint(clamp(+(store.get('paint') || 0) || 0, 0, PAINTS.length - 1));

  // --- 画面サイズ ---
  let scale = 1, cw = 0, chh = 0; const resize = () => { cw = innerWidth; chh = innerHeight; const d = Math.min(devicePixelRatio || 1, 2); const k = Math.min(1, Math.sqrt(Q.px / (cw * chh * d * d))) * scale; const w = Math.max(320, Math.round(cw * d * k)), h = Math.max(180, Math.round(chh * d * k)); renderer.setPixelRatio(1); renderer.setSize(w, h, false); post.setSize(w, h); post.fresh = true; if (Q.ref) refRT.setSize(Math.round(w * Q.ref), Math.round(h * Q.ref)); U.uRes.value.set(w, h); cam.aspect = cw / chh; cam.updateProjectionMatrix(); post.qOut.material.uniforms.asp.value = cam.aspect; };
  addEventListener('resize', resize); resize();

  await step('光を回しています', 84); setTime(time);

  // --- カメラ ---
  const cp = new THREE.Vector3(), ct = new THREE.Vector3(); let cyaw = S.yaw, fov = 50; const VIEWS = [[6.1, 1.75, 1.0], [4.5, 1.05, .85], [9.8, 3.4, 1.0]];
  const free = (x, z) => { for (const b of collide.boxes) if (!b.soft && x > b.x0 - .5 && x < b.x1 + .5 && z > b.z0 - .5 && z < b.z1 + .5) return false; return true; };
  function camera(dt, t) {
    const v = Math.abs(S.speed); let a, dist, h, ty;
    if (!playing) { a = S.yaw + 2.45 + Math.sin(t * .07) * .5; dist = 6.6; h = .95; ty = .72; cam.fov = cw < chh ? 58 : 38; } else {
      const back = S.speed < -1.5 ? Math.PI : 0, mv = v > 3 ? Math.atan2(-S.vx, -S.vz) : S.yaw; let goal = S.yaw + clamp(Math.atan2(Math.sin(mv - S.yaw), Math.cos(mv - S.yaw)), -.5, .5) * .5 * (back ? 0 : 1) + back; let d = Math.atan2(Math.sin(goal - cyaw), Math.cos(goal - cyaw)); cyaw += d * (1 - Math.exp(-dt * 4.6));
      if (!drag) { orbit.t -= dt; if (orbit.t < 0 && v > 1) { const k = 1 - Math.exp(-dt * 3); orbit.a -= orbit.a * k; orbit.e -= orbit.e * k; } }
      const [D, H, Y] = VIEWS[view]; a = cyaw + orbit.a; dist = (D + v * .022) * zoom; h = H * Math.sqrt(zoom); ty = Y; fov = lerp(fov, 48 + Math.min(16, v * .42), 1 - Math.exp(-dt * 3)); cam.fov = cw < chh ? fov + 14 : fov;
    }
    const e = playing ? orbit.e : 0, dc = Math.cos(e) * dist; let k = 1; for (; k > .35; k -= .06) if (free(S.x + Math.sin(a) * dc * k, S.z + Math.cos(a) * dc * k)) break;
    const x = S.x + Math.sin(a) * dc * k, z = S.z + Math.cos(a) * dc * k, y = Math.max(S.y * .7 + h + Math.sin(e) * dist, .35 + groundY(x, z)); if (snap) { cp.set(x, y, z); snap = false; cyaw = S.yaw; } cp.set(x, lerp(cp.y, y, 1 - Math.exp(-dt * 8)), z);
    ct.set(S.x, S.y * .7 + ty, S.z); shake *= Math.exp(-dt * 6); cam.position.copy(cp); const r = shake * .10 + v * .00016; cam.position.x += Math.sin(t * 47) * r; cam.position.y += Math.sin(t * 61) * r; const px = playing ? 1.2 : 0; cam.lookAt(ct.x - Math.sin(a) * px, ct.y, ct.z - Math.cos(a) * px); if (!playing && cw > 860) cam.rotateY(.13); if (!playing && cw <= 860) cam.rotateX(-.12); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
  const eu = new THREE.Euler(0, 0, 0, 'YXZ');
  function mirror() { eu.setFromQuaternion(cam.quaternion, 'YXZ'); mir.position.set(cam.position.x, -cam.position.y, cam.position.z); mir.rotation.set(-eu.x, eu.y, -eu.z, 'YXZ'); mir.fov = cam.fov; mir.aspect = cam.aspect; mir.updateProjectionMatrix(); mir.updateMatrixWorld(); U.uRefOn.value = 0; renderer.setRenderTarget(refRT); renderer.clear(); renderer.render(scene, mir); U.uRefOn.value = 1; }

  // --- 計器 ---
  const mc = $('map').getContext('2d'); const needle = $('needle'), spd = $('spd'), gear = $('gear'), odo = $('odo'); let hudT = 0;
  $('ticks').innerHTML = Array.from({ length: 29 }, (_, i) => { const a = -132 + i * 264 / 28, M = i % 4 === 0; return `<line x1="100" y1="${M ? 15 : 17}" x2="100" y2="${M ? 29 : 23}" stroke-width="${M ? 2.4 : 1.1}" transform="rotate(${a} 100 100)"/>` + (M ? `<text x="${100 + 60 * Math.sin(a * Math.PI / 180)}" y="${105 - 60 * Math.cos(a * Math.PI / 180)}">${i * 5}</text>` : ''); }).join('');
  function hud(dt) { const k = Math.abs(S.speed) * 3.6; needle.setAttribute('transform', `rotate(${-132 + Math.min(142, k) * 264 / 140} 100 100)`); if ((hudT -= dt) > 0) return; hudT = .09; spd.textContent = Math.round(k); gear.textContent = S.gear < 0 ? 'R' : k < 1 && S.thr < .05 ? 'N' : S.gear; odo.textContent = S.km.toFixed(1).padStart(5, '0');
    const s = 132, m = s / (2 * EDGE + 34), X = (v) => s / 2 + v * m; mc.setTransform(2, 0, 0, 2, 0, 0); mc.clearRect(0, 0, s, s); mc.strokeStyle = 'rgba(244,234,210,.62)'; mc.lineWidth = 3.4; mc.beginPath(); for (let i = -N; i <= N; i++) { mc.moveTo(X(i * P), X(-EDGE)); mc.lineTo(X(i * P), X(EDGE)); mc.moveTo(X(-EDGE), X(i * P)); mc.lineTo(X(EDGE), X(i * P)); } mc.stroke(); mc.fillStyle = 'rgba(210,166,60,.55)'; mc.fillRect(X(P / 2) - 7, X(P / 2) - 7, 14, 14); mc.fillStyle = '#14120f'; for (const c of traffic.cars) mc.fillRect(X(c.x) - 1.4, X(c.z) - 1.4, 2.8, 2.8);
    mc.save(); mc.translate(X(S.x), X(S.z)); mc.rotate(-S.yaw); mc.fillStyle = '#e4401f'; mc.beginPath(); mc.moveTo(0, -7); mc.lineTo(4.6, 5); mc.lineTo(0, 2.6); mc.lineTo(-4.6, 5); mc.fill(); mc.restore(); }

  // --- ループ ---
  let last = 0, t = 0, fr = 0, acc = 0, cnt = 0, hold = 0;
  function sim(dt) {
    const pad = navigator.getGamepads?.()?.[0], ax = pad ? pad.axes[0] : 0; const I = playing ? { gas: Math.max(keys.has('u') ? 1 : 0, touch.gas, pad?.buttons[7]?.value || 0), brake: Math.max(keys.has('d') ? 1 : 0, touch.brake, pad?.buttons[6]?.value || 0), steer: clamp((keys.has('r') || touch.r ? 1 : 0) - (keys.has('l') || touch.l ? 1 : 0) + (Math.abs(ax) > .12 ? ax : 0), -1, 1), hand: keys.has('b') || pad?.buttons[0]?.pressed ? 1 : 0 } : { gas: 0, brake: 0, steer: 0, hand: 1 };
    const n = Math.max(1, Math.ceil(dt / .0125)); for (let i = 0; i < n; i++) drive(dt / n, I); const sig = city.signal(t); city.updateSignals(t); traffic.update(dt, sig, S); sound.update(S.rpm, S.thr, Math.abs(S.speed), S.slip, keys.has('h') && playing);
    car.root.position.set(S.x, 0, S.z); car.root.rotation.y = S.yaw; car.body.position.y = S.y - (.012 * Math.sin(t * 23) * .06); car.body.rotation.set(S.pitch, 0, S.roll); car.wheels.forEach((w, i) => { w.st.position.y = WR + S.w[i]; w.st.rotation.y = i < 2 ? -S.steer : 0; w.sp.rotation.x = -S.spin; }); blob.position.set(S.x, S.y, S.z); blob.rotation.y = S.yaw; pm.tail.emissiveIntensity = (S.brk > .1 || (playing && S.hb)) && S.gear > 0 ? 5 : T.head ? .9 : .2;
  }
  function draw(dt) {
    fr++; U.uTime.value = t; if (fr % Q.shN === 0) renderer.shadowMap.needsUpdate = true;
    if (Q.cube && fr % Q.cube === 0) cubeFace((fr / Q.cube) % 6); if (Q.ref) mirror(); post.render(scene, cam, t, dt);
  }
  function frame(now) {
    requestAnimationFrame(frame); if (window.__manual) return; const raw = (now - last) / 1000; last = now; const dt = clamp(raw, .001, .05); t += dt; sim(dt); camera(dt, t); draw(dt); hud(dt);
    // 負荷に応じて解像度を自動調整
    if (raw < .3 && document.visibilityState === 'visible') { acc += raw; cnt++; } if (cnt >= 45) { const ms = acc / cnt * 1000; acc = cnt = 0; $('fps').textContent = Math.round(1000 / ms); hold--; if (hold < 0) { if (ms > 21 && scale > .5) { scale = Math.max(.5, scale * (ms > 32 ? .8 : .9)); hold = 2; resize(); } else if (ms < 12 && scale < 1) { scale = Math.min(1, scale * 1.07); hold = 5; resize(); } } }
  }
  await step('暖機運転中', 95);
  sim(.016); camera(.016, 0); draw(.016); hud(1);
  const go = () => { playing = true; sound.start(); snap = false; cyaw = S.yaw; post.fresh = true; document.body.classList.add('play'); $('start').blur(); };
  $('start').addEventListener('click', go); $('start').disabled = false; document.body.classList.add('ready'); if (saved.playing) go();
  window.__drive = { S, sim: (d) => { t += d; sim(d); camera(d, t); }, draw, setTime, go, hud, set view(v) { view = v; }, orbit, renderer, snap: () => { snap = true; post.fresh = true; }, scale: (v) => { scale = v; resize(); }, traffic, keys, cam, scene, post, city };
  requestAnimationFrame((n) => { last = n; frame(n); });
}
const fail = (e) => { console.error(e); document.body.classList.add('failed'); $('load').textContent = '3D の起動に失敗しました。ブラウザのハードウェア アクセラレーションを有効にして、再読み込みしてください。'; };
let resume = {}; try { resume = JSON.parse(sessionStorage.getItem('drive.resume') || '{}'); sessionStorage.removeItem('drive.resume'); } catch { /* 初回 */ }
const begin = (d) => boot({ ...resume, ...(d || {}) }).catch(fail);
if (window.claude?.hot?.ready) window.claude.hot.ready(begin); else begin(window.claude?.hot?.data);
