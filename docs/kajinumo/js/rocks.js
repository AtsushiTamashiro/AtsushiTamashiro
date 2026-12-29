// 琉球石灰岩。割れ面、稜線、雨水の溝、溶けた穴、波が削ったくびれを順に刻む
import * as THREE from '../vendor/three.module.min.js';
import { nearSite } from './houses.js';
import { rng, lerp, clamp, smooth, ground, inland, slope, shade, sandAt, pathX } from './land.js';

const hs = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function n3(x, y, z) { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), s = t => t * t * (3 - 2 * t), u = s(x - X), v = s(y - Y), w = s(z - Z), g = (i, j, k) => hs(X + i, Y + j, Z + k);
  return lerp(lerp(lerp(g(0, 0, 0), g(1, 0, 0), u), lerp(g(0, 1, 0), g(1, 1, 0), u), v), lerp(lerp(g(0, 0, 1), g(1, 0, 1), u), lerp(g(0, 1, 1), g(1, 1, 1), u), v), w); }
function cell(x, y, z) { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let m = 9; for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const a = X + i, b = Y + j, c = Z + k, p = a + hs(a, b, c) - x, q = b + hs(b + 9, c, a) - y, r = c + hs(c, a + 5, b) - z; m = Math.min(m, p * p + q * q + r * r); } return Math.sqrt(m); }
const smin = (a, b, k) => { const h = clamp(.5 + .5 * (b - a) / k); return lerp(b, a, h) - k * h * (1 - h); };

