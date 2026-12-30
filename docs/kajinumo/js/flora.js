// 草・花・ススキ・ヤシ・アダン・ガジュマル・岩・灯台。葉は一枚ずつ形をつくる
import * as THREE from '../vendor/three.module.min.js';
import { mat, U } from './shaders.js';
import { placeRocks } from './rocks.js';
import { earth, makeFarm } from './farm.js';
import { prepare, makeHouses, nearSite } from './houses.js';
import { rng, ground, inland, sandAt, slope, shade, pathX, LIGHT, START, lerp, clamp, smooth } from './land.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
export const solids = [];                     // 歩行の当たり判定 {x,z,r}

/* ---------- 草 ----------
   カメラの前方に置いた升目のなかで葉をくり返す。位置は世界に固定なので、歩いても草は動かない */
const WRAP = `
  attribute vec4 aR; uniform float uTile, uShift;
  vec2 wrapAt(out float edge){
    vec2 c = uCam.xz + uFwd * uTile * uShift, b = mod(aR.xy * uTile - c, uTile) - uTile * .5 + c, q = abs(b - c) / (uTile * .5);
    edge = smoothstep(1., .84, max(q.x, q.y)); return b;
  }`;
export function makeGrass({ tile, count, wide, tall = 1, seed, shift = .32, seg = 4, blades = 1, inner = 0 }) {
  const g = new THREE.InstancedBufferGeometry(), r = rng(seed), P = [], X = [], I = [];
  for (let b = 0; b < blades; b++) {
    const o = P.length / 3, ex = blades > 1 ? [r() - .5, r() - .5, r(), r()] : [0, 0, .5, .5];
    for (let i = 0; i < seg; i++) { const y = i / seg, w = Math.pow(1 - y, .55) * (.75 + .25 * Math.sin(y * 3)); P.push(-w, y, b, w, y, b); X.push(...ex, ...ex); }
    P.push(0, 1, b); X.push(...ex);
    for (let i = 0; i < seg - 1; i++) { const a = o + i * 2; I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } I.push(o + seg * 2 - 2, o + seg * 2 - 1, o + seg * 2);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aX', new THREE.Float32BufferAttribute(X, 4)); g.setIndex(I);
  g.setAttribute('aR', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, r), 4)); g.instanceCount = count;
  const m = new THREE.Mesh(g, mat(`
    ${WRAP} attribute vec4 aX; uniform float uWide, uTall, uInner;
    varying float vK, vSh, vDry, vAo, vS, vTip; varying vec3 vP, vN;
    void main(){
      float edge; vec2 b = wrapAt(edge) + aX.xy * .9; vec4 m = land(b); float d = distance(b, uCam.xz);
      vec4 R = fract(vec4(aR.zw * vec2(57.31, 91.73) + aR.wz * 13.7, aR.zw) + aX.zwxy * 7.31); float a = R.w * 6.2832, y = position.y;
      // 株のまとまり:背たけと倒れる向きが、ひとかたまりごとにそろう
      vec2 cl = vec2(texture2D(uNoise, b / 9.7).r, texture2D(uNoise, b.yx / 13.1 + .4).r); float big = texture2D(uNoise, b / 71.).r;
      float h = (.16 + .30 * R.z * R.z + .34 * cl.x * (.5 + .5 * R.z) + .20 * big) * uTall * smoothstep(.12, .55, m.g + (R.w - .5) * .3) * edge * smoothstep(uInner, uInner * 1.4 + .01, d);
      float g = gust(b), flut = sin(uTime * (4. + R.z * 5.) + a * 3. + b.x) * (.02 + .07 * g);
      vec2 lean = (cl - .5) * 1.5 + vec2(cos(a), sin(a)) * (.18 + .5 * R.z * R.z) + uWind * ((.10 + .75 * g) * uWindS + flut);
      vec2 toC = (uCam.xz - b) / max(d, .05); float push = smoothstep(.95, .25, d); lean -= toC * push * 1.4;
      // 葉は弧を描いてしなる
      float L = max(length(lean), .02), th = min(L * 1.15, 2.1); vec2 ld = lean / L; float ty = th * y;
      vec2 arc = vec2(1. - cos(ty), sin(ty)) / th * h;
      vec3 p = vec3(b.x + ld.x * arc.x, m.r - .02 + arc.y, b.y + ld.y * arc.x);
      vec3 T = normalize(vec3(ld.x * sin(ty), cos(ty), ld.y * sin(ty)));
      vec2 toV = -toC, sd = normalize(vec2(-toV.y, toV.x) + .75 * vec2(cos(a), sin(a)) * smoothstep(60., 6., d));
      vec3 S = normalize(vec3(sd.x, 0., sd.y) - T * dot(vec3(sd.x, 0., sd.y), T));
      p += S * position.x * uWide * (.6 + .8 * R.x) * (1. + d * .045);
      vec3 N = cross(T, S); if (dot(N, uCam - p) < 0.) N = -N; vN = N; vS = position.x;
      vK = y; vP = p; vTip = R.y; vDry = clamp(dryness(b) * 1.1 + step(.86, R.y) * .75 - .06 + (y - .6) * .35 * R.x, 0., 1.);
      vec3 gn = landN(b); vAo = mix(.16 + .25 * smoothstep(10., 60., d), 1., smoothstep(0., .85, y));
      vSh = shadow(p, m.b) * (1. - .82 * cloudShade(b)) * mix(.35, 1., smoothstep(0., .7, y)) * smoothstep(-.05, .15, dot(gn, uSun));
      if (h < .10) p = vec3(0., -99., 0.);
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
    }`, `
    varying float vK, vSh, vDry, vAo, vS, vTip; varying vec3 vP, vN;
    void main(){
      float fr = smoothstep(18., 80., distance(vP, uCam)); vec3 v = normalize(vP - uCam), n = normalize(vN); vec3 side = normalize(cross(n, vec3(0.,1.,0.)) + 1e-4); n = normalize(mix(n + side * vS * .5 + vec3(0., .55, 0.), vec3(0.,1.,0.), fr * .8));
      vec3 alb = grassAlb(mix(.25 + .75 * vK, .62, fr * .75), vDry * (1. - .25 * fr)) * (.72 + .56 * vTip) * (1. - .16 * smoothstep(.35, .0, abs(vS)));
      float l = dot(n, uSun), thr = max(dot(v, uSun), 0.);
      vec3 c = alb * (ambient(n) * mix(vAo, .85, fr * .8) + uSunCol * mix(vSh, vSh + .12, fr) * (max(l, 0.) * .85 + .10));
      c += alb * mix(vec3(1.35,1.75,.55), vec3(1.2,1.1,.8), vDry) * uSunCol * vSh * (.18 * max(-l, 0.) + .62 * pow(thr, 3.)) * mix(vK, .8, fr);   // 透ける光
      c += uSunCol * vSh * ggx(n, v, .48, .04) * .45 * (1. - vDry * .6) * vK + uAmbUp * .05 * pow(1. - max(dot(n, -v), 0.), 4.) * vAo;
      gl_FragColor = vec4(haze(c, vP), 1.);
    }`, { side: THREE.DoubleSide, uniforms: { uTile: { value: tile }, uShift: { value: shift }, uWide: { value: wide }, uTall: { value: tall }, uInner: { value: inner } } }));
  m.frustumCulled = false; return m;
}

