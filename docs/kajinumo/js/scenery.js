// 地面・海・空・雲
import * as THREE from '../vendor/three.module.min.js';
import { mat } from './shaders.js';
import { SIZE, ground, rng } from './land.js';

export function makeLand() {
  const g = new THREE.PlaneGeometry(SIZE, SIZE, 256, 256).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)));
  g.deleteAttribute('normal'); g.deleteAttribute('uv'); g.computeBoundingSphere();
  return new THREE.Mesh(g, mat(`varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position,1.); }`, `
    varying vec3 vP;
    void main(){
      vec4 m = land(vP.xz); vec3 n = landN(vP.xz);
      float g = gust(vP.xz), fine = texture2D(uNoise, vP.xz / 9.).r, d = distance(vP, uCam);
      vec3 grass = meadow(mix(.3, .62, smoothstep(8., 60., d)) + fine * .1, vP.xz, g);
      vec3 sand = mix(vec3(.93,.88,.76), vec3(.99,.96,.88), fine);
      sand *= mix(.74, 1., smoothstep(.02, .5, vP.y));           // 波打ちぎわは濡れ色
      vec3 rock = mix(vec3(.50,.52,.50), vec3(.80,.79,.72), fine * .6 + .4 * texture2D(uNoise, vec2(vP.x + vP.z, vP.y * 5.) / 30.).r);
      vec3 c = mix(grass, sand, smoothstep(.36, .64, m.a + (fine - .5) * .3));
      c = mix(c, rock, smoothstep(.70, .52, n.y));
      float sh = (1. - m.b) * (1. - .55 * cloudShade(vP.xz));
      c *= uAmb + uSunCol * max(dot(n, uSun), 0.) * sh;
      gl_FragColor = vec4(haze(c, vP), 1.);
    }`));
}

export function makeSea() {
  const g = new THREE.CircleGeometry(2600, 96).rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat(`varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position,1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP,1.); }`, `
    varying vec3 vP;
    void main(){
      vec2 p = vP.xz; vec3 v = vP - uCam; float d = length(v); v /= d;
      float inside = step(max(abs(p.x), abs(p.y)), ${(SIZE / 2 - 1).toFixed(1)});
      float dep = mix(15., -land(p).r, inside);
      float w1 = texture2D(uNoise, p / 34. + uWind * uTime * -.012).r, w2 = texture2D(uNoise, p.yx / 13. + uTime * .017).r;
      // 礁池(イノー)の翡翠色から外洋の青へ
      vec3 c = mix(vec3(.80,.95,.86), vec3(.36,.85,.80), smoothstep(0., 1.1, dep));
      c = mix(c, vec3(.16,.66,.74), smoothstep(1., 2.6, dep + (w1 - .5) * .8));
      c = mix(c, vec3(.07,.40,.62), smoothstep(2.5, 13., dep));
      c += (w1 - .5) * .07;
      float near = smoothstep(900., 60., d);
      float sh = 1. - .4 * cloudShade(p);
      c *= uAmb + uSunCol * (.25 + .75 * max(uSun.y, 0.)) * sh;
      vec3 n = normalize(vec3((w1 - .5) * .5, 1., (w2 - .5) * .5) * vec3(near * .8 + .2, 1., near * .8 + .2));
      vec3 r = reflect(v, n); r.y = abs(r.y);
      c = mix(c, sky(r), .06 + .6 * pow(1. - max(-v.y, 0.), 5.));
      float gl = pow(max(dot(r, uSun), 0.), 90.);
      c += uSunCol * smoothstep(.25, .8, gl * (.5 + w2)) * .75;
      // 波打ちぎわとリーフの白波
      float k = dep * 7. + uTime * .55 + w1 * 2.5, lace = smoothstep(.72, .98, sin(k)) * smoothstep(1., .1, dep);
      lace = max(lace, smoothstep(.13, .03, dep + .07 * sin(uTime * .55 + w1 * 6.)));
      float reef = smoothstep(2., 3.5, dep) * smoothstep(8., 4., dep) * smoothstep(.5, .68, texture2D(uNoise, p / 60. + uTime * .006).r * .6 + w2 * .4) * inside;
      c = mix(c, uAmb + uSunCol * .8, clamp(lace * .8 + reef * .85, 0., 1.));
      gl_FragColor = vec4(haze(c, vP), 1.);
    }`));
  m.frustumCulled = false; return m;
}

