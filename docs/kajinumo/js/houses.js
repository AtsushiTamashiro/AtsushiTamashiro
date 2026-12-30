// 沖縄の住まい二軒。赤瓦の古民家(石垣・ヒンプン・雨端)と、花ブロックのコンクリート住宅。
// 寸法はメートル。敷地の中心が原点、正面が +z。環境遮蔽と灯りは起動時に光線で計算し、頂点に焼きこむ
import * as THREE from '../vendor/three.module.min.js';
import { mat } from './shaders.js';
import { rng, lerp, clamp, smooth, level, lane, shade, pathX } from './land.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), C = h => new THREE.Color(h);
const PAINT = 0, PLANK = 1, TILE = 2, PAN = 3, MORTAR = 4, GLASS = 5, METAL = 6, CONC = 7, TIMBER = 8, SHOJI = 9, CLOTH = 10, BLOCK = 11, MATTE = 12, GLAZE = 13, TATAMI = 14, SAND = 15, STONE = 16, LAMP = 17, SOIL = 18, OLD = 19;
export const KIND = { MORTAR, MATTE, GLAZE, SAND, STONE, SOIL, OLD };

/* ---------- 敷地 ---------- */
export const SITES = [
  { lane: [0, -2], x: -12, z: -18, a: .80, y: 14.8, hw: 10.5, hd: 9.5, front: .9, side: 7.6, out: [[2.9, 6.6], [0, 8.6], [0, 14]] },
  { lane: [1.5, -14], x: 27, z: -28, a: .35, y: 14.7, hw: 9, hd: 8.5, front: 1.2, side: 7.2, out: [[1.5, 6], [1.5, 13]] },
  { lane: [0, 12], roof: 0, x: -14, z: 26, a: Math.PI / 2, y: 10.1, hw: 10, hd: 14, front: -99, side: 0, out: [[0, 17]] },            // サトウキビ畑
  { lane: [0, -53], roof: 0, x: 25, z: -60, a: -1.4, y: 15.5, hw: 5.5, hd: 4.5, back: 7, front: -99, side: 0, out: [[0, 3.4], [0, 9]] }];      // 亀甲墓
for (const s of SITES) { s.c = Math.cos(s.a); s.s = Math.sin(s.a); s.rects = []; }
export const toW = (s, x, z) => [s.x + x * s.c + z * s.s, s.z - x * s.s + z * s.c], toL = (s, x, z) => { const X = x - s.x, Z = z - s.z; return [X * s.c - Z * s.s, X * s.s + Z * s.c]; };
export const nearSite = (x, z, pad) => SITES.some(s => { const [X, Z] = toL(s, x, z); return Math.abs(X) < s.hw + pad && Z < s.hd + pad && Z > -s.hd - pad - (s.back || 0); }) || LANES.some(L => L.some(p => Math.hypot(p[0] - x, p[1] - z) < 1.6 + pad * .3));
const LANES = [];
export function prepare() {
  for (const s of SITES) level(s.x, s.z, s.hw, s.hd, s.a, s.y, 7);
  for (const s of SITES) { const [gx, tz] = s.lane;      // 門から小道まで
    const a = toW(s, gx, s.hd - .5), b = toW(s, gx, s.hd + 5), d = [pathX(tz), tz], L = []; for (let i = 0; i <= 40; i++) { const t = i / 40, u = 1 - t; L.push([0, 1].map(k => u * u * a[k] + 2 * u * t * b[k] + t * t * d[k])); } LANES.push(L); lane(L, 1.25);
  }
}
/* 歩くときの当たり判定(敷地の座標での長方形) */
export function collide(x, z, r) {
  for (const s of SITES) { if (Math.hypot(x - s.x, z - s.z) > 18) continue; let [X, Z] = toL(s, x, z);
    for (const [a, b, c, d] of s.rects) { const qx = clamp(X, a, b), qz = clamp(Z, c, d), dx = X - qx, dz = Z - qz, D = Math.hypot(dx, dz);
      if (D >= r) continue; if (D > 1e-6) { X = qx + dx / D * r; Z = qz + dz / D * r; } else { const m = [X - a, b - X, Z - c, d - Z], k = m.indexOf(Math.min(...m)); if (k === 0) X = a - r; else if (k === 1) X = b + r; else if (k === 2) Z = c - r; else Z = d + r; } }
    [x, z] = toW(s, X, Z); }
  return [x, z];
}
// サトウキビの葉ずれが聞こえるほど近いか(0〜1)
export const rustle = (x, z) => { const s = SITES[2], [X, Z] = toL(s, x, z); return 1 - smooth(0, 18, Math.hypot(Math.max(Math.abs(X) - s.hw, 0), Math.max(Math.abs(Z) - s.hd, 0))); };
export const blocked = (x, z, pad) => SITES.some(s => { const [X, Z] = toL(s, x, z); return s.rects.some(([a, b, c, d]) => X > a - pad && X < b + pad && Z > c - pad && Z < d + pad); });
// おまかせ散歩で庭にいるとき、門の外へ出る向き
export function wayOut(x, z) {
  for (const s of SITES) { const [X, Z] = toL(s, x, z); if (Math.abs(X) > s.hw || Math.abs(Z) > s.hd + .8) continue; const e = X < 0 ? -s.side : s.side, p = Z < s.front ? (Math.abs(X) < s.side - .5 ? [e, Z] : [e, s.front + 1]) : s.out.find(q => q[1] > Z + .9) || s.out.at(-1), w = toW(s, ...p); return Math.atan2(x - w[0], z - w[1]); }
  return null;
}

