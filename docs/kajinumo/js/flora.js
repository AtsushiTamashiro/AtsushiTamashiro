// 草・花・ススキ・ヤシ・アダン・ガジュマル・岩・灯台
import * as THREE from '../vendor/three.module.min.js';
import { mat } from './shaders.js';
import { rng, ground, inland, sandAt, slope, shade, pathX, LIGHT, START } from './land.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
export const solids = [];                     // 歩行の当たり判定 {x,z,r}

/* ---------- 草 ---------- */
export function makeGrass(tile, count, wide, seed) {
  const g = new THREE.InstancedBufferGeometry(), r = rng(seed);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1,0,0, 1,0,0, -.85,.36,0, .85,.36,0, -.55,.72,0, .55,.72,0, 0,1,0], 3));
  g.setIndex([0,1,2, 2,1,3, 2,3,4, 4,3,5, 4,5,6]);
  g.setAttribute('aR', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, r), 4));
  g.instanceCount = count;
  const m = new THREE.Mesh(g, mat(`
    attribute vec4 aR; uniform float uTile, uWide;
    varying float vK, vG, vSh, vBack; varying vec3 vP;
    void main(){
      vec2 b = mod(aR.xy * uTile - uCam.xz, uTile) - uTile * .5 + uCam.xz;
      vec4 m = land(b); float d = distance(b, uCam.xz);
      float h = m.g * (.34 + .42 * aR.z) * smoothstep(uTile * .5, uTile * .38, d) * smoothstep(.3, .45, m.g + aR.w * .2);
      float y = position.y, g = gust(b);
      vec2 toC = normalize(uCam.xz - b + 1e-4), side = vec2(-toC.y, toC.x);
      float a = aR.w * 6.283; side = normalize(side + .55 * vec2(cos(a), sin(a)));
      float bend = (.14 + 1.0 * g) * uWindS + .10 * sin(uTime * (3.2 + aR.z * 2.) + a + b.x * .6) * (.35 + g);
      vec2 lean = uWind * bend + .22 * vec2(cos(a), sin(a));
      float push = smoothstep(1.25, .25, d); lean -= toC * push * 1.6;   // 足もとの草は分かれる
      float L = length(lean), k = pow(y, 1.6);
      vec3 p = vec3(b.x, m.r - .03, b.y);
      p.xz += lean * k * h * .85 + side * position.x * uWide * (.55 + aR.z * .5) * (1. + d / 16.);
      p.y += y * h * (1. - .30 * min(L, 1.6) * k);
      vK = y; vG = g; vP = p;
      vec3 n = landN(b); vSh = (1. - m.b) * (1. - .55 * cloudShade(b)) * max(dot(n, uSun), 0.);
      vBack = pow(max(dot(normalize(p - uCam), uSun), 0.), 5.) * y;
      if (h < .1) p = vec3(0., -99., 0.);
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
    }`, `
    varying float vK, vG, vSh, vBack; varying vec3 vP;
    void main(){
      vec3 c = meadow(mix(vK * .95, .62, smoothstep(9., 38., distance(vP, uCam))), vP.xz, vG);
      c *= uAmb + uSunCol * vSh * (1. + vBack * .9);
      gl_FragColor = vec4(haze(c, vP), 1.);
    }`, { side: THREE.DoubleSide, uniforms: { uTile: { value: tile }, uWide: { value: wide } } }));
  m.frustumCulled = false; return m;
}

