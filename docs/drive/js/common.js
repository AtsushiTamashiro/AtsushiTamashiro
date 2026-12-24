// 全モジュール共通: 街の寸法、共有ユニフォーム、霧と街灯のシェーダー差し替え
import * as THREE from 'three';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// すべてのマテリアルが参照する値。時間帯を変えるとここだけが変わる
export const U = {
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uFogSun: { value: new THREE.Color() },
  uSunCol: { value: new THREE.Color() },
  uLamp: { value: new THREE.Color() },
  uLit: { value: 0.3 },
  uGlow: { value: 1 },
  uSign: { value: 1 },
  uWet: { value: 0.7 },
  uTime: { value: 0 },
  uTex: { value: null },
  uCube: { value: null },
  uRef: { value: null },
  uRefOn: { value: 0 },
  uLampMap: { value: null },
  uTop: { value: null }, // 地面 (橋の上は橋の路面) の高さ
  uPl: { value: new THREE.Vector4(0, 1, 0, 0) }, // 路面反射の鏡の平面
  uArea: { value: new THREE.Vector4() }, // x0, z0, 1/幅, 1/奥行
  uRes: { value: new THREE.Vector2(1, 1) },
};

export const NOISE = /* glsl */`
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+17.1;a*=.5;}return s;}
`;

const C = THREE.ShaderChunk;
C.fog_pars_vertex = `#ifdef USE_FOG
varying vec3 vWV;
#endif`;
C.fog_vertex = `#ifdef USE_FOG
vWV = transpose(mat3(viewMatrix)) * mvPosition.xyz;
#endif`;
C.fog_pars_fragment = `#ifdef USE_FOG
varying vec3 vWV;
uniform vec3 fogColor;
uniform float fogDensity;
uniform vec3 uFogSun, uSunDir;
#endif
#ifdef CITY
uniform vec3 uLamp;
uniform sampler2D uLampMap, uTop; uniform vec4 uArea;
// 街灯は上空から見た照度マップで与える (R: 街灯, G: 店先の明かり)
vec3 cityLamps(vec3 w, vec3 n){
  if(uLamp.r<=0.) return vec3(0);
  float y=w.y-texture2D(uTop,(w.xz-uArea.xy)*uArea.zw).r;
  float v=texture2D(uLampMap,(w.xz+n.xz*1.3-uArea.xy)*uArea.zw).r;
  return uLamp*.036*v*mix(.42,1.,max(n.y,0.))*smoothstep(9.,4.5,y)*smoothstep(-1.6,-.9,y);
}
#endif`;
C.fog_fragment = `#ifdef USE_FOG
{ float fd=length(vWV); vec3 fv=vWV/fd;
  float ff=1.-exp(-pow(fd*fogDensity,1.4));
  float sg=pow(max(dot(fv,uSunDir),0.),6.);
  gl_FragColor.rgb=mix(gl_FragColor.rgb, fogColor+uFogSun*sg, ff*gl_FragColor.a); }
#endif`;
C.lights_fragment_end += `
#ifdef CITY
reflectedLight.directDiffuse += cityLamps(cameraPosition+vWV, inverseTransformDirection(normal,viewMatrix))*material.diffuseColor;
#endif`;

// 共有ユニフォーム付きの標準マテリアル。patch で断片を差し込む
export function std(params, patch = {}, Type = THREE.MeshStandardMaterial) {
  const m = new Type(params);
  m.defines = { ...m.defines, CITY: 1 };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, patch.uniforms);
    if (patch.vPars) s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + patch.vPars);
    if (patch.vMain) s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + patch.vMain);
    let f = s.fragmentShader;
    if (patch.fPars) f = f.replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\n' + patch.fPars);
    for (const [k, v] of Object.entries(patch.after || {})) f = f.replace(`#include <${k}>`, `#include <${k}>\n${v}`);
    for (const [k, v] of Object.entries(patch.before || {})) f = f.replace(`#include <${k}>`, `${v}\n#include <${k}>`);
    s.fragmentShader = f;
  };
  const key = JSON.stringify([patch.vPars, patch.vMain, patch.fPars, patch.after, patch.before]);
  m.customProgramCacheKey = () => key;
  return m;
}

// 頂点を貯めて 1 つのメッシュにまとめる
export class Builder {
  constructor(extra = {}) { this.p = []; this.n = []; this.c = []; this.uv = []; this.idx = []; this.extra = extra; this.rot = null; this.x = {}; for (const k in extra) this.x[k] = []; }
  // rot = [ox, oz, dx, dz]: 以後の座標を、原点 o・x 軸 (dx, dz)・z 軸 (-dz, dx) の局所座標とみなす
  at(ox, oz, dx, dz, oy = 0) { this.rot = [ox, oz, dx, dz, oy]; return this; }
  quad(a, b, c, d, n, col = [1, 1, 1], uv = [0, 0, 1, 0, 1, 1, 0, 1], ex = {}) {
    if (this.rot) { const [ox, oz, dx, dz, oy = 0] = this.rot, t = (p) => [ox + dx * p[0] - dz * p[2], p[1] + oy, oz + dz * p[0] + dx * p[2]]; a = t(a); b = t(b); c = t(c); d = t(d); n = [dx * n[0] - dz * n[2], n[1], dz * n[0] + dx * n[2]]; }
    const i = this.p.length / 3;
    this.p.push(...a, ...b, ...c, ...d);
    for (let k = 0; k < 4; k++) { this.n.push(...n); this.c.push(...col); }
    this.uv.push(...uv);
    for (const k in this.extra) for (let q = 0; q < 4; q++) this.x[k].push(...(ex[k]?.[q] ?? ex[k + '_'] ?? Array(this.extra[k]).fill(0)));
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  box(cx, cy, cz, sx, sy, sz, col, faces = 63) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    if (faces & 1) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], col);
    if (faces & 2) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col);
    if (faces & 4) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], col);
    if (faces & 8) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], col);
    if (faces & 16) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col);
    if (faces & 32) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col);
  }
  build() {
    const g = new THREE.BufferGeometry();
    const f = (a, s) => new THREE.Float32BufferAttribute(a, s);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3));
    g.setAttribute('color', f(this.c, 3)); g.setAttribute('uv', f(this.uv, 2));
    for (const k in this.extra) g.setAttribute(k, f(this.x[k], this.extra[k]));
    g.setIndex(this.idx);
    return g;
  }
}
