// 鳥と蝶の造形。立つ姿(position)と飛ぶ姿(aP2)を両方持ち、GPUで混ぜる。前が +z、上が +y、単位は実寸(m)
import * as THREE from '../vendor/three.module.min.js';
import { mat } from './shaders.js';
import { lerp, clamp, smooth } from './land.js';

const PLUME = 0, QUILL = 1, HARD = 2, EYE = 3, SCALE = 4;       // 体羽、風切羽、くちばしと脚、目、蝶の翅
const C = h => new THREE.Color(h), mixC = (a, b, t) => C(a).lerp(C(b), t);

class Model {
  p = []; n = []; p2 = []; n2 = []; c = []; f = []; k = []; idx = [];
  // 格子の面。fn(i, j) → { a:立つ姿, b:飛ぶ姿, c:色, f:[横, 縦, 素材, 婚姻色], k:[翼, 首, 脚] }。close = 輪として閉じる
  grid(nu, nv, fn, close = false) {
    const o = this.p.length / 3, Q = [], W = nu + 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) Q.push(fn(close && i === nu ? 0 : i, j, i));
    const I = []; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * W + i; I.push(a, a + 1, a + W, a + W, a + 1, a + W + 1); }
    const nor = key => { const N = Q.map(() => [0, 0, 0]); for (let t = 0; t < I.length; t += 3) { const [A, B, D] = [Q[I[t]][key], Q[I[t + 1]][key], Q[I[t + 2]][key]], u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [D[0] - A[0], D[1] - A[1], D[2] - A[2]], x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (let m = 0; m < 3; m++) for (let e = 0; e < 3; e++) N[I[t + m]][e] += x[e]; }
      if (close) for (let j = 0; j <= nv; j++) for (let e = 0; e < 3; e++) N[j * W][e] = N[j * W + nu][e] = N[j * W][e] + N[j * W + nu][e];
      return N.map(x => { const l = Math.hypot(...x) || 1; return x.map(e => e / l); }); };
    const N1 = nor('a'), N2 = Q[0].b ? nor('b') : N1;
    Q.forEach((q, i) => { this.p.push(...q.a); this.n.push(...N1[i]); this.p2.push(...(q.b || q.a)); this.n2.push(...N2[i]); this.c.push(q.c.r, q.c.g, q.c.b); this.f.push(...q.f); this.k.push(...(q.k || [0, 0, 0])); });
    for (const i of I) this.idx.push(o + i);
  }
  // 輪切り [y, z, 半幅, 半高, x] をなめらかにつなぐ。S1 が立つ姿、S2 が飛ぶ姿
  loft(S1, S2, nu, nv, look) {
    const cv = S => t => { const x = t * (S.length - 1), i = Math.min(S.length - 2, x | 0), u = x - i, g = j => S[clamp(j, 0, S.length - 1)]; return S[0].map((_, e) => { const a = g(i - 1)[e], b = g(i)[e], c = g(i + 1)[e], d = g(i + 2)[e]; return .5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u); }); };
    const A = cv(S1), B = S2 && cv(S2), at = (F, t, th) => { const q = F(t), e = .004, a = F(Math.max(0, t - e)), b = F(Math.min(1, t + e)); let ty = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(ty, tz) || 1; ty /= l; tz /= l; const cs = Math.cos(th), sn = Math.sin(th); return [(q[4] || 0) + cs * Math.max(q[2], 0), q[0] + sn * Math.max(q[3], 0) * tz, q[1] - sn * Math.max(q[3], 0) * ty]; };
    this.grid(nu, nv, (i, j, i0) => { const t = j / nv, th = i / nu * 6.283185; return { a: at(A, t, th), b: B && at(B, t, th), ...look(t, th, i0 / nu, A(t)) }; }, true);
    return A;
  }
  // 羽一枚。o:付け根 dir:平面内の向き L,w:長さと半幅。y は重なりぶんの持ち上げ
  quill(o, a, L, w, col, k, { y = 0, point = .5, bend = 0, side = 1, kind = QUILL, map } = {}) {
    const dx = Math.sin(a), dz = -Math.cos(a), nv = 9;
    this.grid(4, nv, (i, j) => { const v = j / nv, u = i / 2 - 1, W = w * Math.pow(Math.sin(Math.PI * clamp(.10 + .5 * v / point, 0, .5) ), .8) * (v > point ? Math.pow(Math.max(0, 1 - ((v - point) / (1 - point)) ** 2.6), .55) : 1), s = u * W * (u * side > 0 ? 1.15 : .8), b = bend * v * v * L, x = o[0] + dx * L * v + dz * -(s + b), z = o[2] + dz * L * v + dx * (s + b), P = [side * x, o[1] + y + .0016 * u * side + .010 * v * v * L * 4 * (-.3), z]; return { a: map ? map(P, v, u) : P, c: col(v, u), f: [u, v, kind, 0], k }; });
  }
  ball(o, o2, r, col, k, kind = EYE) { this.grid(8, 6, (i, j) => { const a = i / 8 * 6.283, b = j / 6 * Math.PI, d = [Math.cos(a) * Math.sin(b) * r, Math.cos(b) * r, Math.sin(a) * Math.sin(b) * r]; return { a: d.map((e, m) => e + o[m]), b: d.map((e, m) => e + o2[m]), c: col, f: [0, 0, kind, 0], k }; }, true); }
  geo() {
    const g = new THREE.BufferGeometry(); for (const [n, a, s] of [['position', this.p, 3], ['normal', this.n, 3], ['aP2', this.p2, 3], ['aN2', this.n2, 3], ['aCol', this.c, 3], ['aF', this.f, 4], ['aK', this.k, 3]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
    g.setIndex(this.idx); return g;
  }
}

/* 翼。le:前縁の曲線 cov:雨覆の奥行き。上腕の翼は次列風切、手の翼は初列風切 */
function wing(M, { h0, y0, le, arm, tip, cov, sec, pri, white, dark }) {
  for (const s of [1, -1]) {
    const K = [1, 0, 0];
    // 骨と雨覆:前がまるく後ろが薄い断面
    M.grid(14, 16, (i, j) => { const t = j / 16, x = h0 * .3 + (tip - h0 * .3) * t, th = i / 14 * 6.283185, c = cov(x), q = .5 + .5 * Math.cos(th), thick = .010 * (1 - .72 * t) * (.35 + .9 * Math.sqrt(q)) * (s > 0 ? 1 : 1); return { a: [s * x, y0 + .004 + Math.sin(th) * thick * s, le(x) - c * (1 - q)], c: mixC(white, dark, .25 * t), f: [q * 2 - 1, t * 1.6, PLUME, 0], k: K }; }, true);
    const q = (o, a, L, w, i, n, dk, pt) => M.quill(o, a, L, w, (v, u) => mixC(white, dark, dk * smooth(.35, 1, v) + (u > .2 ? .08 : 0)), K, { y: -.0010 * i / n * 6, side: s, point: pt, bend: .06 });
    for (let i = 0; i < sec.n; i++) { const t = i / (sec.n - 1), x = h0 * .8 + (arm - h0 * .8) * t; q([x, y0, le(x) - cov(x) * .62], .05 + .14 * t, sec.L(t), sec.w, i, sec.n, 0, .72); }
    for (let i = 0; i < pri.n; i++) { const t = i / (pri.n - 1), x = lerp(arm, tip * .97, Math.pow(t, .8)); q([x, y0, le(x) - cov(x) * .45], lerp(.20, pri.a, Math.pow(t, 1.15)), pri.L(t), pri.w * (1 - .35 * t), i, pri.n, pri.dk * (.45 + .55 * t), pri.pt); }
    // 大雨覆:風切の付け根をおおう短い羽
    for (let i = 0; i < 13; i++) { const t = i / 12, x = lerp(h0, tip * .9, t); M.quill([x, y0 + .0055, le(x) - cov(x) * .35], .08 + (pri.a * .8) * smooth(.45, 1, t), (sec.L(0) * .52) * (1 - .35 * t), sec.w * .95, v => mixC(white, dark, .12 * t * v), K, { side: s, point: .75 }); }
  }
}

/* ---------- アマサギ ---------- */
export const EGRET_LEG = .236;
export function egret() {
  const M = new Model(), wht = C('#f4f2ea');
  const st = [[-.060, -.205, .013, .003], [-.048, -.165, .026, .012], [-.030, -.112, .042, .034], [-.010, -.052, .055, .055], [.006, .008, .058, .061], [.026, .060, .047, .053], [.058, .096, .030, .036], [.094, .108, .0215, .025], [.130, .098, .0185, .021], [.164, .093, .0180, .0195], [.195, .104, .0185, .0200], [.2125, .124, .0205, .0205], [.2125, .147, .0168, .0170], [.2070, .167, .0082, .0092]];
  const fl = [[-.012, -.215, .040, .003], [-.008, -.165, .034, .012], [-.005, -.108, .043, .034], [0, -.045, .054, .051], [.001, .015, .055, .055], [-.002, .062, .046, .051], [-.013, .096, .034, .043], [-.012, .120, .026, .035], [.001, .137, .022, .028], [.017, .146, .0205, .023], [.029, .153, .0195, .0205], [.0360, .167, .0205, .0205], [.0360, .189, .0168, .0170], [.0305, .209, .0082, .0092]];
  const neck = t => smooth(.40, .78, t);
  const F = M.loft(st, fl, 20, 64, (t, th, u) => { const top = Math.sin(th), head = smooth(.72, .80, t), buff = Math.max(head * smooth(-.35, .25, top), smooth(.44, .52, t) * smooth(.66, .56, t) * smooth(.2, -.5, top), smooth(.12, .22, t) * smooth(.40, .30, t) * smooth(.4, .9, top)); return { c: t > .965 ? C('#d9a838') : wht, f: [u * 2 - 1, t * 3.2, PLUME, buff], k: [0, neck(t), 0] }; });
  const dy = -.1765, dz = .042, off = q => q.map(([y, z, w, h, x]) => x === undefined ? [y + dy, z + dz, w, h] : [y + dy, z + dz, w, h, x]);
  const bill = [[.2070, .160, .0084, .0092], [.2062, .172, .0062, .0074], [.2047, .186, .0044, .0054], [.2025, .201, .0026, .0033], [.2005, .212, .0005, .0007]];
  M.loft(bill, off(bill), 12, 14, (t, th, u) => ({ c: Math.abs(Math.sin(th) + .15) < .16 && Math.abs(Math.cos(th)) > .5 ? C('#6b4a14') : mixC('#dfa01e', '#e8b440', t), f: [u, t, HARD, 0], k: [0, 1, 0] }));
  for (const s of [1, -1]) { const e = [s * .0142, .2165, .1475], e2 = [e[0], e[1] + dy, e[2] + dz]; M.ball(e, e2, .0044, C('#e6c04a'), [0, 1, 0]); const g = [s * .0166, .2168, .1482]; M.ball(g, [g[0], g[1] + dy, g[2] + dz], .0027, C('#050505'), [0, 1, 0]);
    // 脚:もも、すね、足指
    const leg = [[-.040, -.012, .016, .020, s * .024], [-.070, -.020, .010, .012, s * .023], [-.098, -.027, .0046, .0052, s * .0225], [-.128, -.033, .0042, .0046, s * .022], [-.136, -.034, .0054, .0058, s * .022], [-.146, -.032, .0040, .0044, s * .022], [-.190, -.024, .0034, .0036, s * .022], [-.229, -.017, .0040, .0040, s * .022]];
    const legF = [[-.030, -.050, .016, .018, s * .020], [-.030, -.085, .010, .012, s * .018], [-.028, -.115, .0046, .0052, s * .016], [-.026, -.150, .0042, .0046, s * .014], [-.025, -.158, .0052, .0054, s * .014], [-.024, -.168, .0040, .0044, s * .014], [-.020, -.215, .0034, .0036, s * .012], [-.017, -.258, .0040, .0040, s * .012]];
    M.loft(leg, legF, 8, 28, (t, th, u) => ({ c: t < .24 ? wht : mixC('#2c2f26', '#474a37', .5 + .5 * Math.sin(t * 90)), f: [u, t, t < .24 ? PLUME : HARD, 0], k: [0, 0, s * smooth(0, .25, t)] }));
    for (const [a, L] of [[-.5, .042], [0, .050], [.5, .042], [3.14, .028]]) M.loft([[-.229, -.017, .0032, .0030, s * .022], [-.231, -.017 + Math.cos(a) * L * .5, .0026, .0024, s * .022 + Math.sin(a) * L * .5], [-.235, -.017 + Math.cos(a) * L, .0008, .0008, s * .022 + Math.sin(a) * L]], [[-.017, -.258, .0032, .0030, s * .012], [-.016, -.280, .0026, .0024, s * .012 + Math.sin(a) * .005], [-.015, -.258 - L, .0008, .0008, s * .012 + Math.sin(a) * .009]], 6, 6, (t, th, u) => ({ c: C('#34362b'), f: [u, t, HARD, 0], k: [0, 0, s] }));
    // たたんだ翼:体の曲面に沿う。飛ぶときは肩に吸いこまれて消える
    const hid = [s * .02, .005, .03], body = z => { let a = 0, b = .5; for (let i = 0; i < 22; i++) { const m = (a + b) / 2; F(m)[1] < z ? a = m : b = m; } return F(a); };
    const on = (t, th, lift) => { const z = lerp(.072, -.205, t), q = body(Math.max(z, -.195)); return [s * Math.cos(th) * (Math.max(q[2], .014) + lift * (1 - .5 * t)), q[0] + .004 * (1 - t) + Math.sin(th) * (Math.max(q[3], .010) + lift * .8), z]; };
    const top = t => lerp(1.05, 1.35, smooth(0, .5, t)), bot = t => lerp(.35, -.62, smooth(0, .28, t)) + 1.25 * smooth(.42, 1, t);
    M.grid(12, 22, (i, j) => { const t = j / 22, v = i / 12, q = on(t, lerp(bot(t), top(t), v), .0075 * Math.sin(Math.PI * clamp(v * .9 + .1)) + .002); return { a: q, b: hid, c: wht, f: [v * 2 - 1, t * 2.4, PLUME, .0] }; });
    for (let i = 0; i < 9; i++) M.grid(4, 10, (a, j) => { const v = j / 10, u = a / 2 - 1, t0 = .30 + i * .022, t = lerp(t0, .80 + i * .026, v), wd = .15 * Math.pow(Math.sin(Math.PI * clamp(.2 + v * .72)), .7), c = lerp(lerp(bot(.4), top(.4), .10 + i * .095), lerp(.45, .95, i / 8), v); return { a: on(t, c + u * wd, .0105 + .0012 * i + .0012 * u), b: hid, c: mixC('#f4f2ea', '#d9d8cf', .25 * v), f: [u, v, QUILL, 0] }; });
  }
  // 広げた尾羽(飛ぶときだけ)
  for (let i = -4; i <= 4; i++) { const n0 = M.p.length; M.quill([0, 0, 0], i * .11, .085, .013, () => wht, [0, 0, 0], { y: 0, point: .75, map: (P) => [P[0], P[1] - .006 - Math.abs(i) * .0008, P[2] - .165] }); for (let q = n0; q < M.p.length; q += 3) { M.p2[q] = M.p[q]; M.p2[q + 1] = M.p[q + 1]; M.p2[q + 2] = M.p[q + 2]; M.p[q] *= .12; M.p[q + 1] = -.045; M.p[q + 2] = -.15 + (M.p[q + 2] + .165) * .4; } }
  wing(M, { h0: .035, y0: .018, arm: .20, tip: .315, white: '#f4f2ea', dark: '#dcdcd4', le: x => .052 + .030 * Math.sin(Math.min(1, x / .20) * 1.57) - 1.9 * Math.max(0, x - .20) ** 1.6, cov: x => lerp(.085, .030, smooth(.12, .32, x)),
    sec: { n: 13, w: .0155, L: t => .118 - .012 * t }, pri: { n: 10, w: .0155, a: 1.28, L: t => .132 + .050 * Math.sin(t * 2.2), dk: .5, pt: .74 } });
  return { geo: M.geo(), h0: .035, L1: .175 };
}
/* ---------- アジサシ ---------- */
export function tern() {
  const M = new Model(), W = '#f3f5f4', G = '#a9b5bc';
  M.loft([[.002, -.118, .009, .004], [.001, -.095, .015, .011], [-.001, -.060, .022, .021], [-.002, -.018, .0275, .0275], [-.001, .022, .0275, .028], [.002, .055, .0225, .024], [.005, .076, .0180, .0192], [.0065, .095, .0178, .0180], [.0055, .112, .0140, .0145], [.004, .1235, .0072, .0082]], null, 18, 44, (t, th, u) => { const s = Math.sin(th), cap = smooth(.60, .67, t) * smooth(.02, .16, s - .25 * (1 - smooth(.66, .8, t)) + .12 * smooth(.85, 1, t)); return { c: C(W).lerp(C('#8f9ca4'), smooth(.1, .8, s) * .55).lerp(C('#0d0f11'), cap), f: [u * 2 - 1, t * 3, PLUME, 0] }; });
  M.loft([[.0045, .119, .0070, .0078], [.0035, .134, .0044, .0056], [.0015, .150, .0026, .0034], [-.0015, .166, .0004, .0005]], null, 10, 12, (t, th, u) => ({ c: mixC('#a3231a', '#1c0d0c', smooth(.5, .9, t)), f: [u, t, HARD, 0] }));
  for (const s of [1, -1]) M.ball([s * .0150, .0095, .1030], [s * .0150, .0095, .1030], .0032, C('#060606'), [0, 0, 0]);
  for (let i = 0; i < 6; i++) for (const s of [1, -1]) M.quill([.001 + i * .0014, .002 - i * .0004, -.100], .03 + i * .055, .062 + .0042 * i * i + (i === 5 ? .035 : 0), .0080 - .0008 * i, v => mixC(W, '#c9d0d3', v * .6), [0, 0, 0], { side: s, point: .5 });
  wing(M, { h0: .020, y0: .008, arm: .135, tip: .245, white: '#c3ccd1', dark: '#4a565e', le: x => .040 + .030 * Math.sin(Math.min(1, x / .135) * 1.57) - 1.75 * Math.max(0, x - .135) ** 1.55, cov: x => lerp(.050, .017, smooth(.09, .25, x)),
    sec: { n: 13, w: .0095, L: t => .058 - .004 * t }, pri: { n: 10, w: .0095, a: 1.22, L: t => .066 + .108 * t, dk: .75, pt: .42 } });
  return { geo: M.geo(), h0: .020, L1: .118 };
}
/* ---------- オオゴマダラ ---------- */
export function butterfly() {
  const M = new Model(), k = [1, 0, 0]; M.loft([[0, -.034, .0012, .0012], [0, -.012, .0022, .0022], [0, .004, .0032, .0032], [0, .012, .0020, .0020], [0, .018, .0022, .0022], [0, .022, .0004, .0004]], null, 8, 16, (t, th, u) => ({ c: C('#1b1917'), f: [u, t, HARD, 0] }));
  for (const s of [1, -1]) for (const [ang, L, w, z, y] of [[1.93, .074, .024, .008, .0006], [1.02, .058, .029, -.004, 0]]) { const c = Math.sin(ang), d = -Math.cos(ang); M.grid(10, 12, (i, j) => { const v = j / 12, u = i / 5 - 1, W = w * Math.pow(Math.sin(Math.PI * Math.min(1, .05 + .86 * v)), .62) * (.45 + .85 * v), x = c * L * v - d * u * W, q = d * L * v + c * u * W; return { a: [s * Math.max(x, .0005), y + .002 * Math.sin(u * 3), z + q], c: C('#f3f0e2'), f: [u, v, SCALE, 0], k }; }); }
  return { geo: M.geo(), h0: .0005, L1: 9 };
}

/* ---------- 羽の質感 ---------- */
const birdMat = (h0, L1) => mat(`
  attribute vec3 aP2, aN2, aCol, aK; attribute vec4 aF, aFlap, aG;       // aFlap:肩, 手首, たたみ, 婚姻色 aG:歩調, ついばみ, 見まわし, 歩幅
  varying vec3 vC, vP, vN, vL; varying vec4 vF;
  void turn(inout vec2 zy, float a){ float c = cos(a), s = sin(a); zy = vec2(zy.x * c + zy.y * s, zy.y * c - zy.x * s); }
  void main(){
    float fold = smoothstep(0., 1., aFlap.z); vec3 p = mix(aP2, position, fold), n = normalize(mix(aN2, normal, fold) + 1e-5);
    if (aK.x > .5) {
      float s = sign(p.x), d = max(abs(p.x) - ${h0.toFixed(4)}, 0.), i = min(d, ${L1.toFixed(4)}), o = d - i, w = smoothstep(${(L1 * .72).toFixed(4)}, ${(L1 * 1.28).toFixed(4)}, d), a = aFlap.x, b = aFlap.y;
      vec2 e = vec2(cos(a), sin(a)) * i + vec2(cos(b), sin(b)) * o; float y = p.y, g = mix(a, b, w) * s, r = min(abs(p.x), ${h0.toFixed(4)});
      p.x = s * (r + e.x) - sin(g) * y; p.y = e.y + cos(g) * y; p.y += (b - a) * p.z * .22 * w;       // 羽ばたきで後縁がしなる
      n.xy = vec2(n.x * cos(g) - n.y * sin(g), n.x * sin(g) + n.y * cos(g));
      p = mix(p, vec3(s * .02, .005, .02), fold);
    } else if (aK.z != 0.) {
      vec2 q = vec2(p.z + .012, p.y + .045); float a = -sin(aG.x + (aK.z > 0. ? 0. : 3.1416)) * .42 * aG.w * abs(aK.z) * fold; turn(q, a); turn(n.zy, a); p.z = q.x - .012; p.y = q.y - .045;
    } else {
      float a = aG.y * 1.75 * aK.y * fold; vec2 q = vec2(p.z - .085, p.y - .045); turn(q, a); vec2 m = n.zy; turn(m, a); q += vec2(.085, .045 + .045);
      float c = aG.y * .42 * fold; turn(q, c); turn(m, c); p.z = q.x; p.y = q.y - .045; n.z = m.x; n.y = m.y;
      float l = aG.z * smoothstep(.55, 1., aK.y) * fold, cz = .11; float cl = cos(l), sl = sin(l); p.z -= cz; p = vec3(p.x * cl + p.z * sl, p.y, p.z * cl - p.x * sl + cz); n = vec3(n.x * cl + n.z * sl, n.y, n.z * cl - n.x * sl);
    }
    vec4 w = instanceMatrix * vec4(p, 1.); vP = w.xyz; vL = position; vF = aF; vC = mix(aCol, vec3(.74,.36,.12), aF.w * aFlap.w * .8); vN = mat3(instanceMatrix) * n;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`, `
  varying vec3 vC, vP, vN, vL; varying vec4 vF;
  void main(){
    SHPASS
    vec3 n = normalize(vN), v = vP - uCam, c = vC; float d = length(v); v /= d; if (dot(n, v) > 0.) n = -n;
    float near = smoothstep(22., 3., d), k = floor(vF.z + .5), thin = 0., ro = .75, sp = .15, ao = 1.;
    if (k < .5) {                                  // 体羽:うろこ状に重なる小さな羽と、毛羽立ち
      vec2 q = vec2(vF.x * 9., vF.y * 14.); float w0 = texture(uVol, vL * 11.).b; q += (w0 - .5) * 1.6; q.x += .5 * mod(floor(q.y), 2.); vec2 f = fract(q); float e = 1. - smoothstep(.0, .5, abs(f.x - .5)) * .5 - f.y * .5, h = texture(uVol, vL * vec3(46., 46., 8.)).b;
      c *= 1. - near * (.10 * (1. - e) * smoothstep(.55, 1., f.y) + .30 * (h - .5)); n = bump(n, vP, h * .0020 + w0 * .0012, near * .8); thin = .10; ao = .72 + .28 * smoothstep(-.9, .3, n.y);
    } else if (k < 1.5) {                          // 風切羽:羽軸と羽枝
      float a = abs(vF.x), bar = sin((vF.y * 90. - a * 26.)); c *= 1. - near * (.24 * smoothstep(.10, .02, a) + .06 * bar); c *= 1. - .20 * smoothstep(.62, 1., a); thin = .42; ro = .5; sp = .25;
    } else if (k < 2.5) { ro = .34; sp = .8; }
    else if (k < 3.5) { ro = .08; sp = 2.; }
    else {                                         // 白地に黒いまだらと翅脈
      float a = vF.x, w = vF.y, vein = min(abs(fract(a * 2.5 + w * .3) - .5) * 2., 1.), edge = smoothstep(.80, .94, max(abs(a), w)), spot = smoothstep(.34, .22, length(vec2(fract(a * 2.5 + .5 + w * .3) - .5, (fract(w * 4.) - .5) * .8))) * smoothstep(.25, .5, w);
      c = mix(c, vec3(.018,.016,.015), clamp(smoothstep(.16, .04, vein) * .9 + edge * .75 + spot, 0., 1.)); thin = .5;
    }
    float l = dot(n, uSun), s = shadow(vP + n * .012, 0.) * (1. - .82 * cloudShade(vP.xz)), wrap = k < .5 ? max((l + .22) / 1.22, 0.) : max(l, 0.);
    vec3 o = c * .94 * (ambient(n) * ao + uSunCol * s * (wrap * (1. - thin * .5) + thin * max(-l, 0.)));
    o += uSunCol * s * ggx(n, v, ro, .04) * sp + (k > 1.5 && k < 3.5 ? air(normalize(reflect(v, n) + vec3(0.,.3,0.))) * .05 * sp : vec3(0.));
    gl_FragColor = vec4(haze(o, vP), 1.);
  }`, { side: THREE.DoubleSide });

export class Flock {
  constructor(scene, model, n) {
    const g = model.geo.clone(), A = () => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.f = A(); this.g = A(); g.setAttribute('aFlap', this.f); g.setAttribute('aG', this.g);
    this.m = new THREE.InstancedMesh(g, birdMat(model.h0, model.L1), n); this.m.frustumCulled = false; this.m.layers.enable(1); scene.add(this.m); this.o = new THREE.Object3D();
  }
  set(i, pos, dir, roll, s, flap, gait = [0, 0, 0, 0]) {
    const o = this.o; o.position.copy(pos); o.up.set(0, 1, 0); o.lookAt(pos.x + dir.x, pos.y + dir.y, pos.z + dir.z); o.rotateZ(roll); o.scale.setScalar(s); o.updateMatrix();
    this.m.setMatrixAt(i, o.matrix); this.f.setXYZW(i, ...flap); this.g.setXYZW(i, ...gait);
  }
  flush() { this.m.instanceMatrix.needsUpdate = this.f.needsUpdate = this.g.needsUpdate = true; }
}
