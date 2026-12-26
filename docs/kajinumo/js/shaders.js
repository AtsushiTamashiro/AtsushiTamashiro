// すべての素材が共有する光・大気・風。値はすべてリニア(物理的な明るさの比)で扱う
import * as THREE from '../vendor/three.module.min.js';
import { mapTex, noiseTex, volTex, waveTex, windOff, SIZE } from './land.js';

const V3 = () => ({ value: new THREE.Vector3() });
export const U = {
  uTime: { value: 0 }, uCam: V3(), uFwd: { value: new THREE.Vector2(0, -1) }, uExp: { value: 1 },
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunDisc: V3(), uMoon: V3(), uSunCol: V3(), uAmbUp: V3(), uAmbDn: V3(), uNight: { value: 0 },
  uMap: { value: mapTex }, uNoise: { value: noiseTex }, uVol: { value: volTex }, uWave: { value: waveTex },
  uSkyT: { value: null }, uPanoA: { value: null }, uPanoB: { value: null }, uPanoK: { value: 0 }, uCloudOff: { value: new THREE.Vector2() },
  uShadow: { value: null }, uShMat: { value: new THREE.Matrix4() }, uShPass: { value: 0 },
  uWindOff: { value: windOff }, uWind: { value: new THREE.Vector2(1, 0) }, uWindS: { value: 1 },
};
export const COMMON = /* glsl */`
precision highp sampler3D; precision highp sampler2DShadow;
uniform float uTime, uNight, uWindS, uPanoK, uExp, uShPass;
uniform vec3 uCam, uSun, uSunDisc, uMoon, uSunCol, uAmbUp, uAmbDn;
uniform sampler2D uMap, uNoise, uWave, uSkyT, uPanoA, uPanoB;
uniform sampler3D uVol; uniform sampler2DShadow uShadow; uniform mat4 uShMat;
uniform vec2 uWindOff, uWind, uCloudOff, uFwd;
vec4 land(vec2 p){ return texture2D(uMap, p / ${SIZE.toFixed(1)} + .5); }
vec3 landN(vec2 p){
  float e = 1.4;
  return normalize(vec3(land(p - vec2(e,0.)).r - land(p + vec2(e,0.)).r, 2. * e, land(p - vec2(0.,e)).r - land(p + vec2(0.,e)).r));
}
float gust(vec2 p){
  float a = texture2D(uNoise, (p - uWindOff) / 150.).r, b = texture2D(uNoise, (p - uWindOff * 1.3) / 47.).r;
  return smoothstep(.3, .78, a * .7 + b * .3);
}
// 雲のある場所(km)。空の雲と地面の雲影で共有する
float weather(vec2 k){ return texture2D(uNoise, (k - uCloudOff) / 19.).r * .62 + texture2D(uNoise, (k - uCloudOff) / 6.7 + .31).r * .38; }
float cloudShade(vec2 p){ return smoothstep(.55, .66, weather(p * .001 + uSun.xz / max(uSun.y, .25) * 1.1)); }
vec2 skyUV(vec3 d){ return vec2(atan(d.z, d.x) * .15915494 + .5, sqrt(asin(clamp(d.y, 0., 1.)) * .63661977)); }
vec3 air(vec3 d){ return texture2D(uSkyT, skyUV(d)).rgb; }
vec4 pano(vec2 q){ return mix(texture2D(uPanoA, q), texture2D(uPanoB, q), uPanoK); }
vec4 cloud(vec3 d){ vec2 q = skyUV(d), e = vec2(.75 / 2048., .75 / 640.); return .25 * (pano(q + e) + pano(q - e) + pano(q + vec2(e.x, -e.y)) + pano(q + vec2(-e.x, e.y))); }
// 空気遠近。青ほど早く散り、遠景は地平線の空に溶ける
vec3 haze(vec3 c, vec3 wp){
  vec3 v = wp - uCam; float d = length(v); v /= d;
  vec3 t = exp(-d * vec3(.00013, .00018, .00028));
  return c * t + air(normalize(vec3(v.x, .035, v.z))) * (1. - t);
}
// baked: 遠くの木かげ(焼きこみ)。近くは影の地図を使う
float shadow(vec3 wp, float baked){
  vec4 q = uShMat * vec4(wp, 1.); vec3 s = q.xyz * .5 + .5; vec2 e = abs(q.xy);
  float in1 = smoothstep(1., .86, max(e.x, e.y)) * step(s.z, 1.); if (in1 <= 0.) return 1. - baked * .85;
  float k = 0., r = .9 / 2048.; s.z -= .0009;
  k += texture(uShadow, s + vec3(-r, -.4 * r, 0.)); k += texture(uShadow, s + vec3(.4 * r, -r, 0.)); k += texture(uShadow, s + vec3(r, .4 * r, 0.)); k += texture(uShadow, s + vec3(-.4 * r, r, 0.));
  return mix(1. - baked * .85, k * .25, in1);
}
vec3 ambient(vec3 n){ return mix(uAmbDn, uAmbUp, n.y * .5 + .5); }
// 草の反射率。根もとから先、枯れぐあい
vec3 grassAlb(float k, float dry){ return mix(mix(vec3(.030,.052,.010), vec3(.110,.170,.030), k), mix(vec3(.10,.080,.034), vec3(.34,.29,.135), k), dry); }
float dryness(vec2 p){ return smoothstep(.42, .95, texture2D(uNoise, p / 190.).r * .7 + texture2D(uNoise, p / 23.).r * .3); }
`;
export const FRAG = /* glsl */`
vec3 bump(vec3 n, vec3 p, float h, float k){
  vec3 dx = dFdx(p), dy = dFdy(p), a = cross(dy, n), b = cross(n, dx); float det = dot(dx, a);
  return normalize(abs(det) * n - k * sign(det) * (dFdx(h) * a + dFdy(h) * b) + 1e-9 * n);
}
float ggx(vec3 n, vec3 v, float rough, float f0){
  vec3 h = normalize(uSun - v); float a = rough * rough, a2 = a * a, nh = max(dot(n, h), 0.), nl = max(dot(n, uSun), 0.), nv = max(dot(n, -v), .04), lh = max(dot(uSun, h), 0.);
  float d = a2 / pow(nh * nh * (a2 - 1.) + 1., 2.), k = (rough + 1.) * (rough + 1.) / 8.;
  return d * (f0 + (1. - f0) * pow(1. - lh, 5.)) / (4. * (nl * (1. - k) + k) * (nv * (1. - k) + k)) * nl;   // uSunCol は放射照度/π
}
#define SHPASS if (uShPass > .5) { gl_FragColor = vec4(1.); return; }
`;
export function mat(vertexShader, fragmentShader, o = {}) {
  const { uniforms, ...rest } = o;
  return new THREE.ShaderMaterial({ uniforms: { ...U, ...uniforms }, vertexShader: COMMON + vertexShader, fragmentShader: COMMON + FRAG + fragmentShader, ...rest });
}