/* ---------- 形をつくる道具 ---------- */
export class Build {
  p = []; n = []; c = []; t = []; m = []; idx = []; occ = []; lamps = [];
  constructor(rays, sub) {
    this.sub = sub; this.R = Array.from({ length: rays }, (_, i) => { const u = (i + .5) / rays, a = i * 2.39996, r = Math.sqrt(u); return [Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(1 - u)]; });
  }
  hit(o, d, far, L) { let best = far; for (const b of L) { let a = 0, e = best; for (let k = 0; k < 3; k++) { const i = 1 / (d[k] || 1e-9); let u = (b[k * 2] - o[k]) * i, w = (b[k * 2 + 1] - o[k]) * i; if (u > w) { const q = u; u = w; w = q; } if (u > a) a = u; if (w < e) e = w; if (a > e) break; } if (a <= e && a < best && a > 0) best = a; else if (a <= e && a === 0) return 0; } return best; }
  light(p, n, L = this.occ) {
    const s = Math.abs(n.y) > .9 ? V(1, 0, 0) : V(0, 1, 0), x = s.cross(n).normalize(), y = V().crossVectors(n, x), o = [p.x + n.x * .015, p.y + n.y * .015, p.z + n.z * .015]; let k = 0;
    for (const [a, b, c] of this.R) { const h = this.hit(o, [x.x * a + y.x * b + n.x * c, x.y * a + y.y * b + n.y * c, x.z * a + y.z * b + n.z * c], 7, L); k += h >= 7 ? 1 : (h / 7) ** 1.1 * .55; }
    let l = 0; for (const q of this.lamps) { const dx = q[0] - p.x, dy = q[1] - p.y, dz = q[2] - p.z, d = Math.hypot(dx, dy, dz), c = (dx * n.x + dy * n.y + dz * n.z) / d; if (c > 0 && d < 11 && this.hit(o, [dx / d, dy / d, dz / d], d - .15, this.occ) >= d - .16) l += q[3] * c / (d * d + .3); }
    return [Math.max(.06, k / this.R.length), l];
  }
  later = [];
  // 面 o + U*u + V*v。陰影は全部そろってから計算する
  face(o, U, W, n, type, col, tx, { sub = this.sub, seed = 0, ao = null } = {}) {
    const lu = U.length(), lw = W.length(), nu = Math.min(40, Math.max(1, Math.ceil(lu / sub))), nv = Math.min(40, Math.max(1, Math.ceil(lw / sub))), b = this.p.length / 3, f = V().crossVectors(U, W).dot(n) < 0;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const q = o.clone().addScaledVector(U, i / nu).addScaledVector(W, j / nv); this.vert(q, n, type, col, tx(q, i / nu, j / nv), seed, ao); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = b + j * (nu + 1) + i, e = a + nu + 1; f ? this.idx.push(a, e, a + 1, a + 1, e, e + 1) : this.idx.push(a, a + 1, e, e, a + 1, e + 1); }
  }
  vert(q, n, type, col, [u, v, top], seed, ao) { this.p.push(q.x, q.y, q.z); this.n.push(n.x, n.y, n.z); this.c.push(col.r, col.g, col.b); this.t.push(u, v, top, seed); this.m.push(type, ao ?? -1, 0); return this.p.length / 3 - 1; }
  box(x0, x1, y0, y1, z0, z1, type, col, o = {}) {
    if (o.occ !== false) this.occ.push([x0, x1, y0, y1, z0, z1]); const X = x1 - x0, Y = y1 - y0, Z = z1 - z0, sk = o.skip || '', T = o.top || 0, col2 = o.capCol || col, ct = o.cap ?? type;
    if (!sk.includes('f')) this.face(V(x0, y0, z1), V(X, 0, 0), V(0, Y, 0), V(0, 0, 1), type, col, q => [q.x, q.y, y1 - q.y + T], o);
    if (!sk.includes('b')) this.face(V(x0, y0, z0), V(X, 0, 0), V(0, Y, 0), V(0, 0, -1), type, col, q => [q.x, q.y, y1 - q.y + T], o);
    if (!sk.includes('r')) this.face(V(x1, y0, z0), V(0, 0, Z), V(0, Y, 0), V(1, 0, 0), type, col, q => [q.z, q.y, y1 - q.y + T], o);
    if (!sk.includes('l')) this.face(V(x0, y0, z0), V(0, 0, Z), V(0, Y, 0), V(-1, 0, 0), type, col, q => [q.z, q.y, y1 - q.y + T], o);
    if (!sk.includes('t')) this.face(V(x0, y1, z0), V(X, 0, 0), V(0, 0, Z), V(0, 1, 0), ct, col2, q => [q.x, q.z, 0], o);
    if (!sk.includes('d') && y0 > .01) this.face(V(x0, y0, z0), V(X, 0, 0), V(0, 0, Z), V(0, -1, 0), type, col, q => [q.x, q.z, 3], o);
  }
  // 二点をむすぶ角材
  beam(a, b, w, h, type, col, o = {}) {
    const D = V().subVectors(b, a), d = D.clone().normalize(), s = (Math.abs(d.y) > .95 ? V(1, 0, 0) : V().crossVectors(V(0, 1, 0), d)).normalize(), u = V().crossVectors(d, s), L = D.length(), S = s.clone().multiplyScalar(w), H = u.clone().multiplyScalar(h), c = a.clone().addScaledVector(s, -w / 2).addScaledVector(u, -h / 2), tx = (q, i, j) => [i * L, j * w, 1];
    this.face(c.clone().add(H), D, S, u, type, col, tx, o); this.face(c, D, S, u.clone().negate(), type, col, tx, o); this.face(c.clone().add(S), D, H, s, type, col, tx, o); this.face(c, D, H, s.clone().negate(), type, col, tx, o); this.face(c, S, H, d.clone().negate(), type, col, tx, o); this.face(c.clone().add(D), S, H, d, type, col, tx, o);
  }
  // 自由な格子。fn(u, v) → 点
  sheet(nu, nv, fn, type, col, o = {}) {
    const b = this.p.length / 3, P = [], e = 1e-3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, q = fn(u, v), a = fn(u + e, v).sub(fn(u - e, v)), c = fn(u, v + e).sub(fn(u, v - e)), n = a.cross(c); if (n.lengthSq() < 1e-16) n.copy(q).sub(o.mid || V(0, 0, 0)); n.normalize(); if (o.out ? n.dot(V().copy(q).sub(o.out.isVector3 ? o.out : o.out(u, v))) < 0 : o.flip) n.negate(); P.push(this.vert(q, n, type, typeof col === 'function' ? col(u, v) : col, o.tx ? o.tx(u, v, q) : [u, q.y, 1], o.seed || 0, o.ao)); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = b + j * (nu + 1) + i, c = a + nu + 1; o.flip ? this.idx.push(a, c, a + 1, a + 1, c, c + 1) : this.idx.push(a, a + 1, c, c, a + 1, c + 1); }
  }
  // 回転体。R = [[y, 半径], …]
  lathe(x, z, R, type, col, o = {}) { const N = R.length - 1, k = t => { const q = clamp(t) * N, i = Math.min(N - 1, q | 0); return [lerp(R[i][0], R[i + 1][0], q - i), lerp(R[i][1], R[i + 1][1], q - i)]; }; this.sheet(o.seg || 18, N * (o.div || 1), (u, v) => { const [y, r] = k(v), a = -u * 6.283185; return V(x + Math.cos(a) * r, y, z + Math.sin(a) * r); }, type, col, { mid: V(x, R[N >> 1][0], z), ...o }); }
  pipe(P, r, type, col, o = {}) { for (let i = 0; i < P.length - 1; i++) { const a = P[i], d = V().subVectors(P[i + 1], a), s = (Math.abs(d.y) > d.length() * .9 ? V(1, 0, 0) : V(0, 1, 0)).cross(d).normalize(), t = V().crossVectors(d, s).normalize(); this.sheet(o.seg || 7, 1, (u, v) => a.clone().addScaledVector(d, v).addScaledVector(s, Math.cos(u * 6.283) * r).addScaledVector(t, Math.sin(u * 6.283) * r), type, col, o); } }
  blob(M, c, s, col, type, { rot = 0, tilt = 0, seg = 12, bumpy = 0 } = {}) { const E = new THREE.Euler(tilt, rot, 0), q0 = V(...c); this.sheet(seg, seg * .75 | 0, (u, v) => { const a = -u * 6.283185, b = v * Math.PI, d = V(Math.cos(a) * Math.sin(b), -Math.cos(b), Math.sin(a) * Math.sin(b)); const k = 1 + bumpy * Math.sin(d.x * 9 + c[0] * 40) * Math.sin(d.y * 8) * Math.sin(d.z * 9 + 1); return d.multiply(V(...s)).multiplyScalar(k).applyEuler(E).add(q0).applyMatrix4(M); }, type, col, { mid: q0.clone().applyMatrix4(M), ao: clamp(.45 + c[1] * .8 + (c[2] > .1 ? .15 : 0), .4, 1), flip: true }); }
  mesh(material, s) {
    const A = V(), N = V(); for (let i = 0; i < this.m.length / 3; i++) if (this.m[i * 3 + 1] < 0) { A.fromArray(this.p, i * 3); N.fromArray(this.n, i * 3); const near = this.occ, [a, l] = this.light(A, N, near); this.m[i * 3 + 1] = a; this.m[i * 3 + 2] = l; }
    const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['aCol', this.c, 3], ['aT', this.t, 4], ['aM', this.m, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(this.idx);
    return stand(new THREE.Mesh(g, material), s);
  }
}
export const stand = (m, s) => { m.position.set(s.x, s.y + .05, s.z); m.rotation.y = s.a; m.layers.enable(1); m.updateMatrixWorld(); return m; };

/* ---------- シーサー ---------- */
function shisa(B, x, y, z, s, turn, open, cols, type) {
  const M = new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), turn), V(s, s, s)), [a, b] = cols.map(C), w = C('#e8e2d2'), k = C('#14100d'), m = C('#5a1710'), b1 = (c, r, col = a, o) => B.blob(M, c, r, col, type, o);
  b1([0, .05, 0], [.25, .055, .34], b); b1([0, .30, -.10], [.19, .25, .20], a, { tilt: -.35, bumpy: .1 }); b1([0, .40, .06], [.17, .19, .15], a, { bumpy: .15 });
  for (const e of [1, -1]) { b1([e * .15, .17, -.13], [.10, .14, .17], a); b1([e * .115, .24, .15], [.055, .19, .065], a); b1([e * .12, .085, .22], [.07, .045, .095], b); b1([e * .17, .085, .02], [.06, .045, .11], b); for (const q of [-.03, 0, .03]) b1([e * .12 + q, .08, .30], [.013, .02, .018], w, { seg: 6 }); }
  b1([0, .66, .10], [.19, .165, .175], a, { seg: 16 });                                                        // 頭
  b1([0, .64, .25], [.135, .062, .10], a, { seg: 14 }); b1([0, open ? .505 : .545, .22], [.115, .040, .10], a, { tilt: open ? .25 : .05 }); b1([0, open ? .575 : .585, .245], [.112, open ? .055 : .022, .085], m);
  b1([0, .695, .335], [.052, .036, .035], b, { seg: 9 }); for (const e of [1, -1]) { b1([e * .024, .690, .362], [.012, .012, .010], k, { seg: 6 }); b1([e * .082, .752, .232], [.043, .042, .040], w, { seg: 10 }); b1([e * .088, .752, .266], [.020, .021, .014], k, { seg: 8 }); b1([e * .085, .806, .222], [.066, .024, .046], b, { rot: e * .3 }); b1([e * .20, .755, .05], [.032, .065, .055], b, { rot: e * .5 }); b1([e * .075, open ? .592 : .60, .318], [.014, .034, .014], w, { seg: 6 }); b1([e * .070, open ? .545 : .58, .300], [.012, .026, .012], w, { seg: 6 }); for (const q of [.022, .045]) b1([e * q, .600, .335], [.011, .015, .010], w, { seg: 6 }); }
  for (let r = 0; r < 3; r++) for (let i = 0; i < 13; i++) { const q = -.5 + i / 12 * 4.14, R = .205 + r * .012; b1([Math.cos(q) * R, .655 + Math.sin(q) * R * .92, .09 - r * .085], [.052, .052, .055], b, { seg: 8 }); }      // 巻き毛
  for (let i = 0; i < 7; i++) b1([(i - 3) * .055, .47 - Math.abs(i - 3) * -.02, .19 - Math.abs(i - 3) * .03], [.036, .055, .035], b, { seg: 8 });
  for (const [X, Y, S] of [[0, .36, .08], [0, .48, .095], [-.06, .58, .06], [.06, .58, .06], [0, .66, .055]]) b1([X, Y, -.32], [S, S * 1.2, S * .7], b, { seg: 9 });
}

