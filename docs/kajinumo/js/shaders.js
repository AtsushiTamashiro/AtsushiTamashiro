// すべての素材が共有する光・霞・風
import * as THREE from '../vendor/three.module.min.js';
import { mapTex, noiseTex, windOff, SIZE } from './land.js';

const C = () => ({ value: new THREE.Color() });
export const U = {
  uTime: { value: 0 }, uCam: { value: new THREE.Vector3() },
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunDisc: { value: new THREE.Vector3() }, uMoon: { value: new THREE.Vector3() },
  uSunCol: C(), uAmb: C(), uHor: C(), uZen: C(), uNight: { value: 0 },
  uMap: { value: mapTex }, uNoise: { value: noiseTex },
  uWindOff: { value: windOff }, uWind: { value: new THREE.Vector2(1, 0) }, uWindS: { value: 1 },
};
export const COMMON = /* glsl */`
uniform float uTime, uNight, uWindS;
uniform vec3 uCam, uSun, uSunDisc, uMoon, uSunCol, uAmb, uHor, uZen;
uniform sampler2D uMap, uNoise;
uniform vec2 uWindOff, uWind;
vec4 land(vec2 p){ return texture2D(uMap, p / ${SIZE.toFixed(1)} + .5); }
vec3 landN(vec2 p){
  float e = 1.4;
  return normalize(vec3(land(p - vec2(e,0.)).r - land(p + vec2(e,0.)).r, 2. * e, land(p - vec2(0.,e)).r - land(p + vec2(0.,e)).r));
}
float gust(vec2 p){
  float a = texture2D(uNoise, (p - uWindOff) / 150.).r, b = texture2D(uNoise, (p - uWindOff * 1.3) / 47.).r;
  return smoothstep(.3, .78, a * .7 + b * .3);
}
float cloudShade(vec2 p){ return smoothstep(.5, .72, texture2D(uNoise, (p - uWindOff * .45) / 1100. + .37).r); }
vec3 sky(vec3 d){
  float y = max(d.y, 0.);
  vec3 c = mix(uHor, uZen, 1. - exp(-y * 3.6));
  float s = max(dot(d, uSunDisc), 0.);
  c += uSunCol * (pow(s, 7.) * .16 + pow(s, 60.) * .2) * (1. - uNight);
  return c;
}
vec3 haze(vec3 c, vec3 wp){
  vec3 v = wp - uCam; float d = length(v);
  float f = 1. - exp(-pow(d / 620., 1.35));
  return mix(c, sky(normalize(vec3(v.x, 0., v.z))), min(f, .93));
}
// 草の色。葉と地面で同じ式を使い、遠くで自然につながるようにする
vec3 meadow(float k, vec2 p, float g){
  float dry = texture2D(uNoise, p / 260.).r;
  vec3 lo = vec3(.16,.42,.25), hi = mix(vec3(.50,.76,.34), vec3(.78,.83,.42), smoothstep(.35,.85,dry));
  return mix(lo, hi, k) + vec3(.13,.13,.06) * g * k;
}
`;
export function mat(vertexShader, fragmentShader, o = {}) {
  const { uniforms, ...rest } = o;
  return new THREE.ShaderMaterial({ uniforms: { ...U, ...uniforms }, vertexShader: COMMON + vertexShader, fragmentShader: COMMON + fragmentShader, ...rest });
}
