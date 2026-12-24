// 実在の道路網に沿った周回路を、信号と車間を守って走る周囲の車 (左側通行)
import * as THREE from 'three';
import { rng } from './common.js';
import { wheelsOf } from './car.js';
import { layerY } from './town.js';

const GAP = 2.5, MIXK = [0, 1, 2, 0, 3, 1, 2, 4, 0, 1, 3, 2]; // 車種の並び (軽、小型、ミニバン、SUV、タクシー)

export function makeTraffic(scene, geo, mat, count, blob, routes, town) {
  const R = rng(42), M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), one = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3();
  const inst = (g, m, n, cast) => { const k = new THREE.InstancedMesh(g, m, n); k.castShadow = cast; k.receiveShadow = cast; k.frustumCulled = false; k.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(k); return k; };
  const kind = (i) => MIXK[i % MIXK.length], c = new THREE.Color();
  const sets = geo.map((g, t) => { const n = Array.from({ length: count }, (_, i) => i).filter((i) => kind(i) === t).length; const parts = ['paint', 'trim', 'head', 'tail', 'glass'].map((k) => { const m = inst(g[k], mat[k], n, k === 'paint' || k === 'trim'); if (k === 'glass') m.renderOrder = 4; return m; }); for (let i = 0; i < n; i++) parts[0].setColorAt(i, c.set(0xffffff)); return { P: g.P, W: wheelsOf(g.P), parts, wheel: inst(g.wheel, mat.wheel, n * 4, true), n: 0 }; });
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
      let v = 0; for (const t of sets) t.n = 0; cars.forEach((k, i) => {
        let target = k.top; const i0 = Math.floor(k.s / GAP); for (let j = 0; j < 7; j++) target = Math.min(target, Math.max(3.4, 13 - 24 * k.r.turn[(i0 + j + k.r.n) % k.r.n] + j * 1.2));
        const others = k.wait < 8 ? cars.filter((o, j) => j !== i && Math.abs(o.x - k.x) < 28 && Math.abs(o.z - k.z) < 28 && Math.abs(o.y - k.y) < 3) : []; if (Math.abs(player.x - k.x) < 28 && Math.abs(player.z - k.z) < 28 && Math.abs(player.y - k.y) < 3) others.push(player);
        if (others.length) for (let d = 4; d < 25; d += 2) { const p = at(k.r, k.s + d); if (others.some((o) => { const e = Math.hypot(o.x - p[0], o.z - p[1]); return e < 2.2 && Math.hypot(o.x - k.x, o.z - k.z) > 1; })) { target = Math.min(target, Math.max(0, (d - 5.2) * .8)); break; } }
        let red = false; for (const [s, g] of k.r.stops) { let d = s - k.s; d = ((d % k.r.L) + k.r.L) % k.r.L; const c = d < 32 ? town.signal(g, t) : 0; if (c && (c === 2 || d > k.v * 1.1)) { target = Math.min(target, d < .8 ? 0 : d * .6); red = true; } }
        k.wait = !red && k.v < .3 && target < .3 ? k.wait + dt : k.wait > 8 && k.wait < 11 ? k.wait + dt : 0; k.v = Math.max(0, k.v + Math.max(-7 * dt, Math.min(2.3 * dt, target - k.v))); k.s = (k.s + k.v * dt) % k.r.L; place(k); const T = sets[kind(i)]; k.roll += k.v * dt / T.P.R;
        if (Math.hypot(k.x - player.x, k.z - player.z) > 380) return; const n = T.n++; // 近くの車だけ描く
        T.parts[0].setColorAt(n, c.set(T.P.paint[(i * 7 + (i >> 2)) % T.P.paint.length])); E.set(k.pitch, k.yaw, 0); M.compose(pos.set(k.x, k.y, k.z), Q.setFromEuler(E), one); T.parts.forEach((p) => p.setMatrixAt(n, M)); blobs.setMatrixAt(v++, M2.makeScale(1, 1, T.P.L / 1.9).premultiply(M));
        T.W.forEach(([x, s], j) => { E.set(-k.roll, 0, 0); M2.compose(pos.set(x, T.P.R, -s), Q.setFromEuler(E), one).premultiply(M); T.wheel.setMatrixAt(n * 4 + j, M2); });
      });
      blobs.count = v; blobs.instanceMatrix.needsUpdate = true; for (const t of sets) { for (const p of t.parts) { p.count = t.n; p.instanceMatrix.needsUpdate = true; } t.wheel.count = t.n * 4; t.wheel.instanceMatrix.needsUpdate = true; t.parts[0].instanceColor.needsUpdate = true; }
    },
  };
}