/* ---------- 頂点色つきの形をためる入れもの ---------- */
class Shape {
  p = []; n = []; c = []; s = [];
  tri(a, b, c, col, sw = [0, 0, 0], nm) {
    const n = nm ? null : V().subVectors(b, a).cross(V().subVectors(c, a)).normalize();
    [a, b, c].forEach((v, i) => { const q = nm ? nm[i] : n, k = Array.isArray(col) ? col[i] : col;
      this.p.push(v.x, v.y, v.z); this.n.push(q.x, q.y, q.z); this.c.push(k.r, k.g, k.b); this.s.push(sw[i]); });
  }
  quad(a, b, c, d, col, sw = [0, 0, 0, 0], nm) {
    const C = Array.isArray(col) ? col : [col, col, col, col];
    this.tri(a, b, c, [C[0], C[1], C[2]], [sw[0], sw[1], sw[2]], nm && [nm[0], nm[1], nm[2]]);
    this.tri(a, c, d, [C[0], C[2], C[3]], [sw[0], sw[2], sw[3]], nm && [nm[0], nm[2], nm[3]]);
  }
  tube(pts, rad, col, sw = () => 0, seg = 8) {
    const ring = pts.map((p, i) => Array.from({ length: seg + 1 }, (_, k) => { const a = k / seg * Math.PI * 2, n = V(Math.cos(a), 0, Math.sin(a)); return [p.clone().addScaledVector(n, rad(i / (pts.length - 1))), n]; }));
    for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < seg; k++) {
      const A = ring[i][k], B = ring[i][k + 1], C = ring[i + 1][k + 1], D = ring[i + 1][k], s0 = sw(i / (pts.length - 1)), s1 = sw((i + 1) / (pts.length - 1));
      this.quad(A[0], D[0], C[0], B[0], typeof col === 'function' ? col(i, k) : col, [s0, s1, s1, s0], [A[1], D[1], C[1], B[1]]);
    }
  }
  blob(o, rad, col, sw = 0, det = 2, wob = 0, r = Math.random, flat = false) {
    const g = new THREE.IcosahedronGeometry(1, det), q = g.attributes.position, f = [r() * 9, r() * 9, r() * 9];
    const at = i => { const v = V().fromBufferAttribute(q, i), w = 1 + wob * (Math.sin(v.x * 3 + f[0]) + Math.sin(v.y * 4 + f[1]) + Math.sin(v.z * 3.4 + f[2])) / 3; return [v.clone().multiplyScalar(w).multiply(rad).add(o), v.clone().divide(rad).normalize(), v.y]; };
    for (let i = 0; i < q.count; i += 3) { const T = [at(i), at(i + 1), at(i + 2)];
      this.tri(T[0][0], T[1][0], T[2][0], typeof col === 'function' ? T.map(t => col(t[2])) : col, [sw, sw, sw], flat ? undefined : T.map(t => t[1])); }
  }
  geo() {
    const g = new THREE.BufferGeometry();
    for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['aCol', this.c, 3], ['aS', this.s, 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    return g;
  }
}
const col = h => new THREE.Color(h), mix = (a, b, t) => col(a).lerp(col(b), t);

const leafMat = mat(`
  attribute vec3 aCol; attribute float aS; varying vec3 vC, vN, vP; varying float vSh;
  void main(){
    mat4 M = modelMatrix;
    #ifdef USE_INSTANCING
      M = M * instanceMatrix;
    #endif
    vec4 w = M * vec4(position, 1.); vec2 o = M[3].xz;
    float g = gust(w.xz), ph = o.x * .7 + o.y * .4;
    float s = (.16 + .62 * g) * uWindS + .10 * sin(uTime * 1.5 + ph) + .05 * sin(uTime * 4.1 + w.x * 1.7 + w.y * 2.) * (.4 + g);
    w.xz += uWind * s * aS; w.y -= s * s * aS * .22;
    vC = aCol; vP = w.xyz; vN = mat3(M) * normal; vSh = 1. - .5 * cloudShade(o);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`, `
  varying vec3 vC, vN, vP; varying float vSh;
  void main(){
    vec3 n = normalize(vN), v = normalize(vP - uCam);
    float a = dot(n, uSun), l = pow(a * .5 + .5, 1.6);
    vec3 c = vC * (uAmb * (.78 + .22 * n.y) + uSunCol * l * vSh);
    gl_FragColor = vec4(haze(c, vP), 1.);
  }`, { side: THREE.DoubleSide });

