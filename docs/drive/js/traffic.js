// 信号と車間を守って走る周囲の車 (左側通行)
import * as THREE from 'three';
import { P, N, RH, rng } from './common.js';
import { WHEELS, WR } from './car.js';

const PAINT = [0x1d3b63, 0xb9b3a4, 0x7b1f1a, 0x2e4a3a, 0xd6a21e, 0x23262a, 0xe6e1d3, 0x4f7d8c, 0x8a5a33, 0xd9ddda];

export function makeTraffic(scene, geo, mat, count, blob) {
  const R = rng(42), M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), one = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3();
  const inst = (g, m, n, cast) => { const k = new THREE.InstancedMesh(g, m, n); k.castShadow = cast; k.receiveShadow = cast; k.frustumCulled = false; k.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(k); return k; };
  const parts = ['paint', 'paint2', 'chrome', 'dark', 'seat', 'head', 'tail', 'amber', 'plate', 'glass'].map((k) => { const m = inst(geo[k], mat[k], count, k !== 'glass' && k !== 'chrome' && k !== 'seat'); if (k === 'glass') m.renderOrder = 4; return m; });
  const wh = [['tire', 'tire'], ['white', 'white'], ['hub', 'chrome']].map(([g, m]) => inst(geo[g], mat[m], count * 4, g === 'tire'));
  const c = new THREE.Color(); for (let i = 0; i < count; i++) parts[0].setColorAt(i, c.set(PAINT[i % PAINT.length]));
  const blobs = inst(blob.geometry, blob.material, count, false); blobs.layers.set(1);
  const lanePos = (ax, idx, s, lane) => { const f = ax ? [s, 0] : [0, s]; const o = lane ? 5 : 1.75; return ax ? { f, line: idx * P + -f[0] * o } : { f, line: idx * P + f[1] * o }; };
  const ok = (i) => i >= -N && i <= N;
  const cars = [];
  // 車は「道路 ax/idx を向き s で走り、次の交差点 next へ」という状態を持つ
  for (let i = 0; i < count; i++) {
    const ax = i % 2, idx = Math.floor(R() * 5) - 2, s = R() < .5 ? 1 : -1, seg = Math.floor(R() * 4) - 2, lane = i % 3 ? 1 : 0;
    cars.push({ ax, idx, s, next: s > 0 ? seg + 1 : seg, lane, t: (seg + .3 + R() * .4) * P, v: 6, top: 9 + R() * 4, turn: null, x: 0, z: 0, yaw: 0, roll: 0, wait: 0, steer: 0 });
    place(cars[i]);
  }
  function place(k) { const { f, line } = lanePos(k.ax, k.idx, k.s, k.lane); k.x = k.ax ? k.t : line; k.z = k.ax ? line : k.t; k.yaw = Math.atan2(-f[0], -f[1]); k.f = f; }
  function plan(k) { // 交差点でどちらへ行くか
    const opts = [], cont = k.next + k.s; if (ok(cont)) opts.push('S', 'S');
    const f = k.f, L = k.ax ? -f[0] : f[1]; // 左折後の進行符号 (左 = (fz,-fx))
    if (ok(k.idx + L)) opts.push('L'); if (ok(k.idx - L)) opts.push('R');
    let c = opts[Math.floor(R() * opts.length)]; const want = c === 'L' ? 1 : c === 'R' ? 0 : k.lane; if (want !== k.lane && opts.includes('S')) c = 'S';
    if (c === 'S') return null;
    const s2 = c === 'L' ? L : -L, a = { x: k.x, z: k.z }, t = lanePos(1 - k.ax, k.next, s2, want), cc = k.idx * P + s2 * (RH + 1.5);
    const b = k.ax ? { x: t.line, z: cc } : { x: cc, z: t.line }, q = k.ax ? { x: t.line, z: a.z } : { x: a.x, z: t.line };
    const len = Math.hypot(b.x - a.x, b.z - a.z) * 1.12; return { a, b, q, len, u: 0, ax: 1 - k.ax, idx: k.next, s: s2, lane: want, next: k.idx + s2 };
  }
  return {
    cars,
    update(dt, sig, player) {
      cars.forEach((k, i) => {
        const fx = -Math.sin(k.yaw), fz = -Math.cos(k.yaw); let target = k.turn ? 5.5 : k.top;
        // 前方の車
        const see = (ox, oz, ov) => { const dx = ox - k.x, dz = oz - k.z, a = dx * fx + dz * fz, b = Math.abs(dx * fz - dz * fx); if (a > 0 && a < 26 && b < 1.7 + a * .02) target = Math.min(target, Math.max(0, (a - 6.4) * .8 + Math.max(0, ov) * .5)); };
        if (k.wait < 9) cars.forEach((o, j) => { if (j !== i) see(o.x, o.z, o.v * Math.cos(o.yaw - k.yaw)); });
        see(player.x, player.z, player.speed * Math.cos(player.yaw - k.yaw));
        if (!k.turn) { const d = (k.next * P - k.t) * k.s - (RH + 10.6), g = k.ax ? sig.ew : sig.ns; if (g !== 0 && d > -.6 && (g === 2 || d > k.v * 1.1)) target = Math.min(target, Math.max(0, d * .7)); }
        k.wait = k.v < .3 && target < .3 ? k.wait + dt : 0; const stopRed = !k.turn && (k.ax ? sig.ew : sig.ns) !== 0; if (stopRed) k.wait = 0;
        k.brake = target < k.v - .4 || k.v < .3; k.v += Math.max(-7 * dt, Math.min(2.3 * dt, target - k.v)); if (k.v < 0) k.v = 0; const step = k.v * dt;
        if (k.turn) {
          const t = k.turn; t.u = Math.min(1, t.u + step / t.len); const u = t.u, w = 1 - u; k.x = w * w * t.a.x + 2 * w * u * t.q.x + u * u * t.b.x; k.z = w * w * t.a.z + 2 * w * u * t.q.z + u * u * t.b.z;
          const dx = 2 * w * (t.q.x - t.a.x) + 2 * u * (t.b.x - t.q.x), dz = 2 * w * (t.q.z - t.a.z) + 2 * u * (t.b.z - t.q.z); k.yaw = Math.atan2(-dx, -dz);
          if (u >= 1) { Object.assign(k, { ax: t.ax, idx: t.idx, s: t.s, lane: t.lane, next: t.next, turn: null }); k.t = k.ax ? k.x : k.z; place(k); }
        } else { const d0 = (k.next * P - k.t) * k.s; k.t += step * k.s; place(k); const d1 = (k.next * P - k.t) * k.s; if (d0 > RH + 1 && d1 <= RH + 1) { k.turn = plan(k); if (!k.turn) k.next += k.s; } }
        k.roll += k.v * dt / WR;
        E.set(0, k.yaw, 0); Q.setFromEuler(E); M.compose(pos.set(k.x, 0, k.z), Q, one); parts.forEach((p) => p.setMatrixAt(i, M)); blobs.setMatrixAt(i, M);
        WHEELS.forEach(([x, s], j) => { E.set(-k.roll, 0, 0); M2.compose(pos.set(x, WR, -s), Q.setFromEuler(E), one).premultiply(M); wh.forEach((w) => w.setMatrixAt(i * 4 + j, M2)); });
      });
      for (const p of [...parts, ...wh, blobs]) p.instanceMatrix.needsUpdate = true;
    },
  };
}