/* ---------- 立体の値ノイズ(岩や幹のゆがみ) ---------- */
const hs = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function n3(x, y, z) { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), s = t => t * t * (3 - 2 * t), u = s(x - X), v = s(y - Y), w = s(z - Z), g = (i, j, k) => hs(X + i, Y + j, Z + k);
  return lerp(lerp(lerp(g(0, 0, 0), g(1, 0, 0), u), lerp(g(0, 1, 0), g(1, 1, 0), u), v), lerp(lerp(g(0, 0, 1), g(1, 0, 1), u), lerp(g(0, 1, 1), g(1, 1, 1), u), v), w); }

/* ---------- 頂点色つきの形をためる入れもの。mt = [素材, 明るさの届きぐあい] ---------- */
const LEAF = 0, BARK = 1, ROCK = 2, WALL = 3, PETAL = 4;
class Shape {
  p = []; n = []; c = []; s = []; m = []; mt = [LEAF, 1];
  tri(a, b, c, col, sw = [0, 0, 0], nm) {
    const n = nm ? null : V().subVectors(b, a).cross(V().subVectors(c, a)).normalize();
    [a, b, c].forEach((v, i) => { const q = nm ? nm[i] : n, k = Array.isArray(col) ? col[i] : col;
      this.p.push(v.x, v.y, v.z); this.n.push(q.x, q.y, q.z); this.c.push(k.r, k.g, k.b); this.s.push(sw[i]); this.m.push(this.mt[0], this.mt[1]); });
  }
  quad(a, b, c, d, col, sw = [0, 0, 0, 0], nm) {
    const C = Array.isArray(col) ? col : [col, col, col, col];
    this.tri(a, b, c, [C[0], C[1], C[2]], [sw[0], sw[1], sw[2]], nm && [nm[0], nm[1], nm[2]]);
    this.tri(a, c, d, [C[0], C[2], C[3]], [sw[0], sw[2], sw[3]], nm && [nm[0], nm[2], nm[3]]);
  }
  // 曲がった管。輪は進む向きに垂直
  tube(pts, rad, col, sw = () => 0, seg = 8, rough = 0) {
    const N = pts.length - 1; let ref = null;
    const ring = pts.map((p, i) => {
      const t = V().subVectors(pts[Math.min(N, i + 1)], pts[Math.max(0, i - 1)]).normalize(); if (!ref) ref = Math.abs(t.y) > .9 ? V(1, 0, 0) : V(0, 1, 0);
      const x = ref.clone().addScaledVector(t, -ref.dot(t)).normalize(), y = V().crossVectors(t, x); ref = x;
      return Array.from({ length: seg + 1 }, (_, k) => { const a = (k % seg) / seg * Math.PI * 2, n = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a)), R = rad(i / N) * (1 + rough * (n3(p.x * 2 + n.x * 1.3, p.y * 2 + n.y * 1.3, p.z * 2 + n.z * 1.3) - .5)); return [p.clone().addScaledVector(n, R), n]; });
    });
    for (let i = 0; i < N; i++) for (let k = 0; k < seg; k++) { const A = ring[i][k], B = ring[i][k + 1], C = ring[i + 1][k + 1], D = ring[i + 1][k], s0 = sw(i / N), s1 = sw((i + 1) / N);
      this.quad(A[0], B[0], C[0], D[0], typeof col === 'function' ? col(i, k) : col, [s0, s0, s1, s1], [A[1], B[1], C[1], D[1]]); }
  }
  // 中央脈で軽く折れた一枚の葉
  leaf(o, d, nrm, L, w, c0, c1, sw = .1, droop = .15) {
    const s = V().crossVectors(d, nrm).normalize(), n = V().crossVectors(s, d).normalize(), a = o.clone().addScaledVector(d, L * .42).addScaledVector(n, L * .05), l = a.clone().addScaledVector(s, w).addScaledVector(n, w * .35), r = a.clone().addScaledVector(s, -w).addScaledVector(n, w * .35), t = o.clone().addScaledVector(d, L).addScaledVector(UP, -L * droop);
    const nl = n.clone().addScaledVector(s, -.35).normalize(), nr = n.clone().addScaledVector(s, .35).normalize();
    this.tri(o, l, t, [c0, c1, c1], [sw, sw, sw], [nl, nl, nl]); this.tri(o, t, r, [c0, c1, c1], [sw, sw, sw], [nr, nr, nr]);
  }
  // 近くで見る葉:細かく分けた、ふちの丸い葉
  blade(o, d, L, w, c0, c1, sw) {
    const s = V().crossVectors(d, UP).normalize(), N = 6, P = [], n = []; let p = o.clone(), e = d.clone();
    for (let i = 0; i <= N; i++) { P.push(p.clone()); n.push(V().crossVectors(s, e).normalize()); e.y -= .20; e.normalize(); p.addScaledVector(e, L / N); }
    const W = i => w * Math.pow(Math.sin(Math.PI * Math.min(1, .06 + .94 * i / N)), .8);
    for (let i = 0; i < N; i++) for (const m of [-1, 1]) { const E = j => P[j].clone().addScaledVector(s, m * W(j)).addScaledVector(n[j], W(j) * .4 + .004 * Math.sin(j * 2.6 + m)), q = j => n[j].clone().addScaledVector(s, -m * .4).normalize(), c = j => c0.clone().lerp(c1, j / N); this.quad(P[i], P[i + 1], E(i + 1), E(i), [c(i), c(i + 1), c(i + 1), c(i)], [sw, sw, sw, sw], [q(i), q(i + 1), q(i + 1), q(i)]); }
  }
  geo() {
    const g = new THREE.BufferGeometry();
    for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['aCol', this.c, 3], ['aS', this.s, 1], ['aM', this.m, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    g.computeBoundingSphere(); g.boundingSphere.radius *= 1.3; return g;
  }
}
const col = h => new THREE.Color(h), mix = (a, b, t) => col(a).lerp(col(b), t);
const ball = r => { const y = r() * 2 - 1, a = r() * 6.283, s = Math.sqrt(1 - y * y); return V(Math.cos(a) * s, y, Math.sin(a) * s); };