function build(parts, det) {
  const P = [], AO = [], I = [];
  for (const { o, rad, seed, cuts, flute, pit, notch, sharp, sub = 1 } of parts) {
    const r = rng(seed), f = [r() * 40, r() * 40, r() * 40], pl = Array.from({ length: cuts }, () => { const y = r() * 1.5 - .5, a = r() * 6.283, s = Math.sqrt(Math.max(0, 1 - y * y)); return [Math.cos(a) * s, y, Math.sin(a) * s, .60 + r() * .28]; });
    const F = (x, y, z) => {
      const wx = x + .35 * (n3(x * 2 + f[1], y * 2, z * 2) - .5), wy = y + .35 * (n3(x * 2, y * 2 + f[2], z * 2) - .5), wz = z + .35 * (n3(x * 2, y * 2, z * 2 + f[0]) - .5), N = k => n3(wx * k + f[0], wy * k + f[1], wz * k + f[2]);
      let R = .72 + .55 * N(1.25); for (const [a, b, c, p] of pl) { const q = x * a + y * b + z * c; if (q > .15) R = smin(R, p / q, .05); }
      const base = R, up = smooth(-.05, .65, y), ri = k => 1 - Math.abs(N(k) * 2 - 1);
      R += sharp * (.24 * ri(2.6) ** 3 + .13 * ri(5.5) ** 2 + .06 * ri(11) - .14);                       // 尖った稜線
      const a = Math.atan2(wz, wx), g = Math.abs(Math.sin(a * 8 + 5 * N(2))); R -= flute * (1 - Math.pow(g, .55)) * up * (.5 + .5 * N(3));   // 雨水の溝
      R -= pit * (.15 * smooth(.42, .12, cell(wx * 3.6 + f[1], wy * 3.6, wz * 3.6)) + .075 * smooth(.40, .10, cell(wx * 8 + f[0], wy * 8, wz * 8)));   // 溶けた穴
      R -= notch * Math.exp(-(((y - .02) / .22) ** 2)); R += .035 * (N(19) - .5);
      return [R, clamp(.80 + (R - base) * 3.6, .16, 1)];
    };
    const src = new THREE.IcosahedronGeometry(1, Math.max(2, Math.round(det * sub))).attributes.position, map = new Map();
    for (let i = 0; i < src.count; i++) { const x = src.getX(i), y = src.getY(i), z = src.getZ(i), k = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`; let q = map.get(k);
      if (q === undefined) { const [R, ao] = F(x, y, z); q = P.length / 3; map.set(k, q); P.push(o[0] + x * R * rad[0], o[1] + y * R * rad[1], o[2] + z * R * rad[2]); AO.push(2, ao); } I.push(q); }
  }
  const g = new THREE.BufferGeometry(), n = P.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  g.setAttribute('aCol', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(new Float32Array(n), 1)); g.setAttribute('aM', new THREE.Float32BufferAttribute(AO, 2)); return g;
}
const p = (o, rad, seed, x = {}) => ({ o, rad, seed, cuts: 7, flute: .10, pit: 1, notch: 0, sharp: 1, ...x });
const KINDS = [
  [p([0, .55, 0], [.80, 1.45, .72], 11, { flute: .20, sharp: 1.15 }), p([.62, .10, .30], [.55, .72, .5], 12, { flute: .16, sub: .6 }), p([-.55, .0, -.25], [.5, .55, .55], 13, { sub: .5 })],      // 尖塔
  [p([0, .30, 0], [1.05, .82, .88], 21, { cuts: 13, sharp: .55, flute: .05 }), p([.95, .02, -.35], [.45, .38, .42], 22, { cuts: 10, sharp: .5, sub: .5 })],                                         // 角ばった転石
  [p([0, .05, 0], [1.45, .46, 1.05], 31, { cuts: 5, flute: .06, pit: 1.35 }), p([-1.0, .0, .55], [.6, .30, .5], 32, { pit: 1.3, sub: .5 })],                                                          // 穴だらけの岩棚
  [p([0, .62, 0], [1.05, .95, .95], 41, { cuts: 14, sharp: .5, flute: .04, pit: .9 }), p([0, .02, 0], [.62, .75, .58], 42, { cuts: 8, sharp: .5, flute: .05, sub: .7 }), p([.75, -.05, .5], [.38, .3, .4], 43, { sub: .45 })],           // きのこ岩
  [p([0, .42, 0], [.92, 1.0, 1.1], 51, { cuts: 10, flute: .14, sharp: .9 }), p([-.7, .12, .5], [.5, .55, .45], 52, { cuts: 9, sub: .6 }), p([.55, .02, .75], [.36, .32, .4], 53, { sub: .45 })]];

export function placeRocks(scene, mat, solids, free, small) {
  const r = rng(404), L = KINDS.map(() => []), peb = [[], [], []], list = [], UP = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), n = new THREE.Vector3();
  const put = (x, z, s, k, tilt) => { n.set(ground(x - .8, z) - ground(x + .8, z), 1.6 / tilt, ground(x, z - .8) - ground(x, z + .8)).normalize(); q.setFromUnitVectors(UP, n).multiply(q2.setFromAxisAngle(UP, r() * 6.283)); return M.clone().compose(new THREE.Vector3(x, ground(x, z) - .10 * s, z), q, new THREE.Vector3(s, s * (.85 + r() * .3), s)); };
  const rock = (x, z, s, k = r() * 5 | 0) => { if (nearSite(x, z, 1.2 + s * .6)) return; L[k].push(put(x, z, s, k, .6)); list.push({ x, z, s, k }); solids.push({ x, z, r: .98 * s }); shade(x, z, Math.max(1.75 * s, 1.7), .45, .9); for (let i = 0, m = 5 + s * 7 | 0; i < m; i++) { const a = r() * 6.283, d = s * (1.0 + r() * r() * 1.6); peb[r() * 3 | 0].push(put(x + Math.cos(a) * d, z + Math.sin(a) * d, .05 + r() * r() * .26 * Math.min(s, 1.6), 0, 1)); } };
  const cluster = (x, z, s, k) => { rock(x, z, s, k); const m = 2 + (r() * 4 | 0); for (let i = 0; i < m; i++) { const a = r() * 6.283, d = s * (1.5 + r() * 1.5), X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d; if (inland(X, Z) > 7 && Math.abs(X - pathX(Z)) > 2.6) rock(X, Z, s * (.25 + r() * .4)); } };
  for (const [z, o, s, k] of [[-8, -7.5, 1.35, 1], [-62, 8, 1.9, 0], [-104, -8.5, 1.7, 3], [-128, 9, 1.5, 4]]) cluster(pathX(z) + o, z, s, k);      // 小道から見える岩場
  for (let t = 0, c = 0; c < 17 && t < 9000; t++) { const x = (r() - .5) * 480, z = (r() - .5) * 480, d = inland(x, z); if (d > 8 && d < 70 && (z < -40 || r() < .10) && slope(x, z) < .6 && free(x, z, 6)) { cluster(x, z, .9 + r() * r() * 1.9); c++; } }
  const hiDet = small ? 16 : 27, hi = [], lo = [], NH = 4, zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const add = (g, n) => { const m = new THREE.InstancedMesh(g, mat, n); m.frustumCulled = false; m.layers.enable(1); scene.add(m); return m; };
  KINDS.forEach((K, k) => { lo[k] = add(build(K, 8), Math.max(1, L[k].length)); hi[k] = add(build(K, hiDet), NH); hi[k].count = 0; });
  peb.forEach((P, k) => { const m = add(build([p([0, .15, 0], [1, .72, .85], 70 + k, { cuts: 12, sharp: .45, pit: .7, flute: 0 })], 4), P.length); P.forEach((x, i) => m.setMatrixAt(i, x)); });
  // 近い岩だけを細かい形に差しかえる
  let last = -9; const pos = new THREE.Vector3();
  return { list, update(t, pl) {
    if (t - last < .35) return; last = t;
    KINDS.forEach((_, k) => { const D = L[k].map((m, i) => { pos.setFromMatrixPosition(m); return [Math.hypot(pos.x - pl.x, pos.z - pl.z), i]; }).filter(a => a[0] < 34).sort((a, b) => a[0] - b[0]).slice(0, NH), S = new Set(D.map(a => a[1]));
      L[k].forEach((m, i) => lo[k].setMatrixAt(i, S.has(i) ? zero : m)); if (!L[k].length) lo[k].setMatrixAt(0, zero); D.forEach((a, i) => hi[k].setMatrixAt(i, L[k][a[1]])); hi[k].count = D.length; lo[k].instanceMatrix.needsUpdate = hi[k].instanceMatrix.needsUpdate = true; });
  } };
}