export function makeSky() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(2900, 48, 24), mat(`varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + uCam, 1.); }`, `
    varying vec3 vD;
    float hash(vec3 p){ p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    void main(){
      vec3 d = normalize(vD), c = sky(d);
      c = mix(c, vec3(1.,.98,.90), smoothstep(.99935, .9996, dot(d, uSunDisc)) * (1. - uNight));
      if (uNight > .01) {
        vec3 q = d * 130., i = floor(q); float h = hash(i);
        float star = step(.985, h) * smoothstep(.42, .0, length(fract(q) - .5)) * (.6 + .4 * sin(uTime * (1. + h * 2.) + h * 900.));
        float band = exp(-pow(dot(d, normalize(vec3(.55,.35,-.75))) * 3.2, 2.)) * texture2D(uNoise, d.xz * .7 + d.y * .3).r;
        c += (star + band * vec3(.10,.12,.17)) * uNight * smoothstep(0., .22, d.y);
        float mo = dot(d, uMoon);
        c = mix(c, vec3(1.,.97,.87), smoothstep(.99965, .9998, mo) * uNight);
        c += vec3(.30,.34,.38) * pow(max(mo, 0.), 260.) * uNight * .6;
      }
      gl_FragColor = vec4(c + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233))) * 43758.5) - .5) / 200., 1.);
    }`, { side: THREE.BackSide, depthWrite: false }));
  m.frustumCulled = false; m.renderOrder = -2; return m;
}

// まるい積雲。球を集めて底を平らにするだけの、簡素な南国の雲
export function makeClouds() {
  const r = rng(21), L = [], M = new THREE.Matrix4(), q = new THREE.Quaternion();
  for (let c = 0; c < 17; c++) {
    const a = c / 17 * Math.PI * 2 + r() * .25, D = 900 + r() * 900, y = 95 + r() * 150, s = (30 + r() * 42) * D / 1100, n = 6 + (r() * 6 | 0);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1) * 2 - 1, k = s * (1 - .62 * Math.abs(t)) * (.75 + r() * .5), off = t * s * 2.3;
      L.push(M.clone().compose(new THREE.Vector3(Math.cos(a) * D - Math.sin(a) * off, y, Math.sin(a) * D + Math.cos(a) * off + (r() - .5) * s), q, new THREE.Vector3(k, k * (.85 + r() * .4), k)));
    }
  }
  const m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 5), mat(`
    varying vec3 vN, vP; varying float vY;
    void main(){
      vec3 p = position; vY = p.y; p.y = p.y < 0. ? p.y * .12 : p.y;
      vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.); vP = w.xyz + vec3(uCam.x, 0., uCam.z) * .8;
      vN = normalize(mat3(modelMatrix) * position); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
    }`, `
    varying vec3 vN, vP; varying float vY;
    void main(){
      vec3 n = normalize(vN), v = normalize(vP - uCam), s = sky(v);
      float l = smoothstep(-.35, .75, dot(n, normalize(uSun + vec3(0.,.5,0.))));
      vec3 lit = min(uAmb * .85 + mix(uSunCol, vec3(dot(uSunCol, vec3(.333))), .5) * .85, vec3(1.)), dim = mix(uAmb * .85 + uSunCol * .15, s, .35);
      vec3 c = mix(dim, lit, l);
      c = mix(s, c, smoothstep(-.1, .6, vY) * .84 + .1);      // 底は空へ溶かす
      gl_FragColor = vec4(c, 1.);
    }`), L.length);
  L.forEach((x, i) => m.setMatrixAt(i, x)); m.frustumCulled = false; m.renderOrder = -1; return m;
}
