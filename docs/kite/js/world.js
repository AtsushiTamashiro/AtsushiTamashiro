// 沖縄の景色とコースの仕掛け
import * as THREE from '../vendor/three.module.min.js';
import { U, FOG, build, model, instanced, toon, hull, MAT, canvasTex, smoothHull } from './toon.js';
import { rng, noise, clamp, lerp, smooth, TAU, cx, cxd, LEN, ZL, ZONES, ISLANDS, islandH, mainH, landH, coastAt, waveH, GLSL_NOISE } from './util.js';
const Box = (x, y, z) => new THREE.BoxGeometry(x, y, z), Cyl = (a, b, h, n = 10) => new THREE.CylinderGeometry(a, b, h, n), Ball = (r = 1, d = 2) => new THREE.IcosahedronGeometry(r, d), Cone = (r, h, n = 8) => new THREE.ConeGeometry(r, h, n);
const RED = '#e0573a', WALL = '#fff3dc', STONE = '#e3d6bd', WOOD = '#8a5a3a';

// ---- 形 ----
function palmGeo() {
  const p = []; let x = 0;
  for (let i = 0; i < 6; i++) { p.push([Cyl(.2 - i * .015, .26 - i * .015, 1.35, 7), i % 2 ? '#b58a5e' : '#a3794f', [x, .6 + i * 1.25, 0], [0, 0, -.05 * i]]); x += .05 * i * 1.25; }
  const leaf = new THREE.BufferGeometry(), L = [], n = 5;
  const q = (k) => [k * 3.6, .9 * Math.sin(k * 2.6) - k * k * 1.7, Math.sin(Math.min(k * 1.25 + .12, 1) * Math.PI) * .62];
  for (let i = 0; i < n; i++) { const a = q(i / n), b = q((i + 1) / n);
    for (const z of [1, -1]) { const A = [a[0], a[1], 0], B = [b[0], b[1], 0], c = [b[0], b[1] - .3 * b[2], b[2] * z], d = [a[0], a[1] - .3 * a[2], a[2] * z];
      for (const t of z > 0 ? [A, c, B, A, d, c] : [A, B, c, A, c, d]) L.push(...t);
      const u = [0, -.04, 0]; for (const t of z > 0 ? [A, B, c, A, c, d] : [A, c, B, A, d, c]) L.push(t[0] + u[0], t[1] + u[1], t[2]); } }
  leaf.setAttribute('position', new THREE.Float32BufferAttribute(L, 3)); leaf.computeVertexNormals();
  for (let i = 0; i < 9; i++) p.push([leaf, i % 2 ? '#3fae4e' : '#2f9a4c', [x, 7.7, 0], [0, i / 9 * TAU, i % 3 * .13], 1 + (i % 2) * .1]);
  for (let i = 0; i < 3; i++) p.push([Ball(.24, 1), '#8c6a34', [x + Math.cos(i * 2.1) * .3, 7.45, Math.sin(i * 2.1) * .3]]);
  return build(p);
}
const bushGeo = () => build([[Ball(1.5, 1), '#58bb4e', [0, 1, 0], [0, 0, 0], [1, .85, 1]], [Ball(1, 1), '#6fcb58', [1.1, .8, .5]], [Ball(1.1, 1), '#49aa4c', [-1, .8, -.3]], [Ball(.85, 1), '#7ed765', [.2, 1.9, .2]]]);
const flowerGeo = () => { const p = [[Ball(1.1, 1), '#3f9f4c', [0, .8, 0], [0, 0, 0], [1.2, .85, 1.1]]]; for (let i = 0; i < 9; i++) { const a = i * 2.4, y = .9 + (i % 3) * .3; p.push([Ball(.24, 1), i % 3 ? '#ff3d5e' : '#ffd23e', [Math.cos(a) * 1.15, y, Math.sin(a) * 1.05]]); } return build(p); };