/* ---------- 赤瓦の屋根 ---------- */
function tileRoof(B, r, ex, ez, y0, k, z0) {
  const P = .235, sl = Math.sqrt(1 + k * k), rad = .064, red = () => C('#a3533a').lerp(C(['#7c3d2b', '#bd7250', '#935040', '#6b3a2e'][r() * 4 | 0]), r() * .75);
  const F = [[ex, V(1, 0, 0), V(0, 0, 1)], [ex, V(-1, 0, 0), V(0, 0, -1)], [ez, V(0, 0, -1), V(1, 0, 0)], [ez, V(0, 0, 1), V(-1, 0, 0)]];
  for (const [L, U, O] of F) { const D = L === ex ? ez : ex, N = V(0, 1, 0).addScaledVector(O, k).normalize(), up = O.clone().multiplyScalar(-1).add(V(0, k, 0)), at = (u, t, h = 0) => V(0, y0, z0).addScaledVector(U, u).addScaledVector(O, D).addScaledVector(up, t).addScaledVector(N, h), run = u => Math.max(0, Math.min(ez, L - Math.abs(u))), n = Math.round(2 * L / P), w = 2 * L / n;
    for (let i = 0; i < n; i++) { const a = -L + i * w, b = a + w, sd = r();
      B.sheet(1, 1, (u, v) => { const q = lerp(a, b, u); return at(q, run(q) * v); }, PAN, red(), { ao: .8, seed: sd, tx: (u, v) => [u, run(lerp(a, b, u)) * v * sl, 1] });
      const m = a, T = run(m), cnt = Math.floor(T * sl / .25); if (cnt < 1) continue; const prof = [[-1.55, -.05], [-1.02, .42], [-.72, .84], [0, 1.08], [.72, .84], [1.02, .42], [1.55, -.05]];
      for (let j = 0; j < cnt; j++) { const t0 = j * .25 / sl - .03 * (j === 0), t1 = Math.min(T, (j + 1) * .25 / sl), c = red(), s = r(), jx = (r() - .5) * .008; B.sheet(6, 1, (u, v) => { const q = clamp(u) * 6, e = Math.min(5, q | 0), f = q - e, g = rad * lerp(1.06, .90, v); return at(m + jx + lerp(prof[e][0], prof[e + 1][0], f) * g, lerp(t0, t1, v), lerp(prof[e][1], prof[e + 1][1], f) * g); }, TILE, c, { ao: 1, seed: s, tx: (u, v) => [u, v, j] }); }
      B.sheet(6, 1, (u, v) => { const g = rad * 1.04 * v, q = u * 6, e = Math.min(5, q | 0), f = q - e; return at(m + lerp(prof[e][0], prof[e + 1][0], f) * g, -.031, lerp(prof[e][1], prof[e + 1][1], f) * g); }, MORTAR, C('#d8d2c2'), { ao: .9 });
    }
  }
  // 棟:分厚い漆喰と、その上の丸瓦
  const ry = y0 + ez * k, rx = ex - ez, ridge = (a, b, R) => { const d = V().subVectors(b, a), L = d.length(), s = V(0, 1, 0).cross(d).normalize(), u = V().crossVectors(d, s).normalize(), n = Math.round(L / .25); B.sheet(8, Math.ceil(L / .4), (p, v) => { const q = (p - .5) * 3.7; return a.clone().addScaledVector(d, v).addScaledVector(s, Math.sin(q) * R * 1.35).addScaledVector(u, Math.cos(q) * R + .02); }, MORTAR, C('#dcd6c6'), { ao: 1 }); for (let i = 0; i < n; i++) B.sheet(6, 1, (p, v) => { const q = (p - .5) * 3.0, g = .078 * lerp(1.06, .92, v); return a.clone().addScaledVector(d, (i + v) / n).addScaledVector(s, Math.sin(q) * g).addScaledVector(u, Math.cos(q) * g + R * .80); }, TILE, red(), { ao: 1, seed: r(), tx: (p, v) => [.15 + p * .7, v, i] }); };
  ridge(V(-rx - .1, ry, z0), V(rx + .1, ry, z0), .17); for (const a of [1, -1]) for (const b of [1, -1]) ridge(V(a * ex, y0 + .02, z0 + b * ez), V(a * rx, ry, z0), .12);
}

/* ---------- 石垣 ---------- */
export function stones(walls, seed) {
  const r = rng(seed), src = new THREE.IcosahedronGeometry(1, 2).attributes.position, map = new Map(), U = [], I = [], P = [], Q = [], M = [], idx = [];
  for (let i = 0; i < src.count; i++) { const v = [src.getX(i), src.getY(i), src.getZ(i)], k = v.map(e => Math.round(e * 1e4)).join(); if (!map.has(k)) { map.set(k, U.length); U.push(v); } I.push(map.get(k)); }
  const stone = (x, y, z, a, sx, sy, sz) => { const o = P.length / 3, f = Array.from({ length: 6 }, () => r() * 6), c = Math.cos(a), s = Math.sin(a), tl = (r() - .5) * .42; for (const [X, Y, Z] of U) { const m = Math.max(Math.abs(X), Math.abs(Y), Math.abs(Z)), e = lerp(1, 1 / m, .50) * (1 + .10 * Math.sin(X * 3.1 + f[0]) * Math.sin(Y * 3.7 + f[1]) + .09 * Math.sin(Z * 4.3 + f[2]) * Math.sin(X * 5 + f[3]) + .05 * Math.sin(Y * 9 + f[4]) * Math.sin(X * 8 + f[5])); let px = X * e * sx, py = Y * e * sy, pz = Z * e * sz; [px, py] = [px - py * tl, py + px * tl]; P.push(x + px * c + pz * s, y + py, z - px * s + pz * c); const g = Math.max(Math.abs(X), Math.abs(Y)); M.push(2, clamp(1.1 - .85 * smooth(.66, .97, g) * (Y > .6 && y > 1.1 ? .2 : 1), .2, 1)); } for (const i of I) idx.push(o + i); };
  for (const [x0, z0, x1, z1, h, d = .27] of walls) { const L = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(-(z1 - z0), x1 - x0), rows = Math.round(h / .30);
    for (let j = 0; j < rows; j++) for (let t = j % 2 ? .0 : -.0; t < L - .05;) { let w = .24 + r() * r() * .50 + r() * .08; if (L - t - w < .22) w = L - t; const q = (t + w / 2) / L, hh = h / rows, big = j < rows - 1 && r() < .16, wav = .07 * Math.sin(t * 1.9 + j * 1.3 + x0) * Math.sin(Math.PI * (j + .5) / rows); stone(lerp(x0, x1, q), hh * (j + .5 + (big ? .3 : 0)) + wav + (r() - .5) * .07, lerp(z0, z1, q), a + (r() - .5) * .1, w * .535, hh * (big ? .82 : .56 + r() * .07) * (1 + (j === rows - 1 ? r() * .25 : 0)), d * (.86 + r() * .28)); t += w; } }
  const g = new THREE.BufferGeometry(), n = P.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(idx); g.computeVertexNormals(); g.setAttribute('aCol', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(new Float32Array(n), 1)); g.setAttribute('aM', new THREE.Float32BufferAttribute(M, 2)); return g;
}

