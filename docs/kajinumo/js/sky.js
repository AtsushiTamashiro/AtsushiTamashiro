// 大気散乱の空、立体の雲、陽と空の明るさ
import * as THREE from '../vendor/three.module.min.js';
import { U, mat } from './shaders.js';

/* ---------- JS側:同じ大気の式で、陽の色と環境光を求める ---------- */
const R = 6371, RA = 6471, BR = [.0058, .0135, .0331], BM = .006, OZ = [.00065, .00188, .000085], I = 20;
const len = (x, y) => Math.hypot(x, y);
function depth(h, mu, n = 8) {          // 高さh(km)から天頂角余弦muへ抜ける光学的厚さ
  const r = R + h, disc = r * r * (mu * mu - 1) + RA * RA, T = -r * mu + Math.sqrt(disc); let a = 0, b = 0, c = 0, p = 0;
  for (let i = 1; i <= n; i++) { const t = T * (i / n) ** 2, m = (t + p) / 2, d = t - p; p = t; const H = Math.max(0, len(m * Math.sqrt(Math.max(0, 1 - mu * mu)), r + m * mu) - R); a += Math.exp(-H / 8) * d; b += Math.exp(-H / 1.2) * d; c += Math.max(0, 1 - Math.abs(H - 25) / 15) * d; }
  return BR.map((k, i) => k * a + BM * 1.1 * b + OZ[i] * c);
}
const below = (h, mu) => mu < 0 && (R + h) * Math.sqrt(1 - mu * mu) < R;
function scatter(d, s, E) {
  const mu = d.y, T = -R * mu + Math.sqrt(R * R * (mu * mu - 1) + RA * RA), cs = d.dot(s), pr = .0597 * (1 + cs * cs), g = .76, pm = .1194 * (1 - g * g) * (1 + cs * cs) / ((2 + g * g) * (1 + g * g - 2 * g * cs) ** 1.5);
  const out = [0, 0, 0], tau = [0, 0, 0]; let p = 0;
  for (let i = 1; i <= 10; i++) {
    const t = T * (i / 10) ** 2, m = (t + p) / 2, dt = t - p; p = t; const x = d.x * m, y = R + d.y * m, z = d.z * m, r = Math.hypot(x, y, z), H = Math.max(0, r - R), dr = Math.exp(-H / 8) * dt, dm = Math.exp(-H / 1.2) * dt, dz = Math.max(0, 1 - Math.abs(H - 25) / 15) * dt, ms = (x * s.x + y * s.y + z * s.z) / r;
    for (let k = 0; k < 3; k++) tau[k] += BR[k] * dr + BM * 1.1 * dm + OZ[k] * dz; if (below(H, ms)) continue; const L = depth(H, ms, 5);
    for (let k = 0; k < 3; k++) out[k] += E * (Math.exp(-tau[k] - L[k]) * (BR[k] * dr * pr + BM * dm * pm) + Math.exp(-(tau[k] + L[k]) * .4) * (BR[k] * dr + BM * dm) * .0796 * .5);
  }
  return out;
}
const dirs = [[0, 1, 0, .3], ...[0, 1, 2, 3].map(i => [Math.cos(i * 1.571 + .5) * .82, .57, Math.sin(i * 1.571 + .5) * .82, .175])].map(a => [new THREE.Vector3(a[0], a[1], a[2]), a[3]]);
export const cl = { sun: new THREE.Vector3(0, 1, 0), col: new THREE.Vector3() };     // 雲に当たる光
export const MOON = .035;
export function light(sun, moon, night) {
  const T = below(.02, sun.y) ? [0, 0, 0] : depth(.02, sun.y).map(t => Math.exp(-t) * I / Math.PI), M = depth(.02, moon.y).map(t => Math.exp(-t) * I * MOON / Math.PI * night), C = below(1.7, sun.y) ? [0, 0, 0] : depth(1.7, sun.y).map(t => Math.exp(-t) * I / Math.PI), amb = [.0012, .0018, .0034];
  for (const [d, w] of dirs) { const a = scatter(d, sun, I), b = scatter(d, moon, I * MOON * night); for (let k = 0; k < 3; k++) amb[k] += (a[k] + b[k]) * w; }
  return { T, M, C, amb };   // 地上の陽、月、雲の高さの陽、空
}

