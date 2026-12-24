// 1960 年代風の架空のセダン。前方は -z。s: 前後 (前が +), z: 半幅
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std } from './common.js';
import { uvPlate } from './signs.js';

export const AXF = 1.27, AXR = -1.17, WR = .305, TRACK = .665;
const L = 2.1, HW = .79, AR = .372, PI = Math.PI;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

function grid(nu, nv, fn) {
  const p = [], uv = [], idx = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const [s, z, y] = fn(i / nu, j / nv, i, j); p.push(z, y, -s); uv.push(i / nu, j / nv); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, b + 1, a, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) if (Math.abs(p[i * 3]) < 1e-4) { const y = n.getY(i), z = n.getZ(i), l = Math.hypot(y, z) || 1; n.setXYZ(i, 0, y / l, z / l); } // 中央の継ぎ目を消す
  return g;
}
const flip = (g) => { const m = g.clone(); m.scale(-1, 1, 1); const i = m.index.array; for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; } const n = m.attributes.normal; if (g.attributes.normal) for (let k = 0; k < n.count; k++) n.setXYZ(k, -g.attributes.normal.getX(k), g.attributes.normal.getY(k), g.attributes.normal.getZ(k)); return m; };
const both = (g) => [g, flip(g)];
const V = (s, z, y) => new THREE.Vector3(z, y, -s);
let lo = false; // 周囲の車は粗いモデルで作る
const tube = (pts, r, n = 40, closed = false, k = 6) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), lo ? Math.ceil(n * .35) : n, r, lo ? 3 : k, closed);
const box = (w, h, l, s, z, y, rx = 0) => new THREE.BoxGeometry(w, h, l).rotateX(rx).translate(z, y, -s);
const lathe = (pts, n = 28) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), lo ? Math.ceil(n * .55) : n);

// 車体の側面
const plan = (s) => HW * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(s) / L, 7)), 1 / 5);
const shoulder = (s) => .845 + .045 * sm(2.1, .4, s) + .055 * sm(-.9, -1.85, s) - .04 * sm(-1.9, -2.1, s) - .05 * sm(1.75, 2.1, s);
const sill = (s) => {
  let y = .235 + .07 * sm(1.7, 2.05, s) + .08 * sm(-1.6, -2.05, s);
  for (const a of [AXF, AXR]) { const d = s - a, r = a === AXR ? AR - .015 : AR; if (Math.abs(d) < r) y = Math.max(y, WR + Math.sqrt(r * r - d * d)); }
  return y;
};
const inset = (y) => { const t = (y - .24) / .65; return .075 * (1 - sm(-.05, .32, t)) - .012 * sm(.52, .56, t) * (1 - sm(.60, .70, t)) + .055 * sm(.62, 1.05, t); };
const sidePt = (s, y, o = 0) => [s, Math.max(0, plan(s) - inset(y) + o), y];