/* ---------- ヤシ ---------- */
function palm(r) {
  const S = new Shape(), H = 6.2, tx = 1.3, pts = Array.from({ length: 9 }, (_, i) => { const t = i / 8; return V(tx * t * t, H * t, .25 * Math.sin(t * 3)); });
  S.tube(pts, t => .19 - .09 * t + .1 * Math.exp(-t * 12), i => i % 2 ? col('#a4917a') : col('#b6a48b'), t => t * t * .55, 7);
  const top = pts[8], n = 13;
  for (let f = 0; f < n; f++) {
    const a = f / n * 6.283 + r() * .3, up = .25 + (f % 3) * .42 + r() * .15, len = 2.7 + r() * .6, d = V(Math.cos(a), 0, Math.sin(a)), sd = V(-d.z, 0, d.x);
    const at = s => top.clone().addScaledVector(d, len * s * (1 - .12 * s)).addScaledVector(UP, up * 1.9 * s - (1.5 + up * .8) * s * s);
    const sw = s => .55 + s * .75, K = 15;
    for (let i = 0; i < K; i++) {
      const s = i / K, s2 = (i + 1) / K, A = at(s), B = at(s2), wd = .78 * Math.sin(Math.PI * Math.min(.12 + s * .92, 1)) + .05;
      const c0 = mix('#2f7d4d', '#5aa552', s), c1 = mix('#6fb65a', '#a9cf6b', s);
      for (const e of [-1, 1]) {
        const tip = at(Math.min(s2 + .12, 1.08)).addScaledVector(sd, e * wd).addScaledVector(UP, -.32 * wd - .06);
        S.tri(A, B, tip, [c0, c0, c1], [sw(s), sw(s2), sw(s2) + .12], e > 0 ? [UP, UP, V(sd.x * .4, .9, sd.z * .4)] : [UP, UP, V(-sd.x * .4, .9, -sd.z * .4)]);
      }
    }
  }
  for (let i = 0; i < 4; i++) S.blob(top.clone().add(V(Math.cos(i * 1.6) * .2, -.2, Math.sin(i * 1.6) * .2)), V(.14, .17, .14), col('#8fa04e'), .55, 1);
  return S.geo();
}
/* ---------- アダン ---------- */
function adan(r) {
  const S = new Shape();
  for (let b = 0; b < 5; b++) {
    const a = b * 1.256 + r(), R = .5 + r() * .8, h = 1.1 + r() * 1.3, e = V(Math.cos(a) * R, h, Math.sin(a) * R);
    S.tube([V(0, -.1, 0), V(e.x * .5, h * .35, e.z * .5), e], t => .11 - .03 * t, col('#a08e78'), () => 0, 6);
    for (let k = 0; k < 24; k++) {
      const q = k * 2.4, el = 1.25 - k / 24 * 1.35, L = .95 + r() * .35, d = V(Math.cos(q) * Math.cos(el), Math.sin(el), Math.sin(q) * Math.cos(el)), sd = V(-Math.sin(q), 0, Math.cos(q)).multiplyScalar(.055);
      const m = e.clone().addScaledVector(d, L * .55), t = e.clone().addScaledVector(d, L).add(V(0, -.34, 0)), c0 = col('#3a7f56'), c1 = col('#86b868');
      S.quad(e.clone().sub(sd), m.clone().sub(sd), m.clone().add(sd), e.clone().add(sd), [c0, c1, c1, c0], [0, .1, .1, 0], [d, UP, UP, d]);
      S.tri(m.clone().sub(sd), t, m.clone().add(sd), c1, [.1, .28, .1], [UP, UP, UP]);
    }
    if (b % 2) S.blob(e.clone().add(V(Math.cos(a) * .3, -.3, Math.sin(a) * .3)), V(.17, .2, .17), y => mix('#d9702e', '#f0a14a', y * .5 + .5), .05, 1, .1, r, true);
  }
  return S.geo();
}
/* ---------- ガジュマル ---------- */
function gajumaru() {
  const S = new Shape(), r = rng(5), bark = i => i % 2 ? col('#8d8172') : col('#9c9080');
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * 6.283, R = .55 + r() * .3, o = 2.6 + r() * 1.6;
    S.tube([V(Math.cos(a) * R * 1.7, -.3, Math.sin(a) * R * 1.7), V(Math.cos(a) * R * .8, 1, Math.sin(a) * R * .8), V(Math.cos(a + .4) * R * .8, 2.4, Math.sin(a + .4) * R * .8), V(Math.cos(a + .5) * o, 4.4, Math.sin(a + .5) * o)], t => .3 - .17 * t, bark, () => 0, 7);
  }
  for (let i = 0; i < 26; i++) { const a = r() * 6.283, R = 1.4 + r() * 3; S.tube([V(Math.cos(a) * R, i % 3 ? 1.4 + r() * 1.2 : -.2, Math.sin(a) * R), V(Math.cos(a) * R, 4.6, Math.sin(a) * R)], () => .028, col('#9a8a74'), t => (1 - t) * .12 * (i % 3 ? 1 : 0), 4); }
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4, R = i ? 1.2 + Math.sqrt(i) * .95 : 0, s = 2.25 - R * .13 + r() * .4;
    S.blob(V(Math.cos(a) * R, 6.3 - R * .22 + r() * .5, Math.sin(a) * R), V(s, s * .62, s), y => mix('#23614a', '#69a656', Math.max(0, y * .75 + .25)), .14, 3, .12, r);
  }
  return S.geo();
}
function rock(seed) {
  const S = new Shape(), r = rng(seed);
  S.blob(V(0, .15, 0), V(1, .62, .8), y => mix('#8b8d86', '#e0dbcb', Math.max(0, y * .6 + .45)), 0, 2, .42, r, true);
  S.blob(V(.8, 0, .4), V(.5, .4, .55), y => mix('#8b8d86', '#d6d1c1', Math.max(0, y * .6 + .45)), 0, 2, .42, r, true);
  return S.geo();
}
/* ---------- テッポウユリ・ハイビスカス・ススキ ---------- */
function lily() {
  const S = new Shape(), g = col('#4f9150'), w = col('#fffdf5'), w2 = col('#dfeccb');
  for (const [lx, lz, h, a] of [[0, 0, .78, .4], [.1, .06, .66, 2.6], [-.08, .09, .6, 4.5]]) {
    const top = V(lx, h, lz), d = V(Math.cos(a) * .85, .3, Math.sin(a) * .85).normalize(), sx = V(-Math.sin(a), 0, Math.cos(a)), sy = V().crossVectors(sx, d);
    S.tube([V(lx * .4, 0, lz * .4), top], () => .009, g, t => t * .3, 4);
    const at = (k, R, D) => top.clone().addScaledVector(d, D).addScaledVector(sx, Math.cos(k / 6 * 6.283) * R).addScaledVector(sy, Math.sin(k / 6 * 6.283) * R);
    for (let k = 0; k < 6; k++) {
      S.quad(at(k, .013, 0), at(k, .038, .13), at(k + 1, .038, .13), at(k + 1, .013, 0), [w2, w, w, w2], [.3, .32, .32, .3], [UP, UP, UP, UP]);
      S.tri(at(k, .038, .13), at(k + .5, .105, .19), at(k + 1, .038, .13), w, [.32, .33, .32], [UP, UP, UP]);
    }
    S.tri(top.clone().addScaledVector(d, .02), at(0, .008, .17), at(3, .008, .17), col('#f2c14e'), [.3, .32, .32]);
  }
  for (let k = 0; k < 7; k++) { const a = k * 2.4, y = .1 + k * .06, d = V(Math.cos(a), .5, Math.sin(a)); S.tri(V(0, y, 0), V(0, y + .04, 0), V(0, y, 0).addScaledVector(d, .2), g, [.03, .04, .12]); }
  return S.geo();
}
function hibiscus() {
  const S = new Shape(), r = rng(12);
  for (let i = 0; i < 7; i++) S.blob(V(Math.cos(i * 2.4) * .55 * (i ? 1 : 0), .55 + r() * .3, Math.sin(i * 2.4) * .55 * (i ? 1 : 0)), V(.62, .52, .62), y => mix('#24654a', '#5fa353', Math.max(0, y * .7 + .3)), .09, 2, .2, r);
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4, el = .25 + r() * .95, d = V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), o = V(0, .62, 0).add(d.clone().multiply(V(1.13, .74, 1.13)));
    const sx = V(-Math.sin(a), 0, Math.cos(a)), sy = V().crossVectors(sx, d), P = (k, R, D) => o.clone().addScaledVector(d, D).addScaledVector(sx, Math.cos(k * 1.2566) * R).addScaledVector(sy, Math.sin(k * 1.2566) * R);
    for (let k = 0; k < 5; k++) S.quad(o, P(k - .5, .12, .06), P(k, .17, .05), P(k + .5, .12, .06), [col('#a81f35'), col('#e23b41'), col('#f05a50'), col('#e23b41')], [.1, .1, .1, .1], [d, d, d, d]);
    S.tri(o, P(0, .012, .17), P(2.5, .012, .17), col('#ffd36b'), [.1, .1, .1]);
  }
  return S.geo();
}
function susuki() {
  const S = new Shape(), st = col('#a9b56c');
  for (const [a, h] of [[.3, 1.25], [2.2, 1.05], [4.4, 1.15]]) {
    const o = V(Math.cos(a) * .1, 0, Math.sin(a) * .1), at = t => o.clone().add(V(Math.cos(a) * .22 * t * t, h * t, Math.sin(a) * .22 * t * t));
    S.tube([at(0), at(.4), at(.74)], () => .006, st, t => t * t * .4, 3);
    for (const q of [0, 1.05, 2.1]) { const e = V(Math.cos(q), 0, Math.sin(q)).multiplyScalar(.032);
      S.tri(at(.7), at(.8).add(e), at(1.05), [col('#e6d9b4'), col('#fff6df'), col('#fffaf0')], [.38, .5, .8], [UP, UP, UP]);
      S.tri(at(.7), at(1.05), at(.8).sub(e), [col('#e6d9b4'), col('#fffaf0'), col('#fff6df')], [.38, .8, .5], [UP, UP, UP]); }
  }
  return S.geo();
}
/* ---------- 灯台 ---------- */
function lighthouse() {
  const S = new Shape(), w = col('#fbfaf5'), g = col('#c9d0cf'), T = (y0, y1, r0, r1, c) => S.tube([V(0, y0, 0), V(0, y1, 0)], t => r0 + (r1 - r0) * t, c, () => 0, 24);
  T(-2, .8, 3.1, 3.1, g); T(.8, 1, 3.1, 1.9, g); T(.8, 17, 1.95, 1.35, w); T(17, 17.3, 1.35, 2.1, w); T(17.3, 17.6, 2.1, 2.1, w); T(17.6, 17.62, 2.1, 0, g);
  T(17.6, 19.3, .95, .95, col('#8fb9bf')); T(19.3, 19.5, 1.2, 1.2, w); T(19.5, 20.4, 1.2, .08, w); T(20.4, 21.4, .04, .04, g);
  for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, x = Math.cos(a) * 2, z = Math.sin(a) * 2; S.tube([V(x, 17.6, z), V(x, 18.5, z)], () => .03, w, () => 0, 4); }
  S.tube([V(0, 18.44, 0), V(0, 18.52, 0)], () => 2.02, w, () => 0, 24);
  for (const y of [5, 9, 13]) { const z = 1.97 - (y - .8) * .037; S.quad(V(-.28, y, z), V(-.28, y + .9, z), V(.28, y + .9, z), V(.28, y, z), col('#6f8f98')); }
  S.quad(V(-.5, .9, 2.02), V(-.5, 2.9, 1.96), V(.5, 2.9, 1.96), V(.5, .9, 2.02), col('#5f8088'));
  return S.geo();
}