function roof(w, d, h, y, p, col = RED) { // 赤瓦の寄棟屋根と漆喰
  const g = new THREE.BufferGeometry(), a = w / 2, b = d / 2, r = Math.max(a - b * .8, .3);
  const V = { A: [-a, 0, b], B: [a, 0, b], C: [a, 0, -b], D: [-a, 0, -b], E: [-r, h, 0], F: [r, h, 0] }, T = ['ABF', 'AFE', 'CDE', 'CEF', 'BCF', 'DAE', 'ADC', 'ACB'];
  g.setAttribute('position', new THREE.Float32BufferAttribute(T.flatMap((t) => [...t].flatMap((k) => V[k])), 3)); g.computeVertexNormals();
  p.push([g, col, [0, y, 0]]); p.push([Box(r * 2 + .5, .3, .45), '#fff8ea', [0, y + h, 0]]);
  for (const [k, m] of [['A', 'E'], ['B', 'F'], ['C', 'F'], ['D', 'E']]) { const s = V[k], e = V[m], dx = e[0] - s[0], dy = h, dz = e[2] - s[2], L = Math.hypot(dx, dy, dz);
    const c = Box(.26, .22, L); const o = new THREE.Object3D(); o.position.set((s[0] + e[0]) / 2, y + h / 2 + .06, (s[2] + e[2]) / 2); o.lookAt(e[0], y + h + .06, e[2]); p.push([c, '#fff8ea', o.position.toArray(), [o.rotation.x, o.rotation.y, o.rotation.z]]); }
  for (let i = 1; i < w / 1.1; i++) { const x = -a + i * 1.1; const lim = Math.abs(x) < r ? 1 : (a - Math.abs(x)) / (a - r); if (lim < .25) continue; for (const z of [1, -1]) { const L = Math.hypot(b, h) * lim; p.push([Cyl(.09, .09, L, 5), '#c8452e', [x, y + h * lim / 2 + .03, z * (b - b * lim / 2)], [-z * (Math.PI / 2 - Math.atan2(h, b)), 0, 0]]); } }
}
export function shisaGeo(open = true) {
  const p = [], O = '#f08a3c', D = '#d9602f', Y = '#ffd34d', W = '#fffaf0', K = '#26233a';
  p.push([Ball(1, 2), O, [0, 1.15, -.35], [.35, 0, 0], [.85, 1, 1.05]]);
  for (const x of [-.55, .55]) { p.push([Cyl(.26, .32, 1.3, 9), O, [x, .65, .45]]); p.push([Ball(.36, 1), D, [x, .2, .62], [0, 0, 0], [1, .65, 1.2]]); p.push([Ball(.5, 1), O, [x * 1.15, .45, -.8]]); p.push([Ball(.34, 1), D, [x * 1.3, .2, -.45], [0, 0, 0], [1, .6, 1.3]]); }
  p.push([Ball(.86, 2), O, [0, 2.35, .35], [0, 0, 0], [1.05, .92, .95]]);
  for (let i = 0; i < 13; i++) { const a = i / 13 * TAU; p.push([Ball(.3, 1), i % 2 ? D : Y, [Math.cos(a) * .95, 2.35 + Math.sin(a) * .88, .1]]); }
  for (let i = 0; i < 6; i++) p.push([Ball(.3, 1), i % 2 ? Y : D, [(i % 3 - 1) * .5, 2.3 - Math.floor(i / 3) * .5, -.45]]);
  p.push([Ball(.5, 2), W, [0, 2.12, 1.02], [0, 0, 0], [1.25, .55, .7]]); p.push([Ball(.17, 1), K, [0, 2.4, 1.32], [0, 0, 0], [1.3, .8, .8]]);
  if (open) { p.push([Box(.85, .3, .3), '#c22f3e', [0, 1.88, 1.18]]); for (const x of [-.32, .32]) p.push([Cone(.09, .24, 5), W, [x, 1.95, 1.36], [Math.PI, 0, 0]]); } else p.push([Box(.9, .08, .3), K, [0, 1.95, 1.22]]);
  for (const x of [-.38, .38]) { p.push([Ball(.24, 2), W, [x, 2.68, 1]]); p.push([Ball(.12, 1), K, [x * .92, 2.68, 1.18]]); p.push([Box(.44, .13, .2), D, [x, 2.95, 1.02], [0, 0, x > 0 ? .3 : -.3]]); p.push([Cone(.22, .4, 6), D, [x * 1.9, 3.1, .2], [0, 0, x > 0 ? -.5 : .5]]); }
  for (let i = 0; i < 3; i++) p.push([Ball(.42 - i * .07, 1), i % 2 ? D : Y, [0, 1.5 + i * .48, -1.35 - Math.sin(i * 1.2) * .2]]);
  return build(p);
}
function houseGeo() { const p = [[Box(8, 2.8, 6), WALL, [0, 1.6, 0]], [Box(8.8, .4, 6.8), STONE, [0, .1, 0]]]; for (const x of [-2.4, 0, 2.4]) p.push([Box(1.7, 1.9, .2), '#6b4630', [x, 1.35, 3]]); for (const x of [-4.4, -1.5, 1.5, 4.4]) p.push([Cyl(.12, .12, 2.8, 6), WOOD, [x, 1.6, 3.9]]); roof(10.6, 9.4, 2.6, 2.95, p);
  p.push([Ball(.42, 1), '#f08a3c', [0, 6, .3]], [Ball(.34, 1), '#ffd34d', [0, 6.45, .5]]);
  for (const [x, z, w, d] of [[0, 7, 0, 0], [-4.4, 7, 5, .8], [4.4, 7, 5, .8], [-6.6, 0, .8, 14], [6.6, 0, .8, 14]]) if (w) p.push([Box(w, 1.5, d), '#cfc2a8', [x, .5, z]]); return build(p); }