export function carGeometry(simple = false) {
  lo = simple; const NC = lo ? 8 : 18, NS = lo ? 20 : 56, NA = lo ? 12 : 26;
  const paint = [], paint2 = [], chrome = [], glass = [], dark = [], head = [], tail = [], seat = [], amber = [];
  // 列: 前端の回り込み → 側面 → 後端
  const cols = []; const TH = 1.72, corner = (k) => { const a = Math.pow(k, 1.6); return a; };
  const zc = plan(TH);
  const inv = (z) => L * Math.pow(Math.max(0, 1 - Math.pow(z / HW, 5)), 1 / 7);
  for (let i = 0; i < NC; i++) { const z = zc * corner(i / NC); cols.push([inv(z), z]); }
  const ss = new Set(); for (let i = 0; i <= NS; i++) ss.add(+(TH - 2 * TH * i / NS).toFixed(4));
  for (const a of [AXF, AXR]) { const r = a === AXR ? AR - .015 : AR; for (let i = 0; i <= NA; i++) ss.add(+(a + r * Math.cos(PI * i / NA)).toFixed(4)); }
  [...ss].sort((a, b) => b - a).forEach((s) => cols.push([s, plan(s)]));
  for (let i = NC - 1; i >= 0; i--) { const z = zc * corner(i / NC); cols.push([-inv(z), z]); }
  const SV = lo ? 9 : 22, RV = lo ? 3 : 6, TV = lo ? 5 : 12, r0 = .05;
  const crown = (s, k) => { const hood = sm(.4, .9, s), nose = sm(2.1, 1.75, Math.abs(s)); return (hood * (-.022 * Math.sin(PI * Math.min(1, k * 2.4)) * nose + .05 * sm(.25, .75, k) * nose) + (1 - hood) * (.03 * sm(0, .8, k) * nose - .02 * sm(0, .15, k))); };
  const lean = (s, y) => s > 0 ? .085 * sm(1.5, 2.1, s) * sm(.35, .82, y) : .05 * sm(-1.6, -2.1, s) * sm(.4, .85, y) * -1;
  const body = grid(cols.length - 1, SV + RV + TV, (u, v, i, j) => {
    const [s, z] = cols[i], yh = shoulder(s) - r0, yl = Math.min(sill(s), yh - .02), end = 1 - Math.min(1, z / zc);
    const ins = (y) => inset(y) * (1 - .0 * end);
    const place = (off, y) => { // 端では前後方向へ、側面では横方向へ寄せる
      const zz = Math.max(0, z - off * Math.min(1, z / .5)); const ds = off * sm(1.72, 2.02, Math.abs(s)); return [s - Math.sign(s) * ds + lean(s, y), zz, y]; };
    if (j <= SV) { const y = lerp(yl, yh, j / SV); return place(ins(y), y); }
    const base = ins(yh);
    if (j <= SV + RV) { const a = (j - SV) / RV * PI / 2; return place(base + r0 * (1 - Math.cos(a)), yh + r0 * Math.sin(a)); }
    const k = (j - SV - RV) / TV, e = place(base + r0, yh + r0); return [e[0], e[1] * (1 - k), e[2] + crown(s, k)];
  });
  paint.push(...both(body));
  // アーチのメッキ縁・タイヤハウス
  for (const a of [AXF, AXR]) {
    const r = a === AXR ? AR - .015 : AR, p = []; for (let i = 0; i <= 20; i++) { const t = PI * (.02 + .96 * i / 20), s = a + r * Math.cos(t), y = WR + r * Math.sin(t); p.push(V(...sidePt(s, y, .004))); }
    chrome.push(...both(tube(p, .009, 40)));
    dark.push(...both(grid(16, 1, (u, v) => { const t = PI * (u * 1.24 - .12); return [a + (r + .01) * Math.cos(t), lerp(.36, .765, v), WR + (r + .01) * Math.sin(t)]; })));
    dark.push(...both(grid(1, 1, (u, v) => [a + lerp(-.42, .42, u), .37, lerp(.2, .75, v)])));
  }
  dark.push(box(1.36, .12, 3.3, 0, 0, .27));

  // キャビン
  const loop = (ph, v) => { const c = Math.cos(ph), z = Math.sin(ph), e = .4, sc = Math.sign(c) * Math.pow(Math.abs(c), e), sz = Math.pow(Math.abs(z), e), t = Math.pow(Math.max(0, v), .92);
    const f = lerp(.80, .20, t), b = lerp(-1.33, -.93, t), w = lerp(.705, .555, t) + .018 * Math.sin(PI * v); const m = (f + b) / 2, h = (f - b) / 2; const bow = .07 * (1 - sz) * (1 - v * .4); return [m + sc * (h + bow), sz * w, lerp(.865, 1.335, v)]; };
  const cabin = (v0, v1, p0, p1, nu, nv, o = 0) => grid(nu, nv, (u, v) => { const ph = lerp(p0, p1, u), [s, z, y] = loop(ph, lerp(v0, v1, v)); return [s + Math.cos(ph) * o, Math.max(0, z + Math.sin(ph) * o), y]; });
  const gl = (p0, p1, n) => glass.push(...both(cabin(.0, .93, p0, p1, n, 10)));
  gl(0, PI, lo ? 40 : 90);
  const pil = (a, b, n = 6) => paint2.push(...both(cabin(-.02, .95, a, b, n, 10, .013)));
  const PA = [.60, .80], PC = [2.18, 2.52]; pil(...PA); pil(...PC, 12); const bA = PI / 2 - .0012, bB = PI / 2 + .0002; pil(bA, bB, 3);
  // 屋根
  paint2.push(...both(grid(lo ? 32 : 64, lo ? 8 : 12, (u, v) => { const ph = PI * u, k = v; const [s, z, y] = loop(ph, .9 + .1 * Math.min(1, k * 4)); if (k <= .25) return [s + Math.cos(ph) * .018, z + (z > .02 ? .018 : 0), y]; const q = (k - .25) / .75, m = (.2 - .93) / 2; const w = 1 - q; return [m + (s + Math.cos(ph) * .018 - m) * (w), (z + (z > .02 ? .018 : 0)) * w, y + .062 * (1 - w * w * w)]; })));
  const rail = (v, o, p0, p1, r) => { const p = []; for (let i = 0; i <= 60; i++) { const ph = lerp(p0, p1, i / 60), [s, z, y] = loop(ph, v); p.push(V(s + Math.cos(ph) * o, z + Math.sin(ph) * o, y)); } return tube(p, r, 90, false, 5); };
  chrome.push(...both(rail(.90, .024, 0, PI, .0085)), ...both(rail(.015, .016, 0, PI, .011)));
  for (const ph of [PA[0], PA[1], PC[0], PC[1], bA, bB]) { const p = []; for (let i = 0; i <= 8; i++) { const [s, z, y] = loop(ph, lerp(.01, .9, i / 8)); p.push(V(s + Math.cos(ph) * .015, z + Math.sin(ph) * .015, y)); } chrome.push(...both(tube(p, .0065, 12, false, 5))); }

  // 側面のモール・ドアの隙間・取っ手
  const line = (s0, s1, y0, y1, o, w, h, n = 60) => grid(n, 3, (u, v) => { const s = lerp(s0, s1, u), y = lerp(y0, y1, u), a = [[0, -h], [w, -h * .5], [w, h * .5], [0, h]][Math.round(v * 3)]; const p = sidePt(s, y + a[1], a[0] + o); return p; });
  chrome.push(...both(line(1.98, -1.98, .655, .69, .001, .012, .012)));
  chrome.push(...both(line(.86, -.80, .262, .262, .004, .01, .022)));
  const gap = (pts) => { const p = pts.map(([s, y]) => V(...sidePt(s, y, -.0015))); dark.push(...both(tube(p, .0038, pts.length * 5, false, 4))); };
  const vert = (s, y0, y1, k = 0) => Array.from({ length: 9 }, (_, i) => [s + k * Math.sin(i / 8 * PI), lerp(y0, y1, i / 8)]);
  gap(vert(.70, .27, .86)); gap(vert(-.27, .27, .87)); gap([[-1.02, .87], [-1.0, .78], [-.93, .70], [-.80, .60], [-.74, .5], [-.73, .3]]); gap(Array.from({ length: 12 }, (_, i) => [lerp(.70, -.73, i / 11), .285]));
  for (const s of [-.12, -.80]) chrome.push(...both(box(.022, .02, .15, s, sidePt(s, .775)[1] + .022, .775)), ...both(box(.03, .03, .02, s + .06, sidePt(s, .775)[1] + .008, .775)));
  // ボンネットとトランクの隙間
  for (const [s0, s1] of [[1.98, .86], [-1.42, -1.98]]) { const p = []; for (let i = 0; i <= 14; i++) { const s = lerp(s0, s1, i / 14), z = plan(Math.min(1.86, Math.abs(s))) * .80, k = .2; p.push(V(s, z - .06, shoulder(s) + crown(s, k) + .0005)); } dark.push(...both(tube(p, .0035, 40, false, 4))); }

  // 前: グリル、丸目 4 灯
  const fx = 2.142, Fy = .60;
  dark.push(box(1.32, .2, .05, fx - .015, 0, Fy));
  for (let i = 0; i < 6; i++) chrome.push(box(.80, .0095, .03, fx + .024, 0, Fy - .078 + i * .031));
  for (let i = -4; i <= 4; i++) chrome.push(box(.008, .17, .022, fx + .018, i * .092, Fy));
  const ring = (w, h, r, s, y, z = 0) => { const p = []; for (let i = 0; i < 40; i++) { const a = i / 40 * 2 * PI, c = Math.cos(a), t = Math.sin(a), e = .28; p.push(V(s - Math.sign(s) * (s > 0 ? .05 : .10) * Math.pow(Math.abs(c), 6), z + Math.sign(c) * Math.pow(Math.abs(c), e) * w, y + Math.sign(t) * Math.pow(Math.abs(t), e) * h)); } return tube(p, r, 100, true, 6); };
  chrome.push(ring(.655, .108, .013, fx + .026, Fy));
  const lampAt = (z, y, s, r) => { chrome.push(lathe([[r * 1.22, -.03], [r * 1.24, .012], [r * 1.12, .03], [r, .022], [r * .97, 0]]).rotateX(-PI / 2).translate(z, y, -s)); head.push(lathe([[r, .006], [r * .8, .024], [r * .4, .036], [0, .04]]).rotateX(-PI / 2).translate(z, y, -s)); };
  for (const m of [-1, 1]) { lampAt(m * .555, Fy, fx + .012, .072); lampAt(m * .412, Fy, fx + .022, .064); amber.push(new THREE.SphereGeometry(1, 14, 8).scale(.075, .026, .02).translate(m * .52, .405, -(fx - .01))); }
  // バンパー
  const bump = (sg, y, o) => { const path = [], n = 60; for (let i = 0; i <= n; i++) { const t = lerp(-1, 1, i / n), a = Math.abs(t); let s, z; if (a < .72) { z = a / .72 * .74; s = inv(Math.min(z, .74)) + o; } else { const k = (a - .72) / .28; const ang = Math.min(1, k * 1.6) * PI / 2; s = inv(.74) + o - .06 * (1 - Math.cos(ang)) - .3 * Math.max(0, k - .25); z = .74 + .065 * Math.sin(ang); } path.push([sg * s, Math.sign(t) * z]); }
    return grid(n, 8, (u, v, i, j) => { const [s, z] = path[i], q = path[Math.min(n, i + 1)], p = path[Math.max(0, i - 1)]; const tx = q[0] - p[0], tz = q[1] - p[1], l = Math.hypot(tx, tz) || 1; const a = lerp(-PI / 2, PI / 2, j / 8), out = .035 * Math.cos(a) - .02; let nx = tz / l * sg, nz = -tx / l * sg; if (nx * sg < -.01 || (Math.abs(nx) < .5 && nz * z < 0)) { nx = -nx; nz = -nz; } return [s + nx * out, z + nz * out, y + .052 * Math.sin(a)]; }); };
  chrome.push(bump(1, .455, .075), bump(-1, .47, .06));
  for (const m of [-1, 1]) for (const [s, y] of [[2.225, .465], [-2.2, .48]]) chrome.push(new THREE.SphereGeometry(1, 12, 10).scale(.028, .085, .034).translate(m * .33, y, -s));
  // 後ろ: 丸テール、ガーニッシュ
  for (const m of [-1, 1]) for (const [z, r] of [[.545, .062], [.40, .05]]) { chrome.push(lathe([[r * 1.2, -.02], [r * 1.24, .012], [r * 1.02, .024], [r, .01]]).rotateX(PI / 2).translate(m * z, .655, 2.150)); tail.push(lathe([[r, .012], [r * .75, .034], [r * .35, .044], [0, .047]]).rotateX(PI / 2).translate(m * z, .655, 2.150)); }
  chrome.push(ring(.632, .088, .008, -2.163, .655)); chrome.push(box(.62, .02, .02, -2.165, 0, .745));
  dark.push(box(.38, .19, .012, -2.163, 0, .625));
  // ナンバー
  const plates = []; for (const [s, y, r] of [[2.225, .40, PI], [-2.177, .625, 0]]) { const g = new THREE.PlaneGeometry(.33, .165); g.attributes.uv.set([0, 0, 0, 0, 0, 0, 0, 0]); const u = uvPlate(); g.attributes.uv.array.set([u[6], u[7], u[4], u[5], u[0], u[1], u[2], u[3]]); g.rotateY(r).translate(0, y, -s); plates.push(g); }
  // フェンダーミラー・ワイパー・アンテナ・マフラー・エンブレム
  for (const m of [-1, 1]) { const s = 1.42, z = .60; chrome.push(tube([V(s, m * z, .87), V(s + .01, m * (z + .02), .95), V(s - .03, m * (z + .05), 1.0)], .008, 10)); chrome.push(new THREE.SphereGeometry(1, 16, 12).scale(.062, .046, .05).translate(m * (z + .065), 1.015, -(s - .02))); dark.push(new THREE.CircleGeometry(.045, 18).scale(1.2, .85, 1).translate(m * (z + .065), 1.015, -(s - .065))); }
  for (const z of [-.32, .16]) dark.push(tube([V(.90, z, .895), V(.80, z + .18, .935), V(.70, z + .38, .99)], .006, 10, false, 5));
  chrome.push(tube([V(.98, -.62, .89), V(.92, -.63, 1.25), V(.84, -.64, 1.62)], .0028, 8, false, 4));
  chrome.push(new THREE.CylinderGeometry(.022, .022, .16, 12, 1, true).rotateX(PI / 2).translate(.46, .315, 2.0));
  chrome.push(new THREE.SphereGeometry(1, 10, 6).scale(.012, .014, .1).translate(0, .925, -1.88));
  // 室内
  const cush = (w, h, l, s, z, y, r) => { const g = new THREE.BoxGeometry(w, h, l, 6, 4, 4), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = new THREE.Vector3().fromBufferAttribute(p, i), n = new THREE.Vector3(a.x / w * 2, a.y / h * 2, a.z / l * 2); const k = 1 - .10 * (n.x ** 2 * n.y ** 2 + n.y ** 2 * n.z ** 2 + n.x ** 2 * n.z ** 2); p.setXYZ(i, a.x * k, a.y * k, a.z * k); } g.computeVertexNormals(); return g.rotateX(r).translate(z, y, -s); };
  for (const z of [-.3, .3]) seat.push(cush(.5, .14, .5, -.12, z, .62, -.06), cush(.5, .56, .13, -.42, z, .88, .2)); seat.push(cush(1.15, .14, .46, -.92, 0, .62, 0), cush(1.15, .42, .12, -1.14, 0, .84, .3));
  dark.push(box(1.3, .02, 2.1, -.25, 0, .5), box(1.3, .15, .26, .62, 0, .84)); dark.push(new THREE.TorusGeometry(.185, .011, 8, 32).rotateX(-.45).translate(.3, .90, -.30), box(.02, .02, .34, .46, .3, .84));
  // 運転手 (右ハンドル) の影
  dark.push(new THREE.SphereGeometry(.098, 16, 12).scale(.9, 1.15, 1).translate(.3, 1.165, .22), new THREE.CapsuleGeometry(.155, .22, 6, 12).scale(1.25, 1, .7).translate(.3, .86, .26), new THREE.CylinderGeometry(.045, .05, .1, 8).translate(.3, 1.04, .23));
  const M = (a) => mergeGeometries(a.map((g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n; }));

  // 車輪 (軸は x)。ホワイトリボン入り
  const w = WR, tire = lathe([[w * .66, -.075], [w * .74, -.088], [w * .92, -.085], [w * .985, -.066], [w, -.045], [w, .045], [w * .985, .066], [w * .92, .085], [w * .74, .088], [w * .66, .075]], 40).rotateZ(-PI / 2);
  const wht = [-1, 1].map((m) => lathe([[w * .755, m * .0885], [w * .87, m * .0875]], 40).rotateZ(-PI / 2));
  const hub = [-1, 1].map((m) => lathe([[w * .67, m * .072], [w * .665, m * .086], [w * .61, m * .082], [w * .55, m * .058], [w * .44, m * .062], [w * .42, m * .082], [w * .3, m * .1], [w * .1, m * .108], [0, m * .109]], 32).rotateZ(-PI / 2));
  const rim = []; for (const m of [-1, 1]) for (let i = 0; i < 12; i++) rim.push(new THREE.BoxGeometry(.004, .034, .013).translate(m * .0665, w * .5, 0).rotateX(i / 12 * 2 * PI));
  return { paint: M(paint), paint2: M(paint2), chrome: M(chrome), glass: M(glass), dark: M(dark), head: M(head), tail: M(tail), amber: M(amber), seat: M(seat), plate: M(plates), tire: M([tire]), white: M(wht), hub: M(hub), rim: M(rim) };
}

