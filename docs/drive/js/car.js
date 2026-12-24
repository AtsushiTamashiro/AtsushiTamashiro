// 車体。自車はスズキ ソリオ (現行型、全長 3790 x 全幅 1645 x 全高 1745 mm、軸距 2480 mm) を、寸法をもとに形を起こしたもの。
// 周囲の車も同じ作り方で、寸法だけを変える。前方は -z。s: 前後 (前が +), z: 半幅
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std } from './common.js';
import { uvPlate } from './signs.js';

const PI = Math.PI;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t, cl = (x, a, b) => Math.min(b, Math.max(a, x));

// L 全長の半分 / W 全幅の半分 / H 全高 / AF, AR 前後の車軸 / R タイヤ半径 / belt 窓の下端 / nose ボンネット先端の高さ
// f0, f1 フロントガラスの下と上 / b0, b1 背面の下と上 / win 側面の窓の区切り (前から) / tw 輪距の半分
export const SOLIO = { L: 1.905, W: .8225, H: 1.745, AF: 1.135, AR: -1.345, R: .298, tw: .715, belt: 1.0, nose: .90, f0: 1.27, f1: .55, b0: -1.845, b1: -1.71, w1: .665, win: [[1.01, .79], [.73, -.11], [-.19, -.99], [-1.06, -1.57]], black: [[.79, .73], [-.11, -.19], [-.99, -1.06]], solio: true }; // 2025 年 1 月改良後の標準車 (全長 3,810 mm)
export const TYPES = [
  { L: 1.6975, W: .7375, H: 1.79, AF: 1.27, AR: -1.19, R: .278, tw: .65, belt: 1.02, nose: .90, f0: 1.22, f1: .62, b0: -1.65, b1: -1.54, w1: .61, win: [[1.0, .78], [.72, -.18], [-.26, -1.36]], black: [[.78, .72], [-.18, -.26]], paint: [0xe9e8e3, 0x9fb8c4, 0xe5dcc8, 0x2b2d30, 0xa9483c] },
  { L: 2.0, W: .8475, H: 1.5, AF: 1.23, AR: -1.32, R: .30, tw: .74, belt: .93, nose: .76, f0: 1.02, f1: .22, b0: -1.90, b1: -1.36, w1: .62, win: [[.62, -.18], [-.26, -1.02], [-1.08, -1.42]], black: [[-.18, -.26], [-1.02, -1.08]], paint: [0xc4c7c9, 0xeceae5, 0x1c3f70, 0x232528, 0x8e1c1c] },
  { L: 2.345, W: .865, H: 1.895, AF: 1.50, AR: -1.35, R: .325, tw: .75, belt: 1.05, nose: .98, f0: 1.62, f1: .86, b0: -2.29, b1: -2.12, w1: .69, win: [[1.34, 1.08], [1.0, .08], [0, -1.02], [-1.1, -1.92]], black: [[1.08, 1.0], [.08, 0], [-1.02, -1.1]], paint: [0x111214, 0xf0efea, 0x7d8084, 0x2f3338] },
  { L: 2.2, W: .90, H: 1.63, AF: 1.32, AR: -1.32, R: .345, tw: .78, belt: 1.04, nose: .94, f0: .98, f1: .16, b0: -2.05, b1: -1.52, w1: .66, win: [[.60, -.22], [-.30, -1.06], [-1.12, -1.55]], black: [[-.22, -.30], [-1.06, -1.12]], paint: [0xe8e7e2, 0x5a6068, 0x17191b, 0x35506a, 0x6d6a5a] },
  { L: 2.2, W: .8475, H: 1.75, AF: 1.38, AR: -1.37, R: .32, tw: .74, belt: 1.0, nose: .88, f0: 1.24, f1: .52, b0: -2.12, b1: -1.96, w1: .66, win: [[.96, .74], [.68, -.20], [-.28, -1.16], [-1.24, -1.72]], black: [[.74, .68], [-.20, -.28], [-1.16, -1.24]], paint: [0x14172e], taxi: true },
];
export const AXF = SOLIO.AF, AXR = SOLIO.AR, WR = SOLIO.R, TRACK = SOLIO.tw;

let lo = false; // 周囲の車は粗いモデルで作る
function grid(nu, nv, fn) {
  const p = [], uv = [], idx = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const [s, z, y] = fn(i / nu, j / nv, i, j); p.push(z, y, -s); uv.push(i / nu, j / nv); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, b + 1, a, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) if (Math.abs(p[i * 3]) < 1e-4) { const y = n.getY(i), z = n.getZ(i), l = Math.hypot(y, z) || 1; n.setXYZ(i, 0, y / l, z / l); } // 中央の継ぎ目を消す
  return g;
}
const flip = (g) => { const m = g.clone(); m.scale(-1, 1, 1); const i = m.index.array; for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; } const n = m.attributes.normal, o = g.attributes.normal; for (let k = 0; k < n.count; k++) n.setXYZ(k, -o.getX(k), o.getY(k), o.getZ(k)); return m; };
const both = (g) => [g, flip(g)];
const V = (p) => new THREE.Vector3(p[1], p[2], -p[0]);
const tube = (pts, r, n = 40, closed = false, k = 6) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(V), closed), lo ? Math.ceil(n * .3) : n, r, lo ? 3 : k, closed);
const box = (w, h, l, s, z, y, rx = 0) => new THREE.BoxGeometry(w, h, l).rotateX(rx).translate(z, y, -s);
const lathe = (pts, n = 28) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), lo ? 16 : n);