function hotelGeo() { const p = [[Box(26, 26, 10), '#fff9ef', [0, 12, 0]], [Box(27, 1.2, 11), '#ff9d6b', [0, 25.6, 0]], [Box(10, 5, 8), '#fff9ef', [0, 27, 0]], [Box(34, 5, 15), '#ffe7c7', [0, 1.5, 2]]]; for (let i = 0; i < 7; i++) p.push([Box(26.6, .45, 1.6), '#ffffff', [0, 5 + i * 3, 5.4]]); return build(p); }
function windowsGeo() { const p = []; for (let i = 0; i < 7; i++) for (let j = 0; j < 8; j++) p.push([Box(2.2, 1.7, .3), (i * 5 + j * 3) % 7 < 4 ? '#ffe08a' : '#7fc4e8', [-11 + j * 3.15, 6.4 + i * 3 - .3, 5.05]]); return build(p); }
function lighthouseGeo() { const p = [[Cyl(2.1, 3.4, 27, 18), '#ffffff', [0, 13.5, 0]], [Cyl(5, 5.4, 3, 18), '#f4ecdf', [0, 1, 0]], [Cyl(3.3, 2.5, 1.2, 18), '#ffffff', [0, 27.4, 0]], [Cyl(1.7, 1.7, 3, 12), '#8fe0ff', [0, 29.4, 0]], [Cyl(.2, 2.4, 1.8, 14), '#ff5a4a', [0, 31.8, 0]], [Ball(.35, 1), '#ffffff', [0, 33, 0]]]; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; p.push([Cyl(.07, .07, 1.1, 4), '#fff', [Math.cos(a) * 3.1, 28.5, Math.sin(a) * 3.1]]); } p.push([new THREE.TorusGeometry(3.1, .09, 5, 24), '#fff', [0, 29, 0], [Math.PI / 2, 0, 0]]); for (let i = 0; i < 4; i++) p.push([Box(.8, 1.4, .3), '#35507e', [0, 6 + i * 5, 3 - i * .23]]); return build(p); }
const rockProfile = (r, h) => new THREE.LatheGeometry([[.01, -3], [r * .75, -3], [r * .62, -.4], [r * .55, .6], [r * .8, 1.5], [r * 1.05, h * .5], [r * 1, h * .72], [r * .72, h * .93], [.01, h]].map((v) => new THREE.Vector2(...v)), 14);
function rockGeo(r, h, seed) { // 根元がえぐれた琉球石灰岩のきのこ岩
  const g = rockProfile(r, h), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i), n = .78 + .45 * noise(Math.atan2(z, x) * 0 + x * .5 + seed, z * .5 + y * .35 + seed); a.setXYZ(i, x * n, y, z * n); } g.computeVertexNormals();
  return build([[g, '#b9aa95'], [Ball(1, 2), '#5dbb52', [0, h * .9, 0], [0, 0, 0], [r * .82, h * .17, r * .8]], [Ball(1, 1), '#78cf5f', [r * .3, h * .99, r * .1], [0, 0, 0], [r * .4, h * .13, r * .4]]]);
}
export function starGeo() { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + Math.PI / 2, r = i % 2 ? .36 : .78; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: .2, bevelEnabled: true, bevelThickness: .12, bevelSize: .1, bevelSegments: 1 }); g.translate(0, 0, -.1); return build([[g, '#ffd640']]); }
function boatGeo() { // サバニ
  const p = [], n = 12, g = new THREE.BufferGeometry(), V = [], sec = (i) => { const k = i / n * 2 - 1, w = 1.15 * Math.pow(1 - k ** 4, .8) + .04, y = .75 + .75 * k * k; return [[-w, y, k * 5.2], [-w * .55, -.35 + .5 * k * k, k * 4.8], [w * .55, -.35 + .5 * k * k, k * 4.8], [w, y, k * 5.2]]; };
  for (let i = 0; i < n; i++) { const a = sec(i), b = sec(i + 1); for (let j = 0; j < 3; j++) { V.push(...a[j], ...a[j + 1], ...b[j + 1], ...a[j], ...b[j + 1], ...b[j]); } V.push(...a[0], ...b[3], ...a[3], ...a[0], ...b[0], ...b[3]); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(V.length / 3 * 2).fill(0), 2)); p.push([g, '#a9663c']);
  p.push([Box(2.2, .14, .2), '#e23c3c', [0, .82, 0]], [Cyl(.09, .11, 6.4, 6), '#d9b483', [0, 3.6, -.6]]);
  const sl = new THREE.BufferGeometry(), S = []; for (let i = 0; i < 5; i++) { const y0 = 1.6 + i, y1 = y0 + 1, f = (y) => 2.5 - (y - 1.6) * .34, bx = (y) => .5 * Math.sin((y - 1.4) / 5.4 * Math.PI); for (let j = 0; j < 4; j++) { const q = (u, y) => [(u * 2 - 1) * f(y), y, -.9 - bx(y) * (1 - (u * 2 - 1) ** 2)]; const A = q(j / 4, y0), B = q((j + 1) / 4, y0), Cc = q((j + 1) / 4, y1), D = q(j / 4, y1); S.push(...A, ...B, ...Cc, ...A, ...Cc, ...D, ...A, ...Cc, ...B, ...A, ...D, ...Cc); } }
  sl.setAttribute('position', new THREE.Float32BufferAttribute(S, 3)); sl.computeVertexNormals(); p.push([sl, '#fff0d2']); for (let i = 0; i < 5; i++) p.push([Cyl(.06, .06, 4.6 - i * .6, 5), '#c9503a', [0, 1.9 + i * 1.05, -1.0 - .35 * Math.sin((i + .5) / 5 * 3)], [0, 0, Math.PI / 2]]);
  for (const [z, c] of [[2.4, '#ffcf3a'], [-2.9, '#3aa7ff']]) p.push([Ball(.42, 1), c, [0, 1.35, z], [0, 0, 0], [1, 1.3, .8]], [Ball(.32, 1), '#e2a87a', [0, 2.1, z]], [Cone(.62, .36, 10), '#e8cf94', [0, 2.42, z]]);
  return build(p);
}
function dolphinGeo() { const g = new THREE.SphereGeometry(1, 16, 12), a = g.attributes.position; for (let i = 0; i < a.count; i++) { let x = a.getX(i), y = a.getY(i), z = a.getZ(i); const t = 1 - Math.max(0, z) * .72; a.setXYZ(i, x * .42 * t, y * .48 * t - z * z * .12, z * 1.7); } g.computeVertexNormals();
  return build([[g, '#5e87b8'], [g, '#e8f4ff', [0, -.11, -.08], [0, 0, 0], [.9, .8, .92]], [Cone(.2, .62, 6), '#4d76a8', [0, .55, .05], [.7, 0, 0], [.45, 1, 1.2]], [Ball(.14, 1), '#4d76a8', [0, -.2, -1.85], [0, 0, 0], [1, 1, 2.4]], [Ball(.5, 1), '#4d76a8', [0, -.27, 1.85], [-.25, 0, 0], [1.25, .12, .5]], [Ball(.4, 1), '#4d76a8', [.42, -.28, -.55], [0, .6, -.6], [1, .14, .5]], [Ball(.4, 1), '#4d76a8', [-.42, -.28, -.55], [0, -.6, .6], [1, .14, .5]], [Ball(.05, 1), '#15203a', [.2, .02, -1.12]], [Ball(.05, 1), '#15203a', [-.2, .02, -1.12]]].map((q) => q)); }
function whaleGeo() { const g = new THREE.SphereGeometry(1, 22, 16), a = g.attributes.position; for (let i = 0; i < a.count; i++) { let x = a.getX(i), y = a.getY(i), z = a.getZ(i); const t = 1 - Math.max(0, z) ** 1.3 * .8; a.setXYZ(i, x * 2.1 * t, y * 1.95 * t, z * 7.5); } g.computeVertexNormals(); const B = '#3b5688';
  const p = [[g, B], [g, '#eef5ff', [0, -.55, -.5], [0, 0, 0], [.92, .78, .93]], [Ball(1, 2), B, [2.7, -.7, -2.2], [.1, .55, -.55], [3, .22, .85]], [Ball(1, 2), B, [-2.7, -.7, -2.2], [.1, -.55, .55], [3, .22, .85]], [Ball(1, 2), B, [1.3, .1, 7.7], [0, -.45, 0], [1.9, .22, .85]], [Ball(1, 2), B, [-1.3, .1, 7.7], [0, .45, 0], [1.9, .22, .85]], [Cone(.6, 1.1, 6), B, [0, 1.45, 3], [.7, 0, 0], [.5, 1, 1.4]]];
  for (const x of [-1.72, 1.72]) p.push([Ball(.16, 1), '#ffffff', [x * 1.02, -.1, -4]], [Ball(.1, 1), '#101830', [x * 1.08, -.1, -4.05]]); for (let i = -3; i <= 3; i++) p.push([Box(.07, .1, 6), '#bccbe4', [i * .4, -2.03 + Math.abs(i) * .09, -3], [.09, 0, 0]]); return build(p); }