const plantMat = (wrap, o = {}) => mat(`
  ${wrap ? WRAP + 'uniform float uThr, uScl;' : ''}
  attribute vec3 aCol; attribute float aS; attribute vec2 aM; varying vec3 vC, vN, vP, vL; varying vec2 vM; varying float vBase;
  void main(){
    mat4 M = modelMatrix; vec3 pos = position;
    #ifdef USE_INSTANCING
      M = M * instanceMatrix;
    #endif
    ${wrap ? `float edge; vec2 b = wrapAt(edge); vec4 m = land(b); float a = aR.w * 6.2832, sc = uScl * (.6 + .7 * aR.z) * edge * step(uThr, texture2D(uNoise, b / 33. + uThr).r + (aR.z - .5) * .12) * step(.35, m.g);
    M = mat4(sc * cos(a), 0., sc * sin(a), 0., 0., sc, 0., 0., -sc * sin(a), 0., sc * cos(a), 0., b.x, sc > .01 ? m.r - .02 : -99., b.y, 1.);` : ''}
    vec4 w = M * vec4(pos, 1.); vec2 o = M[3].xz;
    float g = gust(w.xz), ph = o.x * .7 + o.y * .4;
    float s = (.06 + .42 * g) * uWindS + .07 * sin(uTime * 1.3 + ph) * (.4 + g);
    w.xz += uWind * s * aS; w.y -= s * s * aS * .2;
    if (aM.x < .5) w.xyz += normal * sin(uTime * 6. + dot(w.xyz, vec3(3.1,2.3,4.7))) * (.006 + .022 * g) * min(aS * 3., 1.);
    vC = aCol; vM = aM; vP = w.xyz; vL = position; vN = mat3(M) * normal; vBase = M[3].y;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`, `
  varying vec3 vC, vN, vP, vL; varying vec2 vM; varying float vBase;
  void main(){
    SHPASS
    vec3 n = normalize(vN), v = vP - uCam, c = vC; float d = length(v), ao = vM.y; v /= d;
    float cl = 1. - .82 * cloudShade(vP.xz), sh = d < 150. ? shadow(vP + n * mix(.07, .35, step(2.5, vM.x) * step(vM.x, 3.5)), 0.) : 1.; vec3 S = uSunCol * cl * sh, o;
    if (vM.x < .5 || vM.x > 3.5) {
      float pet = step(3.5, vM.x); if (dot(n, v) > 0.) n = -n;
      float l = dot(n, uSun); c *= .8 + .4 * texture2D(uNoise, vP.xz * .9 + vP.y).r;
      vec3 tr = mix(c * vec3(1.35,1.6,.5) * .62, c * .55, pet);
      o = c * (ambient(n) * ao + S * max(l, 0.)) + tr * S * max(-l, 0.) * mix(.35, 1., ao);
      float ro = mix(.36, .7, pet), F = .04 + .5 * pow(1. - max(dot(n, -v), 0.), 5.);
      o += S * ggx(n, v, ro, .045) * ao * .8 + uAmbUp * F * .35 * ao;
    } else if (vM.x < 1.5) {
      float a = texture(uVol, vP * vec3(1.4,.35,1.4)).b, b = texture(uVol, vP * vec3(4.,1.1,4.)).g, k = a * .6 + b * .4;
      n = bump(n, vP, k, .09 * smoothstep(40., 4., d)); c *= .45 + 1.15 * k; o = c * (ambient(n) * ao + S * max(dot(n, uSun), 0.));
    } else if (vM.x < 2.5) {
      float cav; c = limestone(vP, n, d, vP.y - vBase, cav); ao *= .45 + .55 * cav;
      o = c * (ambient(n) * ao + S * max(dot(n, uSun), 0.) * mix(.55, 1., smoothstep(.2, .7, vM.y))) + S * ggx(n, v, .62, .035) * .35 * ao;
    } else {
      float st = texture(uVol, vL * vec3(.42, .03, .42)).b, k = texture(uVol, vP * .9).b; c *= .80 + .16 * k + .10 * st; c = mix(c, c * vec3(.74,.70,.63), smoothstep(.5, .8, st) * .4);
      n = bump(n, vP, k, .01); o = c * (ambient(n) * ao + S * max(dot(n, uSun), 0.));
    }
    o *= mix(1., .75, smoothstep(.35, 0., vP.y - vBase) * step(vM.x, 2.5));
    gl_FragColor = vec4(haze(o, vP), 1.);
  }`, { side: THREE.DoubleSide, ...o });
const leafMat = plantMat(false);