/* ---------- GPU側 ---------- */
const ATMOS = /* glsl */`
const float R = 6371., RA = 6471.; const vec3 BR = vec3(.0058,.0135,.0331), OZ = vec3(.00065,.00188,.000085); const float BM = .006;
float top(vec3 p, vec3 d){ float b = dot(p, d); return -b + sqrt(max(b * b - dot(p, p) + RA * RA, 0.)); }
vec3 dens(vec3 p){ float h = max(length(p) - R, 0.); return vec3(exp(-h / 8.), exp(-h / 1.2), max(0., 1. - abs(h - 25.) / 15.)); }
vec3 ext(vec3 a){ return BR * a.x + BM * 1.1 * a.y + OZ * a.z; }
vec3 scatter(vec3 d, vec3 s, float E){
  vec3 o = vec3(0., R + .02, 0.), od = vec3(0.), c = vec3(0.); float T = top(o, d), pt = 0., cs = dot(d, s), g = .76;
  float pr = .0597 * (1. + cs * cs), pm = .1194 * (1. - g * g) * (1. + cs * cs) / ((2. + g * g) * pow(1. + g * g - 2. * g * cs, 1.5));
  for (int i = 1; i <= 24; i++) {
    float t = T * pow(float(i) / 24., 2.), dt = t - pt; vec3 p = o + d * (t + pt) * .5; pt = t; vec3 q = dens(p) * dt; od += q;
    float b = dot(p, s); if (b < 0. && dot(p, p) - b * b < R * R) continue;
    float L = top(p, s), pl = 0.; vec3 ol = vec3(0.);
    for (int j = 1; j <= 7; j++) { float l = L * pow(float(j) / 7., 2.); ol += dens(p + s * (l + pl) * .5) * (l - pl); pl = l; }
    vec3 a = ext(od + ol); c += exp(-a) * (BR * q.x * pr + BM * q.y * pm) + exp(-a * .4) * (BR * q.x + BM * q.y) * .0796 * .5;
  }
  return c * E;
}`;
const FULL = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
export const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false;
const qs = new THREE.Scene().add(quad), qc = new THREE.Camera();
export function pass(r, m, target) { quad.material = m; r.setRenderTarget(target); r.render(qs, qc); }
const RT = (w, h) => { const t = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); t.texture.wrapS = THREE.RepeatWrapping; return t; };

