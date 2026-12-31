// トゥーン描画の土台:共有ユニフォーム、セル塗り・輪郭線シェーダー、形状の合成
import * as THREE from '../vendor/three.module.min.js';
const C = (h) => new THREE.Color(h);
export const U = {
  t: { value: 0 }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sun: { value: C('#fff') }, shade: { value: C('#88a') }, hor: { value: C('#fff') }, night: { value: 0 },
};
const uni = (names, extra = {}) => { const o = {}; for (const n of names) o[n] = U[n]; return Object.assign(o, extra); };
export const FOG = 'vec3 fogc(vec3 c,float d,float m){ return mix(c,hor,m*(1.-exp(-pow(d/1150.,1.6)))); }';

const VERT = `
attribute vec3 sn; uniform float ow; varying vec3 vN,vW,vC; varying vec2 vUv; varying float vD;
void main(){ vec4 p=vec4(position,1.); vec3 n=normal;
 #ifdef USE_COLOR
  vC=color;
 #else
  vC=vec3(1.);
 #endif
 vUv=uv;
 #ifdef HULL
  n=sn;
 #endif
 #ifdef SWAY
  p.xz+=vec2(sin(t*1.7+position.y*.3),cos(t*1.3))*.012*position.y*position.y*SWAY;
 #endif
 #ifdef USE_INSTANCING
  p=instanceMatrix*p; n=mat3(instanceMatrix)*n;
  #ifdef USE_INSTANCING_COLOR
   vC*=instanceColor;
  #endif
 #endif
 vec4 w=modelMatrix*p; vN=normalize(mat3(modelMatrix)*n);
 #ifdef HULL
  float dd=distance(w.xyz,cameraPosition); w.xyz+=vN*ow*(.25+dd*.045)*smoothstep(420.,200.,dd);
 #endif
 vW=w.xyz; vD=distance(w.xyz,cameraPosition); gl_Position=projectionMatrix*viewMatrix*w; }`;

export function toon({ map = null, glow = 0, sway = 0, side = THREE.FrontSide, rim = 1, vc = true, color = '#fff', opacity = 1 } = {}) {
  const defines = {}; if (map) defines.TEX = 1; if (sway) defines.SWAY = sway.toFixed(3);
  return new THREE.ShaderMaterial({
    side, defines, vertexColors: vc, transparent: opacity < 1,
    uniforms: uni(['t', 'sunDir', 'sun', 'shade', 'hor', 'night'], { map: { value: map }, glow: { value: glow }, rim: { value: rim }, tint: { value: C(color) }, op: { value: opacity }, ow: { value: 0 }, flash: { value: 0 } }),
    vertexShader: 'uniform float t;\n' + VERT,
    fragmentShader: `
uniform vec3 sunDir,sun,shade,hor,tint; uniform float glow,rim,op,flash,night; uniform sampler2D map; varying vec3 vN,vW,vC; varying vec2 vUv; varying float vD; ${FOG}
void main(){ vec3 b=vC*tint;
 #ifdef TEX
  b*=texture2D(map,vUv).rgb;
 #endif
 vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n; vec3 v=normalize(cameraPosition-vW);
 float d=dot(n,sunDir); float a=smoothstep(-.03,.03,d-.08)*.72+smoothstep(-.03,.03,d-.6)*.28;
 vec3 c=b*mix(shade,sun,a);
 float r=smoothstep(.62,.68,1.-max(dot(n,v),0.))*smoothstep(-.35,.35,d)*rim; c+=sun*r*.28*(b+.25);
 c=mix(c,b*1.25,glow); c=mix(c,vec3(1.),flash);
 gl_FragColor=vec4(fogc(c,vD,.86*(1.-glow*.7)),op);
 #include <colorspace_fragment>
}` });
}
export function hull(width = .05, color = '#14305c', sway = 0) {
  const defines = { HULL: 1 }; if (sway) defines.SWAY = sway.toFixed(3);
  return new THREE.ShaderMaterial({ side: THREE.BackSide, defines, uniforms: uni(['t', 'hor', 'night'], { ow: { value: width }, tint: { value: C(color) } }), vertexShader: 'uniform float t;\n' + VERT,
    fragmentShader: `uniform vec3 hor,tint; uniform float night; varying float vD; ${FOG}
void main(){ gl_FragColor=vec4(fogc(tint*mix(1.,.45,night),vD,.9),1.);
#include <colorspace_fragment>
}` });
}

// ---- 形状の合成: [geometry, 色, 位置, 回転, 拡大] の配列 → 1つの頂点色付き geometry ----
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
export function build(parts) {
  const P = [], N = [], Cc = [], Uv = [];
  for (const [g0, col, pos = [0, 0, 0], rot = [0, 0, 0], sc = 1] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0.clone(), s = Array.isArray(sc) ? sc : [sc, sc, sc];
    _m.compose(new THREE.Vector3(...pos), _q.setFromEuler(_e.set(...rot)), new THREE.Vector3(...s)); g.applyMatrix4(_m);
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count, c = col === null ? null : C(col), has = g0.attributes.color;
    for (const v of g.attributes.position.array) P.push(v); for (const v of g.attributes.normal.array) N.push(v);
    if (c || !has) for (let i = 0; i < n; i++) Cc.push(c ? c.r : 1, c ? c.g : 1, c ? c.b : 1); else for (const v of g.attributes.color.array) Cc.push(v);
    if (g.attributes.uv) for (const v of g.attributes.uv.array) Uv.push(v); else for (let i = 0; i < n * 2; i++) Uv.push(0);
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  o.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(Uv, 2));
  return smoothHull(o);
}
// 輪郭線が角で割れないよう、同じ位置の頂点の法線を平均しておく
export function smoothHull(g) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, M = new Map(), key = (i) => `${Math.round(p[i] * 500)},${Math.round(p[i + 1] * 500)},${Math.round(p[i + 2] * 500)}`;
  for (let i = 0; i < p.length; i += 3) { const k = key(i); let a = M.get(k); if (!a) M.set(k, a = [0, 0, 0]); a[0] += n[i]; a[1] += n[i + 1]; a[2] += n[i + 2]; }
  const s = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) { const a = M.get(key(i)), l = Math.hypot(...a) || 1; s[i] = a[0] / l; s[i + 1] = a[1] / l; s[i + 2] = a[2] / l; }
  g.setAttribute('sn', new THREE.BufferAttribute(s, 3)); return g;
}
export const MAT = { toon: toon(), leaf: toon({ sway: 1 }), glow: toon({ glow: 1 }), line: hull(.05), lineLeaf: hull(.05, '#14305c', 1), thin: hull(.03) };
export function model(geo, mat = MAT.toon, line = MAT.line) {
  const g = new THREE.Group(); g.add(new THREE.Mesh(geo, mat)); if (line) g.add(new THREE.Mesh(geo, line)); return g;
}
export function instanced(geo, list, mat = MAT.toon, line = MAT.line, colors = null) {
  const g = new THREE.Group(), o = new THREE.Object3D(); if (!list.length) return g;
  for (const m of [mat, line]) {
    if (!m) continue; const im = new THREE.InstancedMesh(geo, m, list.length);
    list.forEach((p, i) => { o.position.set(p.x, p.y, p.z); o.rotation.set(p.rx || 0, p.r || 0, p.rz || 0); o.scale.setScalar(p.k || 1); if (p.ky) o.scale.y = p.ky; o.updateMatrix(); im.setMatrixAt(i, o.matrix); if (colors && m === mat) im.setColorAt(i, C(colors[i % colors.length])); });
    g.add(im);
  }
  return g;
}
export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