/* ---------- 植えつけ ---------- */
export function plant(scene) {
  const r = rng(99), out = {};
  const place = (geo, spots) => {
    const m = new THREE.InstancedMesh(geo, leafMat, spots.length), M = new THREE.Matrix4(), q = new THREE.Quaternion();
    spots.forEach(([x, z, s, a, dy = 0], i) => { m.setMatrixAt(i, M.compose(V(x, ground(x, z) + dy, z), q.setFromAxisAngle(UP, a), V(s, s, s))); });
    m.frustumCulled = false; scene.add(m); return m;
  };
  const free = (x, z, gap) => Math.abs(x - pathX(z)) > gap && solids.every(o => Math.hypot(o.x - x, o.z - z) > gap + o.r) && Math.hypot(x - LIGHT.x, z - LIGHT.z) > 14;
  const scatter = (n, ok, sc) => { const L = []; for (let t = 0; L.length < n && t < n * 400; t++) { const x = (r() - .5) * 500, z = (r() - .5) * 500; if (ok(x, z)) { L.push([x, z, sc(), r() * 6.283]); } } return L; };

  // 目じるしの一本木。歩きはじめから右手に見える
  let tx = 0, tz = 0, th = -1;
  for (let z = START.z - 48; z < START.z - 18; z += 2) for (let o = 13; o < 30; o += 2) { const h = ground(pathX(z) + o, z); if (h > th) { th = h; tx = pathX(z) + o; tz = z; } }
  const tree = [[tx, tz, 1.25, 1]]; place(gajumaru(), tree);
  solids.push({ x: tx, z: tz, r: 1.6 }); shade(tx, tz, 8.5, .72, .35); out.tree = tree[0];
  const near = [[START.x - 10, START.z - 20, 1.1, 2.6], [START.x - 14, START.z - 16, .9, .4], [START.x - 12.5, START.z - 25, 1.22, 4.2]];
  const palms = [...near];
  for (let c = 0; c < 9; c++) { const [s] = scatter(1, (x, z) => inland(x, z) > 20 && inland(x, z) < 75 && z > -70 && free(x, z, 12), () => 1); if (s) for (let k = 0; k < 3; k++) palms.push([s[0] + (r() - .5) * 9, s[1] + (r() - .5) * 9, .85 + r() * .45, r() * 6.283]); }
  const pa = palms.filter((_, i) => i % 2), pb = palms.filter((_, i) => !(i % 2));
  place(palm(rng(3)), pa); place(palm(rng(8)), pb);
  for (const [x, z] of palms) { solids.push({ x, z, r: .35 }); shade(x, z, 3.4, .45); }
  const ad = scatter(26, (x, z) => inland(x, z) > 17 && inland(x, z) < 34 && z > -90 && free(x, z, 4), () => .9 + r() * .7);
  place(adan(rng(4)), ad); for (const [x, z, s] of ad) { solids.push({ x, z, r: .8 * s }); shade(x, z, 2.4 * s, .6, .5); }
  for (let k = 0; k < 3; k++) {
    const rk = scatter(16, (x, z) => inland(x, z) > 8 && (z < -60 || r() < .12) && slope(x, z) < .6 && free(x, z, 4), () => .5 + r() * r() * 2.1);
    place(rock(k + 30), rk); for (const [x, z, s] of rk) { solids.push({ x, z, r: .95 * s }); shade(x, z, 1.7 * s, .4, .8); }
  }
  const hb = scatter(20, (x, z) => inland(x, z) > 30 && Math.abs(x - pathX(z)) < 26 && free(x, z, 4), () => .8 + r() * .5);
  place(hibiscus(), hb); for (const [x, z, s] of hb) { solids.push({ x, z, r: .9 * s }); shade(x, z, 1.8 * s, .4, .6); }

  const lil = [], patches = [[START.x + 5, START.z - 13], ...scatter(26, (x, z) => inland(x, z) > 35 && free(x, z, 3), () => 1)];
  for (const [px, pz] of patches) for (let k = 0; k < 15; k++) { const a = r() * 6.283, R = Math.sqrt(r()) * 4.2, x = px + Math.cos(a) * R, z = pz + Math.sin(a) * R; if (sandAt(x, z) < .2) lil.push([x, z, .85 + r() * .45, r() * 6.283]); }
  place(lily(), lil); out.lilies = patches;
  const su = [];
  for (const [px, pz] of [[START.x + 11, START.z - 20], [START.x - 8, START.z - 36], ...scatter(46, (x, z) => inland(x, z) > 25 && free(x, z, 4), () => 1)]) for (let k = 0; k < 18; k++) { const a = r() * 6.283, R = Math.sqrt(r()) * 5.5, x = px + Math.cos(a) * R, z = pz + Math.sin(a) * R; if (sandAt(x, z) < .2) su.push([x, z, .8 + r() * .45, r() * 6.283]); }
  place(susuki(), su);

  place(lighthouse(), [[LIGHT.x, LIGHT.z, 1.25, 0]]); solids.push({ x: LIGHT.x, z: LIGHT.z, r: 4.2 }); shade(LIGHT.x, LIGHT.z, 7, .35, .9);
  // 灯台の光。夜だけ静かに回る
  const cone = new THREE.CylinderGeometry(.5, 9, 150, 48, 1, true).translate(0, -75, 0).rotateX(-Math.PI / 2);
  const bm = mat(`varying float vT; varying vec3 vN, vW; void main(){ vT = uv.y; vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
    `varying float vT; varying vec3 vN, vW; void main(){ float e = abs(dot(normalize(vN), normalize(vW - uCam))); gl_FragColor = vec4(vec3(1.,.95,.78), vT * vT * e * e * .3 * uNight); }`,
    { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  out.beam = new THREE.Group(); out.beam.position.set(LIGHT.x, ground(LIGHT.x, LIGHT.z) + 23.1, LIGHT.z);
  for (const a of [0, Math.PI]) { const b = new THREE.Mesh(cone, bm); b.rotation.y = a; b.frustumCulled = false; out.beam.add(b); }
  scene.add(out.beam);
  return out;
}