// 周囲の景色を映すクリアコート
const refl = (expr, own) => ({
  fPars: 'uniform samplerCube uCube; uniform vec3 uSunCol;',
  before: { opaque_fragment: `{vec3 V=normalize(vWV),Nw=inverseTransformDirection(normal,viewMatrix);vec3 R=reflect(V,Nw);float c=clamp(-dot(V,Nw),0.,1.);float F=pow(1.-c,5.);${expr}}` },
  after: own ? { dithering_fragment: 'gl_FragColor.a=0.;' } : {},
});
export function carMaterials(own, signT) {
  const D = { side: THREE.DoubleSide };
  const coat = 'float f=.045+.80*F; outgoingLight=outgoingLight*(1.-f)+min(textureLod(uCube,R,.6).rgb,vec3(30.))*f;';
  const chrome = 'vec3 k=min(textureLod(uCube,R,.8).rgb,vec3(24.)); outgoingLight=outgoingLight*.12+k*mix(vec3(.70,.71,.72),vec3(1.),F);';
  return {
    paint: std({ color: 0xffffff, roughness: .55, metalness: .15, envMapIntensity: .9, ...D }, refl(coat, own)),
    paint2: std({ color: 0xe9dfc6, roughness: .55, ...D }, refl(coat, own)),
    chrome: std({ color: 0x9a9c9e, roughness: .3, metalness: .9, ...D }, refl(chrome, own)),
    glass: std({ color: 0x0c1210, roughness: .2, transparent: true, opacity: .42, depthWrite: false, ...D }, refl('float f=.07+.9*F; vec3 k=min(textureLod(uCube,R,.4).rgb,vec3(30.)); outgoingLight=outgoingLight*.25*(1.-f)+k*f/max(diffuseColor.a+(1.-diffuseColor.a)*f,.01); diffuseColor.a=diffuseColor.a+(1.-diffuseColor.a)*f;', false)),
    dark: std({ color: 0x0b0b0c, roughness: .75, ...D }, own ? refl('', true) : {}),
    seat: std({ color: 0x5a1712, roughness: .5, ...D }, own ? refl('', true) : {}),
    head: std({ color: 0xcfd6d8, roughness: .1, emissive: 0xffe2b0, emissiveIntensity: 0, ...D }, refl('outgoingLight+=min(textureLod(uCube,R,.5).rgb,vec3(20.))*(.12+F);', own)),
    tail: std({ color: 0x7a0604, roughness: .15, emissive: 0xff0c03, emissiveIntensity: .3, ...D }, refl('outgoingLight+=min(textureLod(uCube,R,.5).rgb,vec3(20.))*(.05+F);', own)),
    amber: std({ color: 0xc8560a, roughness: .15, emissive: 0xff6a08, emissiveIntensity: .15, ...D }, refl('outgoingLight+=min(textureLod(uCube,R,.5).rgb,vec3(20.))*(.05+F);', own)),
    plate: std({ map: signT, roughness: .5, side: THREE.DoubleSide }, own ? refl('', true) : {}),
    tire: std({ color: 0x141414, roughness: .88, ...D }, own ? refl('', true) : {}),
    white: std({ color: 0xcfcabd, roughness: .7, ...D }, own ? refl('', true) : {}),
  };
}
export const WHEELS = [[-TRACK, AXF], [TRACK, AXF], [-TRACK, AXR], [TRACK, AXR]];

export function makePlayer(geo, mat) {
  const root = new THREE.Group(), body = new THREE.Group(), wheels = []; root.add(body);
  for (const k of ['paint', 'paint2', 'chrome', 'dark', 'seat', 'head', 'tail', 'amber', 'plate', 'glass']) { const m = new THREE.Mesh(geo[k], mat[k]); m.castShadow = k !== 'glass'; m.receiveShadow = k !== 'glass'; if (k === 'glass') m.renderOrder = 5; body.add(m); }
  for (const [x, s] of WHEELS) {
    const st = new THREE.Group(), sp = new THREE.Group(); st.position.set(x, WR, -s); st.add(sp);
    for (const [k, m] of [['tire', 'tire'], ['white', 'white'], ['hub', 'chrome'], ['rim', 'dark']]) { const w = new THREE.Mesh(geo[k], mat[m]); w.castShadow = k === 'tire'; w.receiveShadow = true; sp.add(w); }
    root.add(st); wheels.push({ st, sp });
  }
  return { root, body, wheels };
}