/* ---------- ヤシ ---------- */
function palm(r) {
  const S = new Shape(), H = 6.4, tx = 1.3, K = 34, pts = Array.from({ length: K }, (_, i) => { const t = i / (K - 1); return V(tx * t * t, H * t - .2, .25 * Math.sin(t * 3)); });
  S.mt = [BARK, .85]; S.tube(pts, t => (.165 - .07 * t + .13 * Math.exp(-t * 14)) * (1 + .06 * (Math.round(t * (K - 1)) % 2)), i => i % 2 ? col('#7d6f5e') : col('#a3937e'), t => t * t * .5, 10, .1);
  const top = pts[K - 1], n = 21;
  for (let f = 0; f < n; f++) {
    const dead = f >= 18, a = f * 2.4 + r() * .3, up = dead ? -1.2 : 1.15 - (f / 18) * 1.25 + r() * .12, len = (dead ? 1.9 : 2.9) + r() * .5, d = V(Math.cos(a), 0, Math.sin(a)), sd = V(-d.z, 0, d.x), tw = (r() - .5) * .9;
    const at = s => top.clone().addScaledVector(d, len * s * (dead ? .35 : 1 - .16 * s)).addScaledVector(UP, dead ? -len * s * .9 : up * 1.75 * s - (1.25 + up * .55) * s * s * 1.15), sw = s => .5 + s * .7, N = 44;
    S.mt = [LEAF, dead ? .6 : clamp(.6 + up * .35, .5, 1)]; const rib = dead ? col('#8a7048') : col('#9aa650');
    const q = Array.from({ length: 9 }, (_, i) => at(i / 8)); S.tube(q, t => .026 * (1 - t) + .004, rib, t => sw(t), 4);
    for (let i = 2; i < N; i++) {
      const s = i / N, A = at(s), fw = at(Math.min(1, s + .03)).sub(at(s - .03)).normalize(), L = (.86 * Math.sin(Math.PI * Math.pow(s * .93 + .05, .75)) + .06) * (.88 + r() * .24), nn = V().crossVectors(fw, sd).normalize(); if (nn.y < 0) nn.negate();
      for (const e of [-1, 1]) {
        const g = dead ? mix('#6e5836', '#a08556', r()) : mix('#2f4f1c', '#5f7a2c', r() * .8 + s * .2), dir = sd.clone().multiplyScalar(e).applyAxisAngle(fw, e * -.12 + tw * s).addScaledVector(fw, .62 + s * .5).addScaledVector(nn, .22).normalize(), M = A.clone().addScaledVector(dir, L * .5), T = A.clone().addScaledVector(dir, L).add(V(0, -L * (.30 + .35 * r()), 0)), w = fw.clone().multiplyScalar(.021), n1 = nn.clone().addScaledVector(sd, e * .3).normalize();
        S.quad(A.clone().sub(w), M.clone().sub(w), M.clone().add(w), A.clone().add(w), g, [sw(s), sw(s) + .05, sw(s) + .05, sw(s)], [n1, n1, n1, n1]); S.tri(M.clone().sub(w), T, M.clone().add(w), g, [sw(s) + .05, sw(s) + .14, sw(s) + .05], [n1, n1, n1]);
      }
    }
  }
  S.mt = [BARK, .5]; for (let i = 0; i < 6; i++) { const c = top.clone().add(V(Math.cos(i * 1.05) * .19, -.24 - (i % 2) * .1, Math.sin(i * 1.05) * .19)); S.tube([c.clone().add(V(0, .14, 0)), c.clone().add(V(0, .08, 0)), c, c.clone().add(V(0, -.09, 0)), c.clone().add(V(0, -.14, 0))], t => .115 * Math.sqrt(Math.max(0, 1 - (t * 2 - 1) ** 2)) + .002, col('#76803a'), () => .5, 8); }
  return S.geo();
}
/* ---------- アダン ---------- */
function adan(r) {
  const S = new Shape();
  for (let b = 0; b < 6; b++) {
    const a = b * 1.05 + r() * .6, R = .5 + r() * 1.0, h = 1.0 + r() * 1.5, e = V(Math.cos(a) * R, h, Math.sin(a) * R);
    S.mt = [BARK, .6]; S.tube([V(Math.cos(a) * .12, -.1, Math.sin(a) * .12), V(e.x * .35, h * .3, e.z * .35), V(e.x * .8, h * .65, e.z * .8), e], t => .085 - .02 * t, i => i % 2 ? col('#7a6c5a') : col('#93836e'), () => 0, 8, .3);
    for (const q of [0, 2, 4]) S.tube([V(e.x * .3, h * .3, e.z * .3), V(e.x * .3 + Math.cos(a + q) * .45, -.15, e.z * .3 + Math.sin(a + q) * .45)], () => .022, col('#8a7a66'), () => 0, 5);
    for (let k = 0; k < 46; k++) {
      const q = k * 2.4, el = 1.35 - k / 46 * 1.75 + r() * .15, L = .85 + r() * .45, d = V(Math.cos(q) * Math.cos(el), Math.sin(el), Math.sin(q) * Math.cos(el)), side = V(-Math.sin(q), 0, Math.cos(q)), sd = side.clone().multiplyScalar(.032), n = V().crossVectors(side, d).normalize(); if (n.y < 0) n.negate();
      const P = t => e.clone().addScaledVector(d, L * t).add(V(0, -.62 * L * t * t * t, 0)), old = k > 42, g = old ? mix('#7a643c', '#a68c58', r()) : mix('#38562a', '#69853a', r()); S.mt = [LEAF, clamp(.35 + (46 - k) / 46 * .7, .35, 1)];
      for (let j = 0; j < 4; j++) { const t0 = j / 4, t1 = (j + 1) / 4, w0 = 1 - t0 * t0 * .8, w1 = j === 3 ? .05 : 1 - t1 * t1 * .8; for (const m of [-1, 1]) { const nn = n.clone().addScaledVector(side, -m * .45).normalize(), up = n.clone().multiplyScalar(.018), A = P(t0), B = P(t1); S.quad(A, B, B.clone().addScaledVector(sd, m * w1).add(up), A.clone().addScaledVector(sd, m * w0).add(up), g, [t0 * .25, t1 * .25, t1 * .25, t0 * .25], [nn, nn, nn, nn]); } }
    }
    if (b % 3 === 1) { const c = e.clone().add(V(Math.cos(a) * .22, -.36, Math.sin(a) * .22)); for (let i = 0; i < 90; i++) { const t = (i + .5) / 90, y = 1 - 2 * t, s = Math.sqrt(1 - y * y), q = i * 2.39996, n = V(Math.cos(q) * s, y, Math.sin(q) * s), p = c.clone().add(n.clone().multiply(V(.105, .13, .105))), x = V(-Math.sin(q), 0, Math.cos(q)), z = V().crossVectors(x, n), g = mix('#c4581c', '#e08a35', r()); S.mt = [PETAL, .8]; for (let k = 0; k < 4; k++) { const A = k * 1.571, B = A + 1.571, E = u => p.clone().addScaledVector(x, Math.cos(u) * .021).addScaledVector(z, Math.sin(u) * .021); S.tri(E(A), E(B), p.clone().addScaledVector(n, .022), [mix('#7a5a22', '#8a6a2a', 0), mix('#7a5a22', '#8a6a2a', 0), g]); } } }
  }
  return S.geo();
}
/* ---------- ガジュマル:気根が絡んだ幹、枝分かれ、数万枚の葉 ---------- */
function gajumaru(seed, leaves) {
  const S = new Shape(), r = rng(seed), tips = [], bark = () => mix('#6b6052', '#8d8070', r());
  S.mt = [BARK, .8];
  for (let i = 0; i < 17; i++) { const a = i / 17 * 6.283 + r() * .3, R = .28 + r() * .42, tw = 1.1 + r() * .8, fl = 1 + r() * .9;
    S.tube(Array.from({ length: 12 }, (_, k) => { const t = k / 11, q = a + tw * t, f = R * (1 + fl * Math.exp(-t * 7)) * (1 - .15 * t); return V(Math.cos(q) * f, -.35 + t * 3.1, Math.sin(q) * f); }), t => (.17 + .1 * (i % 3 === 0)) * (1 - .25 * t) + .05 * Math.exp(-t * 6), bark(), () => 0, 9, .5); }
  for (let i = 0; i < 9; i++) { const a = i * .7 + r() * .3, L = 1.6 + r() * 1.8; S.tube(Array.from({ length: 7 }, (_, k) => { const t = k / 6; return V(Math.cos(a + t * .4) * (.5 + L * t), .16 - t * .32 + .05 * Math.sin(t * 9 + i), Math.sin(a + t * .4) * (.5 + L * t)); }), t => .13 * (1 - t) + .02, bark(), () => 0, 7, .4); }   // 地を這う根
  const grow = (o, d, L, R, lv) => {
    const pts = [o], e = d.clone(); for (let k = 1; k <= 4; k++) { e.add(ball(r).multiplyScalar(.20)); e.y += lv < 2 ? .02 : .05; e.normalize(); pts.push(pts[k - 1].clone().addScaledVector(e, L / 4)); }
    S.mt = [BARK, .55]; S.tube(pts, t => R * (1 - .38 * t), bark(), () => lv * .035, lv < 2 ? 8 : lv < 3 ? 5 : 4, lv < 2 ? .35 : 0);
    if (lv === 4) { tips.push([pts[4], e.clone()], [pts[2], e.clone()]); return; }
    if (lv === 1 || lv === 2) for (let i = 0; i < 3; i++) { const p = pts[1 + (r() * 4 | 0)], low = r() < .13 ? -.2 : Math.max(1.2, p.y - .4 - r() * r() * 2.6), w = r() * 6; S.tube([0, .2, .4, .6, .8, 1].map(q => V(p.x + .09 * Math.sin(w + q * 7) * q, lerp(p.y, low, q), p.z + .09 * Math.cos(w * 2 + q * 5) * q)), t => low < 0 ? .024 : .011 * (1 - t * .7) + .002, mix('#7a6a56', '#9a8a74', r()), t => low < 0 ? 0 : t * .14, 4); }
    const n = lv === 0 ? 4 : 3; for (let i = 0; i < n; i++) { const q = i / n * 6.283 + r(), x = V(Math.cos(q), .25 + r() * .3, Math.sin(q)), k = e.clone().multiplyScalar(.95).addScaledVector(x, .62 + r() * .2); k.y = k.y * .8 + .12; grow(pts[i === 0 ? 4 : 3 + (r() * 2 | 0)], k.normalize(), L * (.62 + r() * .16), R * .60, lv + 1); }
  };
  for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283 + r() * .4; grow(V(Math.cos(a) * .3, 2.35 + r() * .4, Math.sin(a) * .3), V(Math.cos(a), .62 + r() * .5, Math.sin(a)).normalize(), 2.7 + r() * .6, .21, 0); }
  const c = V(0, 0, 0); for (const t of tips) c.add(t[0]); c.multiplyScalar(1 / tips.length); let RM = 0; for (const t of tips) RM = Math.max(RM, Math.hypot(t[0].x - c.x, t[0].z - c.z)); const per = Math.ceil(leaves / tips.length);
  for (const [t, d] of tips) for (let i = 0; i < per; i++) {
    const o = t.clone().add(ball(r).multiply(V(.62, .36, .62)).multiplyScalar(.35 + r() * .75)), out = V((o.x - c.x) / RM, (o.y - c.y) / 1.5, (o.z - c.z) / RM), q = Math.min(1.15, out.length());
    S.mt = [LEAF, clamp(.14 + .8 * q * q * smooth(-1.2, .6, out.y) + .1, .14, 1)]; const dir = ball(r).addScaledVector(out, .6); dir.y = dir.y * .5 - .12; dir.normalize(); const nn = V((r() - .5) * 1.1, 1, (r() - .5) * 1.1).normalize(), young = r() < .07, g = young ? mix('#6f8f35', '#93a94a', r()) : mix('#26421c', '#486428', r());
    S.leaf(o, dir, nn, .18 + r() * .08, .050 + r() * .016, g, g, .30, .1);
  }
  return S.geo();
}
/* ---------- フクギ:まっすぐ立ち、厚い葉がすきまなく茂る ---------- */
function fukugi(seed, leaves) {
  const S = new Shape(), r = rng(seed), W = y => 1.30 * Math.pow(Math.sin(Math.PI * clamp((y - .25) / 6.6 * .86 + .10)), .55) * (1 + .10 * Math.sin(y * 3 + seed));
  S.mt = [BARK, .6]; S.tube(Array.from({ length: 8 }, (_, i) => V(.05 * Math.sin(i * 1.3), i * .8 - .2, .05 * Math.cos(i * 1.7))), t => .15 * (1 - .75 * t) + .05 * Math.exp(-t * 14), mix('#6d6254', '#857969', r()), () => 0, 9, .3);
  for (let i = 0; i < leaves; i++) { const y = .3 + r() * 6.5, a = r() * 6.283, q = Math.pow(r(), .28), R = W(y) * q * (1 + .16 * Math.sin(a * 3 + y * 2.2 + seed)), out = V(Math.cos(a), .25, Math.sin(a)); S.mt = [LEAF, clamp(.10 + .9 * q * q * q * smooth(-.6, 1.8, y), .12, 1)];
    const dir = ball(r).addScaledVector(out, .8); dir.y = dir.y * .6 + .22; dir.normalize(); const g = r() < .06 ? mix('#7d9a3c', '#97ad4e', r()) : mix('#1f3d1b', '#3c5f29', r()); S.leaf(V(Math.cos(a) * R, y, Math.sin(a) * R), dir, V((r() - .5) * .9 + out.x * .5, 1, (r() - .5) * .9 + out.z * .5).normalize(), .20 + r() * .08, .062 + r() * .016, g, g, .02 + .02 * y, .05); }
  return S.geo();
}
/* ---------- テッポウユリ・ハイビスカス・ススキ・野の花 ---------- */
function lily() {
  const S = new Shape(), r = rng(3), g = col('#4c6a2c'), w = col('#f6f4ea'), w2 = col('#b9c793');
  for (const [lx, lz, h, a] of [[0, 0, .82, .4], [.11, .06, .7, 2.6], [-.09, .1, .62, 4.5]]) {
    const top = V(lx, h, lz), d = V(Math.cos(a) * .9, .12, Math.sin(a) * .9).normalize(), sx = V(-Math.sin(a), 0, Math.cos(a)), sy = V().crossVectors(sx, d), sw = t => t * t * .3; S.mt = [LEAF, .9];
    S.tube([V(lx * .3, 0, lz * .3), V(lx * .8, h * .6, lz * .8), top.clone().addScaledVector(d, -.03).add(V(0, .012, 0)), top], () => .0065, g, sw, 5);
    for (let k = 0; k < 16; k++) { const q = k * 2.4, y = .06 + k / 16 * (h - .14); S.leaf(V(lx * y / h * .8, y, lz * y / h * .8), V(Math.cos(q), .55, Math.sin(q)).normalize(), UP, .15 - .05 * k / 16, .010, g, mix('#4c6a2c', '#7f9a45', r()), sw(y / h), .45); }
    S.mt = [PETAL, 1]; const at = (u, R, D) => top.clone().addScaledVector(d, D).addScaledVector(sx, Math.cos(u) * R).addScaledVector(sy, Math.sin(u) * R), prof = [[0, .009], [.04, .015], [.085, .024], [.12, .040], [.145, .068], [.150, .098]];
    for (let k = 0; k < 6; k++) { const m = k / 6 * 6.283, off = k % 2 ? 0 : .003; for (let j = 0; j < 5; j++) for (const e of [-1, 1]) { const hw = i => [.54, .54, .52, .46, .30, .02][i], P = (i, s) => at(m + s * hw(i), prof[i][1] + off, prof[i][0] - Math.abs(s) * (i > 3 ? .008 : 0)), nn = V().addScaledVector(sx, Math.cos(m)).addScaledVector(sy, Math.sin(m)).addScaledVector(d, -.3 - j * .15).normalize(), c0 = mix('#b9c793', '#f6f4ea', Math.min(1, j / 2)), c1 = mix('#b9c793', '#f6f4ea', Math.min(1, (j + 1) / 2)); S.quad(P(j, 0), P(j + 1, 0), P(j + 1, e), P(j, e), [c0, c1, c1, c0], [.3, .31, .31, .3], [nn, nn, nn, nn]); } }
    for (let k = 0; k < 6; k++) { const u = k * 1.047; S.tri(at(u, .003, .03), at(u, .016, .135), at(u + .3, .013, .135), [w2, col('#c98a22'), col('#c98a22')], [.3, .31, .31]); }
  }
  return S.geo();
}
function hibiscus(seed) {
  const S = new Shape(), r = rng(seed), blobs = Array.from({ length: 7 }, (_, i) => [V(Math.cos(i * 2.4) * .5 * (i ? 1 : 0), .62 + r() * .4, Math.sin(i * 2.4) * .5 * (i ? 1 : 0)), .48 + r() * .16]); S.mt = [BARK, .4];
  for (const [b] of blobs) for (let i = 0; i < 3; i++) S.tube([V(0, -.05, 0), b.clone().multiplyScalar(.5), b.clone().add(ball(r).multiplyScalar(.25))], t => .02 * (1 - t) + .004, col('#7b6b55'), t => t * .1, 4);
  const inside = (p, me) => blobs.some((b, i) => i !== me && p.distanceTo(b[0]) < b[1] * .72);
  blobs.forEach(([b, R], me) => { for (let i = 0; i < 330; i++) { const n = ball(r), k = .55 + .5 * Math.sqrt(r()), o = b.clone().addScaledVector(n, R * k); if (inside(o, me) || o.y < .06) continue; S.mt = [LEAF, clamp(.18 + .9 * (k - .5) * 1.6 * smooth(-.9, .7, n.y), .15, 1)]; const d = n.clone().add(ball(r).multiplyScalar(.7)); d.y -= .15; const g = r() < .1 ? mix('#5f8030', '#83a045', r()) : mix('#23421a', '#416226', r()); S.leaf(o, d.normalize(), n.clone().multiplyScalar(.6).add(V((r() - .5) * .7, .8, (r() - .5) * .7)).normalize(), .10 + r() * .04, .034, g, g, .12, .25); } });
  S.mt = [PETAL, 1];
  for (let i = 0, k = 0; k < 13 && i < 200; i++) { const [b, R] = blobs[i % 7], d = ball(r); if (d.y < -.1) continue; const o = b.clone().addScaledVector(d, R * 1.04); if (inside(o, i % 7)) continue; k++;
    const sx = V().crossVectors(d, UP).normalize(), sy = V().crossVectors(sx, d), P = (u, q, D) => o.clone().addScaledVector(d, D).addScaledVector(sx, Math.cos(u) * q).addScaledVector(sy, Math.sin(u) * q), z = .92 + r() * .25;
    for (let p = 0; p < 5; p++) { const m = p * 1.2566, rows = [[.004, .3, 0], [.032, .62, .022], [.060, .66, .034], [.080, .40, .030]]; for (let j = 0; j < 3; j++) for (const e of [-1, 1]) { const Q = (q, s) => P(m + s * q[1] + .12, q[0] * z, q[2] + s * .005), nn = d.clone().addScaledVector(V().subVectors(P(m, 1, 0), o), -.35).normalize(), c = [col('#5c0713'), col('#a30f1c'), col('#c41e24'), col('#d2352f')]; S.quad(Q(rows[j], 0), Q(rows[j + 1], 0), Q(rows[j + 1], e), Q(rows[j], e), [c[j], c[j + 1], c[j + 1], c[j]], [.12, .12, .12, .12], [nn, nn, nn, nn]); } }
    S.tube([o, P(.5, .008, .05), P(.6, .014, .095)], () => .0035, col('#d9574a'), () => .12, 4); for (let q = 0; q < 7; q++) S.tri(P(.6, .012, .08), P(q, .021, .088 + q * .002), P(q + .5, .019, .094), col('#e8b53c'), [.12, .12, .12]); }
  return S.geo();
}
function susuki() {
  const S = new Shape(), r = rng(6);
  for (const [a, h] of [[.3, 1.35], [2.2, 1.12], [4.4, 1.25]]) {
    const o = V(Math.cos(a) * .1, 0, Math.sin(a) * .1), at = t => o.clone().add(V(Math.cos(a) * .3 * t * t, h * t, Math.sin(a) * .3 * t * t)); S.mt = [LEAF, 1];
    S.tube([at(0), at(.4), at(.78), at(1)], t => .0045 * (1 - t * .6), col('#a39a5c'), t => t * t * .45, 4);
    for (let k = 0; k < 5; k++) { const q = a + k * 1.3, L = .7 + r() * .3; let p = V(o.x, .02, o.z), v = V(Math.cos(q) * .35, 1, Math.sin(q) * .35).normalize(); const s = V(-Math.sin(q), 0, Math.cos(q)); for (let j = 0; j < 4; j++) { const n = p.clone().addScaledVector(v, L / 4), w0 = .006 * (1 - j / 4.2), w1 = .006 * (1 - (j + 1) / 4.2), t = j / 4; S.quad(p.clone().addScaledVector(s, -w0), n.clone().addScaledVector(s, -w1), n.clone().addScaledVector(s, w1), p.clone().addScaledVector(s, w0), mix('#66803a', '#a59a58', t), [t * .2, t * .2 + .05, t * .2 + .05, t * .2]); p = n; v.add(V(Math.cos(q) * .28, -.32, Math.sin(q) * .28)).normalize(); } }
    S.mt = [PETAL, 1]; for (let k = 0; k < 70; k++) { const t = .76 + .24 * r(), p = at(t), q = r() * 6.283, L = .07 + .11 * (1 - (t - .76) / .24) + r() * .03, d = V(Math.cos(q) * .30 + Math.cos(a) * .25, 1, Math.sin(q) * .30 + Math.sin(a) * .25).normalize(), s = V(-Math.sin(q), 0, Math.cos(q)).multiplyScalar(.0035), m = p.clone().addScaledVector(d, L * .6), e = p.clone().addScaledVector(d, L).add(V(Math.cos(a) * .03, -.012, 0)), g = mix('#cdb98f', '#f0e6cd', r()), sw = t * t * .45; S.tri(p, m.clone().add(s), e, g, [sw, sw + .04, sw + .08]); S.tri(p, e, m.clone().sub(s), g, [sw, sw + .08, sw + .04]); }
  }
  return S.geo();
}
function daisy() {      // 道ばたのセンダングサ
  const S = new Shape(), r = rng(9);
  for (let i = 0; i < 4; i++) { const a = i * 1.7, h = .34 + r() * .2, t = V(Math.cos(a) * .11, h, Math.sin(a) * .11), g = mix('#4d6a2a', '#6f8a3a', r()); S.mt = [LEAF, .9]; S.tube([V(0, 0, 0), V(t.x * .5, h * .6, t.z * .5), t], () => .0028, g, t => t * .16, 3);
    for (let k = 0; k < 5; k++) { const q = k * 2.4 + i, y = .08 + k * .05; S.leaf(V(t.x * y, y, t.z * y), V(Math.cos(q), .3, Math.sin(q)).normalize(), UP, .09, .017, g, g, .05, .2); }
    S.mt = [PETAL, 1]; const n = V(Math.cos(a) * .3, 1, Math.sin(a) * .3).normalize(), x = V().crossVectors(n, V(0, 0, 1)).normalize(), z = V().crossVectors(n, x), P = (u, R, D) => t.clone().addScaledVector(x, Math.cos(u) * R).addScaledVector(z, Math.sin(u) * R).addScaledVector(n, D);
    for (let k = 0; k < 6; k++) { const u = k * 1.047; S.tri(P(u, .004, 0), P(u - .32, .021, .002), P(u + .32, .021, .002), col('#f1f0e6'), [.16, .16, .16], [n, n, n]); S.tri(P(u - .32, .021, .002), P(u, .026, .0), P(u + .32, .021, .002), col('#f1f0e6'), [.16, .16, .16], [n, n, n]); S.tri(P(u, .006, .002), P(u + 1.05, .006, .002), P(0, 0, .007), col('#d9a01f'), [.16, .16, .16]); } }
  return S.geo();
}
function weed() {
  const S = new Shape(), r = rng(15); for (let k = 0; k < 13; k++) { const q = k * 2.4, el = 1.1 - k / 13 * .9; S.mt = [LEAF, .5 + .5 * (1 - k / 13)]; const d = V(Math.cos(q) * Math.cos(el), Math.sin(el), Math.sin(q) * Math.cos(el)), g = mix('#35521f', '#5f7d30', r()); S.blade(V(0, .02 + .012 * (13 - k), 0), d, .15 + r() * .08, .024, g, mix('#49682a', '#6f8a3a', r()), .06); } return S.geo();
}
// くり返し配置の下草。どこを歩いても足もとに花がある
export function makeUnder() {
  return [[daisy(), 1500, 58, .57, 1], [weed(), 1500, 46, .47, 1.1]].map(([src, n, tile, thr, scl], i) => {
    const g = new THREE.InstancedBufferGeometry(), r = rng(50 + i); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
    g.setAttribute('aR', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, r), 4)); g.instanceCount = n;
    const m = new THREE.Mesh(g, plantMat(true, { uniforms: { uTile: { value: tile }, uShift: { value: .3 }, uThr: { value: thr }, uScl: { value: scl } } })); m.frustumCulled = false; return m;
  });
}
/* ---------- 灯台 ---------- */
function lighthouse() {
  const S = new Shape(), w = col('#e9e7de'), g = col('#a9adaa'), T = (y0, y1, r0, r1, c) => S.tube([V(0, y0, 0), V(0, y1, 0)], t => r0 + (r1 - r0) * t, c, () => 0, 40); S.mt = [WALL, 1];
  T(-2, .8, 3.1, 3.1, g); T(.8, 1, 3.1, 1.9, g); T(.8, 17, 1.95, 1.35, w); T(17, 17.3, 1.35, 2.1, w); T(17.3, 17.6, 2.1, 2.1, w); T(17.6, 17.62, 2.1, 0, g);
  T(17.6, 19.3, .95, .95, col('#8fb9bf')); T(19.3, 19.5, 1.2, 1.2, w); T(19.5, 20.4, 1.2, .08, w); T(20.4, 21.4, .04, .04, g);
  for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, x = Math.cos(a) * 2, z = Math.sin(a) * 2; S.tube([V(x, 17.6, z), V(x, 18.5, z)], () => .03, w, () => 0, 4); }
  S.tube(Array.from({ length: 41 }, (_, i) => V(Math.cos(i / 40 * 6.283) * 2, 18.5, Math.sin(i / 40 * 6.283) * 2)), () => .04, w, () => 0, 5);
  for (const y of [5, 9, 13]) { const z = 1.97 - (y - .8) * .037; S.quad(V(-.28, y, z), V(-.28, y + .9, z), V(.28, y + .9, z), V(.28, y, z), col('#6f8f98')); }
  S.quad(V(-.5, .9, 2.02), V(-.5, 2.9, 1.96), V(.5, 2.9, 1.96), V(.5, .9, 2.02), col('#5f8088'));
  return S.geo();
}