// 上から見た輪郭 (角の丸い長方形)。φ = 0 前の中央、π/2 側面、π 後ろの中央
const EF = [.40, .60], ER = [.22, .46];
function outline(ph, front, back, w) {
  const c = Math.cos(ph), q = Math.abs(Math.sin(ph)), [a, b] = c >= 0 ? EF : ER, m = (front + back) / 2, h = (front - back) / 2;
  return [m + h * Math.sign(c) * Math.pow(Math.abs(c), a), w * Math.pow(q, b)];
}
const phS = (g) => (g >= 0 ? Math.acos(Math.pow(Math.min(1, g), 1 / EF[0])) : PI - Math.acos(Math.pow(Math.min(1, -g), 1 / ER[0]))); // 前後の割合 g から φ
const phZ = (k, front) => { const a = Math.asin(Math.pow(Math.min(1, k), 1 / (front ? EF : ER)[1])); return front ? a : PI - a; };                   // 左右の割合 k から φ

function shape(P) {
  const { L, W, belt, nose } = P, wh = belt - .02;
  // 車体下半分: 輪郭から、高さごとの絞り込みだけ内側へ寄せる
  const side = (y) => .045 * (1 - sm(.18, .42, y)) + .008 * (1 - sm(.42, .60, y)) - .010 * sm(belt - .25, belt - .19, y) * (1 - sm(belt - .19, belt - .06, y)) + .030 * sm(belt - .16, belt + .02, y);
  const face = (y) => .06 * (1 - sm(.16, .32, y)) + .022 * sm(.44, .52, y) + .055 * sm(nose - .32, nose + .02, y), tailI = (y) => .05 * (1 - sm(.2, .34, y)) + .045 * sm(.53, .57, y) + .02 * sm(.6, belt, y);
  const at = (ph, y, d = 0) => { const e = 1e-3, p = outline(ph, L, -L, W), a = outline(Math.max(1e-5, ph - e), L, -L, W), b = outline(Math.min(PI - 1e-5, ph + e), L, -L, W); let ts = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(ts, tz) || 1, ns = tz / l, nz = -ts / l; // 外向き
    const o = nz * nz * side(y) + ns * ns * (ns > 0 ? face(y) : tailI(y)) - d; return [p[0] - ns * o, ph < 1e-4 || ph > PI - 1e-4 ? 0 : Math.max(0, p[1] - nz * o), y]; };
  const top = (s) => lerp(belt, nose, sm(P.f0 - .1, L - .02, s));
  const S = (s, y, d) => at(phS(s / L), y, d), F = (z, y, d) => at(phZ(z / W, true), y, d), B = (z, y, d) => at(phZ(z / W, false), y, d);
  // 窓まわり: v = 0 窓の下端 … 1 屋根の縁
  const w0 = W - .034, roof = P.H - .085;
  const cab = (ph, v, d = 0) => { const f = lerp(P.f0, P.f1, v) , b = lerp(P.b0, P.b1, Math.pow(Math.max(0, v), 1.5)), w = lerp(w0, P.w1, Math.pow(Math.max(0, v), 1.25)) + d, [s, z] = outline(ph, f + d, b - d, w); return [s, z, lerp(wh, roof, v)]; };
  const cg = (s) => phS((s - (P.f0 + P.b0) / 2) / ((P.f0 - P.b0) / 2));
  return { at, top, S, F, B, cab, cg, roof };
}