export function makeSky(renderer, small) {
  const lut = RT(256, 128); U.uSkyT.value = lut.texture;
  const lutM = mat(FULL, `varying vec2 vUv; ${ATMOS}
    void main(){ float e = vUv.y * vUv.y * 1.5708, a = (vUv.x - .5) * 6.2831853; vec3 d = vec3(cos(a) * cos(e), sin(e), sin(a) * cos(e));
      vec3 c = scatter(d, uSunDisc, ${I.toFixed(1)}) + scatter(d, uMoon, ${(I * MOON).toFixed(3)} * uNight) + vec3(.0010,.0016,.0032) * (1.4 - d.y); gl_FragColor = vec4(c, 1.); }`, { depthTest: false, depthWrite: false });

  const W = small ? 1280 : 2048, H = small ? 384 : 640, SL = small ? 40 : 64, P = [RT(W, H), RT(W, H), RT(W, H)];
  const fz = { sun: new THREE.Vector3(), col: new THREE.Vector3(), amb: new THREE.Vector3(), off: new THREE.Vector2() };
  const cloudM = mat(FULL, `varying vec2 vUv; uniform vec3 fSun, fCol, fAmb; uniform vec2 fOff;
    const float R = 6371., B = .95, TP = 2.5;
    float wea(vec2 k){ return texture2D(uNoise, (k - fOff) / 19.).r * .62 + texture2D(uNoise, (k - fOff) / 6.7 + .31).r * .38; }
    float den(vec3 p, bool fine, float t){ float lod = clamp(log2(t / 5.), 0., 3.5);
      float h = (length(p + vec3(0., R, 0.)) - R - B) / (TP - B); if (h < 0. || h > 1.) return 0.;
      float w = wea(p.xz), cov = smoothstep(.50, .74, w); if (cov <= 0.) return 0.;
      float tall = .22 + .78 * cov, y = h / tall, prof = smoothstep(0., .10, y) * (1. - smoothstep(.35, 1., y));
      vec3 q = vec3(p.x - fOff.x, p.y * 1.1, p.z - fOff.y);
      float s = textureLod(uVol, q / 2.7, 0.).r * .72 + textureLod(uVol, q / .93 + .3, lod * .5).r * .28;
      float d = s - (1. - cov * prof * 1.05); if (d <= 0.) return 0.;
      if (fine) { float e = textureLod(uVol, q / .83, lod).g * .62 + textureLod(uVol, q / .31, lod).g * .38; d -= (1. - e) * .24 * (1. - smoothstep(.0, .55, d)); }
      return clamp(d * 3.2, 0., 1.) * smoothstep(0., .12, y);
    }
    float at(float h, float dy){ float b = R * dy; return -b + sqrt(b * b + 2. * R * h + h * h); }
    float hg(float c, float g){ return .0796 * (1. - g * g) / pow(1. + g * g - 2. * g * c, 1.5); }
    void main(){
      float e = vUv.y * vUv.y * 1.5708, a = (vUv.x - .5) * 6.2831853; vec3 d = vec3(cos(a) * cos(e), sin(e), sin(a) * cos(e));
      float t0 = at(B, d.y), t1 = min(at(TP, d.y), t0 + 11.);
      if (t0 > 75.) { gl_FragColor = vec4(0., 0., 0., 1.); return; }
      const int N = 112; float st = (t1 - t0) / float(N), t = t0 + st * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * .7, Tr = 1., far = 0., wt = 0.; vec3 c = vec3(0.);
      float cs = dot(d, fSun);
      for (int i = 0; i < N; i++) {
        vec3 p = d * t; float k = den(p, true, t);
        if (k > .003) {
          float tau = 0., s = .035, q = 0.; for (int j = 0; j < 6; j++) { q += s; tau += den(p + fSun * (q - s * .5), j < 2, t) * s; s *= 1.75; }
          vec3 L = vec3(0.); float x = 1., g = 1., y = 1.;
          for (int o = 0; o < 4; o++) { L += fCol * 3.1416 * y * exp(-tau * 34. * x) * mix(hg(cs, .62 * g), hg(cs, -.25 * g), .5); x *= .32; g *= .55; y *= .72; }
          float h = clamp((p.y - B) / (TP - B), 0., 1.); L += fAmb * (.42 + .75 * h);
          float sg = k * 34., tr = exp(-sg * st); c += Tr * L * (1. - tr); far += t * Tr * (1. - tr); wt += Tr * (1. - tr); Tr *= tr; if (Tr < .01) { Tr = 0.; break; }
        }
        t += st;
      }
      if (wt > 0.) { float f = exp(-far / wt / 34.); c = c * f + air(d) * (1. - Tr) * (1. - f); }
      gl_FragColor = vec4(c, Tr);
    }`, { depthTest: false, depthWrite: false, uniforms: { fSun: { value: fz.sun }, fCol: { value: fz.col }, fAmb: { value: fz.amb }, fOff: { value: fz.off } } });
  let cur = 0, sl = 0; const freeze = () => { fz.sun.copy(cl.sun); fz.col.copy(cl.col); fz.amb.copy(U.uAmbUp.value); fz.off.copy(U.uCloudOff.value); };
  function slices(n) {
    const T = P[(cur + 2) % 3], w = Math.ceil(W / SL); T.scissorTest = true;
    for (; n > 0 && sl < SL; n--, sl++) { T.scissor.set(sl * w, 0, w, H); pass(renderer, cloudM, T); }
  }
  // A→B とゆっくり混ぜながら、裏で次の一枚(C)を少しずつ描く
  const dome = new THREE.Mesh(new THREE.SphereGeometry(9000, 64, 32), mat(`varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * viewMatrix * vec4(position + uCam, 1.); gl_Position = p.xyww; }`, `
    varying vec3 vD;
    float hash(vec3 p){ p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    void main(){
      vec3 d = normalize(vD); vec3 c = air(d); vec4 k = cloud(d);
      c += uSunCol * 60. * smoothstep(.999955, .999972, dot(d, uSunDisc)) * step(uNight, .98) * step(uMoon.y * uNight, 1.);
      if (uNight > .01) {
        float inv = 1. / uExp; vec3 s = vec3(0.);
        for (int l = 0; l < 2; l++) { vec3 q = d * (l == 0 ? 170. : 330.), i = floor(q); float h = hash(i), b = pow(fract(h * 91.7), 5.) * .9 + .12; s += step(.975, h) * smoothstep(.33, .0, length(fract(q) - .5)) * b * mix(vec3(1.,.82,.66), vec3(.72,.84,1.), fract(h * 37.)) * (.75 + .25 * sin(uTime * (2. + h * 5.) + h * 900.)); }
        float w = dot(d, normalize(vec3(.55,.35,-.75))), band = exp(-w * w * 14.) * (.35 + texture(uVol, d * .8).b * 1.1) * smoothstep(.25, .75, texture(uVol, d * 1.7 + .2).r + .35);
        c += (s * 2.6 + band * 1.6 * vec3(.050,.052,.066)) * inv * uNight * smoothstep(.0, .3, d.y);
        float mo = dot(d, uMoon), disc = smoothstep(.99990, .99992, mo); vec3 m = vec3(1.,.95,.86) * (.55 + .6 * texture(uVol, d * 24.).b); c = mix(c, m * 1.5 * inv, disc * uNight); c += vec3(.5,.55,.62) * (pow(max(mo, 0.), 900.) * .16 + pow(max(mo, 0.), 90.) * .03) * uNight * inv;
      }
      gl_FragColor = vec4(c * k.a + k.rgb, 1.);
    }`, { side: THREE.BackSide, depthWrite: false }));
  dome.frustumCulled = false; dome.renderOrder = 5;     // 地形のあとに描き、隠れた部分は計算しない
  const bind = () => { U.uPanoA.value = P[cur].texture; U.uPanoB.value = P[(cur + 1) % 3].texture; };
  return {
    dome, SL,
    update(fast) {
      pass(renderer, lutM, lut); if (sl === 0) freeze();
      slices(fast ? 4 : 1); U.uPanoK.value = sl / SL;
      if (sl >= SL) { cur = (cur + 1) % 3; sl = 0; bind(); U.uPanoK.value = 0; }
    },
    // 一枚まるごと。k = 0..1 の進みぐあいを返しながら少しずつ
    warm(n) { pass(renderer, lutM, lut); if (sl === 0) freeze(); slices(n); if (sl >= SL) { U.uPanoA.value = U.uPanoB.value = P[(cur + 2) % 3].texture; const T = P[(cur + 2) % 3]; copy(T, P[cur]); copy(T, P[(cur + 1) % 3]); sl = 0; bind(); return 1; } return sl / SL; },
  };
  function copy(a, b) { b.scissorTest = false; copyM.uniforms.tA.value = a.texture; pass(renderer, copyM, b); }
}
const copyM = new THREE.ShaderMaterial({ uniforms: { tA: { value: null } }, vertexShader: FULL, fragmentShader: `uniform sampler2D tA; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tA, vUv); }`, depthTest: false, depthWrite: false });
