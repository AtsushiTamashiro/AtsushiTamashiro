// 島の地形データ。高さなどを1枚のテクスチャに焼き、JS(歩行)とGPU(草・地面・海)で共有する
import * as THREE from '../vendor/three.module.min.js';

export const SIZE = 720, N = 512;
export function rng(seed) {
  return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// --- くり返せるノイズ(風と雲影に使う) ---
export const NT = 256;
const noiseArr = new Float32Array(NT * NT);
{
  const r = rng(7);
  for (const [cells, amp] of [[8, 1], [16, .5], [32, .22]]) {
    const g = Array.from({ length: cells * cells }, r), step = NT / cells;
    for (let y = 0; y < NT; y++) for (let x = 0; x < NT; x++) {
      const fx = x / step, fy = y / step, ix = fx | 0, iy = fy | 0;
      const u = smooth(0, 1, fx - ix), v = smooth(0, 1, fy - iy);
      const at = (i, j) => g[(j % cells) * cells + (i % cells)];
      noiseArr[y * NT + x] += amp * lerp(lerp(at(ix, iy), at(ix + 1, iy), u), lerp(at(ix, iy + 1), at(ix + 1, iy + 1), u), v);
    }
  }
  let lo = 9, hi = -9;
  for (const n of noiseArr) { lo = Math.min(lo, n); hi = Math.max(hi, n); }
  for (let i = 0; i < noiseArr.length; i++) noiseArr[i] = (noiseArr[i] - lo) / (hi - lo);
}
export function noiseAt(u, v) {
  const x = (u - Math.floor(u)) * NT, y = (v - Math.floor(v)) * NT, ix = x | 0, iy = y | 0;
  const at = (i, j) => noiseArr[(j & 255) * NT + (i & 255)];
  return lerp(lerp(at(ix, iy), at(ix + 1, iy), x - ix), lerp(at(ix, iy + 1), at(ix + 1, iy + 1), x - ix), y - iy);
}
// 値は -1..1 くらい。scale = なだらかさ(m)
const hill = (x, z, scale, o = 0) => noiseAt(x / scale / 8 + o, z / scale / 8 + o * 1.7) * 2 - 1;

// 風の強さ 0..1。shaders.js の gust() と同じ式
export const windOff = new THREE.Vector2();
export function gustAt(x, z) {
  const a = noiseAt((x - windOff.x) / 150, (z - windOff.y) / 150);
  const b = noiseAt((x - windOff.x * 1.3) / 47, (z - windOff.y * 1.3) / 47);
  return smooth(.3, .78, a * .7 + b * .3);
}

// --- 島のかたち。北(-z)は琉球石灰岩の崖、南(+z)は砂浜 ---
export const pathX = z => Math.sin(z * .03) * 13 + Math.sin(z * .011 + 1) * 17;
export const LIGHT = { x: pathX(-176), z: -176 };
const H = new Float32Array(N * N), INL = new Float32Array(N * N);
const data = new Uint16Array(N * N * 4);
const half = THREE.DataUtils.toHalfFloat;
export const mapTex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
const G = new Float32Array(N * N), SH = new Float32Array(N * N), SA = new Float32Array(N * N);

for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = ((i + .5) / N - .5) * SIZE, z = ((j + .5) / N - .5) * SIZE;
  const r = Math.hypot(x, z) || 1, c0 = smooth(0, 130, r), dx = x / r * c0, dz = z / r * c0;   // 中心付近では方位の影響を消し、なめらかにする
  const R = 224 + 34 * hill(dx * 90, dz * 90, 60, .3) + 5 * hill(x, z, 14, .6);
  const d = R - r, cliff = smooth(.25, .75, -dz + .25 * hill(x, z, 40, .1));
  let h;
  if (d < 0) {
    h = Math.max(d * .05, -1.5) + .35 * hill(x, z, 12, .2) * smooth(0, -20, d) - 15 * smooth(-72, -98, d);
    h -= cliff * 3 * smooth(0, -12, d);
  } else {
    const beach = Math.min(d * .07, 1.5) + 2.5 * smooth(14, 60, d);
    const wall = 9 * smooth(0, 5, d) + 1.5 * smooth(8, 40, d);
    h = lerp(beach, wall, cliff);
    h += (hill(x, z, 34, .4) * 6.5 + hill(x, z, 15, .8) * 1.3 + 3) * smooth(16, 90, d) + 7 * smooth(40, 210, d);
    h += 9 * (1 - smooth(8, 75, Math.hypot(x - LIGHT.x, z - LIGHT.z)));
  }
  const k = j * N + i, onPath = 1 - smooth(.35, 1.75, Math.abs(x - pathX(z) + hill(x, z, 6, .5) * .5));
  const path = onPath * smooth(-172, -164, z) * smooth(5, 30, d);
  const sand = Math.max(path * .9, 1 - smooth(17, 27, d + 4 * hill(x, z, 10, .9)) - cliff * 2);
  H[k] = h; INL[k] = d; SA[k] = clamp(sand);
  G[k] = clamp(1 - SA[k] * 1.25) * smooth(3, 10, d) * (.74 + .26 * hill(x, z, 11, .15));
}