export function carGeometry(P = SOLIO, simple = false) {
  lo = simple; const { L, W, belt, nose, AF, AR, R } = P, X = shape(P), arch = R + .062;
  const paint = [], black = [], chrome = [], glass = [], glassD = [], dark = [], head = [], tail = [], seat = [], amber = [], plates = [], white = [];
  const sill = (s) => { let y = .20 + .05 * sm(1.5, L, s) + .10 * sm(-1.5, -L, s); for (const a of [AF, AR]) { const d = s - a; if (Math.abs(d) < arch) y = Math.max(y, R + Math.sqrt(arch * arch - d * d)); } return y; };
  // --- 車体下半分 (前端 → 側面 → 後端) ---
  const phs = new Set(), add = (p) => phs.add(+p.toFixed(5)), NF = lo ? 9 : 26, NS = lo ? 14 : 44, NA = lo ? 9 : 28; const sF = L * .955, sB = -L * .985;
  for (let i = 0; i <= NF; i++) { add(lerp(0, phS(sF / L), i / NF)); add(lerp(PI, phS(sB / L), i / NF)); } for (let i = 0; i <= NS; i++) add(phS(lerp(sF, sB, i / NS) / L));
  for (const a of [AF, AR]) for (let i = 0; i <= NA; i++) add(phS(cl(a + arch * Math.cos(PI * i / NA), sB, sF) / L));
  const cols = [...phs].sort((a, b) => a - b), SV = lo ? 10 : 30, RV = lo ? 3 : 6, TV = lo ? 3 : 10;
  const crown = (s, k) => sm(P.f0 - .25, P.f0 + .05, s) * .035 * sm(0, .5, k) * sm(L, L - .3, s);
  paint.push(...both(grid(cols.length - 1, SV + RV + TV, (u, v, i, j) => {
    const ph = cols[i], s0 = X.S ? outline(ph, L, -L, W)[0] : 0, front = Math.cos(ph) > 0, r = front ? .035 + .035 * sm(P.f0, L, s0) : .03, yh = X.top(s0) - r, yl = Math.min(sill(s0), yh - .02);
    if (j <= SV) return X.at(ph, lerp(yl, yh, j / SV));
    const e = X.at(ph, yh), q = [Math.sign(e[0]) * Math.min(1, Math.abs(Math.cos(ph)) * 1.4), 0], ins = (d) => [e[0] - q[0] * d * (Math.abs(s0) > L * .93 ? 1 : 0), Math.max(0, e[1] - d * Math.min(1, e[1] / .35))];
    if (j <= SV + RV) { const a = (j - SV) / RV * PI / 2, o = ins(r * (1 - Math.cos(a))); return [o[0], o[1], yh + r * Math.sin(a)]; }
    const k = (j - SV - RV) / TV, o = ins(r); return [o[0], o[1] * (1 - k), yh + r + crown(o[0], k)];
  })));
  // タイヤハウスと床
  for (const a of [AF, AR]) {
    dark.push(...both(grid(lo ? 8 : 18, 1, (u, v) => { const t = PI * (u * 1.2 - .1); return [a + arch * Math.cos(t), lerp(.36, W - .05, v), R + arch * Math.sin(t)]; })), ...both(grid(1, 1, (u, v) => [a + lerp(-.42, .42, u), .40, lerp(.16, .75, v)])));
    if (!lo) { const p = []; for (let i = 0; i <= 24; i++) { const t = PI * i / 24, s = a + arch * Math.cos(t); p.push(X.S(s, R + arch * Math.sin(t), -.001)); } dark.push(...both(tube(p, .007, 48))); }
  }
  dark.push(box(W * 1.72, .10, L * 1.72, 0, 0, .23));

  // --- 窓と柱と屋根 ---
  const cab = (v0, v1, p0, p1, nu, nv, d = 0) => grid(lo ? Math.ceil(nu / 2.5) : nu, lo ? Math.max(1, Math.ceil(nv / 3)) : nv, (u, v) => X.cab(lerp(p0, p1, u), lerp(v0, v1, v), d));
  const pA = phZ(.90, true), pD = phZ(.80, false), G0 = .07, G1 = .885, skin = (a, b, n) => paint.push(...both(cab(-.03, 1, a, b, n, 10)));
  glass.push(...both(cab(-.02, .95, 0, pA, 20, 10, -.004))); paint.push(...both(cab(.95, 1, 0, pA, 20, 1)));
  let last = pA; const W0 = P.win.map(([a, b]) => [X.cg(a), X.cg(b)]);
  W0.forEach(([a, b], i) => { const isB = i && P.black.length >= i; if (isB) black.push(...both(cab(G0, G1, last, a, 3, 8, .001))); else skin(last, a, 8); if (isB) paint.push(...both(cab(-.03, G0, last, a, 3, 2)), ...both(cab(G1, 1, last, a, 3, 2)));
    (i >= W0.length - (P.solio ? 2 : 1) ? glassD : glass).push(...both(cab(G0, G1, a, b, 12, 8, -.005))); paint.push(...both(cab(-.03, G0, a, b, 12, 2)), ...both(cab(G1, 1, a, b, 12, 2))); last = b; });
  skin(last, pD, 14); glassD.push(...both(cab(.10, .84, pD, PI, 14, 8, -.004))); paint.push(...both(cab(-.03, .10, pD, PI, 14, 2)), ...both(cab(.84, 1, pD, PI, 14, 2)));
  if (!lo) { // 窓の縁のゴムと、窓下のモール
    const line = (f) => tube(Array.from({ length: 25 }, (_, i) => f(i / 24)), .006, 48, false, 5), loop = (a, b, v0, v1) => [line((t) => X.cab(X.cg(lerp(a, b, t)), v0, .001)), line((t) => X.cab(X.cg(lerp(a, b, t)), v1, .001)), line((t) => X.cab(X.cg(a), lerp(v0, v1, t), .001)), line((t) => X.cab(X.cg(b), lerp(v0, v1, t), .001))].flatMap(both);
    dark.push(...loop(P.win[0][0], P.win[0][1], G0, G1), ...loop(P.win[1][0], P.win[2][1], G0, G1), ...loop(P.win[3][0], P.win[3][1], G0, G1)); const e = []; for (let i = 0; i <= 14; i++) e.push(X.cab(lerp(pD, PI, i / 14), .10, .001)); dark.push(...both(tube(e, .006, 40)));
    const e2 = []; for (let i = 0; i <= 10; i++) e2.push(X.cab(pA, lerp(-.02, .95, i / 10), .001)); dark.push(...both(tube(e2, .007, 30)));
  }
  const RM = (P.f1 + P.b1) / 2, rise = P.H - X.roof;
  paint.push(...both(grid(lo ? 20 : 64, lo ? 5 : 14, (u, v) => { const [s, z, y] = X.cab(PI * u, 1), w = 1 - v; return [RM + (s - RM) * w, z * w, y + rise * Math.pow(1 - Math.pow(w, 5), .55)]; })));
  // 後端のひさしと高い位置の制動灯
  paint.push(...both(grid(4, 6, (u, v) => { const a = v * PI; return [P.b1 - .02 - (.10 - .05 * u * u) * Math.sin(a), P.w1 * .90 * u, X.roof + .012 - .022 * Math.cos(a)]; }))); tail.push(box(.30, .014, .012, P.b1 - .118, 0, X.roof + .004));

  // --- 前まわり ---
  const patch = (fn, z0, z1, y0, y1, d, nu = 14, nv = 5) => grid(lo ? Math.ceil(nu / 2.5) : nu, lo ? 2 : nv, (u, v) => { const z = lerp(z0, z1, u); const a = typeof y0 === 'function' ? y0(u) : y0, b = typeof y1 === 'function' ? y1(u) : y1; return fn(z, lerp(a, b, v), d); });
  const hy = nose - .045, hh = P.solio ? .165 : .15, zi = W * (P.solio ? .60 : .58), zo = W * .985; // 前照灯: 内側から角を回って側面まで
  const wrap = (u) => lerp(phZ(zi / W, true), phS((L - (P.solio ? .30 : .34)) / L), u), lampP = (y0, y1, d, u0 = 0, u1 = 1, n = 18) => grid(lo ? 6 : n, lo ? 2 : 6, (u, v) => { const t = lerp(u0, u1, u); return X.at(wrap(t), lerp(y0(t), y1(t), v), d); });
  const y0 = (t) => hy - hh + .012 * t + .05 * sm(.72, 1, t), y1 = (t) => hy + .018 * t - .02 * sm(.75, 1, t);
  black.push(...both(lampP(y0, y1, .006))); chrome.push(...both(lampP((t) => y0(t) - .012, y0, .011, 0, .93)));
  head.push(...both(lampP((t) => y1(t) - .026, (t) => y1(t) - .012, .011, .04, .84))); // 位置灯の光の帯
  for (const t of [.24, .50]) { const c = X.at(wrap(t), hy - hh * .56, .006), n = X.at(wrap(t), hy - hh * .56, .03), a = Math.atan2(n[1] - c[1], n[0] - c[0]), r = hh * .29; for (const m of [-1, 1]) { const put = (g) => g.rotateX(-PI / 2).rotateY(-m * a).translate(m * c[1], c[2], -c[0]); chrome.push(put(lathe([[r * 1.22, 0], [r * 1.2, .014], [r, .012], [r * .92, .002]], 26))); head.push(put(lathe([[r * .92, .003], [r * .7, .012], [r * .35, .018], [0, .02]], 22))); } }
  const gz = zi - .012, gy0 = hy - hh - .035, gy1 = hy - .004; // グリル
  dark.push(...both(patch(X.F, 0, gz, gy0, gy1, .003, 14, 5)));
  const bar = (y, r, z1, d) => { const p = []; for (let i = -14; i <= 14; i++) { const z = z1 * i / 14, q = X.F(Math.abs(z), y, d * (1 - .9 * Math.pow(Math.abs(i) / 14, 6))); p.push([q[0], Math.sign(z) * q[1], y]); } return tube(p, r, 60, false, 8); };
  if (P.solio) { // 横いっぱいに広がるメッキの格子: 灯火の間から下へ続き、灯火の下では外側まで伸びて下の開口部につながる
    const gl = .545, zo2 = W * .80; dark.push(...both(patch(X.F, 0, zo2, (u) => gl + .05 * sm(.8, 1, u), gy0 + .012, .003, 18, 3)));
    for (let i = 0; i < 4; i++) chrome.push(bar(lerp(gy0 + .045, gy1 - .012, i / 3), .0095, gz - .006, .011));
    chrome.push(bar(gy0 + .004, .012, zo2 + .035, .012), bar(lerp(gl, gy0, .5), .0095, zo2 + .005, .011), bar(gl, .013, zo2 - .03, .012));
  } else { for (let i = 0; i < 4; i++) chrome.push(bar(lerp(gy0 + .035, gy1 - .012, i / 3), lo ? .006 : .0075, gz - .006, .010)); chrome.push(bar(gy0, .014, gz + .02, .010)); }
  dark.push(...both(patch(X.F, 0, W * .74, .245, .375, .003, 14, 4))); for (const y of [.29, .33]) black.push(bar(y, .006, W * .72, .009)); chrome.push(bar(.385, .006, W * .74, .006));
  for (const m of [-1, 1]) { const q = X.F(W * .74, .435, .002); const g = new THREE.CylinderGeometry(.036, .036, .012, 16).rotateX(PI / 2); dark.push(g.clone().scale(1.5, 1.5, 1).translate(m * q[1], q[2], -q[0])); chrome.push(g.translate(m * q[1], q[2], -q[0] - .005)); }
  if (P.solio) { // 車名のしるし
    const S = [[0, 1], [1, .42], [.62, .22], [.02, .55], [-.28, .38], [1, -.32], [0, -1], [-1, -.42], [-.62, -.22], [-.02, -.55], [.28, -.38], [-1, .32]], sh = new THREE.Shape(S.map(([x, y]) => new THREE.Vector2(-x * .047, y * .052)));
    const mk = () => new THREE.ExtrudeGeometry(sh, { depth: .007, bevelEnabled: true, bevelSize: .002, bevelThickness: .002, bevelSegments: 2 });
    const f = X.F(0, (gy0 + gy1) / 2 + .01, .018), b = X.B(0, belt - .10, .004); chrome.push(mk().rotateY(PI).scale(-1, 1, 1).translate(0, f[2], -f[0]), mk().scale(-1, 1, 1).translate(0, b[2], -b[0]));
    const SEG = { S: [0, 1, 3, 4, 6], O: [0, 1, 2, 4, 5, 6], L: [1, 2, 6], I: [8] }, seg = [[0, 1, 1, 0], [-.5, .5, 0, 1], [-.5, -.5, 0, 1], [0, 0, 1, 0], [.5, -.5, 0, 1], [.5, .5, 0, 1], [0, -1, 1, 0], 0, [0, 0, 0, 2]]; // 7 本の棒で SOLIO
    [...'SOLIO'].forEach((c, i) => { for (const k of SEG[c]) { const [x, y, w, h] = seg[k], cx = -W * .62 + i * .042 + x * .024, cy = belt - .125 + y * .015, q = X.B(Math.abs(cx), cy, .004); chrome.push(box(w ? .028 : .0055, h ? .0155 * h + .0045 : .0055, .005, q[0], cx, cy)); } });
  } else chrome.push(...both(patch(X.F, 0, .05, (gy0 + gy1) / 2 - .03, (gy0 + gy1) / 2 + .03, .018, 2, 2)));

  // --- 後ろまわり ---
  const ty0 = belt - (P.solio ? .33 : .28), ty1 = belt - .025, tw = (u) => lerp(phS((-L + (P.solio ? .16 : .2)) / L), phZ(.70, false), u); // 縦長の尾灯
  tail.push(...both(grid(lo ? 5 : 16, lo ? 2 : 8, (u, v) => X.at(tw(u), lerp(ty0 + .02 * u, ty1, v), .010 * Math.sin(PI * Math.min(1, u * 1.02)) * .6 + .006)))); if (!lo) { for (const v of [.36, .62]) white.push(...both(grid(10, 2, (u, k) => X.at(tw(lerp(.35, .95, u)), lerp(ty0, ty1, v + (k - .5) * .13), .0165)))); dark.push(...both(grid(16, 1, (u, v) => X.at(tw(u), ty0 + .02 * u - .012 + v * .012, .009)))); }
  chrome.push(...both(patch(X.B, 0, W * .60, belt - .195, belt - .165, .014, 14, 2)));
  dark.push(...both(patch(X.B, 0, .21, belt - .40, belt - .20, .003, 6, 3)), ...both(patch(X.B, 0, W * .80, .24, .33, .003, 14, 3))); amber.push(...both(patch(X.B, W * .62, W * .80, .43, .46, .006, 6, 1)));
  const plate = (s, y, r) => { const g = new THREE.PlaneGeometry(.33, .165), u = uvPlate(); g.attributes.uv.array.set([u[6], u[7], u[4], u[5], u[0], u[1], u[2], u[3]]); g.rotateY(r).translate(0, y, -s); return g; };
  plates.push(plate(X.F(0, .34, .028)[0], .34, PI), plate(X.B(0, belt - .30, .012)[0], belt - .30, 0));

  // --- 側面: ドアの隙間、取っ手、レール、鏡 ---
  const gap = (pts, r = .0042) => dark.push(...both(tube(pts.map(([s, y]) => X.S(s, y, -.0016)), r, pts.length * 5, false, 4)));
  const vert = (s, a, b, k = 0) => Array.from({ length: 9 }, (_, i) => [s + k * Math.sin(i / 8 * PI), lerp(a, b, i / 8)]), D = P.win.slice(-3).map((w) => w[0]), dF = P.win[P.win.length > 3 ? 1 : 0], dR = P.win[P.win.length > 3 ? 2 : 1], ym = belt - .13;
  const d0 = dF[0] + .06, d1 = (dF[1] + dR[0]) / 2, d2 = Math.max(dR[1] - .03, AR + (P.solio || P.H > 1.7 ? -1 : 1) * .02);
  gap(vert(d0, .26, belt)); gap(vert(d1, .26, belt)); gap([[dR[1] - .02, belt], [dR[1] - .02, .82], [d2 + .06, .72], [Math.max(d2 + .10, AR + arch + .03), .55], [Math.max(d2 + .10, AR + arch + .03), .27]]); gap([[d0, .262], [lerp(d0, d1, .5), .262], [d1, .262], [lerp(d1, AR + arch, .5), .262], [AR + arch + .03, .262]]);
  if (P.solio || P.H > 1.7) gap(Array.from({ length: 10 }, (_, i) => [lerp(dR[1] - .06, -L * .90, i / 9), belt - .045]), .007); // スライドドアのレール
  dark.push(...both(grid(lo ? 6 : 30, 1, (u, v) => X.S(lerp(AF - arch - .02, AR + arch + .02, u), lerp(.195, .245, v), .004))));
  for (const s of [d1 + .12, d1 - .16]) { const p = X.S(s, ym, 0); paint.push(...both(new THREE.CapsuleGeometry(.014, .15, 4, 8).rotateX(PI / 2).scale(1, 1.1, 1).translate(p[1] + .024, ym, -s))); dark.push(...both(new THREE.SphereGeometry(1, 10, 6).scale(.006, .026, .06).translate(p[1] + .001, ym, -s))); }
  const ms = P.f0 - (P.solio ? .34 : .40), mz = X.S(ms, belt, 0)[1]; paint.push(...both(new THREE.SphereGeometry(1, lo ? 8 : 20, lo ? 6 : 14).scale(.095, .072, .055).translate(mz + .105, belt + .105, -ms))); black.push(...both(new THREE.SphereGeometry(1, 10, 8).scale(.06, .022, .03).translate(mz + .03, belt + .045, -ms))); chrome.push(...both(new THREE.CircleGeometry(1, 20).scale(.078, .058, 1).translate(mz + .105, belt + .105, -(ms - .056)))); amber.push(...both(new THREE.SphereGeometry(1, 8, 5).scale(.055, .007, .012).translate(mz + .125, belt + .10, -(ms + .052))));
  if (P.taxi) { white.push(new THREE.BoxGeometry(.42, .13, .16).translate(0, P.H + .06, -.15)); }
  if (!lo) {
    // ボンネットの隙間・ワイパー・アンテナ
    { const p = []; for (let i = 0; i <= 14; i++) { const s = lerp(P.f0 + .02, L - .10, i / 14), z = X.S(Math.min(s, L * .955), .8, 0)[1] - .085; p.push([s, z, X.top(s) + crown(s, .1) + .0012]); } dark.push(...both(tube(p, .0036, 40, false, 4))); }
    { const p = []; for (let i = -14; i <= 14; i++) { const z = .66 * i / 14; const q = X.F(Math.abs(z), nose, -.07); p.push([q[0], z, nose + .003 + crown(q[0], .6)]); } dark.push(tube(p, .0032, 50, false, 4)); }
    dark.push(...both(grid(10, 1, (u, v) => { const z = .70 * u; const e = X.cab(phZ(z / W, true), -.02, .01); return [e[0] + .085 * v - .01, z, belt + .006 + crown(e[0] + .05, .5)]; })));
    for (const [z, d] of [[-.52, .62], [.12, .50]]) { const q = (x, v) => X.cab(phZ(Math.min(.89, Math.abs(x) / W), true), v, .010); dark.push(tube(Array.from({ length: 6 }, (_, i) => { const x = z + d * i / 5, e = q(x, .02 + .10 * Math.sin(i / 5 * 1.5)); return [e[0], x, e[2]]; }), .0065, 14, false, 5)); }
    { const e = X.cab(PI, .13, .012), f = X.cab(PI, .20, .012); dark.push(tube([[e[0], 0, e[2]], [f[0] - .004, .17, f[2]], [f[0], .34, f[2]]], .006, 12, false, 5)); }
    dark.push(tube([[P.b1 + .20, 0, P.H - .01], [P.b1 + .10, 0, P.H + .05], [P.b1 - .02, 0, P.H + .13]], .004, 8, false, 5));
    // 室内: 座席 (前 2、後ろ 3)、計器盤、ハンドル、運転者 (右ハンドル) の影
    const cush = (w, h, l, s, z, y, r) => { const g = new THREE.BoxGeometry(w, h, l, 6, 6, 4), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = new THREE.Vector3().fromBufferAttribute(p, i), n = [a.x / w * 2, a.y / h * 2, a.z / l * 2].map((v) => v * v); const k = 1 - .10 * (n[0] * n[1] + n[1] * n[2] + n[0] * n[2]); p.setXYZ(i, a.x * k, a.y * k, a.z * k); } g.computeVertexNormals(); return g.rotateX(r).translate(z, y, -s); };
    for (const z of [-.34, .34]) seat.push(cush(.52, .15, .52, .12, z, .68, -.05), cush(.50, .60, .13, -.20, z, .98, .18), cush(.27, .19, .09, -.29, z, 1.36, .12), cush(.60, .15, .48, -.86, z, .68, 0), cush(.58, .56, .12, -1.14, z, .95, .2), cush(.25, .16, .09, -1.22, z, 1.30, .12));
    dark.push(box(1.42, .02, 2.7, -.35, 0, .52), box(1.44, .20, .34, .92, 0, .92), box(.42, .05, .16, .90, 0, 1.04), new THREE.TorusGeometry(.175, .013, 8, 32).rotateX(-.45).translate(.34, .98, -.56), box(.02, .02, .3, .70, .34, .95), box(.19, .05, .02, .62, 0, 1.52));
    seat.push(new THREE.SphereGeometry(.10, 16, 12).scale(.88, 1.15, 1).translate(.34, 1.33, .02), new THREE.CapsuleGeometry(.15, .26, 6, 12).scale(1.3, 1, .72).translate(.34, .98, .06), new THREE.CylinderGeometry(.045, .05, .1, 8).translate(.34, 1.20, .03));
  }
  const M = (a) => mergeGeometries(a.map((g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n; }));

  // --- 車輪 (軸は x): アルミホイール ---
  const w = R, tire = lathe([[w * .645, -.078], [w * .70, -.086], [w * .90, -.084], [w * .975, -.068], [w, -.05], [w, .05], [w * .975, .068], [w * .90, .084], [w * .70, .086], [w * .645, .078]], 44).rotateZ(-PI / 2), hub = [], rim = [];
  for (const m of [-1, 1]) { hub.push(lathe([[w * .665, m * .078], [w * .655, m * .086], [w * .60, m * .080], [w * .585, m * .030]], 40).rotateZ(-PI / 2), lathe([[w * .17, m * .060], [w * .16, m * .078], [w * .08, m * .082], [0, m * .082]], 20).rotateZ(-PI / 2)); rim.push(lathe([[w * .60, m * .022], [0, m * .020]], 24).rotateZ(-PI / 2));
    for (let i = 0; i < (lo ? 5 : 8); i++) { const a = i / (lo ? 5 : 8) * 2 * PI; if (lo) hub.push(new THREE.BoxGeometry(.012, w * .48, .062).translate(m * .068, w * .37, 0).rotateX(a)); else for (const k of [-.13, .13]) hub.push(new THREE.BoxGeometry(.016, w * .47, .020).translate(0, w * .24, 0).rotateX(k * .55).translate(m * .070, w * .135, 0).rotateX(a + k)); } }
  if (lo) { // 周囲の車: 色つきの 1 枚にまとめて描画回数を抑える
    const C = (a, c) => { const g = M(a); g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => c).flat(), 3)); return g; };
    return { P, paint: M(paint), glass: M([...glass, ...glassD]), trim: mergeGeometries([C(dark, [.012, .012, .013]), C(black, [.015, .015, .017]), C(chrome, [.5, .51, .52]), C(amber, [.55, .10, .02]), C(white.length ? white.concat(plates) : plates, [.75, .75, .73])]), head: M(head), tail: M(tail), wheel: mergeGeometries([C([tire], [.013, .013, .013]), C(hub, [.42, .43, .44]), C(rim, [.02, .02, .021])]) };
  }
  return { P, paint: M(paint), black: M(black), chrome: M(chrome), glass: M(glass), glassD: M(glassD), dark: M(dark), head: M(head), tail: M(tail), amber: M(amber), seat: M(seat), white: M(white), plate: M(plates), tire: M([tire]), hub: M(hub), rim: M(rim) };
}