const gullGeo = () => build([[Ball(.25, 1), '#ffffff', [0, 0, 0], [0, 0, 0], [.8, .7, 1.9]], [Box(1.1, .05, .34), '#ffffff', [.6, .16, 0], [0, .2, .3]], [Box(1.1, .05, .34), '#ffffff', [-.6, .16, 0], [0, -.2, -.3]], [Box(.5, .05, .24), '#4a5670', [1.28, .3, .1], [0, .5, .1]], [Box(.5, .05, .24), '#4a5670', [-1.28, .3, .1], [0, -.5, -.1]], [Cone(.07, .22, 5), '#ffb02e', [0, 0, -.55], [-Math.PI / 2, 0, 0]]]);
const turtleGeo = () => build([[Ball(1, 2), '#7c9a4c', [0, 0, 0], [0, 0, 0], [.95, .42, 1.15]], [Ball(.3, 1), '#c7b469', [0, .05, -1.35]], [Ball(.6, 1), '#c7b469', [1.05, -.1, -.5], [0, -.5, 0], [1, .14, .4]], [Ball(.6, 1), '#c7b469', [-1.05, -.1, -.5], [0, .5, 0], [1, .14, .4]], [Ball(.35, 1), '#c7b469', [.6, -.1, .95], [0, .6, 0], [1, .15, .5]], [Ball(.35, 1), '#c7b469', [-.6, -.1, .95], [0, -.6, 0], [1, .15, .5]], ...[0, 1, 2, 3, 4].map((i) => [Ball(.3, 1), '#5f7c3c', [Math.cos(i * 1.26) * .5, .3, Math.sin(i * 1.26) * .6], [0, 0, 0], [1, .4, 1]])]);

function gateGeo(big) { // 赤瓦の関門
  const p = [], W = 21; for (const x of [-W, W]) { p.push([Box(6, 1.6, 6), '#ffb84d', [x, .4, 0]], [Box(6.4, .5, 6.4), '#ffffff', [x, 1.2, 0]]); for (const dx of [-1.3, 1.3]) p.push([Cyl(.62, .72, 13, 10), '#d8382f', [x + dx, 7.5, 0]], [Cyl(.95, 1.05, .9, 10), STONE, [x + dx, 1.8, 0]]); for (const y of [6, 11]) p.push([Box(4.6, .6, .7), '#1f7f78', [x, y, 0]]); }
  p.push([Box(W * 2 + 7, 1.3, 1.6), '#d8382f', [0, 13.6, 0]], [Box(W * 2 + 7.2, .5, 1.9), '#1f7f78', [0, 14.6, 0]]);
  for (let i = -8; i <= 8; i++) p.push([Box(.8, .7, 2.1), i % 2 ? '#ffd34d' : '#3b6fd0', [i * 2.6, 13.6, 0]]);
  roof(W * 2 + 13, 7.6, 2.2, 14.9, p); p.push([Box(20, 2.2, 2.4), WALL, [0, 17.6, 0]]); for (let i = -4; i <= 4; i++) p.push([Box(.5, 2.2, 2.6), '#d8382f', [i * 2.4, 17.6, 0]]); roof(27, 7, 2.8, 18.7, p); if (big) roof(16, 5, 2.4, 21.8, p); return build(p);
}
function lanternGeo() { const p = []; for (let i = -7; i <= 7; i++) if (i) p.push([Ball(.62, 1), i % 2 ? '#ff6a3c' : '#ffd44d', [i * 2.7, 12, .6], [0, 0, 0], [1, 1.25, 1]]); return build(p); }

// ---- 陸のメッシュ ----
const landMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: 'varying vec3 w,n; varying float D; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; n=normal; D=distance(p.xyz,cameraPosition); gl_Position=projectionMatrix*viewMatrix*p; }',
  fragmentShader: `uniform vec3 sunDir,sun,shade,hor; uniform float night,t; varying vec3 w,n; varying float D; ${GLSL_NOISE}${FOG}
void main(){ vec3 N=normalize(n); float a=vn(w.xz*.07),b=vn(w.xz*.45); float y=w.y+(b-.5)*.5;
 vec3 sand=mix(vec3(.96,.87,.66),vec3(1.,.95,.8),step(.5,b)); sand=mix(vec3(.80,.69,.48),sand,smoothstep(.25,.33,y));
 vec3 gr=mix(vec3(.13,.50,.13),vec3(.27,.66,.17),step(.45,a+(b-.5)*.3)); gr=mix(gr,vec3(.47,.78,.22),step(.72,a+(b-.5)*.35));
 vec3 rk=mix(vec3(.47,.40,.33),vec3(.70,.62,.51),step(.45,vn(vec2(w.y*.75+a*3.,(w.x+w.z)*.07)))); rk=mix(vec3(.2,.19,.2),rk,smoothstep(1.,1.6,w.y+b)); 
 float g=smoothstep(2.3,2.5,y+(a-.5)*1.2); vec3 c=mix(sand,gr,g); c=mix(rk,c,smoothstep(.60,.64,N.y+(b-.5)*.12));
 float d=dot(N,sunDir); float l=smoothstep(-.03,.03,d-.08)*.72+smoothstep(-.03,.03,d-.62)*.28; c*=mix(shade,sun,l);
 gl_FragColor=vec4(fogc(c,D,.84),1.);
 #include <colorspace_fragment>
}` });
function grid(nu, nv, f) { const p = [], ix = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.push(...f(i, j)); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return new THREE.Mesh(g, landMat); }

