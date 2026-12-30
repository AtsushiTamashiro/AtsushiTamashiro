// サトウキビ畑(ウージ)と亀甲墓。敷地の場所と当たり判定は houses.js の SITES にまとめてある
import * as THREE from '../vendor/three.module.min.js';
import { Build, stones, stand, houseMat, KIND as K, SITES, toW } from './houses.js';
import { rng, lerp, clamp, smooth, mound } from './land.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), C = h => new THREE.Color(h);
const FIELD = SITES[2], TOMB = SITES[3];

/* ---------- サトウキビ ---------- */
// 一株。hi と lo は同じ乱数で育てるので、切り替わっても姿がそろう
function cane(Shape, seed, plumes, hi) {
  const S = new Shape(), r = rng(seed), sway = y => .012 * y + .062 * y * y;
  const strap = (o, a, up, L, w, droop, c0, c1, ao, twist) => {      // 弓なりに垂れる細長い葉
    const N = hi ? 7 : 3, d = V(Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up)), s = V(-Math.sin(a), 0, Math.cos(a)), P = [], M = []; let p = o.clone();
    for (let i = 0; i <= N; i++) { P.push(p.clone()); M.push(V().crossVectors(s, d).normalize().addScaledVector(s, twist * i / N).normalize()); p.addScaledVector(d, L / N); d.y -= droop / N * (1 + 1.4 * i / N); d.normalize(); }
    const W = i => w * (hi ? 1 : 1.35) * Math.pow(Math.max(0, 1 - (i / N) ** 2.2), .8) * (.55 + .45 * Math.min(1, i / N * 5));
    for (let i = 0; i < N; i++) { const c = j => c0.clone().lerp(c1, (j / N) ** 1.5), k = j => sway(Math.max(0, o.y)) + .10 * (j / N), E = (j, m) => P[j].clone().addScaledVector(s, m * W(j)).addScaledVector(M[j], W(j) * .35 * Math.abs(m));
      S.mt = [0, ao]; if (hi) for (const m of [-1, 1]) { const n = j => M[j].clone().addScaledVector(s, -m * .45).normalize(); S.quad(P[i], P[i + 1], E(i + 1, m), E(i, m), [c(i), c(i + 1), c(i + 1), c(i)], [k(i), k(i + 1), k(i + 1), k(i)], [n(i), n(i + 1), n(i + 1), n(i)]); }
      else S.quad(E(i, -1), E(i + 1, -1), E(i + 1, 1), E(i, 1), [c(i), c(i + 1), c(i + 1), c(i)], [k(i), k(i + 1), k(i + 1), k(i)], [M[i], M[i + 1], M[i + 1], M[i]]); }
  };
  for (let q = 0; q < 6; q++) {
    const a = q / 6 * 6.283 + r(), R = .07 + r() * .20, lean = .10 + r() * .22, H = 1.65 + r() * .65, bx = Math.cos(a) * R, bz = Math.sin(a) * R, at = t => V(bx + Math.cos(a) * lean * t * t * H * .6, t * H - .05, bz + Math.sin(a) * lean * t * t * H * .6), hue = r(), base = C('#8a8a3c').lerp(C(hue < .4 ? '#6d3f3c' : '#a39a4a'), r() * .8);
    if (hi || q % 2 === 0) { const n = hi ? 11 : 3; S.mt = [3, .55]; S.tube(Array.from({ length: n + 1 }, (_, i) => at(i / n)), t => (hi ? .0145 : .024) * (1 - .25 * t), i => base.clone().multiplyScalar(.75 + .25 * i / n), t => sway(t * H), hi ? 6 : 3);
      if (hi) for (let i = 1; i < 11; i++) { const p = at(i / 11); S.tube([p.clone().add(V(0, -.010, 0)), p.clone().add(V(0, .004, 0))], () => .0162, C(i % 2 ? '#4a3a26' : '#5b4c2e'), () => sway(p.y), 6); } }
    const T = at(1);
    for (let i = 0; i < 9; i++) { const ga = a + i * 2.55 + r() * .5, y = r() * .42 - (i < 3 ? .5 : 0), L = .95 + r() * .55, up = lerp(.55, 1.35, i / 8) + (r() - .5) * .2, dr = 1.5 + r() * .7, tw = (r() - .5) * .8, g = C('#3f6420').lerp(C('#7c9a38'), r()); if (hi || i % 2 === 0) strap(T.clone().add(V(0, -.42 + y + i * .03, 0)), ga, up, L, .017 + r() * .006, dr, g.clone().multiplyScalar(.85), r() < .3 ? C('#a69a50') : g, clamp(.42 + i * .07, .3, 1), tw); else r(), r() < .3; }
    for (let i = 0; i < 4; i++) { const p = at(.25 + r() * .5), ga = r() * 6.283, L = .6 + r() * .4, dr = 2.2 + r(); if (hi || (q % 3 === 0 && i < 2)) strap(p, ga, .1, L, .014, dr, C('#a08a58'), C('#8b7446'), .30 + .15 * p.y, .5); }      // 枯れ葉
    if (q < plumes) {                                                                                              // 銀色の穂
      const o = T.clone().add(V(0, .1, 0)), top = V(Math.cos(a) * .16, .95 + r() * .3, Math.sin(a) * .16), P = t => o.clone().addScaledVector(top, t).add(V(Math.cos(a) * .10 * t * t, 0, Math.sin(a) * .10 * t * t)); S.mt = [3, .9]; S.tube([P(0), P(.5), P(1)], t => .006 * (1 - .6 * t), C('#a9a267'), t => sway(o.y + t), 3);
      const m = 90; S.mt = [4, .95]; for (let i = 0; i < m; i++) { const t = .38 + .62 * r(), ga = r() * 6.283, L = (.20 * Math.pow(Math.sin(Math.PI * clamp((t - .30) / .74)), .7) + .03) * (.7 + r() * .5), b = P(t), e = b.clone().add(V(Math.cos(ga) * L, L * .75, Math.sin(ga) * L)), s = V(-Math.sin(ga), 0, Math.cos(ga)).multiplyScalar(hi ? .008 : .022), c = C('#cfc3b4').lerp(C(r() < .5 ? '#b99a92' : '#ece6d8'), r()), k = sway(o.y + t), mid = b.clone().lerp(e, .55); if (!hi && i % 4) continue; S.tri(b, mid.clone().add(s), e, c, [k, k + .03, k + .06]); S.tri(b, e, mid.clone().sub(s), c, [k, k + .06, k + .03]); }
    }
  }
  return S.geo();
}
function makeField(scene, Shape, leafMat, small) {
  const s = FIELD, r = rng(815), B = new Build(8, 1), nx = small ? 90 : 148, rowX = [];
  for (const e of [-1, 1]) for (let i = 0; i < 6; i++) rowX.push(e * (2.45 + i * 1.32));
  // 島尻マージの赤い土と、畝のもりあがり。車のわだちが中央を通る
  const ridge = x => lerp(.07 - .075 * Math.exp(-(((Math.abs(x) - .78) / .20) ** 2)), bed(x), smooth(1.45, 2.1, Math.abs(x))), bed = x => .10 + .09 * Math.cos((Math.abs(x) - 2.45) / 1.32 * 6.283) * smooth(9.9, 9.2, Math.abs(x)) - .08 * smooth(9.4, 10, Math.abs(x));
  B.sheet(nx, 64, (u, v) => { const x = (u - .5) * 20, z = (v - .5) * 28; const w = .35 * Math.sin(x * 1.7 + z * .9) + .3 * Math.sin(z * 2.3 - x * .6); return V(x, ridge(x) - .34 * Math.max(smooth(9.0, 9.9, Math.abs(x) + w * .6), smooth(13.1, 14, Math.abs(z) + w) * (Math.abs(x) < 1.4 && z > 0 ? .3 : 1)), z); }, K.SOIL, C('#ffffff'), { out: V(0, -99, 0), tx: (u, v, q) => [q.x, q.z, smooth(1.0, 1.7, Math.abs(q.x))], ao: 0 });
  for (let i = 0; i < B.m.length; i += 3) { const x = B.p[i], z = B.p[i + 2]; B.m[i + 1] = lerp(.92, .42, smooth(1.2, 2.3, Math.abs(x)) * smooth(10, 9.2, Math.abs(x)) * smooth(14, 13, Math.abs(z))); }
  const soil = B.mesh(houseMat, s); soil.layers.disable(1); scene.add(soil);
  // 株の配置。近い株だけ細かい形へ差しかえる
  const kinds = [[31, 0], [32, 2], [33, 1]], NH = small ? 40 : 110, L = [], q = new THREE.Quaternion(), UP = V(0, 1, 0);
  for (const x of rowX) for (let z = -13.1; z < 13.2; z += .56 + r() * .10) { if (r() < .03) continue; const X = x + (r() - .5) * .16, Z = z + (r() - .5) * .14, [wx, wz] = toW(s, X, Z), k = r() * 3 | 0, h = .90 + r() * .22 - .12 * smooth(12, 13.2, Math.abs(z)); L.push({ x: wx, z: wz, k, m: new THREE.Matrix4().compose(V(wx, s.y + .12, wz), q.setFromAxisAngle(UP, r() * 6.283), V(h, h * (.94 + r() * .14), h)) }); }
  const add = (g, n) => { const m = new THREE.InstancedMesh(g, leafMat, n); m.layers.enable(1); scene.add(m); return m; }, D = kinds.map((_, k) => L.filter(e => e.k === k)), sphere = new THREE.Sphere(V(s.x, s.y + 1.5, s.z), 19);
  const lo = kinds.map(([a, p], k) => add(cane(Shape, a, p, false), D[k].length)), hi = kinds.map(([a, p]) => add(cane(Shape, a, p, true), NH)); for (const m of [...lo, ...hi]) m.boundingSphere = sphere;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0); let last = -9, was = null;
  return { list: L, update(t, pl) {
    if (t - last < .25) return; last = t; const far = Math.hypot(pl.x - s.x, pl.z - s.z) > 30; if (far && was === true) return; was = far;
    D.forEach((d, k) => { const N = far ? [] : d.map((e, i) => [Math.hypot(e.x - pl.x, e.z - pl.z), i]).filter(e => e[0] < 11).sort((a, b) => a[0] - b[0]).slice(0, NH / 3 | 0), S = new Set(N.map(e => e[1])); d.forEach((e, i) => lo[k].setMatrixAt(i, S.has(i) ? zero : e.m)); N.forEach((e, i) => hi[k].setMatrixAt(i, d[e[1]].m)); hi[k].count = N.length; hi[k].visible = N.length > 0; lo[k].instanceMatrix.needsUpdate = hi[k].instanceMatrix.needsUpdate = true; });
  } };
}