// 周囲の景色を映す塗装
const refl = (expr, own) => ({
  fPars: 'uniform samplerCube uCube; uniform vec3 uSunCol;',
  before: { opaque_fragment: `{vec3 V=normalize(vWV),Nw=inverseTransformDirection(normal,viewMatrix);vec3 R=reflect(V,Nw);float c=clamp(-dot(V,Nw),0.,1.);float F=pow(1.-c,5.);${expr}}` },
  after: own ? { dithering_fragment: 'gl_FragColor.a=0.;' } : {},
});
export function carMaterials(own, signT) {
  const D = { side: THREE.DoubleSide };
  const coat = 'float f=.04+.70*F; outgoingLight=outgoingLight*(1.-f)+min(textureLod(uCube,R,.5).rgb,vec3(30.))*f;';
  const chrome = 'vec3 k=min(textureLod(uCube,R,.8).rgb,vec3(24.)); outgoingLight=outgoingLight*.12+k*mix(vec3(.66,.67,.68),vec3(1.),F);';
  const glass = 'float f=.06+.9*F; vec3 k=min(textureLod(uCube,R,.4).rgb,vec3(30.)); outgoingLight=outgoingLight*.25*(1.-f)+k*f/max(diffuseColor.a+(1.-diffuseColor.a)*f,.01); diffuseColor.a=diffuseColor.a+(1.-diffuseColor.a)*f;';
  const lamp = (k) => refl(`outgoingLight+=min(textureLod(uCube,R,.5).rgb,vec3(20.))*(${k}+F);`, own), plain = own ? refl('', true) : {};
  const m = {
    paint: std({ color: 0xffffff, roughness: .5, metalness: .1, envMapIntensity: .95, ...D }, refl(coat, own)),
    head: std({ color: 0xdfe5e8, roughness: .1, emissive: 0xeaf2ff, emissiveIntensity: 0, ...D }, lamp('.12')),
    tail: std({ color: 0x8a0806, roughness: .15, emissive: 0xff0c03, emissiveIntensity: .3, ...D }, lamp('.05')),
    glass: std({ color: 0x0b0f10, roughness: .2, transparent: true, opacity: own ? .38 : .86, depthWrite: false, ...D }, refl(glass, false)),
  };
  if (!own) return Object.assign(m, { trim: std({ vertexColors: true, roughness: .5, ...D }), wheel: std({ vertexColors: true, roughness: .55, ...D }) });
  return Object.assign(m, {
    black: std({ color: 0x08090a, roughness: .25, ...D }, refl(coat, true)),
    chrome: std({ color: 0x9a9c9e, roughness: .3, metalness: .9, ...D }, refl(chrome, true)),
    glassD: std({ color: 0x07090a, roughness: .2, transparent: true, opacity: .80, depthWrite: false, ...D }, refl(glass, false)),
    dark: std({ color: 0x0c0c0d, roughness: .75, ...D }, plain), seat: std({ color: 0x2c2b2b, roughness: .85, ...D }, plain),
    amber: std({ color: 0xb8480a, roughness: .15, emissive: 0xff6a08, emissiveIntensity: .1, ...D }, lamp('.05')), white: std({ color: 0xdadcdc, roughness: .15, ...D }, lamp('.08')),
    plate: std({ map: signT, roughness: .5, side: THREE.DoubleSide }, plain), tire: std({ color: 0x131313, roughness: .9, ...D }, plain), hub: std({ color: 0xaeb1b4, roughness: .32, metalness: .75, ...D }, refl('float f=.10+.6*F; outgoingLight+=min(textureLod(uCube,R,2.).rgb,vec3(12.))*f;', true)), rim: std({ color: 0x141516, roughness: .6, ...D }, plain),
  });
}
export const wheelsOf = (P) => [[-P.tw, P.AF], [P.tw, P.AF], [-P.tw, P.AR], [P.tw, P.AR]];

export function makePlayer(geo, mat) {
  const root = new THREE.Group(), body = new THREE.Group(), wheels = []; root.add(body);
  for (const k of ['paint', 'black', 'chrome', 'dark', 'seat', 'head', 'tail', 'amber', 'white', 'plate', 'glass', 'glassD']) { const g = k[0] === 'g', m = new THREE.Mesh(geo[k], mat[k]); m.castShadow = !g; m.receiveShadow = !g; if (g) m.renderOrder = 5; body.add(m); }
  for (const [x, s] of wheelsOf(geo.P)) {
    const st = new THREE.Group(), sp = new THREE.Group(); st.position.set(x, geo.P.R, -s); st.add(sp);
    for (const k of ['tire', 'hub', 'rim']) { const w = new THREE.Mesh(geo[k], mat[k]); w.castShadow = k === 'tire'; w.receiveShadow = true; sp.add(w); }
    root.add(st); wheels.push({ st, sp });
  }
  return { root, body, wheels };
}