/* ---------- 古民家 ---------- */
function minka(scene, s, wall, rays, sub) {
  const B = new Build(rays, sub), r = rng(31), W = 4.8, z0 = -2.6, F = z0 + 3.3, K = z0 - 3.3, old = () => C('#6d5a47').lerp(C('#8b7a66'), r()), dark = C('#4a382a'), E = 6.15, EZ = 4.65, YE = 2.42;
  B.lamps.push([-1.3, 2.05, z0 + .7, 1.6], [3.4, 2.1, z0 + .5, .8]);
  B.box(-10.3, 10.3, -.4, 0, -9.2, 9.2, SAND, C('#ffffff'), { sub: .55, skip: 'fblrd', occ: false });
  // 屋根の下がわ(段で近似した遮蔽)
  for (let i = 0; i < 8; i++) { const t = i / 8 * EZ, y = YE + t * .5; B.occ.push([-E + t, E - t, y + .02, y + .30, z0 - EZ + t, z0 + EZ - t]); }
  tileRoof(B, r, E, EZ, YE, .5, z0);
  for (const [L, U, O] of [[E, V(1, 0, 0), V(0, 0, 1)], [E, V(-1, 0, 0), V(0, 0, -1)], [EZ, V(0, 0, -1), V(1, 0, 0)], [EZ, V(0, 0, 1), V(-1, 0, 0)]]) { const D = L === E ? EZ : E, at = (u, t, h) => V(0, YE + t * .5 + h, z0).addScaledVector(U, u).addScaledVector(O, D - t);
    B.sheet(24, 4, (u, v) => { const t = v * 1.7, l = L - t; return at(lerp(-l, l, u), t, -.05); }, PLANK, C('#7a6248'), { flip: true, seed: 1, tx: (u, v) => [lerp(-L, L, u), v * 1.7, 2] });
    B.beam(at(-L, 0, -.03), at(L, 0, -.03), .05, .11, TIMBER, dark, { ao: .7 });
    for (let u = -L + .5; u < L - .4; u += .46) B.beam(at(u, .02, -.09), at(u, Math.min(1.7, L - Math.abs(u)), -.09), .055, .07, TIMBER, old(), { sub: .6 }); }
  // 雨端(アマハジ):自然木の柱と礎石
  for (const [x, z] of [[-5.45, F + .85], [-2.75, F + .85], [0, F + .85], [2.75, F + .85], [5.45, F + .85], [5.45, F - 2.4], [-5.45, F - 2.4]]) { const a = r() * 6; B.sheet(10, 9, (u, v) => { const q = -u * 6.283, R = (.085 - .02 * v) * (1 + .14 * Math.sin(q * 3 + v * 5 + a)); return V(x + Math.cos(q) * R + .035 * Math.sin(v * 5 + a), .10 + v * 2.42, z + Math.sin(q) * R + .03 * Math.sin(v * 4 + a * 2)); }, TIMBER, C('#83715d'), { seed: 2, tx: (u, v) => [v * 2.4, u * .5, 1] });
    B.blob(new THREE.Matrix4(), [x, .03, z], [.20, .10, .18], C('#ffffff'), STONE); s.rects.push([x - .07, x + .07, z - .07, z + .07]); }
  B.beam(V(-5.6, 2.49, F + .85), V(5.6, 2.49, F + .85), .11, .13, TIMBER, old()); for (const e of [1, -1]) B.beam(V(e * 5.45, 2.49, F + .9), V(e * 5.45, 2.49, K - .6), .11, .12, TIMBER, old());
  // 床・縁側・畳
  B.box(-W + .25, W - .25, 0, .40, K + .25, F - .35, MATTE, C('#1d1813')); B.box(-W, W, .40, .50, K, F, PLANK, C('#8a7258'), { seed: 0 });
  for (let x = -W; x <= W + .01; x += 1.6) B.box(x - .07, x + .07, 0, .40, F - .16, F - .02, TIMBER, old());
  B.box(-W + .08, 2.12, .50, .535, z0 - .9, F - 1.02, TATAMI, C('#d6c288'), { sub: .3 }); s.rects.push([-W, W, K, F]);
  // 柱・鴨居・壁
  for (const x of [-W + .07, -1.35, 2.2, W - .07]) for (const z of [F - .98, z0 - .95, K + .07]) B.box(x - .06, x + .06, .5, 2.95, z - .06, z + .06, TIMBER, old(), { sub: .5 });
  for (const x of [-W + .07, -2.45, 0, 2.4, W - .07]) B.box(x - .055, x + .055, .5, 2.6, F - .13, F - .02, TIMBER, old());
  B.box(-W, W, 2.36, 2.50, F - .14, F - .01, TIMBER, old()); B.box(-W, 2.2, 2.34, 2.44, F - 1.04, F - .92, TIMBER, dark); B.box(-W, W, 2.92, 2.98, K, F, PLANK, C('#6a543e'), { seed: 1 }); B.box(-W, W, 2.44, 2.92, F - 1.0, F - .96, PAINT, C('#cfc3a6'));
  B.box(-W - .02, -W + .03, .45, 2.95, K, F - 1, PLANK, C('#7b6b59')); B.box(W - .03, W + .02, .45, 2.95, K, F - .1, PLANK, C('#7b6b59')); B.box(-W, W, .45, 2.95, K - .02, K + .03, PLANK, C('#77675a'));
  B.box(2.2, W, .5, 2.95, F - 1.0, F - .95, PLANK, C('#74634f')); B.box(2.17, 2.23, .5, 2.92, z0 - .9, F - .95, PLANK, C('#6b5845'), { seed: 1 });
  B.box(2.75, 4.35, 1.35, 2.15, F - .95, F - .93, MATTE, C('#120f0c'), { occ: false }); for (let x = 2.78; x < 4.35; x += .085) B.box(x, x + .035, 1.33, 2.17, F - .93, F - .895, TIMBER, old(), { occ: false, sub: 1 }); for (const y of [1.28, 2.16]) B.box(2.68, 4.42, y, y + .06, F - .95, F - .87, TIMBER, dark, { occ: false });
  // 奥の間:ふすま、床の間、梁、ちゃぶ台
  for (let i = 0; i < 4; i++) { const x = -W + .13 + i * .83; B.box(x, x + .81, .53, 2.34, z0 - .97 + (i % 2) * .03, z0 - .945 + (i % 2) * .03, SHOJI, C('#d9cfb4'), { seed: 2, occ: true, skip: 'bd', sub: .3 }); }
  B.box(-1.29, 2.14, .5, .62, z0 - 1.6, z0 - .9, TIMBER, C('#5b3d27')); B.box(-1.29, 2.14, .5, 2.9, z0 - 1.65, z0 - 1.6, PAINT, C('#a8925f'), { sub: .3 }); B.box(.45, .55, .5, 2.9, z0 - 1.0, z0 - .9, TIMBER, C('#4b2f1e')); B.box(-1.29, .45, 2.2, 2.34, z0 - 1.0, z0 - .93, TIMBER, C('#4b2f1e'));
  B.box(-.72, -.12, .95, 2.15, z0 - 1.6, z0 - 1.585, SHOJI, C('#ece6d4'), { seed: 3, occ: false }); B.box(.62, 2.1, .62, 1.9, z0 - 1.55, z0 - 1.1, TIMBER, C('#3b2014')); B.box(.68, 2.04, 1.15, 1.84, z0 - 1.1, z0 - 1.09, MATTE, C('#8a6a1e'), { occ: false });
  B.box(-W, 2.2, 2.34, 2.92, z0 - .98, z0 - .93, PAINT, C('#c9bb98'));
  B.lathe(-1.0, z0 + .75, [[.84, .0], [.84, .46], [.88, .47], [.88, 0]], TIMBER, C('#5a3018'), { seg: 24 }); for (const [a, b] of [[.25, .25], [-.25, .25], [.25, -.25], [-.25, -.25]]) B.box(-1 + a - .02, -1 + a + .02, .53, .84, z0 + .75 + b - .02, z0 + .75 + b + .02, TIMBER, dark, { occ: false });
  for (const [x, z] of [[-1.75, .8], [-.25, .65]]) B.blob(new THREE.Matrix4(), [x, .57, z0 + z], [.28, .05, .28], C('#4b5468'), MATTE);
  B.lathe(-.92, z0 + .72, [[.88, .03], [.93, .055], [.98, .045], [1.0, .02], [1.0, 0]], GLAZE, C('#5f7f86'));
  B.pipe([V(-1.3, 2.92, z0 + .7), V(-1.3, 2.3, z0 + .7)], .008, MATTE, C('#111111')); B.lathe(-1.3, z0 + .7, [[2.0, 0], [2.02, .10], [2.10, .15], [2.20, .13], [2.28, .05], [2.30, 0]], LAMP, C('#fff2da'), { ao: 1 });
  // 障子と、戸袋に寄せた雨戸
  for (const x of [-4.68, -3.8, 1.25]) B.box(x, x + .88, .53, 2.34, F - 1.0, F - .965, SHOJI, C('#efe9da'), { seed: 1, sub: .3 }); for (let i = 0; i < 3; i++) B.box(-W + .05 + i * .02, -W + .95 + i * .02, .5, 2.36, F - .20 - i * .045, F - .17 - i * .045, PLANK, C('#6f6050'));
  for (const x of [2.45, 3.35]) B.box(x, x + .92, .5, 2.36, F - .10, F - .065, PLANK, old());
  // 沓脱石、水甕、腰かけ、軒の竹ざお、かごと島ぞうり
  B.box(-1.7, -.3, 0, .22, F + .02, F + .42, STONE, C('#ffffff'), { sub: .2 }); s.rects.push([-1.7, -.3, F, F + .42]);
  for (const [x, z, k] of [[4.6, F + .42, 1], [3.75, F + .38, .72]]) { B.lathe(x, z, [[.0, .17 * k], [.12 * k, .25 * k], [.36 * k, .35 * k], [.56 * k, .34 * k], [.70 * k, .22 * k], [.74 * k, .21 * k], [.78 * k, .245 * k], [.79 * k, .23 * k], [.74 * k, .19 * k], [.6 * k, .0]], GLAZE, C('#4a2413'), { seg: 26, div: 2 }); s.rects.push([x - .3 * k, x + .3 * k, z - .3 * k, z + .3 * k]); B.occ.push([x - .24 * k, x + .24 * k, 0, .7 * k, z - .24 * k, z + .24 * k]); }
  B.box(-4.5, -2.9, .36, .42, F + .12, F + .50, TIMBER, C('#8b785f')); for (const x of [-4.3, -3.1]) B.box(x - .04, x + .04, 0, .36, F + .16, F + .46, TIMBER, old()); s.rects.push([-4.5, -2.9, F, F + .5]);
  for (const [x, a] of [[-1.25, .1], [-1.05, -.05]]) { B.blob(new THREE.Matrix4(), [x, .232, F + .2], [.045, .012, .125], C('#e8e6de'), MATTE, { rot: a }); B.blob(new THREE.Matrix4(), [x, .25, F + .24], [.035, .012, .04], C('#1f4fa0'), MATTE, { rot: a, seg: 8 }); }
  // 屋根のシーサー(漆喰づくり)
  shisa(B, 0, YE + 1.75 * .5 + .08, z0 + EZ - 1.75, .78, 0, true, ['#c9bfa9', '#a3523a'], MORTAR);
  for (const e of [1, -1]) shisa(B, e * 1.95, 1.78, s.hd - .25, .62, 0, e > 0, ['#7d4a34', '#5e3626'], MATTE);
  scene.add(B.mesh(houseMat, s));
  // 石垣・門柱・ヒンプン
  const w = [[-10.4, 9.2, -2.3, 9.2, 1.4], [2.3, 9.2, 10.4, 9.2, 1.4], [-10.3, -9.2, -10.3, 9, 1.4], [10.3, 9, 10.3, -9.2, 1.4], [10.2, -9.2, -10.2, -9.2, 1.4], [-2.3, 9.22, -1.6, 9.22, 1.75, .36], [1.6, 9.22, 2.3, 9.22, 1.75, .36], [-1.9, 5.9, 1.9, 5.9, 1.55, .26]];
  for (const q of [w.slice(0, 2).concat(w.slice(5)), [w[2]], [w[3]], [w[4]]]) scene.add(stand(new THREE.Mesh(stones(q, 50 + q[0][0] | 0), wall), s));
  for (const [a, b, c, d, , t = .27] of w) s.rects.push([Math.min(a, c) - (b === d ? 0 : t), Math.max(a, c) + (b === d ? 0 : t), Math.min(b, d) - (b === d ? t : 0), Math.max(b, d) + (b === d ? t : 0)]);
}

