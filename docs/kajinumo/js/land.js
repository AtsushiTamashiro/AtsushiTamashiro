// 島の地形データ。高さなどを1枚のテクスチャに焼き、JS(歩行)とGPU(草・地面・海)で共有する
import * as THREE from '../vendor/three.module.min.js';

THREE.ColorManagement.enabled = false;        // 色はすべて見たままの値で扱う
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
function noiseAt(u, v) {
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
