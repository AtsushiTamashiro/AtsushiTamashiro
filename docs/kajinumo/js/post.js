// 影の地図と、撮影後の処理(にじみ・露出・フィルム調の階調)
import * as THREE from '../vendor/three.module.min.js';
import { U } from './shaders.js';
import { pass } from './sky.js';

const depthTex = n => { const d = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; return d; };
export function makeShadow(renderer, scene) {
  const n = 2048, rt = new THREE.WebGLRenderTarget(n, n, { depthTexture: depthTex(n) }), none = new THREE.WebGLRenderTarget(1, 1, { depthTexture: depthTex(1) });
  const S = 46, cam = new THREE.OrthographicCamera(-S, S, S, -S, 1, 260); cam.layers.set(1); const c = new THREE.Vector3(), v = new THREE.Vector3(), q = new THREE.Quaternion();
  renderer.setRenderTarget(none); renderer.clear(); U.uShadow.value = none.depthTexture;
  return () => {
    c.copy(U.uCam.value); c.x += U.uFwd.value.x * S * .62; c.z += U.uFwd.value.y * S * .62;
    cam.position.set(0, 0, 0); cam.up.set(0, 0, 1); cam.lookAt(v.copy(U.uSun.value).negate()); q.copy(cam.quaternion);
    // 影のふちがちらつかないよう、画素の目に合わせて動かす
    const tx = 2 * S / n; c.applyQuaternion(q.clone().invert()); c.x = Math.round(c.x / tx) * tx; c.y = Math.round(c.y / tx) * tx; c.applyQuaternion(q);
    cam.position.copy(c).addScaledVector(U.uSun.value, 130); cam.updateMatrixWorld(); U.uShMat.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    U.uShadow.value = none.depthTexture; U.uShPass.value = 1; renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); U.uShPass.value = 0; U.uShadow.value = rt.depthTexture;
  };
}
const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
const M = (fs, u) => new THREE.ShaderMaterial({ uniforms: Object.fromEntries(Object.entries(u).map(([k, v]) => [k, { value: v }])), vertexShader: VS, fragmentShader: `varying vec2 vUv;` + fs, depthTest: false, depthWrite: false });
export function makePost(renderer, samples) {
  const O = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }, main = new THREE.WebGLRenderTarget(4, 4, { ...O, samples }), L = 6;
  const dn = Array.from({ length: L }, () => new THREE.WebGLRenderTarget(4, 4, { ...O, depthBuffer: false })), up = Array.from({ length: L }, () => new THREE.WebGLRenderTarget(4, 4, { ...O, depthBuffer: false }));
  const down = M(`uniform sampler2D tA; uniform vec2 px; uniform float cap; void main(){ vec3 c = vec3(0.); for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) c += min(texture2D(tA, vUv + vec2(x, y) * px * 1.1).rgb, vec3(cap)) * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.); gl_FragColor = vec4(c / 16., 1.); }`, { tA: null, px: new THREE.Vector2(), cap: 1 });
  const add = M(`uniform sampler2D tA, tB; uniform vec2 px; void main(){ vec3 c = vec3(0.); for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) c += texture2D(tB, vUv + vec2(x, y) * px).rgb * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.); gl_FragColor = vec4(mix(texture2D(tA, vUv).rgb, c / 16., .62), 1.); }`, { tA: null, tB: null, px: new THREE.Vector2() });
  const fin = M(`
    #include <common>
    #include <tonemapping_pars_fragment>
    uniform sampler2D tA, tB; uniform float ex, night, t; uniform vec3 wb;
    void main(){
      vec3 a = texture2D(tA, vUv).rgb, c = mix(a, texture2D(tB, vUv).rgb, .055 + .05 * night) * ex * wb;
      vec2 q = vUv - .5; c *= 1. - dot(q, q) * .42;                          // レンズの周辺減光
      c = AgXToneMapping(max(c, 0.));
      c = mix(vec3(dot(c, vec3(.2126,.7152,.0722))), c, 1.36);               // 現像:ほんの少し彩度と締まり
      c = pow(max(c, 0.), vec3(1.24)) * 1.10;
      c = mix(c, dot(c, vec3(.2126,.7152,.0722)) * vec3(.62,.92,1.55), night * .5);   // 夜目には青く見える
     
      c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c));
      float g = fract(sin(dot(gl_FragCoord.xy + fract(t) * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5;
      gl_FragColor = vec4(c + g * .014, 1.);
    }`, { tA: null, tB: null, ex: 1, night: 0, t: 0, toneMappingExposure: 1, wb: new THREE.Vector3(1, 1, 1) });
  return {
    wb: fin.uniforms.wb.value,
    size(w, h) { main.setSize(w, h); for (let i = 0; i < L; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); dn[i].setSize(w, h); up[i].setSize(w, h); } },
    render(scene, cam) {
      renderer.setRenderTarget(main); renderer.clear(); renderer.render(scene, cam);
      let s = main; for (let i = 0; i < L; i++) { const u = down.uniforms; u.tA.value = s.texture; u.px.value.set(1 / s.width, 1 / s.height); u.cap.value = 30 / U.uExp.value; pass(renderer, down, dn[i]); s = dn[i]; }
      for (let i = L - 2; i >= 0; i--) { const u = add.uniforms, b = i === L - 2 ? dn[L - 1] : up[i + 1]; u.tA.value = dn[i].texture; u.tB.value = b.texture; u.px.value.set(1 / b.width, 1 / b.height); pass(renderer, add, up[i]); }
      const u = fin.uniforms; u.tA.value = main.texture; u.tB.value = up[0].texture; u.ex.value = U.uExp.value; u.night.value = U.uNight.value; u.t.value = U.uTime.value; pass(renderer, fin, null);
    },
  };
}