/* ---------- 植えつけ ---------- */
export function plant(scene, small) {
  prepare(); earth(); const r = rng(99), out = {};
  const place = (geo, spots, cast = true) => {
    const m = new THREE.InstancedMesh(geo, leafMat, spots.length), M = new THREE.Matrix4(), q = new THREE.Quaternion();
    spots.forEach(([x, z, s, a, dy = 0], i) => { m.setMatrixAt(i, M.compose(V(x, ground(x, z) + dy, z), q.setFromAxisAngle(UP, a), V(s, s, s))); });
    m.computeBoundingSphere(); m.boundingSphere.radius += 3; m.frustumCulled = spots.length === 1; if (cast) m.layers.enable(1); scene.add(m); return m;
  };
  const free = (x, z, gap) => !nearSite(x, z, gap) && Math.abs(x - pathX(z)) > gap && solids.every(o => Math.hypot(o.x - x, o.z - z) > gap + o.r) && Math.hypot(x - LIGHT.x, z - LIGHT.z) > 14;
  const scatter = (n, ok, sc) => { const L = []; for (let t = 0; L.length < n && t < n * 400; t++) { const x = (r() - .5) * 500, z = (r() - .5) * 500; if (ok(x, z)) { L.push([x, z, sc(), r() * 6.283]); } } return L; };

  // 目じるしの一本木。歩きはじめから右手に見える
  let tx = 0, tz = 0, th = -1;
  for (let z = START.z - 48; z < START.z - 18; z += 2) for (let o = 13; o < 30; o += 2) { const h = ground(pathX(z) + o, z); if (h > th) { th = h; tx = pathX(z) + o; tz = z; } }
  const tree = [[tx, tz, 1.2, 1]]; place(gajumaru(5, small ? 26000 : 52000), tree);
  solids.push({ x: tx, z: tz, r: 2 });
  out.farm = makeFarm(scene, Shape, leafMat, small);
  // 民家と、それを台風から守るフクギの並木
  const hs = makeHouses(scene, leafMat, small), fk = [fukugi(41, small ? 3600 : 7000), fukugi(42, small ? 3600 : 7000)];
  for (const k of [0, 1]) { const m = place(fk[k], hs.fukugi.filter((_, i) => i % 2 === k)); m.frustumCulled = true; } for (const [x, z, s] of hs.fukugi) { solids.push({ x, z, r: .35 }); shade(x, z, 2.6 * s, .6); }
  const more = scatter(3, (x, z) => inland(x, z) > 45 && slope(x, z) < .35 && free(x, z, 22), () => .85 + r() * .35), g2 = gajumaru(17, small ? 9000 : 18000); for (const t of more) { place(g2, [t]); solids.push({ x: t[0], z: t[1], r: 1.4 }); shade(t[0], t[1], 7, .7, .35); }
  solids.push({ x: tx, z: tz, r: 1.6 }); shade(tx, tz, 8.5, .72, .35); out.tree = tree[0];
  const near = [[START.x - 17, START.z - 18, 1.1, 2.6], [START.x - 20, START.z - 16, .9, .4], [START.x - 19.5, START.z - 21, 1.22, 4.2]];
  const palms = [...near];
  for (let c = 0; c < 9; c++) { const [s] = scatter(1, (x, z) => inland(x, z) > 20 && inland(x, z) < 75 && z > -70 && free(x, z, 12), () => 1); if (s) for (let k = 0; k < 3; k++) palms.push([s[0] + (r() - .5) * 9, s[1] + (r() - .5) * 9, .85 + r() * .45, r() * 6.283]); }
  const pa = palms.filter((_, i) => i % 2), pb = palms.filter((_, i) => !(i % 2));
  place(palm(rng(3)), pa); place(palm(rng(8)), pb);
  for (const [x, z] of palms) { solids.push({ x, z, r: .35 }); shade(x, z, 3.4, .45); }
  const ad = scatter(26, (x, z) => inland(x, z) > 17 && inland(x, z) < 34 && z > -90 && free(x, z, 4), () => .9 + r() * .7);
  place(adan(rng(4)), ad); for (const [x, z, s] of ad) { solids.push({ x, z, r: .8 * s }); shade(x, z, 2.4 * s, .6, .5); }
  out.rocks = placeRocks(scene, leafMat, solids, free, small);
  const hb = scatter(20, (x, z) => inland(x, z) > 30 && Math.abs(x - pathX(z)) < 26 && free(x, z, 4), () => .8 + r() * .5);
  hb.push(...hs.flowers); place(hibiscus(12), hb.filter((_, i) => i % 2)); place(hibiscus(23), hb.filter((_, i) => !(i % 2))); for (const [x, z, s] of hb) { solids.push({ x, z, r: .9 * s }); shade(x, z, 1.8 * s, .4, .6); }

  const lil = [], patches = [[START.x + 5, START.z - 13], ...scatter(26, (x, z) => inland(x, z) > 35 && free(x, z, 3), () => 1)];
  for (const [px, pz] of patches) for (let k = 0; k < 15; k++) { const a = r() * 6.283, R = Math.sqrt(r()) * 4.2, x = px + Math.cos(a) * R, z = pz + Math.sin(a) * R; if (sandAt(x, z) < .2) lil.push([x, z, .85 + r() * .45, r() * 6.283]); }
  place(lily(), lil, false); out.lilies = patches;
  const su = [];
  for (const [px, pz] of [[START.x + 11, START.z - 20], [START.x - 8, START.z - 36], ...scatter(46, (x, z) => inland(x, z) > 25 && free(x, z, 4), () => 1)]) for (let k = 0; k < 18; k++) { const a = r() * 6.283, R = Math.sqrt(r()) * 5.5, x = px + Math.cos(a) * R, z = pz + Math.sin(a) * R; if (sandAt(x, z) < .2) su.push([x, z, .8 + r() * .45, r() * 6.283]); }
  place(susuki(), su, false);

  place(lighthouse(), [[LIGHT.x, LIGHT.z, 1.25, 0]]); solids.push({ x: LIGHT.x, z: LIGHT.z, r: 4.2 }); shade(LIGHT.x, LIGHT.z, 7, .35, .9);
  // 灯台の光。夜だけ静かに回る
  const cone = new THREE.CylinderGeometry(.5, 9, 150, 48, 1, true).translate(0, -75, 0).rotateX(-Math.PI / 2);
  const bm = mat(`varying float vT; varying vec3 vN, vW; void main(){ vT = uv.y; vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
    `varying float vT; varying vec3 vN, vW; void main(){ float e = abs(dot(normalize(vN), normalize(vW - uCam))); gl_FragColor = vec4(vec3(1.,.93,.76) / uExp, vT * vT * e * e * .16 * uNight); }`,
    { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  out.beam = new THREE.Group(); out.beam.position.set(LIGHT.x, ground(LIGHT.x, LIGHT.z) + 23.1, LIGHT.z);
  for (const a of [0, Math.PI]) { const b = new THREE.Mesh(cone, bm); b.rotation.y = a; b.frustumCulled = false; out.beam.add(b); }
  scene.add(out.beam);
  return out;
}