function bil(A, x, z) {
  const fx = clamp((x / SIZE + .5) * N - .5, 0, N - 1.001), fz = clamp((z / SIZE + .5) * N - .5, 0, N - 1.001);
  const i = fx | 0, j = fz | 0, u = fx - i, k = j * N + i;
  return lerp(lerp(A[k], A[k + 1], u), lerp(A[k + N], A[k + N + 1], u), fz - j);
}
export const ground = (x, z) => bil(H, x, z);
export const inland = (x, z) => bil(INL, x, z);
export const sandAt = (x, z) => bil(SA, x, z);
export const slope = (x, z) => Math.hypot(ground(x + 1, z) - ground(x - 1, z), ground(x, z + 1) - ground(x, z - 1)) / 2;

// 歩きはじめる場所:小道のうち見晴らしのよい高み
export const START = { x: 0, z: 90 };
for (let z = 40, best = -9; z < 125; z++) {
  const x = pathX(z), eye = ground(x, z) + 1.6, D = Math.hypot(LIGHT.x - x, LIGHT.z - z); let up = -9;
  for (let d = 6; d < D - 8; d += 3) up = Math.max(up, (ground(lerp(x, LIGHT.x, d / D), lerp(z, LIGHT.z, d / D)) - eye) / d);
  const seen = (ground(LIGHT.x, LIGHT.z) + 26 - eye) / D - up, score = Math.min(seen, .07) * 100 + eye * .15;   // 灯台がどれだけ丘の上に出るか
  if (score > best) { best = score; START.z = z; START.x = x; }
}

// 木かげを焼きこむ
export function shade(x, z, r, amt, grassAmt = 0) {
  const c = N / SIZE, i0 = Math.floor((x - r) * c + N / 2), i1 = Math.ceil((x + r) * c + N / 2);
  const j0 = Math.floor((z - r) * c + N / 2), j1 = Math.ceil((z + r) * c + N / 2);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const X = ((i + .5) / N - .5) * SIZE, Z = ((j + .5) / N - .5) * SIZE, f = 1 - smooth(r * .45, r, Math.hypot(X - x, Z - z));
    const k = j * N + i; SH[k] = Math.max(SH[k], f * amt); G[k] *= 1 - f * grassAmt;
  }
}
// 家の敷地をならす。まわりの斜面へはなめらかにつなぐ
export function level(x, z, hw, hd, a, h, blend) {
  const c = Math.cos(a), s = Math.sin(a);
  for (let k = 0; k < N * N; k++) {
    const X = ((k % N + .5) / N - .5) * SIZE - x, Z = (((k / N | 0) + .5) / N - .5) * SIZE - z; if (X * X + Z * Z > 900) continue;
    const d = Math.hypot(Math.max(Math.abs(X * c - Z * s) - hw, 0), Math.max(Math.abs(X * s + Z * c) - hd, 0)); H[k] = lerp(h, H[k], smooth(1.4, 1.4 + blend, d)); G[k] *= smooth(-.2, 1.3, d);
  }
}
// 敷地の座標で盛り土をする。f(x, z) → { up: 地面をこの高さまで上げる, cap: これより高くしない }
export function mound(t, f) {
  for (let k = 0; k < N * N; k++) {
    const X = ((k % N + .5) / N - .5) * SIZE - t.x, Z = (((k / N | 0) + .5) / N - .5) * SIZE - t.z; if (X * X + Z * Z > 900) continue;
    const q = f(X * t.c - Z * t.s, X * t.s + Z * t.c); if (q.up > .01) H[k] = Math.max(H[k], lerp(Math.min(H[k], t.y), t.y + q.up, clamp(q.up))); H[k] = Math.min(H[k], t.y + q.cap);
  }
}
export function lane(L, w) {
  for (let k = 0; k < N * N; k++) {
    const x = ((k % N + .5) / N - .5) * SIZE, z = (((k / N | 0) + .5) / N - .5) * SIZE; if (Math.abs(x) > 60 || Math.abs(z) > 60) continue;
    let d = 9; for (const p of L) d = Math.min(d, Math.hypot(p[0] - x, p[1] - z)); const f = 1 - smooth(w * .4, w * 1.6, d + hill(x, z, 6, .5) * .5); SA[k] = Math.max(SA[k], f * .9); G[k] *= 1 - f;
  }
}
export function bakeMap() {
  for (let k = 0; k < N * N; k++) {
    data[k * 4] = half(H[k]); data[k * 4 + 1] = half(G[k]); data[k * 4 + 2] = half(SH[k]); data[k * 4 + 3] = half(SA[k]);
  }
  mapTex.minFilter = mapTex.magFilter = THREE.LinearFilter; mapTex.needsUpdate = true;
}
export const noiseTex = new THREE.DataTexture(Uint8Array.from(noiseArr, n => n * 255), NT, NT, THREE.RedFormat);
noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
noiseTex.minFilter = THREE.LinearMipmapLinearFilter; noiseTex.magFilter = THREE.LinearFilter;
noiseTex.generateMipmaps = true; noiseTex.unpackAlignment = 1; noiseTex.needsUpdate = true;
noiseTex.anisotropy = 4;

