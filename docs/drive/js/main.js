import * as THREE from 'three';
import { U } from './common.js';
import { bakeTextures } from './textures.js';
import { makeSky, TIMES } from './sky.js';
import { loadTown, buildTown, collide, groundY, onDeck, field } from './town.js';
import { carGeometry, carMaterials, makePlayer, TYPES, SOLIO, AXF, AXR, WR, TRACK } from './car.js';
import { makeTraffic } from './traffic.js';
import { Post } from './post.js';
import { Sound } from './audio.js';

const $ = (i) => document.getElementById(i), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const store = { get: (k) => { try { return localStorage.getItem('drive.' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('drive.' + k, v); } catch { /* 保存できない環境 */ } } };
const step = (t, p) => { $('load').textContent = t; $('bar').style.width = p + '%'; return new Promise((r) => setTimeout(r, 30)); };
const IVORY = 0xe0d5b8, BASE = AXF - AXR; // キャラバンアイボリーに近いパールの象牙色

async function boot(saved) {
  const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.info.autoReset = true;
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'), gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  const mobile = matchMedia('(pointer:coarse)').matches && !matchMedia('(pointer:fine)').matches;
  const guess = mobile ? 'low' : /Intel.*(U?HD Graphics)/i.test(gpu) ? 'low' : /NVIDIA|GeForce|RTX|Radeon (RX|Pro)|Apple M|Arc/i.test(gpu) ? 'high' : 'mid';
  const pref = store.get('q') || 'auto', q = pref === 'auto' ? guess : pref;
  const Q = { low: { tex: 512, sky: 512, sh: 2048, shN: 2, ms: 2, ao: false, blur: false, ref: mobile ? 0 : .3, cube: 0, cars: 24, px: 1.1e6 }, mid: { tex: 1024, sky: 1024, sh: 3072, shN: 2, ms: 4, ao: true, blur: false, ref: .42, cube: 3, cars: 42, px: 2.1e6 }, high: { tex: 2048, sky: 1024, sh: 4096, shN: 1, ms: 4, ao: true, blur: false, ref: .6, cube: 1, cars: 60, px: 4.2e6 } }[q];
  $('q').value = pref; $('qn').textContent = { low: '軽量', mid: '標準', high: '高画質' }[q];
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  await step('路面と外壁の質感を焼き込み中', 12); U.uTex.value = bakeTextures(renderer, Q.tex);
  await step('空と雲を描画中', 26); const sky = makeSky(renderer, Q.sky);
  const scene = new THREE.Scene(); scene.background = sky.texture; scene.fog = new THREE.FogExp2(0xffffff, .002);
  await step('幕張本郷の地図を取得中', 34); const D = await loadTown(), home = D.start; await step('街を建設中', 44); const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy()); const city = buildTown(scene, D, q, aniso);
  await step('車体を組み立て中', 66); const geo = carGeometry(), geoL = TYPES.map((p) => carGeometry(p, true)), pm = carMaterials(true, city.signT), tm = carMaterials(false); pm.paint.color.set(IVORY);
  const car = makePlayer(geo, pm); scene.add(car.root);
  // 車体の下の接地影
  const bc = document.createElement('canvas'); bc.width = 64; bc.height = 128; { const g = bc.getContext('2d'); g.filter = 'blur(7px)'; g.fillStyle = '#000'; g.fillRect(12, 14, 40, 100); }
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 4.7).rotateX(-Math.PI / 2).translate(0, .02, 0), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(bc), transparent: true, opacity: .8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, fog: false })); blob.layers.set(1); scene.add(blob);
  const traffic = makeTraffic(scene, geoL, tm, Q.cars, blob, D.routes, city);

  const sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.mapSize.set(Q.sh, Q.sh); sun.shadow.bias = -.0004; sun.shadow.normalBias = .09; sun.shadow.radius = 1.6; scene.add(sun, sun.target);
  const beam = new THREE.SpotLight(0xf0f4ff, 0, 75, .55, .75, 1.7); beam.position.set(0, .78, -1.95); beam.target.position.set(0, -.6, -16); car.body.add(beam, beam.target);

  const cam = new THREE.PerspectiveCamera(50, 1, .25, 900); cam.layers.enable(1);
  const mir = new THREE.PerspectiveCamera(50, 1, .25, 420); // 路面の下から見上げる鏡像カメラ
  const refRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); U.uRef.value = refRT.texture;
  const cubeRT = new THREE.WebGLCubeRenderTarget(q === 'high' ? 256 : 128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); const cube = new THREE.CubeCamera(.3, 500, cubeRT); cube.children.forEach((c) => c.layers.enable(1)); U.uCube.value = sky.texture;
  const post = new Post(renderer, { samples: Q.ms, ao: Q.ao, blur: Q.blur && !matchMedia('(prefers-reduced-motion:reduce)').matches });
  const pmrem = new THREE.PMREMGenerator(renderer); let envRT = null;

  // --- 時間帯 ---
  let time = saved.time || store.get('time2') || 'day', T; if (!TIMES[time]) time = 'day';
  const cubeFace = (i) => { const vis = car.root.visible; car.root.visible = blob.visible = false; const on = U.uRefOn.value; U.uRefOn.value = 0; const keep = U.uCube.value; U.uCube.value = sky.texture; cube.position.set(S.x, S.y + 1.1, S.z); cube.updateMatrixWorld(true); if (cube.coordinateSystem !== renderer.coordinateSystem) { cube.coordinateSystem = renderer.coordinateSystem; cube.updateCoordinateSystem(); cube.updateMatrixWorld(true); }
    const cams = i === undefined ? [0, 1, 2, 3, 4, 5] : [i]; for (const k of cams) { cubeRT.texture.generateMipmaps = k === cams[cams.length - 1]; renderer.setRenderTarget(cubeRT, k); renderer.clear(); renderer.render(scene, cube.children[k]); } renderer.setRenderTarget(null); car.root.visible = vis; blob.visible = true; U.uRefOn.value = on; U.uCube.value = keep; };
  // 影は自車のまわりだけを描く。ちらつかないよう、影の画素の幅で刻んで動かす
  const sm4 = new THREE.Matrix4(), sv3 = new THREE.Vector3(), SR = 125;
  function shadowBox() { const sc = sun.shadow.camera, e = Math.max(.15, T.sun.y), px = 2 * SR / Q.sh; sm4.lookAt(T.sun, new THREE.Vector3(), sc.up); sv3.set(S.x - Math.sin(S.yaw) * 55, S.y - 2, S.z - Math.cos(S.yaw) * 55).applyMatrix4(sm4.clone().invert()); sv3.x = Math.round(sv3.x / px) * px; sv3.y = Math.round(sv3.y / px) * px; sv3.applyMatrix4(sm4); sun.target.position.copy(sv3); sun.position.copy(sv3).addScaledVector(T.sun, 260); sun.target.updateMatrixWorld(); sun.updateMatrixWorld(); const h = Math.min(SR, SR * e + 45); if (sc.top !== h) { Object.assign(sc, { left: -SR, right: SR, bottom: -Math.max(h, SR * e + 20), top: h, near: 1, far: 620 }); sc.updateProjectionMatrix(); } }
  function setTime(k) {
    time = k; T = TIMES[k]; store.set('time2', k); U.uWet.value = T.wet; sky.render(T);
    U.uSunDir.value.copy(T.sun); U.uSunCol.value.copy(T.sunCol); U.uFogSun.value.copy(T.fogSun); U.uLamp.value.setRGB(.98, .92, .80).multiplyScalar(T.lamp * .82); U.uLit.value = T.lit; U.uGlow.value = T.glowK; U.uSign.value = T.sign;
    scene.fog.color.copy(T.fog); scene.fog.density = T.dens; city.bulb.color.setRGB(1, .97, .90).multiplyScalar(T.lamp ? 9 : .5);
    sun.color.copy(T.sunCol); sun.intensity = 1; beam.intensity = T.head; const hl = T.head ? 5 : .15; pm.head.emissiveIntensity = tm.head.emissiveIntensity = hl; tm.tail.emissiveIntensity = T.head ? .9 : .2;
    shadowBox(); renderer.shadowMap.needsUpdate = true;
    // 環境光: まず空だけ、次に街を含めて撮り直す
    scene.environment = null; envRT?.dispose(); envRT = pmrem.fromCubemap(sky.texture); scene.environment = envRT.texture; scene.environmentIntensity = T.env;
    const er = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }), ec = new THREE.CubeCamera(.5, 800, er); ec.children.forEach((c) => c.layers.enable(1)); ec.position.set(S.x, S.y + 7, S.z); scene.add(ec); const on = U.uRefOn.value; U.uRefOn.value = 0; car.root.visible = false; ec.update(renderer, scene); car.root.visible = true; scene.remove(ec); U.uRefOn.value = on; const old = envRT; envRT = pmrem.fromCubemap(er.texture); scene.environment = envRT.texture; old.dispose(); er.dispose();
    U.uCube.value = cubeRT.texture; cubeFace(); post.exposure = T.exp; document.querySelectorAll('[data-t]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.t === k));
  }

  // --- 車の状態 ---
  const AT = home?.at || [121.2, -53.8, 2.35], S = Object.assign({ x: AT[0], z: AT[1], yaw: AT[2], vx: 0, vz: 0, yr: 0, steer: 0, rpm: 800, gear: 1, km: 0, thr: 0, brk: 0, hb: 0, y: 0, pitch: 0, roll: 0, vy: 0, vp: 0, vr: 0, spin: 0, slip: 0, speed: 0, ax: 0, grade: 0 }, saved.car); S.y = groundY(S.x, S.z, saved.car ? S.y : undefined); S.w = undefined;
  function drive(dt, I) {
    const fx = -Math.sin(S.yaw), fz = -Math.cos(S.yaw), rx = -fz, rz = fx; let v = S.vx * fx + S.vz * fz, l = S.vx * rx + S.vz * rz; const av = Math.abs(v);
    S.thr = lerp(S.thr, I.gas, 1 - Math.exp(-dt * 7)); S.brk = lerp(S.brk, I.brake, 1 - Math.exp(-dt * 10)); S.hb = I.hand;
    const max = .56 / (1 + av * av * .02), tgt = I.steer * max; S.steer += clamp(tgt - S.steer, -dt * (I.steer ? 1 : 1.8), dt * (I.steer ? 1 : 1.8));
    let a = 0; const rev = v < 1 && S.brk > .1 && I.gas < .1; if (rev) { S.gear = -1; if (v > -7) a = -2.6 * S.brk; } else { if (S.gear < 0) S.gear = 1; a = -S.brk * 8.2 * Math.sign(v || 1) * Math.min(1, av); }
    // 無段変速: 回転数は踏み込みで決まり、速度とともに緩やかに上がる。止まるとエンジンも止まる
    const idle = av < .2 && S.thr < .04, er = idle ? 0 : S.thr < .04 && av < 4 ? 850 : 1050 + S.thr * 2700 + av * (18 + 42 * S.thr); S.rpm = lerp(S.rpm, Math.min(er, 5900), 1 - Math.exp(-dt * (idle ? 5 : 3.2)));
    if (S.gear > 0) a += S.thr * Math.min(3.5, 45 / Math.max(3, av)) * Math.min(1, .45 + av * .12);
    a -= (.10 + .22 * (1 - S.thr)) * clamp(v, -1, 1) + .00125 * v * av; if (S.hb) a -= 4.4 * clamp(v, -1, 1); if (av > .3 || I.gas > .05) a -= 9.8 * S.grade * (S.thr > .04 ? .55 : 1); v += a * dt; if (I.gas < .05 && !rev && Math.abs(v) < .12) v = 0;
    const under = 1 / (1 + av * av * .0011), want = -v / (AXF - AXR) * Math.tan(S.steer) * under * (S.hb && av > 4 ? 1.55 : 1); S.yr = lerp(S.yr, want, 1 - Math.exp(-dt * 9)); S.yaw += S.yr * dt;
    const grip = S.hb ? 1.5 : 7.5 / (1 + Math.max(0, Math.abs(l) - 1.6) * .5) * (S.thr > .9 && av < 6 ? .92 : 1); l *= Math.exp(-grip * dt); S.slip = clamp((Math.abs(l) - 1.1) * .4, 0, 1) + (S.brk > .9 && av > 9 ? .25 : 0);
    // 車の速度は世界座標で保つので、向きが変わると横滑りが生まれる
    const nfx = fx, nfz = fz; S.vx = nfx * v + rx * l; S.vz = nfz * v + rz * l; S.x += S.vx * dt; S.z += S.vz * dt; S.speed = v; S.km += av * dt / 1000; S.spin += v * dt / WR; S.ax = lerp(S.ax, a, .15); const lat = v * S.yr;
    hitTest();
    // 車高と傾き (4 輪の接地高さ + 荷重移動)
    const c = Math.cos(S.yaw), s = Math.sin(S.yaw), gy = (lx, lz) => groundY(S.x + lx * c + lz * s, S.z - lx * s + lz * c, S.y); const w = [gy(-TRACK, -AXF), gy(TRACK, -AXF), gy(-TRACK, -AXR), gy(TRACK, -AXR)]; S.w = w.map((h, i) => lerp(S.w?.[i] ?? h, h, 1 - Math.exp(-dt * 26)));
    S.grade = lerp(S.grade, clamp((w[0] + w[1] - w[2] - w[3]) / 2 / BASE, -.2, .2), 1 - Math.exp(-dt * 5)); const ty = (w[0] + w[1] + w[2] + w[3]) / 4, tp = (w[0] + w[1] - w[2] - w[3]) / 2 / BASE + S.ax * .005, tr = (w[1] + w[3] - w[0] - w[2]) / 2 / (2 * TRACK) - lat * .006; const sp = (x, vv, t, k, d) => { const A = (t - x) * k - vv * d; return vv + A * dt; };
    S.vy = sp(S.y, S.vy, ty, 190, 15); S.y += S.vy * dt; S.vp = sp(S.pitch, S.vp, tp, 120, 11); S.pitch += S.vp * dt; S.vr = sp(S.roll, S.vr, tr, 120, 11); S.roll += S.vr * dt;
  }
  let near = []; let nearT = 0;
  function hitTest() {
    if (--nearT < 0) { nearT = 8; near = collide.near(S.x, S.z, 8, S.y); }
    const was = S.ok && Math.hypot(S.ok[0] - S.x, S.ok[1] - S.z) < 3 ? S.ok : null;
    const fx = -Math.sin(S.yaw), fz = -Math.cos(S.yaw);
    const push = (nx, nz, d, o, soft) => { S.x += nx * d; S.z += nz * d; const vn = S.vx * nx + S.vz * nz; if (vn < 0) { const k = 1.25; S.vx -= vn * nx * k; S.vz -= vn * nz * k; const t = 1 - Math.min(.35, -vn * .02); S.vx *= t; S.vz *= t; S.yaw += clamp((fx * nz - fz * nx) * o * -vn * (soft ? .006 : .010), -.12, .12); S.vp += -vn * .03; S.vr += -vn * .02 * Math.sign(o); if (vn < -1.2) sound.hit(-vn); } };
    for (const o of [1.17, 0, -1.17]) { const x = () => S.x + fx * o, z = () => S.z + fz * o, r = .78;
      for (const b of near) { let px = b.x, pz = b.z, q = r + (b.r || .1); if (!b.r) { const ex = b.bx - b.ax, ez = b.bz - b.az, k = clamp(((x() - b.ax) * ex + (z() - b.az) * ez) / (ex * ex + ez * ez), 0, 1); px = b.ax + ex * k; pz = b.az + ez * k; } const dx = x() - px, dz = z() - pz, d = Math.hypot(dx, dz); if (d < q && d > 0) push(dx / d, dz / d, q - d, o, b.h < 2); }
      for (const k of traffic.cars) if (Math.abs(k.y - S.y) < 2.5) for (const e of [1.35, 0, -1.35]) { const dx = x() - (k.x - Math.sin(k.yaw) * e), dz = z() - (k.z - Math.cos(k.yaw) * e), d = Math.hypot(dx, dz); if (d < 1.56 && d > 0) { push(dx / d, dz / d, 1.56 - d, o); k.v *= .6; } }
const [ax, bx, az, bz] = D.lim, g = .4; if (x() < ax + g) push(1, 0, ax + g - x(), o); if (x() > bx - g) push(-1, 0, x() - bx + g, o); if (z() < az + g) push(0, 1, az + g - z(), o); if (z() > bz - g) push(0, -1, z() - bz + g, o); }
    // 隙間に挟まれて壁をすり抜けそうなら、直前の位置へ戻す
    if (was) { const c0 = -Math.sin(was[2]), s0 = -Math.cos(was[2]), c1 = -Math.sin(S.yaw), s1 = -Math.cos(S.yaw), side = (a, b, c, d, e, f) => (c - a) * (f - b) - (d - b) * (e - a);
      const cross = [1.17, 0, -1.17].some((o) => { const x0 = was[0] + c0 * o, z0 = was[1] + s0 * o, x1 = S.x + c1 * o, z1 = S.z + s1 * o; return near.some((b) => !b.r && b.h >= 2 && side(b.ax, b.az, b.bx, b.bz, x0, z0) * side(b.ax, b.az, b.bx, b.bz, x1, z1) < 0 && side(x0, z0, x1, z1, b.ax, b.az) * side(x0, z0, x1, z1, b.bx, b.bz) < 0); });
      if (cross) { [S.x, S.z, S.yaw] = was; S.vx = S.vz = S.yr = 0; } }
    S.ok = [S.x, S.z, S.yaw];
  }

  // --- 入力 ---
  const keys = new Set(), touch = { l: 0, r: 0, gas: 0, brake: 0 }; const map = { ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', Space: 'b', KeyH: 'h' }; let playing = false, view = 0, orbit = { a: 0, e: 0, t: 0 }, zoom = clamp(+store.get('zoom') || 1, .6, 1.8);
  // 「戻る」: 障害物も車もない、いちばん近い道路の上へ
  const spots = []; for (const [, l] of D.lines) for (let i = 0; i + 1 < l.length; i++) { const [x0, z0] = l[i], [x1, z1] = l[i + 1], L = Math.hypot(x1 - x0, z1 - z0); for (let t = 3; t < L - 2; t += 6) { const x = x0 + (x1 - x0) * t / L, z = z0 + (z1 - z0) * t / L; if (x > D.lim[0] + 12 && x < D.lim[1] - 12 && z > D.lim[2] + 12 && z < D.lim[3] - 12) spots.push([x, z, Math.atan2(-(x1 - x0), -(z1 - z0))]); } }
  const clearAt = ([x, z, a]) => { if (traffic.cars.some((c) => Math.hypot(c.x - x, c.z - z) < 8)) return false; for (const b of collide.near(x, z, 5, groundY(x, z))) for (const o of [-3, -1.5, 0, 1.5, 3]) { const px = x - Math.sin(a) * o, pz = z - Math.cos(a) * o; let qx = b.x, qz = b.z; if (!b.r) { const ex = b.bx - b.ax, ez = b.bz - b.az, k = clamp(((px - b.ax) * ex + (pz - b.az) * ez) / (ex * ex + ez * ez), 0, 1); qx = b.ax + ex * k; qz = b.az + ez * k; } if (Math.hypot(px - qx, pz - qz) < 1.4) return false; } return true; };
  const sound = new Sound(), reset = () => { const near = spots.map((p) => [Math.hypot(p[0] - S.x, p[1] - S.z), p]).sort((a, b) => a[0] - b[0]), hit = near.find(([, p]) => clearAt(p)); const [x, z, a] = hit ? hit[1] : AT; S.x = x; S.z = z; S.yaw = a + (Math.cos(a - S.yaw) < 0 ? Math.PI : 0); S.vx = S.vz = S.yr = S.steer = S.vy = S.roll = S.pitch = S.vr = S.vp = S.grade = 0; S.y = groundY(x, z); S.w = undefined; post.fresh = true; snap = true; }; let snap = true;
  addEventListener('keydown', (e) => { if (e.target.tagName === 'SELECT') return; if (map[e.code]) { keys.add(map[e.code]); if (playing || e.code !== 'Space') e.preventDefault(); } if (e.repeat) return; if (e.code === 'KeyC') setView(view + 1); if (e.code === 'KeyR') reset(); if (e.code === 'KeyT') setTime({ day: 'dusk', dusk: 'night', night: 'day' }[time]); if (e.code === 'KeyU') document.body.classList.toggle('clean'); if (e.code === 'KeyM') mute(); });
  addEventListener('keyup', (e) => keys.delete(map[e.code])); addEventListener('blur', () => keys.clear());
  const mute = () => { sound.on = !sound.on; $('mute').textContent = sound.on ? '音 入' : '音 切'; $('mute').setAttribute('aria-pressed', sound.on); };
  let drag = null; $('view').addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; $('view').setPointerCapture(e.pointerId); }); $('view').addEventListener('pointermove', (e) => { if (!drag) return; orbit.a -= (e.clientX - drag[0]) * .005; orbit.e = clamp(orbit.e + (e.clientY - drag[1]) * .004, -.25, 1.1); orbit.t = 2.5; drag = [e.clientX, e.clientY]; }); for (const k of ['pointerup', 'pointercancel']) $('view').addEventListener(k, () => { drag = null; });
  $('view').addEventListener('wheel', (e) => { e.preventDefault(); zoom = clamp(zoom * Math.exp(e.deltaY * .0008), .6, 1.8); store.set('zoom', zoom.toFixed(2)); }, { passive: false });
  document.querySelectorAll('[data-k]').forEach((b) => { const k = b.dataset.k; b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); touch[k] = 1; }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, () => { touch[k] = 0; }); b.addEventListener('contextmenu', (e) => e.preventDefault()); });
  if (mobile) document.body.classList.add('touch');
  document.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => { setTime(b.dataset.t); b.blur(); }));
  $('mute').addEventListener('click', (e) => { mute(); e.currentTarget.blur(); }); $('viewb').addEventListener('click', (e) => { setView(view + 1); e.currentTarget.blur(); }); $('resetb').addEventListener('click', (e) => { reset(); e.currentTarget.blur(); });
  const snapState = () => ({ car: S, time, playing }); $('q').addEventListener('change', (e) => { store.set('q', e.target.value); try { sessionStorage.setItem('drive.resume', JSON.stringify({ car: S, time })); } catch { /* 復元なし */ } location.reload(); });
  window.claude?.hot?.snapshot?.(snapState);

  // --- 画面サイズ ---
  let scale = 1, cw = 0, chh = 0; const resize = () => { cw = innerWidth; chh = innerHeight; const d = Math.min(devicePixelRatio || 1, 2); const k = Math.min(1, Math.sqrt(Q.px / (cw * chh * d * d))) * scale; const w = Math.max(320, Math.round(cw * d * k)), h = Math.max(180, Math.round(chh * d * k)); renderer.setPixelRatio(1); renderer.setSize(w, h, false); post.setSize(w, h); post.fresh = true; if (Q.ref) refRT.setSize(Math.round(w * Q.ref), Math.round(h * Q.ref)); U.uRes.value.set(w, h); cam.aspect = cw / chh; cam.updateProjectionMatrix(); post.qOut.material.uniforms.asp.value = cam.aspect; };
  addEventListener('resize', resize); resize();

  await step('光を回しています', 84); setTime(time);

  // --- カメラ ---
  // 酔いを避けるため、視野角・距離・見下ろす角度は速さで変えず、揺れも加えない。向きだけを、ゆっくり滑らかに車へ追従させる
  const FOV = 48, VIEWS = [[10.6, 3.5, 1.5], [6.2, 2.2, 1.2], [15.5, 5.2, 1.6]], NAMES = ['標準', '近め', '遠め', '真上']; let cyaw = S.yaw, cw_ = 0, cy = S.y, near1 = 1, tun = 0;
  // 車からカメラまでの間に建物の壁があれば、その手前まで寄せる
  const reach = (x, z) => { let k = 1; const dx = x - S.x, dz = z - S.z; for (const b of collide.near((x + S.x) / 2, (z + S.z) / 2, 9, S.y + 1)) { if (b.r || b.h < 2) continue; const ex = b.bx - b.ax, ez = b.bz - b.az, d = dx * ez - dz * ex; if (Math.abs(d) < 1e-6) continue; const t = ((b.ax - S.x) * ez - (b.az - S.z) * ex) / d, u = ((b.ax - S.x) * dz - (b.az - S.z) * dx) / d; if (t > 0 && t < k + .06 && u >= -.02 && u <= 1.02) k = Math.max(.3, t - .06); } return k; };
  const setView = (v) => { view = v % 4; store.set('view', view); $('viewb').textContent = '視点 ' + NAMES[view]; snap = true; post.fresh = true; }; setView(+store.get('view') || 0);
  function camera(dt) {
    let a, D = 6.6, H = 1.25, Y = .88, ahead = 0, e = 0;
    if (snap) { cyaw = S.yaw; cw_ = 0; cy = S.y; }
    if (!playing) { a = S.yaw + 2.45; cam.fov = cw < chh ? 58 : 38; } else {
      // 小さな向きの変化 (約 5 度) には動かず、回る速さは毎秒 26 度まで。車が大きく横を向いたときだけ速める
      const w = 2, q = Math.atan2(Math.sin(S.yaw - cyaw), Math.cos(S.yaw - cyaw)), aq = Math.abs(q), d = Math.sign(q) * (aq < .18 ? aq * aq / .36 : aq - .09), lim = .45 + Math.max(0, aq - 1.1) * 1.2;
      cw_ += clamp(clamp(cw_ + (d * w * w - cw_ * 2 * w) * dt, -lim, lim) - cw_, -1.2 * dt, 1.2 * dt); cyaw += cw_ * dt;
      if (!drag) { orbit.t -= dt; if (orbit.t < 0 && Math.abs(S.speed) > 1) { const k = 1 - Math.exp(-dt * 1.6); orbit.a -= orbit.a * k; orbit.e -= orbit.e * k; } }
      [D, H, Y] = VIEWS[Math.min(view, 2)]; D *= zoom; H = Y + (H - Y) * zoom; ahead = 4; a = cyaw + orbit.a; e = orbit.e; cam.fov = cw < chh ? FOV + 14 : FOV;
    }
    cy += (S.y - cy) * (1 - Math.exp(-dt * 4));
    if (playing && view === 3) { // 真上: 北を上に固定し、視点はまったく回らない
      const h = 44 * zoom; cam.position.set(S.x, cy + h, S.z + h * .2); cam.rotation.set(-Math.atan2(h, h * .2), 0, 0, 'YXZ'); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); snap = false; tun = 0; post.qOut.material.uniforms.tun.value = 0; return;
    }
    const dc = Math.cos(e) * D, up = H - Y + Math.sin(e) * D, sa = Math.sin(a), ca = Math.cos(a);
    const k = reach(S.x + sa * dc, S.z + ca * dc); near1 = snap ? k : near1 + (k - near1) * (1 - Math.exp(-dt * (k < near1 ? 9 : 1.2))); snap = false;
    const x = S.x + sa * dc * near1, z = S.z + ca * dc * near1; cam.position.set(x, Math.max(cy + Y + up * near1, .5 + groundY(x, z, S.y + 1)), z);
    cam.rotation.set(-Math.atan2(up, dc + ahead), a, 0, 'YXZ'); if (!playing && cw > 860) cam.rotateY(.13); if (!playing && cw <= 860) cam.rotateX(-.12); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    // 視点が回っている間だけ画面の端を暗くし、流れる景色を減らす
    tun += ((playing ? Math.min(.85, Math.max(0, Math.abs(cw_) - .05) * 2.6) : 0) - tun) * (1 - Math.exp(-dt * 4)); post.qOut.material.uniforms.tun.value = tun;
  }
  // 路面反射: 車の前方の路面を平面とみなし、その裏側から見た像を描く。平面より下のものは切り取る
  const pn = new THREE.Vector3(0, 1, 0), pn2 = new THREE.Vector3(), vx = new THREE.Vector3(), vy = new THREE.Vector3(), vz = new THREE.Vector3(), mm = new THREE.Matrix4(), cl = new THREE.Plane(), c4 = new THREE.Vector4(), q4 = new THREE.Vector4(); let pfresh = true;
  function mirror() {
    const fx = -Math.sin(S.yaw), fz = -Math.cos(S.yaw), k = onDeck(S.x, S.z, S.y) ? 'd' : 'g', h = (o, l) => field(k, S.x + fx * o - fz * l, S.z + fz * o + fx * l), y0 = field(k, S.x, S.z), gf = (h(9, 0) - h(-5, 0)) / 14, gl = (h(2, 2.5) - h(2, -2.5)) / 5;
    pn2.set(-(gf * fx - gl * fz), 1, -(gf * fz + gl * fx)).normalize(); pn.lerp(pn2, post.fresh || pfresh ? 1 : .15).normalize(); pfresh = false; const d = -(pn.x * S.x + pn.y * y0 + pn.z * S.z); U.uPl.value.set(pn.x, pn.y, pn.z, d);
    const e = cam.position, t = 2 * (e.dot(pn) + d); mir.position.copy(e).addScaledVector(pn, -t); cam.matrixWorld.extractBasis(vx, vy, vz); for (const v of [vx, vy, vz]) v.addScaledVector(pn, -2 * v.dot(pn)); vy.negate(); mm.makeBasis(vx, vy, vz); mir.quaternion.setFromRotationMatrix(mm);
    mir.fov = cam.fov; mir.aspect = cam.aspect; mir.updateProjectionMatrix(); mir.updateMatrixWorld(); cl.set(pn, d - .02).applyMatrix4(mir.matrixWorldInverse); c4.set(cl.normal.x, cl.normal.y, cl.normal.z, cl.constant); const p = mir.projectionMatrix.elements;
    if (cl.constant < -.05) { q4.set((Math.sign(c4.x) + p[8]) / p[0], (Math.sign(c4.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]); c4.multiplyScalar(2 / c4.dot(q4)); p[2] = c4.x; p[6] = c4.y; p[10] = c4.z + 1; p[14] = c4.w; mir.projectionMatrixInverse.copy(mir.projectionMatrix).invert(); }
    U.uRefOn.value = 0; renderer.setRenderTarget(refRT); renderer.clear(); renderer.render(scene, mir); U.uRefOn.value = 1;
  }

  // --- 計器 ---
  const chart = document.createElement('canvas'); { const [a, b, c, d] = D.box; chart.width = b - a; chart.height = d - c; const g = chart.getContext('2d'); g.translate(-a, -c); g.fillStyle = 'rgba(120,150,170,.45)'; for (const p of [...D.rail, ...D.motoG, ...D.mdeck]) { g.beginPath(); for (const r of p) { r.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.closePath(); } g.fill('evenodd'); } g.strokeStyle = 'rgba(235,242,246,.8)'; g.lineCap = 'round'; for (const [k, l] of D.lines) { g.lineWidth = k > 1 ? 9 : 4; g.beginPath(); l.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.stroke(); } g.fillStyle = '#e4401f'; g.beginPath(); g.arc(0, 0, 11, 0, 7); g.fill(); }
  const mc = $('map').getContext('2d'); const needle = $('needle'), spd = $('spd'), gear = $('gear'), odo = $('odo'); let hudT = 0;
  $('ticks').innerHTML = Array.from({ length: 37 }, (_, i) => { const a = -132 + i * 264 / 36, M = i % 4 === 0; return `<line x1="100" y1="${M ? 12 : 13}" x2="100" y2="${M ? 25 : 19}" stroke-width="${M ? 2.4 : 1.1}" transform="rotate(${a} 100 100)"/>` + (M ? `<text x="${100 + 64 * Math.sin(a * Math.PI / 180)}" y="${104 - 64 * Math.cos(a * Math.PI / 180)}">${i * 5}</text>` : ''); }).join('');
  // 行き先: 地図に印と方向、実際の場所に目印を出す
  let dest = null; const pin = new THREE.Group(), pinM = new THREE.MeshBasicMaterial({ color: 0xff3a1c, transparent: true, opacity: .85 }); pin.add(new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.6, 20).rotateX(Math.PI).translate(0, 7, 0), pinM), new THREE.Mesh(new THREE.TorusGeometry(2.2, .1, 8, 40).rotateX(Math.PI / 2).translate(0, .25, 0), pinM)); pin.visible = false; scene.add(pin);
  const goals = [['幕張本郷駅', -112, -2], ...D.places.map((p) => (home && p[0] === home.name ? [home.label, home.at[0], home.at[1]] : p))]; if (home) goals.sort((a, b) => (b[0] === home.label) - (a[0] === home.label)); $('dest').innerHTML = '<option value="">行き先なし</option>' + goals.map((g, i) => `<option value="${i}">${g[0]}</option>`).join('');
  const setDest = (i) => { dest = goals[i] || null; $('dest').value = dest ? i : ''; pin.visible = !!dest; $('way').hidden = !dest; if (dest) pin.position.set(dest[1], groundY(dest[1], dest[2]), dest[2]); }; $('dest').addEventListener('change', (e) => { setDest(e.target.value === '' ? -1 : +e.target.value); e.target.blur(); });
  function hud(dt) { const k = Math.abs(S.speed) * 3.6; needle.setAttribute('transform', `rotate(${-132 + Math.min(182, k) * 264 / 180} 100 100)`); if ((hudT -= dt) > 0) return; hudT = .09; spd.textContent = Math.round(k); gear.textContent = S.gear < 0 ? 'R' : k < 1 && S.thr < .05 ? 'P' : 'D'; odo.textContent = S.km.toFixed(1) + ' km';
    const s = 132, m = .30, X = (v) => s / 2 + (v - S.x) * m, Y = (v) => s / 2 + (v - S.z) * m; mc.setTransform(2, 0, 0, 2, 0, 0); mc.clearRect(0, 0, s, s); mc.drawImage(chart, X(D.box[0]), Y(D.box[2]), (D.box[1] - D.box[0]) * m, (D.box[3] - D.box[2]) * m); mc.fillStyle = '#9fd0ff'; for (const c of traffic.cars) mc.fillRect(X(c.x) - 1.5, Y(c.z) - 1.5, 3, 3);
    if (dest) { const dx = dest[1] - S.x, dz = dest[2] - S.z, l = Math.hypot(dx, dz), k = Math.min(1, 58 / (l * m || 1)); mc.fillStyle = mc.strokeStyle = '#ff5a36'; mc.lineWidth = 1.5; mc.setLineDash([3, 3]); mc.beginPath(); mc.moveTo(s / 2, s / 2); mc.lineTo(s / 2 + dx * m * k, s / 2 + dz * m * k); mc.stroke(); mc.setLineDash([]); mc.beginPath(); mc.arc(s / 2 + dx * m * k, s / 2 + dz * m * k, 4.5, 0, 7); mc.fill(); $('way').textContent = l < 18 ? `${dest[0]} に到着` : `${dest[0]} まで ${l < 1000 ? Math.round(l / 10) * 10 + ' m' : (l / 1000).toFixed(1) + ' km'}`; }
    mc.save(); mc.translate(s / 2, s / 2); mc.rotate(-S.yaw); mc.fillStyle = '#e4401f'; mc.beginPath(); mc.moveTo(0, -7); mc.lineTo(4.6, 5); mc.lineTo(0, 2.6); mc.lineTo(-4.6, 5); mc.fill(); mc.restore(); }

  // --- ループ ---
  let last = 0, sdt = 1 / 60, t = 0, fr = 0, acc = 0, cnt = 0, hold = 0;
  function sim(dt) {
    const pad = navigator.getGamepads?.()?.[0], ax = pad ? pad.axes[0] : 0; const I = playing ? { gas: Math.max(keys.has('u') ? 1 : 0, touch.gas, pad?.buttons[7]?.value || 0), brake: Math.max(keys.has('d') ? 1 : 0, touch.brake, pad?.buttons[6]?.value || 0), steer: clamp((keys.has('r') || touch.r ? 1 : 0) - (keys.has('l') || touch.l ? 1 : 0) + (Math.abs(ax) > .12 ? ax : 0), -1, 1), hand: keys.has('b') || pad?.buttons[0]?.pressed ? 1 : 0 } : { gas: 0, brake: 0, steer: 0, hand: 1 };
    const n = Math.max(1, Math.ceil(dt / .0125)); for (let i = 0; i < n; i++) drive(dt / n, I); city.updateSignals(t); city.updateTrains(dt); traffic.update(dt, t, S); sound.update(S.rpm, S.thr, Math.abs(S.speed), S.slip, keys.has('h') && playing);
    car.root.position.set(S.x, 0, S.z); car.root.rotation.y = S.yaw; car.body.position.y = S.y; car.body.rotation.set(S.pitch, 0, S.roll); car.wheels.forEach((w, i) => { w.st.position.y = WR + S.w[i]; w.st.rotation.y = i < 2 ? -S.steer : 0; w.sp.rotation.x = -S.spin; }); blob.position.set(S.x, S.y, S.z); blob.rotation.set(Math.atan(S.grade), S.yaw, 0, 'YXZ'); pm.tail.emissiveIntensity = (S.brk > .1 || (playing && S.hb)) && S.gear > 0 ? 4 : T.head ? .9 : .2;
  }
  function draw(dt) {
    if (fr % 12 === 0 || post.fresh) city.updateCull(S.x, S.z); if (pin.visible) pin.children[0].position.y = Math.sin(t * 2) * .3; fr++; U.uTime.value = t; if (fr % Q.shN === 0) { shadowBox(); renderer.shadowMap.needsUpdate = true; }
    if (Q.cube && fr % Q.cube === 0) cubeFace((fr / Q.cube) % 6); if (Q.ref) mirror(); post.render(scene, cam, t, dt);
  }
  function frame(now) {
    requestAnimationFrame(frame); if (window.__manual) return; const raw = (now - last) / 1000; last = now; sdt += (clamp(raw, .004, .05) - sdt) * .15; const dt = sdt; t += dt; sim(dt); camera(dt, t); draw(dt); hud(dt);
    // 負荷に応じて解像度を自動調整
    if (raw < .3 && document.visibilityState === 'visible') { acc += raw; cnt++; } if (cnt >= 45) { const ms = acc / cnt * 1000; acc = cnt = 0; $('fps').textContent = Math.round(1000 / ms); hold--; if (hold < 0) { if (ms > 21 && scale > .5) { scale = Math.max(.5, scale * (ms > 32 ? .8 : .9)); hold = 2; resize(); } else if (ms < 12 && scale < 1) { scale = Math.min(1, scale * 1.07); hold = 5; resize(); } } }
  }
  await step('暖機運転中', 95);
  sim(.016); camera(.016, 0); draw(.016); hud(1);
  const go = () => { playing = true; sound.start(); snap = false; cyaw = S.yaw; post.fresh = true; document.body.classList.add('play'); $('start').blur(); };
  $('start').addEventListener('click', go); $('start').disabled = false; document.body.classList.add('ready'); if (saved.playing) go();
  window.__drive = { S, sim: (d) => { t += d; sim(d); camera(d, t); }, draw, setTime, go, hud, set view(v) { setView(v); }, orbit, renderer, setDest, groundY, snap: () => { S.y = groundY(S.x, S.z); S.w = undefined; S.vy = S.roll = S.pitch = S.vr = S.vp = 0; snap = true; post.fresh = true; }, scale: (v) => { scale = v; resize(); }, traffic, keys, cam, scene, post, city };
  requestAnimationFrame((n) => { last = n; frame(n); });
}
const fail = (e) => { console.error(e); document.body.classList.add('failed'); $('load').textContent = '3D の起動に失敗しました。ブラウザのハードウェア アクセラレーションを有効にして、再読み込みしてください。'; };
let resume = {}; try { resume = JSON.parse(sessionStorage.getItem('drive.resume') || '{}'); sessionStorage.removeItem('drive.resume'); } catch { /* 初回 */ }
const begin = (d) => boot({ ...resume, ...(d || {}) }).catch(fail);
if (window.claude?.hot?.ready) window.claude.hot.ready(begin); else begin(window.claude?.hot?.data);