/* ---------- コンクリート住宅 ---------- */
let HB = null;
function hana() {      // 花ブロック:四枚の花びらの穴
  if (HB) return HB; const S = new THREE.Shape([[-.148, -.148], [.148, -.148], [.148, .148], [-.148, .148]].map(q => new THREE.Vector2(...q)));
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4, P = [], N = 7, at = (l, w) => new THREE.Vector2(Math.cos(a) * l - Math.sin(a) * w, Math.sin(a) * l + Math.cos(a) * w); for (let i = 0; i < N; i++) P.push(at(lerp(.022, .170, i / N), .052 * Math.sin(Math.PI * Math.pow(i / N, .8)))); for (let i = 0; i < N; i++) P.push(at(lerp(.170, .022, i / N), -.052 * Math.sin(Math.PI * Math.pow(1 - i / N, .8)))); S.holes.push(new THREE.Path(P)); }
  const g = new THREE.ExtrudeGeometry(S, { depth: .10, bevelEnabled: false, curveSegments: 1 }).translate(0, 0, -.05); return HB = g;
}
function concrete(scene, s, rays, sub) {
  const B = new Build(rays, sub), r = rng(62), cream = C('#ece3cd'), trim = C('#efe9db'), grey = C('#8f8c84'), alu = C('#b9bdc0'), H1 = 3.05, H2 = 6.0, X = 4.6, Z0 = -5.4, Z1 = .9, ZB = 2.35;
  const flower = (x, y, z, turn, col) => { const g = hana(), p = g.attributes.position, n = g.attributes.normal, [ao] = B.light(V(x, y, z).add(turn ? V(.07, 0, 0) : V(0, 0, .07)), turn ? V(1, 0, 0) : V(0, 0, 1)), b = B.p.length / 3; for (let i = 0; i < p.count; i++) { const e = Math.abs(n.getZ(i)) > .5, a = [p.getX(i), p.getY(i), p.getZ(i)], m = [n.getX(i), n.getY(i), n.getZ(i)], q = turn ? V(x + a[2], y + a[1], z - a[0]) : V(x + a[0], y + a[1], z + a[2]), w = turn ? V(m[2], m[1], -m[0]) : V(m[0], m[1], m[2]); B.vert(q, w, PAINT, col, [turn ? q.z : q.x, q.y, .15 - a[1]], 1, e ? lerp(ao, 1, .3) : ao * .5); B.idx.push(b + i); } };
  B.lamps.push([.9, 2.72, 1.5, 1.3]);
  B.box(-8.8, 8.8, -.4, 0, -8.3, 8.3, SAND, C('#ffffff'), { skip: 'fblrd', occ: false, sub: .55 }); B.box(-4.9, 6.2, 0, .06, 1, s.hd, CONC, C('#9b978d'), { sub: .5, occ: false });
  // 穴のあいた壁。H = [[u0, u1, v0, v1], …]
  const wall = (ax, c0, c1, a, b, y0, y1, H, col, top) => { const U = [...new Set([a, b, ...H.flatMap(h => [h[0], h[1]])])].sort((p, q) => p - q), W = [...new Set([y0, y1, ...H.flatMap(h => [h[2], h[3]])])].sort((p, q) => p - q);
    for (let i = 0; i < U.length - 1; i++) for (let j = 0; j < W.length - 1; j++) { const u = (U[i] + U[i + 1]) / 2, w = (W[j] + W[j + 1]) / 2, inH = (p, q) => H.some(h => p > h[0] && p < h[1] && q > h[2] && q < h[3]); if (inH(u, w)) continue; const L = i > 0 && !inH((U[i - 1] + U[i]) / 2, w), R = i < U.length - 2 && !inH((U[i + 1] + U[i + 2]) / 2, w), D = j > 0 && !inH(u, (W[j - 1] + W[j]) / 2), T = j < W.length - 2 && !inH(u, (W[j + 1] + W[j + 2]) / 2);
      const o = { top: top - W[j + 1], skip: (ax === 'x' ? (L ? 'l' : '') + (R ? 'r' : '') : (L ? 'b' : '') + (R ? 'f' : '')) + (D ? 'd' : '') + (T ? 't' : '') }; ax === 'x' ? B.box(U[i], U[i + 1], W[j], W[j + 1], c0, c1, PAINT, col, o) : B.box(c0, c1, W[j], W[j + 1], U[i], U[i + 1], PAINT, col, o); } };
  // 引きちがいのアルミサッシ。ガラスの奥に部屋が見える
  const win = (ax, c, sg, u0, u1, v0, v1, fl, lit, bars) => { const P = (u, v, d) => ax === 'x' ? V(u, v, c + sg * d) : V(c + sg * d, v, u), n = ax === 'x' ? V(0, 0, sg) : V(sg, 0, 0), bx = (a, b, y0, y1, d0, d1, col = alu, ty = METAL) => { const e = P(a, y0, d0), f = P(b, y1, d1); B.box(Math.min(e.x, f.x), Math.max(e.x, f.x), y0, y1, Math.min(e.z, f.z), Math.max(e.z, f.z), ty, col, { occ: false, sub: 1 }); }, m = (u0 + u1) / 2, right = ax === 'x' ? sg > 0 : sg < 0;
    const gl = (a, b, d) => B.face(P(a, v0, d), P(b, v0, d).sub(P(a, v0, d)), V(0, v1 - v0, 0), n, GLASS, new THREE.Color(u1 - u0, v0 - fl, 0), q => { const u = ax === 'x' ? q.x : q.z; return [right ? u - u0 : u1 - u, q.y - v0, v1 - v0]; }, { seed: lit, sub: 1 }); gl(u0, m, -.105); gl(m, u1, -.075);
    for (const [a, b, d] of [[u0, m + .02, -.105], [m - .02, u1, -.075]]) { bx(a, a + .045, v0, v1, d - .012, d + .018); bx(b - .045, b, v0, v1, d - .012, d + .018); bx(a, b, v0, v0 + .06, d - .012, d + .018); bx(a, b, v1 - .05, v1, d - .012, d + .018); }
    bx(u0, u1, v0 - .03, v0 + .012, -.14, .035); bx(u0, u1, v1 - .02, v1, -.14, .02); bx(u0, u0 + .02, v0, v1, -.14, .01); bx(u1 - .02, u1, v0, v1, -.14, .01);
    if (bars) { for (let u = u0 - .02; u <= u1 + .03; u += .11) bx(u - .008, u + .008, v0 - .06, v1 + .06, .075, .091, C('#d8d6cf')); for (const v of [v0 - .06, (v0 + v1) / 2, v1 + .04]) bx(u0 - .05, u1 + .05, v, v + .02, .07, .096, C('#d8d6cf')); } };
  const G = .28;
  B.box(-X - .05, X + .05, 0, G, Z0 - .05, Z1 + .05, CONC, grey, { skip: 't' });
  // 一階:居間、玄関、小窓 / 二階:二間つづきのはきだし窓
  const f1 = [[-4.0, -1.3, G + .05, 2.35], [.42, 1.38, G, 2.42], [2.4, 4.0, 1.15, 2.35]], f2 = [[-4.0, -1.2, H1 + .22, H1 + 2.25], [.6, 3.4, H1 + .22, H1 + 2.25]];
  wall('x', Z1 - .16, Z1, -X, X, G, H1, f1, cream, H1); wall('x', Z1 - .16, Z1, -X, X, H1, H2, f2, cream, H2);
  const l1 = [[-3.6, -2.2, 1.2, 2.3]], l2 = [[-3.6, -2.2, H1 + 1.0, H1 + 2.1], [-.9, -.2, H1 + 1.5, H1 + 2.1]]; wall('z', -X, -X + .16, Z0, Z1 - .16, G, H1, l1, cream, H1); wall('z', -X, -X + .16, Z0, Z1 - .16, H1, H2, l2, cream, H2);
  const r2 = [[-4.4, -3.5, H1 + .12, H1 + 2.15]]; wall('z', X - .16, X, Z0, Z1 - .16, G, H1, [], cream, H1); wall('z', X - .16, X, Z0, Z1 - .16, H1, H2, r2, cream, H2); wall('x', Z0, Z0 + .16, -X, X, G, H2, [[-3, -1.8, 1.3, 2.3], [1, 2.6, 1.3, 2.3], [-3, -1.4, H1 + 1, H1 + 2.1], [1.2, 2.8, H1 + 1, H1 + 2.1]], cream, H2);
  win('x', Z1, 1, ...f1[0], G, .8); win('x', Z1, 1, ...f1[2], G, .3, 1); win('x', Z1, 1, ...f2[0], H1 + .15, .9); win('x', Z1, 1, ...f2[1], H1 + .15, .1);
  win('z', -X, -1, ...l1[0], G, .7, 1); win('z', -X, -1, ...l2[0], H1 + .15, .2); win('z', -X, -1, ...l2[1], H1 + .15, .4);  for (const q of [[-3, -1.8, 1.3, 2.3], [1, 2.6, 1.3, 2.3]]) win('x', Z0, -1, ...q, G, .6, 1); for (const q of [[-3, -1.4, H1 + 1, H1 + 2.1], [1.2, 2.8, H1 + 1, H1 + 2.1]]) win('x', Z0, -1, ...q, H1 + .15, .1);
  const door = (a, b, y0, y1, d, ax) => { const c = C('#7a5a42'); ax ? B.box(d - .05, d, y0, y1, a, b, TIMBER, c, { occ: false }) : B.box(a, b, y0, y1, d - .05, d, TIMBER, c, { occ: false }); }; door(.42, 1.38, G, 2.42, Z1 - .06); door(-4.4, -3.5, H1 + .12, H1 + 2.15, X - .06, 1);
  B.box(.5, .56, G + .1, 2.3, Z1 - .06, Z1 - .045, METAL, alu, { occ: false }); B.box(1.24, 1.27, 1.1, 1.45, Z1 - .06, Z1 - .01, METAL, alu, { occ: false }); B.box(.36, 1.44, G - .06, G, Z1, Z1 + .42, CONC, grey); B.box(.2, 1.6, 0, .16, Z1 + .05, Z1 + .85, CONC, grey);
  B.box(1.62, 1.80, 1.45, 1.75, Z1, Z1 + .09, METAL, C('#a9aca8'), { occ: false });       // 郵便受け
  // 床スラブ、ベランダ、庇、屋上
  B.box(-X, X, H1 - .06, H1 + .12, Z1 - .02, ZB, CONC, trim, { sub: .3 }); B.box(-X - .45, X + .45, H2 - .02, H2 + .16, Z0 - .45, ZB + .35, CONC, trim, { sub: .4, capCol: C('#8d8a80') });
  B.box(-X - .45, X + .45, H2 + .16, H2 + .30, ZB + .23, ZB + .35, CONC, trim); B.box(-X - .45, X + .45, H2 + .16, H2 + .30, Z0 - .45, Z0 - .33, CONC, trim); for (const e of [[-X - .45, -X - .33], [X + .33, X + .45]]) B.box(...e, H2 + .16, H2 + .30, Z0 - .33, ZB + .23, CONC, trim);
  for (const x of [-X + .14, -.02, X - .14]) { B.box(x - .14, x + .14, .06, H1 - .06, ZB - .30, ZB - .02, PAINT, trim); s.rects.push([x - .14, x + .14, ZB - .3, ZB]); } for (const x of [-X + .12, X - .12]) B.box(x - .12, x + .12, H1 + .12, H2, ZB - .26, ZB - .02, PAINT, trim);
  for (const y of [0, 1, 2]) for (let i = 0; i < 29; i++) flower(-X + .39 + (i + .2) * .3, H1 + .27 + y * .3, ZB - .08, false, C('#e4dcca')); for (const y of [0, 1, 2]) for (const x of [-X + .08, X - .08]) for (let i = 0; i < 4; i++) flower(x, H1 + .27 + y * .3, Z1 + .17 + i * .3, true, C('#e4dcca')); B.box(-X, X, H1 + 1.02, H1 + 1.12, ZB - .17, ZB + .01, CONC, trim); for (const x of [-X, X - .16]) B.box(x, x + .16, H1 + 1.02, H1 + 1.12, Z1, ZB - .17, CONC, trim);
  for (const y of [0, 1, 2, 3, 4, 5, 6]) for (let i = 0; i < 3; i++) flower(1.98 - .0 + 0, .21 + y * .3, Z1 + .22 + i * .3, true, C('#e4dcca')); s.rects.push([1.9, 2.06, Z1, Z1 + 1.0]);      // 玄関わきの目かくし
  for (const [z, a] of [[-3.75, -1]]) for (const y of [2.42]) B.box(a > 0 ? X : -X - .38, a > 0 ? X + .38 : -X, y, y + .07, z, z + 1.7, CONC, trim); B.box(-X - .38, -X, H1 + 2.22, H1 + 2.29, -3.75, -2.05, CONC, trim);
  // 角出し柱:次の階を継ぎ足すための柱と鉄筋
  for (const x of [-X + .2, X - .2]) for (const z of [Z0 + .2, Z1 - .2]) { B.box(x - .16, x + .16, H2 + .16, H2 + .78, z - .16, z + .16, CONC, grey, { sub: .2 }); for (const a of [-1, 1]) for (const b of [-1, 1]) B.pipe([V(x + a * .10, H2 + .7, z + b * .10), V(x + a * .11, H2 + 1.05 + r() * .18, z + b * .10 + r() * .03)], .008, METAL, C('#6b3a22'), { seg: 5 }); }
  // 屋上の水タンク
  const ty = H2 + .16, tx = 2.5, tz = -3.2; for (const a of [-.45, .45]) for (const b of [-.45, .45]) B.box(tx + a - .06, tx + a + .06, ty, ty + .7, tz + b - .06, tz + b + .06, CONC, grey, { sub: .3 }); B.box(tx - .65, tx + .65, ty + .7, ty + .82, tz - .65, tz + .65, CONC, grey, { sub: .3 });
  const rib = [[ty + .82, .0], [ty + .82, .56]]; for (let i = 0; i <= 48; i++) rib.push([ty + .86 + i * .02625, .575 + .022 * Math.pow(.5 + .5 * Math.cos(i / 12 * 6.283), 3)]); rib.push([ty + 2.22, .52], [ty + 2.34, .30], [ty + 2.36, .19], [ty + 2.42, .19], [ty + 2.43, 0]); B.lathe(tx, tz, rib, METAL, C('#c8ccce'), { seg: 32 }); B.occ.push([tx - .42, tx + .42, ty + .82, ty + 2.3, tz - .42, tz + .42]);
  B.pipe([V(tx + .3, ty + .9, tz + .66), V(tx + .3, ty + .06, tz + .72), V(tx + .3, ty + .06, 0), V(X + .3, ty + .06, 0)], .025, METAL, C('#9aa09c')); B.pipe([V(X + .08, H2 - .02, Z0 + .3), V(X + .08, .1, Z0 + .3)], .045, MATTE, C('#cfc8b6')); B.pipe([V(-X - .08, H2 - .02, Z1 - .3), V(-X - .08, .1, Z1 - .3)], .045, MATTE, C('#cfc8b6'));
  B.pipe([V(-3, ty, -3.5), V(-3, ty + 2.6, -3.5)], .02, METAL, alu); for (const [y, l] of [[2.5, .55], [2.2, .7]]) for (let i = 0; i < 9; i++) B.pipe([V(-3 - l * .5, ty + y, -3.9 + i * .1), V(-3 + l * .5, ty + y, -3.9 + i * .1)], .006, METAL, alu, { seg: 4 }); for (const y of [2.5, 2.2]) B.pipe([V(-3, ty + y, -3.95), V(-3, ty + y, -3.05)], .012, METAL, alu, { seg: 5 });
  // 物干し
  for (const x of [-2.6, 1.0]) { B.pipe([V(x, ty, .1), V(x, ty + 1.75, .1)], .022, METAL, alu); B.box(x - .16, x + .16, ty, ty + .10, -.06, .26, CONC, grey, { sub: .3, occ: false }); } B.pipe([V(-2.8, ty + 1.7, .1), V(1.2, ty + 1.7, .1)], .014, METAL, alu);
  for (const [x, w, h, c] of [[-2.35, .75, .95, '#e9e8e2'], [-1.45, .55, .62, '#5f86a8'], [-.75, .5, .66, '#efe6cf'], [-.1, .8, 1.1, '#e3e5e6']]) for (const f of [false, true]) B.sheet(8, 8, (u, v) => V(x + u * w, ty + 1.71 - v * h, .1 + (.03 * Math.sin(u * 11 + x * 5) * v + (f ? -.012 : .012))), CLOTH, C(c), { flip: !f, tx: (u, v) => [u, v, 1], ao: 1 });
  // 外階段
  const n = 16, rs = (H1 + .12 - .06) / n, run = .27, zs = 1.0; for (let i = 0; i < n; i++) B.box(X, X + 1.05, Math.max(0, .06 + rs * i - .12), .06 + rs * (i + 1), zs - run * (i + 1), zs - run * i, CONC, C('#a5a197'), { sub: .35 }); B.box(X, X + 1.05, H1, H1 + .12, Z0 + .1, zs - run * n, CONC, C('#a5a197')); s.rects.push([X, X + 1.2, Z0, zs]);
  { const a = V(X + 1.05, 0, zs + .02), y = t => .06 + rs * n * t, z = t => zs - run * n * t; for (const [d, o] of [[0, V(-1, 0, 0)], [.12, V(1, 0, 0)]]) B.sheet(12, 3, (u, v) => V(X + 1.05 + d, lerp(Math.max(0, y(u) - .35), y(u) + 1.0, v), z(u)), PAINT, cream, { flip: d === 0, tx: (u, v, q) => [q.z, q.y, (1 - v) * 1.3] }); B.sheet(1, 12, (u, v) => V(X + 1.05 + u * .12, y(v) + 1.0, z(v)), CONC, trim, { flip: false }); B.box(X + 1.05, X + 1.17, 0, 1.06, zs, zs + .12, PAINT, cream); B.box(X + 1.05, X + 1.17, H1 - .2, H1 + 1.12, Z0 + .1, zs - run * n, PAINT, cream); B.box(X, X + 1.05, H1 + .1, H1 + 1.12, Z0 + .1, Z0 + .22, PAINT, cream); }
  // 室外機とガスボンベ
  for (const [x, y, z] of [[3.95, H1 + .12, Z1 + .25], [-X - .55, .0, -.9]]) { const sd = x < 0, w = .8; const P = (a, b, c) => sd ? V(x - c, y + b, z + a) : V(x + a, y + b, z + c); const e = P(-w / 2, .08, 0), f = P(w / 2, .64, .30); B.box(Math.min(e.x, f.x), Math.max(e.x, f.x), y + .08, y + .64, Math.min(e.z, f.z), Math.max(e.z, f.z), MATTE, C('#d9d7cc'), { sub: .3 }); B.sheet(24, 1, (u, v) => { const q = u * 6.283; return P(-.12 + Math.cos(q) * .225 * v, .36 + Math.sin(q) * .225 * v, .304); }, MATTE, C('#1b1c1c'), { flip: sd }); for (let k = 1; k < 7; k++) B.sheet(20, 3, (u, v) => { const q = u * 6.283, a = v * 6.283, R = .036 * k + .004 * Math.cos(a); return P(-.12 + Math.cos(q) * R, .36 + Math.sin(q) * R, .318 + .004 * Math.sin(a)); }, METAL, C('#c9c8c0'), { flip: sd }); if (sd) s.rects.push([x - .3, x, z - .4, z + .4]); }
  for (const z of [-4.6, -4.2]) { B.lathe(-X - .28, z, [[.04, .13], [.10, .17], [.95, .17], [1.08, .12], [1.12, .05], [1.12, .09], [1.24, .09], [1.24, 0]], METAL, C('#8d9493'), { seg: 20 }); s.rects.push([-X - .45, -X, z - .18, z + .18]); }
  B.lathe(.9, 1.5, [[2.99, .12], [2.92, .13], [2.86, .10], [2.83, 0]].reverse(), LAMP, C('#fff4e0'), { ao: 1 }); s.rects.push([-X, X, Z0, Z1]);
  // 塀:コンクリートブロックと花ブロック、門柱のシーサー
  const bw = (ax, c, a, b) => { const o = { sub: .4 }; ax === 'x' ? B.box(a, b, 0, .8, c - .06, c + .06, BLOCK, C('#bcb8ad'), o) : B.box(c - .06, c + .06, 0, .8, a, b, BLOCK, C('#bcb8ad'), o); const L = b - a, m = Math.floor((L - .1) / 1.5); for (let i = 0; i <= m; i++) { const q = lerp(a + .1, b - .1, m ? i / m : 0); ax === 'x' ? B.box(q - .1, q + .1, .8, 1.1, c - .075, c + .075, BLOCK, C('#bcb8ad'), o) : B.box(c - .075, c + .075, .8, 1.1, q - .1, q + .1, BLOCK, C('#bcb8ad'), o); if (i < m) { const w = (L - .2) / m - .2, k = Math.floor(w / .3 + .1); for (let j = 0; j < k; j++) { const p = q + .1 + (j + .5) * w / k; ax === 'x' ? flower(p, .95, c, false, C('#cbc6ba')) : flower(c, .95, p, true, C('#cbc6ba')); } } } ax === 'x' ? B.box(a - .02, b + .02, 1.1, 1.17, c - .09, c + .09, CONC, C('#a8a499'), o) : B.box(c - .09, c + .09, 1.1, 1.17, a - .02, b + .02, CONC, C('#a8a499'), o); s.rects.push(ax === 'x' ? [a, b, c - .08, c + .08] : [c - .08, c + .08, a, b]); };
  bw('x', 8.3, -8.8, -1.4); bw('x', 8.3, 4.4, 8.8); bw('z', -8.8, -8.2, 8.24); bw('z', 8.8, -8.2, 8.24); bw('x', -8.3, -8.8, 8.8);
  for (const x of [-1.2, 4.2]) { B.box(x - .22, x + .22, 0, 1.45, 8.08, 8.52, PAINT, cream, { sub: .3 }); B.box(x - .27, x + .27, 1.45, 1.52, 8.03, 8.57, CONC, trim, { sub: .3 }); shisa(B, x, 1.52, 8.3, .60, 0, x > 0, ['#86503a', '#643a29'], MATTE); s.rects.push([x - .22, x + .22, 8.08, 8.52]); }
  B.box(-1.12, -.99, .95, 1.12, 8.52, 8.535, MATTE, C('#e9e6dc'), { occ: false, sub: 1 });
  for (const [x, z, k] of [[-3.2, 1.4, 1], [-3.75, 1.55, .8], [2.6, 1.35, .9]]) B.lathe(x, z, [[.06, .10 * k], [.06 + .26 * k, .16 * k], [.06 + .28 * k, .175 * k], [.06 + .28 * k, .15 * k], [.06 + .23 * k, 0]], MATTE, C('#9c5535'), { seg: 16 });
  scene.add(B.mesh(houseMat, s));
}