// --- 立体ノイズ(雲・岩・樹皮・泡)。R:もこもこした塊 G:細かな粒 B:なめらかなむら ---
export const volTex = (() => {
  const n = 64, r = rng(31), out = new Uint8Array(n * n * n * 4), P = {}, G = {};
  for (const c of [4, 8, 16]) { P[c] = Float32Array.from({ length: c ** 3 * 3 }, r); }
  for (const c of [4, 8, 16, 32]) { G[c] = Float32Array.from({ length: c ** 3 }, r); }
  const worley = (x, y, z, c) => { x *= c; y *= c; z *= c; const X = x | 0, Y = y | 0, Z = z | 0; let m = 9;
    for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = (((Z + k + c) % c * c + (Y + j + c) % c) * c + (X + i + c) % c) * 3, a = X + i + P[c][q] - x, b = Y + j + P[c][q + 1] - y, d = Z + k + P[c][q + 2] - z; m = Math.min(m, a * a + b * b + d * d); }
    return 1 - Math.min(1, Math.sqrt(m)); };
  const val = (x, y, z, c) => { x *= c; y *= c; z *= c; const X = x | 0, Y = y | 0, Z = z | 0, s = t => t * t * (3 - 2 * t), u = s(x - X), v = s(y - Y), w = s(z - Z), g = (i, j, k) => G[c][(((Z + k) % c) * c + (Y + j) % c) * c + (X + i) % c];
    return lerp(lerp(lerp(g(0, 0, 0), g(1, 0, 0), u), lerp(g(0, 1, 0), g(1, 1, 0), u), v), lerp(lerp(g(0, 0, 1), g(1, 0, 1), u), lerp(g(0, 1, 1), g(1, 1, 1), u), v), w); };
  for (let k = 0, o = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++, o += 4) {
    const x = i / n, y = j / n, z = k / n, a = worley(x, y, z, 4), b = worley(x, y, z, 8), c = worley(x, y, z, 16);
    const f = val(x, y, z, 4) * .5 + val(x, y, z, 8) * .28 + val(x, y, z, 16) * .15 + val(x, y, z, 32) * .07;
    out[o] = 255 * clamp((a * .5 + b * .3 + c * .12 + f * .45 - .3) * 1.25); out[o + 1] = 255 * clamp((b * .55 + c * .45 - .12) * 1.25); out[o + 2] = 255 * f; out[o + 3] = 255;
  }
  const t = new THREE.Data3DTexture(out, n, n, n); t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
})();
// --- 海面の法線。向きのそろった波をたくさん重ねる ---
export const waveTex = (() => {
  const n = 256, r = rng(12), w = [], out = new Uint8Array(n * n * 4);
  for (let i = 0; i < 70; i++) { const k = 2 + Math.floor(Math.pow(r(), 1.7) * 34), a = (r() - .5) * 2.6 + .4; const x = Math.round(Math.cos(a) * k), y = Math.round(Math.sin(a) * k), l = Math.hypot(x, y) || 1; w.push([x, y, r() * 6.283, Math.pow(l, -1.35)]); }
  const S = Array.from({ length: n }, (_, i) => Math.sin(i / n * Math.PI * 2)), C = Array.from({ length: n }, (_, i) => Math.cos(i / n * Math.PI * 2));
  const W = w.map(q => [...q, Math.cos(q[2]), Math.sin(q[2])]);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let dx = 0, dy = 0;
    for (const [x, y, , a, cp, sp] of W) { const m = ((x * i + y * j) % n + n) % n, g = a * (C[m] * cp - S[m] * sp); dx += g * x; dy += g * y; }
    const o = (j * n + i) * 4; out[o] = clamp(.5 + dx * .055) * 255; out[o + 1] = clamp(.5 + dy * .055) * 255; out[o + 2] = 255; out[o + 3] = 255; }
  const t = new THREE.DataTexture(out, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
})();