export class World {
  constructor(scene) { this.scene = scene; this.anim = []; this.land(); this.plants(); this.landmarks(); this.animals(); this.course(); }
  at(lat, s, y = null) { return { x: cx(s) + lat, y: y ?? landH(lat, s), z: -s }; }
  land() {
    const off = [-26, -10, -4, 0, 1.4, 2.8, 4.5, 7, 11, 17, 25, 35, 48, 65, 88, 118, 155, 200, 250, 295, 335];
    for (let s0 = -300; s0 < LEN + 700; s0 += 300) { if (s0 > 3750 && s0 < 4750) continue;
      this.scene.add(grid(off.length - 1, 38, (i, j) => { const s = s0 + j / 38 * 300, c = coastAt(s), lat = c.d + off[i]; return [cx(s) + lat, mainH(lat, s, c), -s]; })); }
    const R = [0, .15, .3, .45, .6, .72, .82, .89, .94, .97, 1, 1.03, 1.1];
    for (const I of ISLANDS) { const m = grid(48, R.length - 1, (i, j) => { const a = -i / 48 * TAU, r0 = I.r * (1 + .16 * Math.sin(a * 3 + I.s) + .09 * Math.sin(a * 5 + 2)) * R[j]; const lat = I.lat + Math.cos(a) * r0, s = I.s + Math.sin(a) * r0; return [cx(s) + lat, islandH(I, lat, s), -s]; }); m.material = landMat; this.scene.add(m); }
  }
  plants() {
    const r = rng(2024), palm = palmGeo(), bush = bushGeo(), flower = flowerGeo(), house = houseGeo(), hotel = hotelGeo(), win = windowsGeo(); const nearLm = (lat, s) => (Math.abs(s - 560) < 30 && lat < 190) || Math.abs(s - 2900) < 14;
    for (let z = 0; z < 6; z++) { const L = { palm: [], bush: [], flower: [], house: [], hotel: [] }, s0 = z * 1200 - 200;
      const flat = (lat, s) => Math.abs(landH(lat + 4, s) - landH(lat - 4, s)) + Math.abs(landH(lat, s + 4) - landH(lat, s - 4));
      if (z !== 3) for (let i = 0; i < 520; i++) { const s = s0 + r() * 1200, c = coastAt(s), d = 8 + 210 * r() ** 1.7, lat = c.d + d; if (nearLm(lat, s)) continue; const h = landH(lat, s); if (h < 1.6) continue; const f = flat(lat, s), k = r(), p = this.at(lat, s, h - .25); p.r = r() * TAU;
        if (k < .19 && d < 90 && f < 4) L.palm.push({ ...p, k: .9 + r() * .6 }); else if (k < .3 && f < 5) L.flower.push({ ...p, k: 1 + r() * .7 }); else if (k < .42 && d > 34 && f < 2.6 && L.house.length < 24 && !L.house.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 18)) L.house.push({ ...p, r: -Math.PI / 2 + (r() - .5) * .5, k: 1.1 }); else L.bush.push({ ...p, k: 1.1 + r() * 2.1 }); }
      for (const I of ISLANDS) if (I.s >= s0 && I.s < s0 + 1200) for (let i = 0; i < 110; i++) { const a = r() * TAU, d = Math.sqrt(r()) * I.r * .92, lat = I.lat + Math.cos(a) * d, s = I.s + Math.sin(a) * d, h = landH(lat, s); if (h < 1.7) continue; const p = this.at(lat, s, h - .3); p.r = r() * TAU; if (r() < .2 && h < 8) L.palm.push({ ...p, k: 1 + r() * .7 }); else L.bush.push({ ...p, k: 1.6 + r() * 2.6 }); }
      const HT = { 1: [1560, 1640, 2060, 2200, 2330], 4: [5080, 5180, 5270, 5350], 5: [5480, 5580, 5670, 5790, 5890, 6060, 6200, 6350] }[z] || [];
      for (const s of HT) { const c = coastAt(s), lat = c.d + 62 + r() * 34; L.hotel.push({ ...this.at(lat, s), r: -Math.PI / 2 + .25, k: .9 + r() * .35, ky: .7 + r() * .8 }); }
      this.lod(palm, L.palm); this.lod(bush, L.bush, 1500, MAT.toon, MAT.line, ['#ffffff', '#e2f7c8', '#c9ecd0']); this.lod(flower, L.flower, 900); this.lod(house, L.house); this.lod(hotel, L.hotel); this.lod(win, L.hotel, 2000, z >= 4 ? MAT.glow : MAT.toon, null); }
  }
  // 400m ごとに束ね、遠い束は隠す。輪郭線は近くだけ描く
  lod(geo, list, far = 2000, mat = MAT.toon, line = MAT.line, colors = null) {
    const M = new Map(); for (const p of list) { const k = Math.floor(-p.z / 400); M.has(k) ? M.get(k).push(p) : M.set(k, [p]); }
    for (const [k, l] of M) { const g = instanced(geo, l, mat, line, colors); this.scene.add(g); (this.lods ||= []).push({ g, s: k * 400 + 200, far }); }
  }
  put(o, lat, s, y, r = 0, k = 1) { const p = this.at(lat, s, y); o.position.set(p.x, p.y, p.z); o.rotation.y = r; o.scale.setScalar(k); this.scene.add(o); return o; }
  landmarks() {
    const sh = shisaGeo();
    // 残波岬:灯台と残波大獅子
    const c0 = coastAt(560); this.put(model(lighthouseGeo()), c0.d + 26, 560, landH(c0.d + 26, 560) - 1, -1.1, 1.15); this.put(model(sh), coastAt(500).d + 12, 500, landH(coastAt(500).d + 12, 500) - .3, -.9, 3.4);
    // 万座毛:象の鼻
    const e = new THREE.Shape(); [[42, -3], [42, 21], [30, 22], [8, 21.5], [-8, 20.5], [-17, 17], [-20.5, 11], [-21, 4], [-19.5, -3], [-13, -3], [-13.6, 4], [-12, 9.5], [-7, 12], [-1, 10], [3, 4], [4, -3]].forEach((v, i) => e[i ? 'lineTo' : 'moveTo'](...v));
    const eg = new THREE.ExtrudeGeometry(e, { depth: 15, bevelEnabled: true, bevelThickness: 1.6, bevelSize: 1.2, bevelSegments: 2 }), ea = eg.attributes.position; for (let i = 0; i < ea.count; i++) { const x = ea.getX(i), y = ea.getY(i), z = ea.getZ(i); ea.setXYZ(i, x + (noise(y * .5, z * .3) - .5) * 1.8, y, z + (noise(x * .3 + 9, y * .4) - .5) * 2.4); } eg.computeVertexNormals();
    const eb = build([[eg, '#cdbb9d'], [Box(1, 1, 1), '#6cc655', [14, 22.2, 7.5], [0, 0, .015], [54, 1.8, 17]], [Ball(1, 2), '#6cc655', [-12, 20.6, 7.5], [0, 0, .3], [9, 1.7, 8]], [Ball(.6, 1), '#4b4238', [-9.5, 16, 17.2]], ...[0, 1, 2, 3, 4].map((i) => [Ball(2, 1), '#4fae4a', [i * 8, 23.6, 5 + (i % 2) * 5], [0, 0, 0], [1.2, .7, 1]])]);
    this.put(model(eb), coastAt(1760).d - 10, 1760, 0, .12, 1.25);
    // 古宇利大橋
    const bs = 2900, bp = [], x0 = -300, x1 = 230; bp.push([Box(x1 - x0, 1.6, 9), '#f7fbff', [(x0 + x1) / 2, 14, 0]], [Box(x1 - x0, .5, 7), '#8fa0b4', [(x0 + x1) / 2, 14.75, 0]]); for (const z of [-4.3, 4.3]) bp.push([Box(x1 - x0, .28, .28), '#ffffff', [(x0 + x1) / 2, 16, z]]); for (let x = x0; x <= x1; x += 8) for (const z of [-4.3, 4.3]) bp.push([Box(.24, 1.3, .24), '#ffffff', [x, 15.4, z]]);
    for (let x = -270; x <= 200; x += 60) { bp.push([Box(3.4, 17, 5), '#dfe9f2', [x, 5, 0]], [Box(7, 1.6, 8), '#eef5fa', [x, 12.6, 0]], [Cyl(4.6, 5, 2.4, 12), '#cdd9e4', [x, -.4, 0]]); }
    this.put(model(build(bp)), 0, bs, 0, -Math.atan(cxd(bs)) * .4); this.bridge = bs;
    // ハートロック
    const hr = (r, h, sd) => { const g = new THREE.LatheGeometry([[.01, -4], [r * .5, -4], [r * .42, 0], [r * .5, h * .25], [r * .86, h * .58], [r, h * .78], [r * .86, h * .93], [r * .5, h * 1.02], [.01, h]].map((v) => new THREE.Vector2(...v)), 18); return build([[g, '#cbb89a'], [Ball(1, 2), '#63bd55', [0, h * .97, 0], [0, 0, 0], [r * .72, h * .1, r * .72]]]); };
    this.put(model(hr(8, 17, 1)), 78, 3230, 0, 0); this.put(model(hr(7, 15.5, 2)), 92, 3221, 0, 0);
    // 関門
    const gg = gateGeo(false), gb = gateGeo(true), lg = lanternGeo(); this.gates = [];
    for (let i = 1; i <= 5; i++) { const s = i * ZL, big = i === 5, th = Math.atan(cxd(s)), g = model(big ? gb : gg); g.add(new THREE.Mesh(lg, MAT.glow)); const n = big ? 'ゴール' : ZONES[i].name;
      const tx = canvasTex(1024, 160, (c, w, h) => { c.fillStyle = '#17305f'; c.fillRect(0, 0, w, h); c.strokeStyle = '#ffd34d'; c.lineWidth = 12; c.strokeRect(10, 10, w - 20, h - 20); c.fillStyle = '#fff'; c.font = '104px "Mochiy Pop One",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n, w / 2, h / 2 + 6, w - 60); });
      const b = new THREE.Mesh(new THREE.PlaneGeometry(17, 2.7), new THREE.MeshBasicMaterial({ map: tx })); b.position.set(0, 13.9, 1.4); g.add(b);
      for (const x of [-21, 21]) { const m = model(sh); m.position.set(x, 1.4, 3.1); m.scale.setScalar(1.25); g.add(m); }
      this.put(g, 0, s, 0, -th); this.anim.push((t) => { g.position.y = Math.sin(t * 1.2 + i) * .3; }); this.gates.push({ s, i }); }
  }
  animals() {
    this.dol = [0, 1, 2, 3].map((i) => { const m = model(dolphinGeo(), MAT.toon, MAT.thin); this.scene.add(m); m.visible = false; m.scale.setScalar(1.15); return { m, i, on: false }; });
    this.whale = model(whaleGeo(), MAT.toon, MAT.line); this.whale.visible = false; this.whale.scale.setScalar(1.25); this.scene.add(this.whale); this.wh = null; this.whaleAt = [3760, 4010, 4240, 4470, 4690]; this.dolAt = [330, 900, 1500, 2150, 2700, 3300, 3900, 4350, 5000, 5500];
    const gg = gullGeo(); this.gulls = []; for (let i = 0; i < 14; i++) { const m = model(gg, MAT.toon, MAT.thin); m.scale.setScalar(1.3); this.scene.add(m); this.gulls.push(m); }
    const tg = turtleGeo(), r = rng(5); for (let i = 0; i < 12; i++) { const s = 250 + i * 400, m = model(tg, MAT.toon, MAT.thin), lat = (r() < .5 ? -1 : 1) * (22 + r() * 25); this.put(m, lat, s, 0, 0); this.anim.push((t, ps) => { if (Math.abs(s - ps) > 260) { m.visible = false; return; } m.visible = true; const z = -s - Math.sin(t * .1 + i) * 5; m.position.set(cx(s) + lat, waveH(cx(s) + lat, z, t) - .12, z); m.rotation.set(Math.sin(t) * .1, i, Math.sin(t * .7) * .1); }); }
  }
  // ---- 仕掛け:大波・星・輪・岩・サバニ・上昇気流 ----
  course() {
    const r = rng(19880), stars = this.stars = [], rings = this.rings = [], waves = this.waves = [], rocks = this.rocks = [], boats = this.boats = [], ups = this.ups = [];
    const star = (lat, s, y, w = null) => stars.push({ lat, s, y, w, got: false, p: r() * 6 });
    const line = (s, a, b, n, gap, y = 1.2) => { for (let i = 0; i < n; i++) star(lerp(a, b, smooth(0, 1, i / (n - 1))), s + i * gap, y); };
    const wave = (s, lat, amp) => { const w = { s, lat, amp, off: 0, w: 34, done: false }; waves.push(w); for (let i = 1; i < 11; i++) { const u = i / 11; star(lat, s + 8 + u * 92, 3 + 13 * 4 * u * (1 - u) * .92, w); } rings.push({ lat, s: s + 54, y: 15.6, r: 5, w, hit: false }); };
    const spin = (s, lat) => { for (let i = 0; i < 16; i++) star(lat + Math.sin(i * .55) * 13, s + i * 7, 1.2); };
    const rock = (lat, s, k) => rocks.push({ lat, s, r: 3.1 * k, h: 7.5 * k, k, v: Math.floor(r() * 3) });
    const up = (s, lat, n) => { ups.push({ s, lat }); for (let i = 0; i < n; i++) { const u = (i + 1) / (n + .6); rings.push({ lat, s: s + 14 + u * 165, y: 4 + 36 * 4 * u * (1 - u) * .97, r: 6, hit: false }); } };
    line(60, 0, 0, 8, 8); wave(230, 0, 3.4);
    const B = [2, 3, 0, 1, 4, 0, 2, 5]; let s = 390, k = 0, prev = 0;
    while (s < LEN - 170) {
      const inGate = Math.abs(((s + ZL / 2) % ZL) - ZL / 2); if (inGate < 60) { s += 20; continue; }
      if (s > 2690 && s < 3010) { if (!this._br) { this._br = 1; up(2815, 0, 5); line(2715, prev, 0, 11, 8); } s = 3015; continue; }
      const lat = clamp((r() * 2 - 1) * 34, -34, 34), dif = s / LEN; const kind = B[k++ % B.length];
      if (kind === 0) { wave(s, lat, 3.2 + r() * 1.3); s += 175; }
      else if (kind === 1) { spin(s, lat * .7); s += 130; }
      else if (kind === 2) { line(s, prev, lat, 11, 8); for (let i = 0; i < 2 + dif * 4; i++) { let l = lat + (r() < .5 ? -1 : 1) * (13 + r() * 24); if (Math.abs(l) > 54) l = lat - Math.sign(l) * 16; rock(l, s + 25 + i * 20 + r() * 10, .8 + r() * .55); } s += 125; }
      else if (kind === 3) { const n = 1 + Math.floor(dif * 2.5); for (let i = 0; i < n; i++) boats.push({ lat: lat + (i - (n - 1) / 2) * 12, s: s + 45 + i * 7, dir: r() < .5 ? 1 : -1, p: r() * 6, done: false }); line(s, lat, lat, 4, 7); for (let i = 0; i < 7; i++) star(lat, s + 32 + i * 6, 2 + 6 * Math.sin((i + 1) / 8 * Math.PI)); s += 120; }
      else if (kind === 4) { up(s + 10, lat, 4); s += 215; }
      else { wave(s, lat, 3.4); wave(s + 118, clamp(lat + (r() - .5) * 26, -36, 36), 4.2); s += 290; }
      prev = lat;
    }
    // 描画
    const S = this.scene; this.rg = [0, 1, 2].map((i) => rockGeo(3.1, 7.5, i * 7 + 1)); for (let v = 0; v < 3; v++) for (let z = 0; z < 5; z++) S.add(instanced(this.rg[v], rocks.filter((q) => q.v === v && Math.floor(q.s / ZL) === z).map((q) => ({ ...this.at(q.lat, q.s, 0), r: q.s, k: q.k }))));
    // 岩の根元の白波
    this.foamMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: U, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; vec4 p=vec4(position,1.);\n#ifdef USE_INSTANCING\n p=instanceMatrix*p;\n#endif\n gl_Position=projectionMatrix*modelViewMatrix*p; }',
      fragmentShader: `uniform float t,night; varying vec2 u; ${GLSL_NOISE}
void main(){ float r=length(u),a=atan(u.y,u.x); float n=vn(vec2(a*3.,r*5.-t*1.5))*.5+vn(vec2(a*7.+3.,r*9.-t*2.))*.3; float f=smoothstep(.52,.56,n+smoothstep(1.,.4,r)*.75-.12); float al=f*step(r,.98); if(al<.02) discard; gl_FragColor=vec4(mix(vec3(1.),vec3(.5,.9,1.),night*.7),al*.95);
#include <colorspace_fragment>
}` });
    const fm = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), this.foamMat, rocks.length + 8), o = new THREE.Object3D(); rocks.forEach((q, i) => { const p = this.at(q.lat, q.s, .55); o.position.set(p.x, p.y, p.z); o.scale.setScalar(q.r * 1.75); o.updateMatrix(); fm.setMatrixAt(i, o.matrix); }); o.scale.setScalar(0); o.updateMatrix(); for (let i = 0; i < 8; i++) fm.setMatrixAt(rocks.length + i, o.matrix); fm.frustumCulled = false; fm.renderOrder = 2; S.add(fm);
    const bg = boatGeo(); for (const b of boats) { b.m = model(bg); S.add(b.m); }
    const sg = starGeo(); this.starMat = toon({ glow: .55 }); this.sm = new THREE.InstancedMesh(sg, this.starMat, 240); this.sl = new THREE.InstancedMesh(sg, hull(.06, '#c2571a'), 240); this.sm.frustumCulled = this.sl.frustumCulled = false; S.add(this.sm, this.sl);
    // 風の輪
    const rg = build([[new THREE.TorusGeometry(1, .075, 8, 40), '#ffffff']]); this.ringPool = [0, 1, 2, 3, 4, 5, 6, 7].map(() => { const m = toon({ glow: .9, color: '#5ff0ff' }), g = model(rg, m, hull(.07, '#1262b8')); const v = new THREE.Mesh(new THREE.CircleGeometry(.95, 32), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: U.t }, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float t; varying vec2 u; void main(){ float r=length(u),a=atan(u.y,u.x); float s=smoothstep(.55,.7,sin(a*3.+r*7.-t*6.)); gl_FragColor=vec4(.75,1.,1.,s*r*.4); }' })); g.add(v); g.visible = false; S.add(g); return { g, m }; });
    // 上昇気流
    const um = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: U.t, night: U.night }, vertexShader: 'varying vec2 u; void main(){ u=uv; vec3 p=position; p.xz*=.75+uv.y*.7; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }', fragmentShader: 'uniform float t; varying vec2 u; void main(){ float s=fract(u.x*3.+u.y*1.6-t*1.4); float a=smoothstep(.5,.55,s)*smoothstep(1.,.93,s); float b=step(.86,fract(u.x*5.+u.y*2.4-t*2.1)); a=max(a*.75,b*.9)*smoothstep(1.,.35,u.y)*smoothstep(0.,.04,u.y); if(a<.02) discard; gl_FragColor=vec4(mix(vec3(.45,1.,.93),vec3(1.),b),a*.75); }' });
    for (const q of ups) { q.m = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 34, 28, 1, true).translate(0, 17, 0), um); q.m.renderOrder = 3; this.put(q.m, q.lat, q.s, 0); }
  }
  reset() { for (const a of [this.stars, this.rings, this.waves, this.boats]) for (const q of a) { q.got = q.hit = q.done = false; if ('off' in q) q.off = 0; } for (const b of this.boats) b.jumped = false; for (const r of this.rocks) r.near = r.over = false; this.wi = this.di = 0; this.wh = null; this.whale.visible = false; for (const d of this.dol) { d.on = false; d.m.visible = false; } }
  update(dt, t, ps, BIG, fx, onWhale) {
    for (const f of this.anim) f(t, ps); for (const q of this.lods) { const d = q.s - ps; q.g.visible = d > -500 && d < q.far; if (q.g.children[1]) q.g.children[1].visible = Math.abs(d) < 640; }
    // 大波:近づくと同じ向きに走り出す
    BIG.length = 0; for (const w of this.waves) { const d = w.s + w.off - ps; if (d < 330 && d > -70) w.off += dt * 5; if (d < 520 && d > -60 && BIG.length < 4) { const s = w.s + w.off; w.x = cx(s) + w.lat; w.z = -s; BIG.push(w); } }
    const o = this._o || (this._o = new THREE.Object3D()); let n = 0;
    for (const q of this.stars) { if (q.got) continue; const s = q.s + (q.w ? q.w.off : 0), d = s - ps; if (d < -12 || d > 330 || n >= 240) continue; if (q.pull) { o.position.copy(q.pull); } else { const x = cx(s) + q.lat; o.position.set(x, (q.y < 1.5 ? waveH(x, -s, t) : 0) + q.y + Math.sin(t * 3 + q.p) * .15, -s); (q.pos || (q.pos = new THREE.Vector3())).copy(o.position); } o.rotation.set(0, Math.sin(t * 2.6 + s * .03) * .7, Math.sin(t * 1.7 + q.p) * .18); o.scale.setScalar(1.15 * smooth(330, 290, d)); o.updateMatrix(); this.sm.setMatrixAt(n, o.matrix); this.sl.setMatrixAt(n, o.matrix); n++; }
    this.sm.count = this.sl.count = n; this.sm.instanceMatrix.needsUpdate = this.sl.instanceMatrix.needsUpdate = true;
    let ri = 0; for (const q of this.rings) { const s = q.s + (q.w ? q.w.off : 0), d = s - ps; q.cs = s; if (d < -14 || d > 420 || ri >= 8) continue; const P = this.ringPool[ri++]; P.g.visible = true; q.a = q.hit ? (q.a || 0) + dt * 3 : 0; const k = q.hit ? 1 + q.a * 1.3 : 1 + Math.sin(t * 4 + q.s) * .04; if (q.a > 1) { P.g.visible = false; continue; } P.g.position.set(cx(s) + q.lat, q.y, -s); P.g.rotation.set(0, -Math.atan(cxd(s)), t * .8); P.g.scale.setScalar(q.r * k); P.m.uniforms.tint.value.set(q.hit ? '#fff27a' : '#5ff0ff'); }
    for (; ri < 8; ri++) this.ringPool[ri].g.visible = false;
    for (const b of this.boats) { const d = b.s - ps; b.m.visible = d > -60 && d < 600; if (!b.m.visible) continue; b.cl = b.lat + Math.sin(t * .3 + b.p) * 4; const x = cx(b.s) + b.cl, h = waveH(x, -b.s, t); b.m.position.set(x, h + .1, -b.s); b.m.rotation.set(Math.sin(t * 1.3 + b.p) * .07, b.dir * 1.2, Math.sin(t * 1.1 + b.p) * .09); }
    this.gulls.forEach((g, i) => { const s = ps + 90 + (i % 5) * 26, a = t * .35 + i * 1.7; g.position.set(cx(s) + (i % 2 ? 1 : -1) * (26 + i * 3) + Math.sin(a) * 10, 13 + (i % 4) * 5 + Math.sin(a * 2) * 2, -s + Math.cos(a) * 12); g.rotation.set(0, Math.sin(a) * .8, Math.sin(t * 6 + i) * .16); });
    // イルカ:並走ジャンプ
    if (this.di < this.dolAt.length && ps > this.dolAt[this.di]) { this.di++; this.dol.forEach((d, i) => { d.on = true; d.t = -i * .35; d.lat = (i % 2 ? 1 : -1) * (9 + i * 2.4); d.s0 = ps + 26; d.n = 0; d.sp = false; }); }
    for (const d of this.dol) { if (!d.on) continue; d.t += dt; if (d.t < 0) continue; const T = 1.5, u = (d.t % (T + .5)) / T, k = Math.floor(d.t / (T + .5)); if (k > 4) { d.on = false; d.m.visible = false; continue; } const s = d.s0 + d.t * 32, L = d.lat + this.plat * .6, x = cx(s) + L; d.m.visible = u < 1; const y = Math.sin(u * Math.PI) * 4.2 - .8; d.m.position.set(x, y, -s); d.m.rotation.set(Math.cos(u * Math.PI) * .9, 0, Math.sin(d.t) * .2); if ((u < .1 && d.k !== k) || (u > .95 && d.k2 !== k)) { if (u < .5) d.k = k; else d.k2 = k; fx.splash(x, .3, -s, 9, 5); } }
    // クジラのブリーチ
    if (this.wi < this.whaleAt.length && ps > this.whaleAt[this.wi] - 95) { const s = this.whaleAt[this.wi++]; this.wh = { t: 0, s: s + 25, lat: this.wi % 2 ? 30 : -30, sd: this.wi % 2 ? 1 : -1 }; fx.splash(cx(s + 25) + this.wh.lat, .5, -s - 25, 60, 14); onWhale(0); }
    if (this.wh) { const w = this.wh; w.t += dt; const u = w.t / 3.1, x = cx(w.s) + w.lat - w.sd * u * 7; if (u > 1) { fx.splash(x, .5, -w.s, 130, 20, 4); onWhale(1); this.wh = null; this.whale.visible = false; } else { this.whale.visible = true; this.whale.position.set(x, -9 + Math.sin(u * Math.PI) * 17, -w.s - u * 6); this.whale.rotation.set(1.15 - u * 1.5, w.sd * .5, w.sd * u * 1.3, 'YXZ'); if (Math.random() < .6) fx.drip(x, this.whale.position.y, -w.s, 3); } }
  }
}
