// 実在の道路網に沿った周回路を、信号と車間を守って走る周囲の車 (左側通行)
import * as THREE from 'three';
import { rng } from './common.js';
import { WHEELS, WR } from './car.js';
import { layerY } from './town.js';

const PAINT = [0x1d3b63, 0xb9b3a4, 0x7b1f1a, 0x2e4a3a, 0xd6a21e, 0x23262a, 0xe6e1d3, 0x4f7d8c, 0x8a5a33, 0xd9ddda], GAP = 2.5;

export function makeTraffic(scene, geo, mat, count, blob, routes, town) {
  const R = rng(42), M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), one = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3();
  const inst = (g, m, n, cast) => { const k = new THREE.InstancedMesh(g, m, n); k.castShadow = cast; k.receiveShadow = cast; k.frustumCulled = false; k.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(k); return k; };
  const parts = ['paint', 'paint2', 'chrome', 'dark', 'seat', 'head', 'tail', 'amber', 'plate', 'glass'].map((k) => { const m = inst(geo[k], mat[k], count, k !== 'glass' && k !== 'chrome' && k !== 'seat'); if (k === 'glass') m.renderOrder = 4; return m; });
  const wh = [['tire', 'tire'], ['white', 'white'], ['hub', 'chrome']].map(([g, m]) => inst(geo[g], mat[m], count * 4, g === 'tire'));
  const c = new THREE.Color(); for (let i = 0; i < count; i++) parts[0].setColorAt(i, c.set(PAINT[i % PAINT.length]));
  const blobs = inst(blob.geometry, blob.material, count, false); blobs.layers.set(1);
  // 各周回路: 点の間隔は約 GAP。信号の停止位置を探しておく
  const paths = routes.map((p) => {
    const n = p.length, stops = [], dir = (i) => { const a = p[(i + n - 1) % n], b = p[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    town.sig.forEach((s) => { let best = null; for (let i = 0; i < n; i++) { const d = Math.hypot(p[i][0] - s.ax, p[i][1] - s.az); if (d < 5) { const u = dir(i); if (u[0] * s.ux + u[1] * s.uz > .7 && (!best || d < best[0])) best = [d, i]; } } if (best) stops.push([best[1] * GAP - 3.2, s]); });
    const turn = p.map((_, i) => { const a = dir(i), b = dir((i + 3) % n); return Math.abs(a[0] * b[1] - a[1] * b[0]); }); return { p, n, L: n * GAP, stops, turn };
  });
  const at = (r, s) => { s = ((s % r.L) + r.L) % r.L; const k = s / GAP, i = Math.floor(k) % r.n, f = k - Math.floor(k), a = r.p[i], b = r.p[(i + 1) % r.n], x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f, ya = layerY(x, z, a[2]); return [x, z, a[2] === b[2] ? ya : ya + (layerY(x, z, b[2]) - ya) * f]; };
  const cars = Array.from({ length: count }, (_, i) => { const r = paths[i % paths.length], k = { r, s: (Math.floor(i / paths.length) + R() * .5) * r.L / Math.ceil(count / paths.length), v: 6, top: 8.5 + R() * 3, x: 0, z: 0, yaw: 0, roll: 0, wait: 0 }; place(k); return k; });
  function place(k) { const a = at(k.r, k.s - 1.6), b = at(k.r, k.s + 1.6); k.x = (a[0] + b[0]) / 2; k.z = (a[1] + b[1]) / 2; k.yaw = Math.atan2(-(b[0] - a[0]), -(b[1] - a[1])); k.y = (a[2] + b[2]) / 2; k.pitch = Math.atan2(b[2] - a[2], 3.2); }
  return {
    cars,
    update(dt, t, player) {
      let v = 0; cars.forEach((k, i) => {
        let target = k.top; const i0 = Math.floor(k.s / GAP); for (let j = 0; j < 7; j++) target = Math.min(target, Math.max(3.4, 13 - 24 * k.r.turn[(i0 + j + k.r.n) % k.r.n] + j * 1.2));
        const others = k.wait < 8 ? cars.filter((o, j) => j !== i && Math.abs(o.x - k.x) < 28 && Math.abs(o.z - k.z) < 28 && Math.abs(o.y - k.y) < 3) : []; if (Math.abs(player.x - k.x) < 28 && Math.abs(player.z - k.z) < 28 && Math.abs(player.y - k.y) < 3) others.push(player);
        if (others.length) for (let d = 4; d < 25; d += 2) { const p = at(k.r, k.s + d); if (others.some((o) => { const e = Math.hypot(o.x - p[0], o.z - p[1]); return e < 2.2 && Math.hypot(o.x - k.x, o.z - k.z) > 1; })) { target = Math.min(target, Math.max(0, (d - 5.2) * .8)); break; } }
        let red = false; for (const [s, g] of k.r.stops) { let d = s - k.s; d = ((d % k.r.L) + k.r.L) % k.r.L; const c = d < 32 ? town.signal(g, t) : 0; if (c && (c === 2 || d > k.v * 1.1)) { target = Math.min(target, d < .8 ? 0 : d * .6); red = true; } }
        k.wait = !red && k.v < .3 && target < .3 ? k.wait + dt : k.wait > 8 && k.wait < 11 ? k.wait + dt : 0; k.v = Math.max(0, k.v + Math.max(-7 * dt, Math.min(2.3 * dt, target - k.v))); k.s = (k.s + k.v * dt) % k.r.L; place(k); k.roll += k.v * dt / WR;
        if (Math.hypot(k.x - player.x, k.z - player.z) > 380) return; const n = v++; // 近くの車だけ描く
        parts[0].setColorAt(n, c.set(PAINT[i % PAINT.length])); E.set(k.pitch, k.yaw, 0); M.compose(pos.set(k.x, k.y, k.z), Q.setFromEuler(E), one); parts.forEach((p) => p.setMatrixAt(n, M)); blobs.setMatrixAt(n, M);
        WHEELS.forEach(([x, s], j) => { E.set(-k.roll, 0, 0); M2.compose(pos.set(x, WR, -s), Q.setFromEuler(E), one).premultiply(M); wh.forEach((w) => w.setMatrixAt(n * 4 + j, M2)); });
      });
      for (const p of [...parts, blobs]) { p.count = v; p.instanceMatrix.needsUpdate = true; } for (const p of wh) { p.count = v * 4; p.instanceMatrix.needsUpdate = true; } parts[0].instanceColor.needsUpdate = true;
    },
  };
}