/* ---------- 質感 ---------- */
export const houseMat = mat(`
  attribute vec3 aCol, aM; attribute vec4 aT; varying vec3 vC, vP, vN, vL, vM; varying vec4 vT;
  void main(){
    vec4 w = modelMatrix * vec4(position, 1.); if (aM.x > 9.5 && aM.x < 10.5) { float g = gust(w.xz); w.xz += uWind * aT.y * aT.y * (.05 + .30 * g + .05 * sin(uTime * 3.1 + aT.x * 3. + position.x * 4.)) * uWindS; }
    vC = aCol; vM = aM; vT = aT; vL = position; vP = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w;
  }`, `
  varying vec3 vC, vP, vN, vL, vM; varying vec4 vT;
  float vb(vec3 p){ return texture(uVol, p).b; }
  vec3 mirror(vec3 r, float hor, float soft){ vec3 q = normalize(vec3(r.x, max(r.y, .012), r.z)); vec4 k = cloud(q); vec3 s = air(q) * (1. - k.a) + k.rgb; return mix(grassAlb(.6,.2) * (uAmbUp + uSunCol * uSun.y * .7), s, smoothstep(-soft, soft, r.y - hor)); }
  void main(){
    SHPASS
    vec3 n = normalize(vN), v = vP - uCam, c = vC, em = vec3(0.); float d = length(v); v /= d; if (dot(n, v) > 0.) n = -n; vec3 gn = n;
    float k = floor(vM.x + .5), ao = vM.y, near = smoothstep(32., 3., d), ro = .8, sp = .5, f0 = .04, tr = 0., u = vT.x, w = vT.y, top = vT.z, sd = vT.w, refl = 0., wall = 1. - abs(n.y);
    vec3 dayL = vec3(dot(uAmbUp, vec3(.33))) * vec3(1.06,1.,.92); vec3 lamp = vec3(1.,.61,.03) * .80 * uNight / uExp;
    if (k < .5 || k == 7. || k == 11.) {                    // 塗り壁・打ち放し・ブロック:雨だれ、黒かび、ひび
      float big = vb(vL / 3.7), mid = vb(vL / .9 + .3), fine = vb(vL * 5.), st = vb(vec3(vL.x * 1.7, vL.y * .07, vL.z * 1.7) + .2), st2 = vb(vec3(vL.x * 5.1, vL.y * .16, vL.z * 5.1));
      float raw = step(6., k); c *= .90 + .20 * mid; c = mix(c, c * vec3(.86,.80,.66), smoothstep(.42, .68, big) * .55);
      float run = smoothstep(.50, .76, st * .5 + st2 * .3 + big * .2 + .22 * exp(-top * 2.2) - .05) * exp(-top * .55) * wall;
      float flat_ = max(n.y, 0.) * smoothstep(.36, .62, big * .5 + mid * .5), foot = wall * smoothstep(.75, .0, vL.y + (mid - .5) * .8), under = max(-n.y, 0.) * smoothstep(.50, .70, big) * .5;
      float mold = clamp(run * .85 + flat_ * (.35 + .35 * raw) + foot * .55 + under, 0., 1.); c = mix(c, vec3(.070,.070,.060) + .05 * mid, mold * .62);
      c = mix(c, vec3(.10,.115,.05), foot * smoothstep(.45, .65, mid) * .35);
      float cr = abs(vb(vL / 1.9 + .55) - .5 + (fine - .5) * .05); c *= 1. - .30 * near * smoothstep(.004, .001, cr) * smoothstep(.58, .64, big) * smoothstep(.45, .55, mid);
      float h = fine * .6 + vb(vL * 13.) * .4; if (raw > .5) h -= .8 * smoothstep(.70, .85, texture(uVol, vL * 3.1).g);
      if (k == 11.) { vec2 q = vec2(u / .4, w / .2); q.x += .5 * mod(floor(q.y), 2.); vec2 f = abs(fract(q) - .5) * vec2(.4, .2); float j = max(smoothstep(.190, .197, f.x), smoothstep(.090, .097, f.y)) * wall; c *= mix(1. + .16 * (fract(sin(dot(floor(q), vec2(12.9,78.2))) * 437.5) - .5), .62, j * smoothstep(60., 12., d)); h -= j * 1.6; }
      n = bump(n, vP, h, .0045 * near);
    } else if (k == 1. || k == 8.) {                       // 板と柱:潮風で銀色に枯れた木目
      float al = u, ac = w; if (k == 1. && sd < .5) { al = w; ac = u; } float id = 0., gap = 0.; if (k == 1.) { float q = ac / .19; id = floor(q); gap = smoothstep(.455, .49, abs(fract(q) - .5)); }
      vec3 q = k == 1. ? vec3(ac * 3.6, al * .16 + id * .37, id * .13) : vL * vec3(3.2, .22, 3.2) + sd * .3; if (k == 8. && sd < 1.5 && abs(gn.y) < .9 && fwidth(vL.y) < fwidth(u) * .3) q = vec3(ac * 3.5, al * .16, .4);
      float g = vb(q), g2 = vb(q * vec3(3.1, 1.6, 3.1)), kn = smoothstep(.74, .84, vb(vec3(ac * 1.7, al * .9, id * .31)));
      float hs = fract(sin(id * 12.99 + 3.1) * 437.5); c *= .52 + .85 * (g * .6 + g2 * .4) + .16 * (hs - .5); c = mix(c, vec3(dot(c, vec3(.34))) * vec3(1.18,1.12,1.02), .30 * smoothstep(.3, .9, ao)); c *= 1. - .5 * kn; c *= 1. - .82 * gap;
      n = bump(n, vP, g * .5 + g2 * .5 - gap, .0045 * near); ro = .68;
    } else if (k == 2. || k == 3.) {                       // 赤瓦:一枚ごとの焼きむら、古びた黒ずみ、漆喰の目地
      float a = vb(vL * 1.9), b = vb(vL * 7.), big = vb(vL / 2.6 + .2); c *= .72 + .5 * a + .18 * (b - .5);
      c = mix(c, vec3(.055,.048,.042), smoothstep(.44, .66, big * .6 + b * .4) * .66); c = mix(c, vec3(.33,.30,.20), smoothstep(.62, .70, vb(vL * 3.3 + .4)) * .35);
      if (k == 2.) { float e = abs(u - .5) * 2., m = max(smoothstep(.64, .74, e + (b - .5) * .25), smoothstep(.80, .90, w + (b - .5) * .22)); vec3 wh = vec3(.62,.59,.52) * (.75 + .4 * b); wh = mix(wh, vec3(.10,.10,.09), smoothstep(.42, .62, big * .5 + a * .5) * .80); c = mix(c, wh, m); n = bump(n, vP, b * .7 + m * .9, .006 * near); ao *= .72 + .28 * smoothstep(1., .5, e); }
      else { float q = abs(u - .5) * 2., f = fract(w / .25); c *= mix(1., .55 + .45 * smoothstep(.0, .22, f), near) * (1. - .45 * smoothstep(.35, .75, q)); n = bump(n, vP, -q * q * .02 * 0. + f * .02 + b * .004, near * .8); ao *= .75; }
      ro = .55; sp = .7;
    } else if (k == 4.) { float a = vb(vL * 2.3), b = vb(vL * 8.); c *= .78 + .35 * b; c = mix(c, vec3(.085,.083,.074), smoothstep(.46, .70, a * .7 + b * .3) * .78); n = bump(n, vP, b + a, .008 * near); }
    else if (k == 5.) {                                    // 窓:部屋の奥行きを光線で求める
      vec3 t = normalize(cross(vec3(0.,1.,0.), gn)), r = vec3(dot(v, t), v.y, -dot(v, gn)); float W = vC.r, sill = vC.g, lit = sd; vec3 p = vec3(u, w, 0.), lo = vec3(-.9, -sill, 0.), hi = vec3(W + .9, 2.45 - sill, 3.4), q = (mix(lo, hi, step(0., r)) - p) / (abs(r) + 1e-4) * sign(r + 1e-6); q = abs(q);
      float m = min(q.x, min(q.y, q.z)); vec3 h = p + r * m; vec3 rc = vec3(.60,.55,.45); if (m == q.y) rc = r.y > 0. ? vec3(.68) : vec3(.26,.17,.10) * (.7 + .6 * vb(vec3(h.x * 2., h.z * .3, .1)));
      else if (m == q.z) { float bk = step(abs(h.x - W * .3), .55) * step(h.y, .75 - sill + .9); rc = mix(rc, vec3(.13,.085,.05), bk); rc = mix(rc, vec3(.40,.44,.42), step(abs(h.x - W * .85), .35) * step(abs(h.y + sill - 1.55), .24)); }
      float fall = exp(-h.z * .75); vec3 day = rc * (dayL * .62 + uSunCol * .08) * (.07 + .55 * fall), nig = rc * lamp * 5. * step(.5, lit) * (1. / (1. + .35 * dot(h - vec3(W * .5, 2.1 - sill, 1.7), h - vec3(W * .5, 2.1 - sill, 1.7))));
      float cx = p.x + r.x / max(r.z, .15) * .13, fold = .5 + .5 * sin(cx * 38. + 3. * sin(cx * 5. + lit * 9.)), open_ = mix(.10, .46, fract(lit * 7.7)), cu = smoothstep(open_, open_ + .015, abs(cx / W - .5 + (fract(lit * 3.3) - .5) * .3)), lace = lit < .25 ? 1. : 0.;
      vec3 cloth = vec3(.66,.63,.56) * (.62 + .38 * fold); vec3 cc = cloth * ((dayL * .7 + uSunCol * .16 * max(dot(gn, uSun), 0.)) * .62) + cloth * lamp * 1.5 * step(.5, lit); vec3 in_ = mix(day + nig, cc, max(cu * .96, lace * .72));
      vec2 wob = vec2(vb(vL * .35), vb(vL * .35 + .5)) - .5; vec3 rn = normalize(gn + (t * wob.x + vec3(0.,1.,0.) * wob.y) * .012); vec3 rv = reflect(v, rn); float F = .075 + .92 * pow(1. - max(dot(-v, gn), 0.), 5.);
      float dust = .035 + .05 * smoothstep(.5, .7, vb(vL * 1.1)); vec3 o = in_ * vec3(.86,.92,.88) * (1. - F) + mirror(rv, .02, .05) * F * (.35 + .65 * ao) + dust * ambient(gn) * ao * .5; o += uSunCol * shadow(vP + gn * .1, 0.) * ggx(gn, v, .10, .06) * .5;
      gl_FragColor = vec4(haze(o, vP), 1.); return;
    } else if (k == 6.) { float a = vb(vL * 1.3), b = vb(vL * vec3(9., 1.4, 9.)); c *= .82 + .3 * b; c = mix(c, vec3(.16,.085,.045), smoothstep(.66, .76, a) * .25); ro = .32; f0 = .35; sp = .8; refl = .42; }
    else if (k == 9.) {                                    // 障子(1)、ふすま(2)、掛け軸(3)
      vec2 f = vec2(fract(u / .22), fract(w / .23)); float bar = sd < 1.5 ? max(smoothstep(.055, .035, min(f.x, 1. - f.x)), smoothstep(.05, .03, min(f.y, 1. - f.y))) : 0.; float pb = vb(vL * 6.); c *= .92 + .12 * pb; tr = sd < 1.5 ? .35 * (1. - bar) : 0.; c = mix(c, vec3(.17,.115,.07), bar); em = sd < 1.5 ? c * lamp * .9 * (1. - bar) : vec3(0.);
      if (sd > 2.5) { float ink = smoothstep(.56, .62, vb(vec3(u * 2.2, w * 1.3, .3))) * smoothstep(.9, 1.1, w) * smoothstep(2.1, 1.9, w); c = mix(c, vec3(.05), ink * .8); }
    } else if (k == 10.) { c *= .92 + .12 * vb(vL * 9.); tr = .35; ro = .9; }
    else if (k == 13.) { float a = vb(vL * 2.6), b = vb(vL * 9.); c *= .55 + .9 * a; c = mix(c, vec3(.16,.09,.035), smoothstep(.5, .7, b) * .35); n = bump(n, vP, a + b * .4, .006 * near); ro = .30; sp = 1.1; refl = .05; }
    else if (k == 14.) { float ln = sin(w * 700.) * smoothstep(5., 1.5, d); vec2 q = vec2(fract((u + 4.72) / 1.76), fract((w + 3.5) / .92)); float bd = max(smoothstep(.030, .022, min(q.y, 1. - q.y)), 0.); c *= .85 + .22 * vb(vec3(u * .8, w * 9., .2)) + .05 * ln; c = mix(c, vec3(.06,.06,.04), bd); ro = .6; }
    else if (k == 15.) {                                   // 庭のサンゴ砂:掃き目と小石
      float a = vb(vP / 2.9), b = vb(vP * 1.7), g = vb(vP * 7.), pe = texture(uVol, vP * 2.3).g; c = mix(vec3(.36,.315,.23), vec3(.60,.545,.43), a * .35 + b * .35 + g * .3); c = mix(c, vec3(.22,.19,.13), smoothstep(.50, .78, a * .85 + b * .15) * .4); float sw = sin((vL.x * .9 + vL.z * .35 + a * 2.) * 42.) * smoothstep(12., 3., d); c = mix(c, c * 1.18, smoothstep(.75, .86, pe) * near);
      n = bump(n, vP, g * .020 + b * .02 + sw * .0018 + smoothstep(.72, .9, pe) * .012, near * .8); float ed = min(1., .25 + 1.2 * vb(vP * .8)); c = mix(c, vec3(.05,.075,.02), smoothstep(.56, .76, a) * .22 * ed);
    } else if (k == 16.) { float cav; c = limestone(vP, n, d, 9., cav); ao *= .5 + .5 * cav; }
    else if (k == 19.) {                                   // 長く雨にうたれた漆喰と石:黒ずみ、地衣類、苔
      vec3 q = vL.xyz * mat3(.80,.36,-.48, -.60,.48,-.64, 0.,.80,.60); float big = vb(q / 3.3), mid = vb(q / 1.27 + big * .7), fine = vb(q / .41 + mid * .5), gr = vb(vL * 4.7), st = vb(vec3(vL.x * 1.3, vL.y * .10, vL.z * 1.3) + big * .4);
      c *= .74 + .30 * fine + .22 * mid; c = mix(c, vec3(.34,.29,.21), smoothstep(.46, .70, big) * .40);
      float black = smoothstep(.40, .66, mid * .40 + fine * .22 + st * .38 * wall + big * .38 * (1. - wall) + .12 * max(n.y, 0.)); c = mix(c, vec3(.060,.060,.054) + .05 * gr, black * .80);
      float li = smoothstep(.60, .68, vb(q / .62 + .4)) * smoothstep(.45, .6, vb(q / 2.1 + .7)); c = mix(c, vec3(.42,.43,.34), li * .5); c = mix(c, vec3(.075,.095,.030), smoothstep(.55, .0, vL.y + (mid - .5) * .9) * wall * .55 + smoothstep(.58, .74, big * .5 + fine * .5) * max(n.y, 0.) * .5);
      n = bump(n, vP, fine * 1.6 + gr * .7 + vb(vL * 12.) * .25, .010 * near); ao *= .8 + .2 * fine; ro = .9; sp = .25;
    }
    else if (k == 18.) {                                   // 島尻マージ:赤い土くれ、わだち、枯れ葉の敷きもの
      float a = vb(vP / 2.3), b = vb(vP * 1.6), g = vb(vP * 6.), cl_ = texture(uVol, vP * 1.9).g; c = mix(vec3(.080,.036,.022), vec3(.205,.104,.062), a * .4 + b * .35 + g * .25); c = mix(c, c * 1.35 + .015, smoothstep(.45, .95, cl_) * near * .6);
      float lf = smoothstep(.60, .70, vb(vec3(vL.x * 5.5, .3, vL.z * .9)) * .6 + vb(vec3(vL.x * 9., .7, vL.z * 1.6 + vL.x)) * .4) * top; c = mix(c, vec3(.36,.29,.17) * (.6 + .6 * g), lf * .75);
      float gr = smoothstep(.40, .58, a * .45 + b * .55) * max(smoothstep(.60, .15, abs(vL.x)), smoothstep(.45, .0, abs(abs(vL.x) - 1.55)) * .8); c = mix(c, vec3(.085,.12,.030) * (.6 + .8 * g), gr * .8); n = bump(n, vP, g * .030 + b * .05 + smoothstep(.4, 1., cl_) * .018, near * .8); ro = .9; sp = .2;
    }
    else if (k == 17.) em = c * mix(vec3(.0), lamp * 9., 1.);
    else c *= .88 + .24 * vb(vL * 3.);
    float cl = 1. - .82 * cloudShade(vP.xz), l = dot(n, uSun), sh = shadow(vP + gn * .05, smoothstep(.75, .35, vM.y)); vec3 S = uSunCol * sh * cl;
    // 明るい庭からの照り返しが、軒裏や日かげの壁をあたためる
    vec3 bounce = vec3(.46,.40,.29) * uSunCol * cl * uSun.y * (.5 - .5 * n.y) * .42 * smoothstep(13., 0., vL.y);
    vec3 o = c * ((ambient(n) + bounce) * ao + S * max(l, 0.) + S * tr * max(-l, 0.) + lamp * vM.z * 2.6) + em;
    o += S * ggx(n, v, ro, f0) * sp; if (refl > 0.) { vec3 rv = reflect(v, n); float F = refl + (1. - refl) * pow(1. - max(dot(n, -v), 0.), 5.); o = mix(o, mirror(rv, 0., .35) * mix(vec3(1.), c * 1.3, step(.2, refl)), F * mix(.3, 1., ao) * (k == 13. ? .6 : 1.)); }
    gl_FragColor = vec4(haze(o, vP), 1.);
  }`, { side: THREE.DoubleSide });

export function makeHouses(scene, wallMat, small) {
  minka(scene, SITES[0], wallMat, small ? 16 : 36, small ? .6 : .38); concrete(scene, SITES[1], small ? 16 : 36, small ? .7 : .42);
  const f = (s, L) => L.map(([x, z, ...q]) => [...toW(s, x, z), ...q]);
  return { fukugi: f(SITES[0], [-8.6, -6.4, -4.1, -1.9, .4, 2.8, 5.2, 7.6].map((x, i) => [x, -8.1 + (i % 2) * .25, .92 + (i * 37 % 10) * .022, i * 1.7]).concat([[-9, -5.6, .95, 2], [-9.1, -3.2, .88, 4]])), flowers: f(SITES[0], [[8.6, 7.6, .85, 1], [-8.4, 7.5, .95, 2]]).concat(f(SITES[1], [[-7.4, 6.9, .95, 3], [7.5, 6.8, .8, 5], [-7.6, 3.2, .75, 4]])) };
}