/* ---------- 亀甲墓 ---------- */
function makeTomb(scene, wall, small) {
  const s = TOMB, B = new Build(small ? 16 : 40, small ? .5 : .28), lime = C('#c4beb0'), pale = C('#d0cabb'), F = -3.4, ZC = -6.75, A = 3.45, D = 3.15;
  B.box(-5.5, 5.5, -.4, 0, F, 4.7, K.SAND, C('#ffffff'), { skip: 'fblrd', occ: false }); B.box(-2.3, 2.3, 0, .10, F, F + 2.2, K.STONE, lime, { cap: K.STONE });
  // 正面の鏡石と墓口。墓口は石のふたで閉じてある
  const wallF = (a, b, y0, y1, d = 0) => B.box(a, b, y0, y1, F - .6, F + d, K.OLD, lime, { skip: 'b' });
  wallF(-3.1, -.42, 0, 1.0); wallF(.42, 3.1, 0, 1.0); wallF(-3.1, 3.1, 1.0, 1.86);
  B.box(-.40, .40, .10, .99, F - .30, F - .13, K.STONE, lime, { sub: .15 }); for (const e of [-1, 1]) B.box(e < 0 ? -.60 : .42, e < 0 ? -.42 : .60, .10, 1.0, F, F + .07, K.STONE, lime, { sub: .2 }); B.box(-.66, .66, 1.0, 1.17, F, F + .10, K.STONE, lime, { sub: .2 });
  // 眉:ゆるく反って両端へ下がる、まるみのある庇
  const X = 3.35, brow = u => { const x = lerp(-X, X, u), t = Math.abs(x) / X; return V(x, 2.02 + .20 * (1 - t * t) - .30 * t ** 5, F - .10 - .28 * t * t); };
  B.sheet(56, 16, (u, v) => { const c = brow(u), a = v * 6.283185, t = Math.abs(u * 2 - 1), k = 1 - .18 * t; return c.add(V(0, Math.sin(a) * .235 * k, Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), .7) * .44 * k)); }, K.OLD, pale, { out: brow, tx: (u, v, q) => [q.x, q.y, 1] });
  B.sheet(48, 1, (u, v) => { const c = brow(u); return c.add(V(0, -.23 + .02 * v, .30 + .10 * v)); }, K.OLD, C('#8f897c'), { out: V(0, 9, 0) });
  // 甲羅:中央がふくらみ、縁に一段の帯がめぐる
  const plan = (a, k) => { const c = Math.cos(a), n = Math.sin(a), e = .84; return [Math.sign(c) * Math.pow(Math.abs(c), e) * A * k, ZC - Math.sign(n) * Math.pow(Math.abs(n), e) * D * k]; }, base = z => lerp(2.18, 2.42, smooth(F, ZC - D, z));
  B.sheet(72, 22, (u, v) => { v = Math.max(0, v); const [x, z] = plan(u * 6.283185, v), h = 1.42 * Math.pow(Math.max(0, 1 - Math.pow(v, 2.3)), .72); return V(x, base(z) + h + .05 * Math.exp(-((x / .5) ** 2)) * (1 - v), z); }, K.OLD, pale, { out: V(0, 0, ZC), tx: (u, v, q) => [q.x, q.z, 1] });
  B.sheet(84, 9, (u, v) => { const [x, z] = plan(u * 6.283185, 1.03), a = v * 6.283185; return V(x * (1 + Math.cos(a) * .052), base(z) + .02 + Math.sin(a) * .15, ZC + (z - ZC) * (1 + Math.cos(a) * .057)); }, K.OLD, lime, { out: (u) => { const [x, z] = plan(u * 6.283185, 1.03); return V(x, base(z) + .02, z); }, tx: (u, v, q) => [q.x, q.y, 1] });
  B.sheet(72, 6, (u, v) => { const [x, z] = plan(u * 6.283185, 1.02); return V(x, lerp(.7, base(z), v), z); }, K.OLD, lime, { out: V(0, 1.5, ZC), tx: (u, v, q) => [q.x + q.z, q.y, 1] });
  // 隅石(ウーシ):眉の両端をうける丸い石
  for (const e of [-1, 1]) { B.lathe(e * 3.12, F - .02, [[0, .30], [.35, .36], [.9, .39], [1.35, .36], [1.62, .29], [1.70, .20], [1.72, .0]], K.STONE, lime, { seg: 28, div: 2 }); B.occ.push([e * 3.12 - .25, e * 3.12 + .25, 0, 1.6, F - .25, F + .22]); }
  B.occ.push([-3.0, 3.0, 1.85, 2.1, F - .35, F + .22], [-2.7, 2.7, 2.2, 2.9, ZC - 2.2, ZC + 2.0]);
  // 袖垣:墓庭を両腕で抱くように曲がり、先は渦になって終わる
  for (const e of [-1, 1]) {
    const path = [[3.2, F - .1], [3.9, F + .05], [4.5, F + .5], [4.85, F + 1.25], [5.0, F + 2.2], [5.05, F + 3.4], [5.05, F + 4.5], [4.98, F + 5.4], [4.72, F + 5.85], [4.38, F + 5.80], [4.28, F + 5.48], [4.46, F + 5.28]], cv = new THREE.CatmullRomCurve3(path.map(p => V(p[0] * e, 0, p[1]))), N = 70, hgt = v => lerp(1.80, 1.02, smooth(.02, .20, v)) - .0 + .22 * smooth(.46, .40, v) - .10 * smooth(.7, 1, v);
    const prof = [[-.21, 0], [-.21, .55], [-.20, .90], [-.27, .91], [-.27, .97], [-.15, 1.03], [0, 1.045], [.15, 1.03], [.27, .97], [.27, .91], [.20, .90], [.21, .55], [.21, 0]], P = v => cv.getPoint(clamp(v)), side = v => { const t = cv.getTangent(clamp(v)); return V(t.z, 0, -t.x); };
    B.sheet(24, N, (u, v) => { const i = clamp(u) * 12, a = Math.min(11, i | 0), f = i - a, w = lerp(prof[a][0], prof[a + 1][0], f), h = lerp(prof[a][1], prof[a + 1][1], f), k = 1 - .35 * smooth(.86, 1, v); return P(v).addScaledVector(side(v), w * k).setY(h * hgt(v)); }, K.OLD, lime, { out: (u, v) => P(v).setY(Math.min(.9, u > .28 && u < .72 ? .8 : u * 0 + .4) * hgt(v)), tx: (u, v, q) => [v * 9, q.y, 1], seed: 0 });
    for (let i = 0; i < 22; i++) { const p = P((i + .5) / 22), h = hgt((i + .5) / 22); B.occ.push([p.x - .13, p.x + .13, 0, h * .9, p.z - .13, p.z + .13]); s.rects.push([p.x - .24, p.x + .24, p.z - .24, p.z + .24]); }
  }
  // 供台、香炉、花いけ、湯のみ
  B.box(-1.25, 1.25, .10, .46, F + .22, F + .86, K.STONE, lime, { sub: .2 }); B.box(-1.6, 1.6, .10, .24, F + .86, F + 1.25, K.STONE, lime, { sub: .2 }); B.box(-.20, .20, .46, .66, F + .44, F + .70, K.STONE, lime, { sub: .1 }); B.box(-.16, .16, .655, .665, F + .47, F + .67, K.SAND, C('#ffffff'), { occ: false, sub: .1 });
  for (const e of [-1, 1]) { B.lathe(e * .82, F + .55, [[.46, .055], [.50, .07], [.62, .075], [.72, .05], [.76, .062], [.76, .045], [.70, 0]], K.GLAZE, C('#dcdcd2'), { seg: 16 }); for (let i = 0; i < 14; i++) { const a = i * 2.4, l = .12 + (i % 5) * .035, d = V(Math.cos(a) * .55, 1, Math.sin(a) * .55).normalize(), o = V(e * .82, .74, F + .55).addScaledVector(d, l), w = V(-Math.sin(a), 0, Math.cos(a)), f = V().crossVectors(w, d); B.sheet(2, 5, (u, v) => o.clone().addScaledVector(d, v * .13).addScaledVector(w, (u - .5) * .062 * Math.sin(Math.PI * clamp(v * .94 + .03))).addScaledVector(f, -.05 * v * v), K.MATTE, C(i % 4 === 0 ? '#9a7a2c' : '#3f6a2c'), { ao: .85 }); } }
  B.lathe(.42, F + .62, [[.46, .026], [.52, .034], [.52, .028], [.48, 0]], K.GLAZE, C('#e6e4da'), { seg: 14 });
  scene.add(B.mesh(houseMat, s)); s.rects.push([-3.9, 3.9, ZC - D - .3, F + .15], [-1.6, 1.6, F, F + 1.25]);
  // 墓庭をかこむ低い石垣
  const w = [[-5.3, 2.5, -5.3, 4.4, .85, .24], [5.3, 4.4, 5.3, 2.5, .85, .24], [-5.4, 4.5, -1.25, 4.5, .85, .24], [1.25, 4.5, 5.4, 4.5, .85, .24], [-1.62, 4.5, -1.15, 4.5, 1.1, .29], [1.15, 4.5, 1.62, 4.5, 1.1, .29]];
  scene.add(stand(new THREE.Mesh(stones(w, 88), wall), s)); for (const [a, b, c, d, , t] of w) s.rects.push([Math.min(a, c) - (b === d ? 0 : t), Math.max(a, c) + (b === d ? 0 : t), Math.min(b, d) - (b === d ? t : 0), Math.max(b, d) + (b === d ? t : 0)]);
}
// 墓の背を丘に抱かせる。甲羅のまわりまで土を盛り、甲羅の下はくぼませる
export const earth = () => mound(TOMB, (x, z) => { const r = Math.hypot(x / 3.3, (z + 6.75) / 3.0), up = smooth(-4.3, -5.9, z) * (1 - smooth(6.5, 13, Math.abs(x))) * (1 - smooth(-14, -22, z)); const side = smooth(6.1, 7.7, Math.abs(x)) * (1 - smooth(7, 13, Math.abs(x))) * smooth(2.5, -4, z); return { up: 2.25 * Math.max(up, side * .75), cap: r < .92 ? 1.6 : 99 }; });

export function makeFarm(scene, Shape, leafMat, small) {
  for (const e of [-1, 1]) FIELD.rects.push(e < 0 ? [-10, -1.95, -13.5, 13.5] : [1.95, 10, -13.5, 13.5]);
  makeTomb(scene, leafMat, small); return makeField(scene, Shape, leafMat, small);
}
