// 地面と海
import * as THREE from '../vendor/three.module.min.js';
import { mat } from './shaders.js';
import { SIZE, ground } from './land.js';

export function makeLand() {
  const g = new THREE.PlaneGeometry(SIZE, SIZE, 360, 360).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)));
  g.deleteAttribute('normal'); g.deleteAttribute('uv'); g.computeBoundingSphere();
  return new THREE.Mesh(g, mat(`varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position,1.); }`, `
    varying vec3 vP;
    void main(){
      vec4 m = land(vP.xz); vec3 n0 = landN(vP.xz), n = n0, v = vP - uCam; float d = length(v); v /= d;
      float n1 = texture2D(uNoise, vP.xz / 7.3).r, n2 = texture2D(uNoise, vP.zx / 1.9).r, n3 = texture2D(uNoise, vP.xz / .61).r, near = smoothstep(40., 4., d);
      // 草地:葉のすきまに見える枯れ葉と土。遠くは葉の平均色へ
      float dry = dryness(vP.xz), g = gust(vP.xz), far = smoothstep(14., 95., d);
      vec3 soil = mix(vec3(.055,.042,.024), vec3(.17,.135,.07), n3 * .6 + n2 * .4);
      float tuft = n1 * .45 + n2 * .35 + n3 * .2;
      vec3 grass = mix(mix(soil, grassAlb(.35, dry), .55), grassAlb(.24 + .62 * tuft + .10 * g, dry * .8), .35 + .65 * far) * mix(.55, .86, far);
      // サンゴ砂:明るいクリーム色、風紋と細かな粒
      float grain = texture(uVol, vP * 2.7).b, rip = sin(dot(vP.xz, vec2(.8,.6)) * 26. + n1 * 14. + n2 * 3.);
      vec3 sand = mix(vec3(.47,.40,.285), vec3(.70,.63,.49), n2 * .5 + grain * .5) * (.9 + .2 * n1);
      float wet = smoothstep(.55, .05, vP.y + (n1 - .5) * .3); sand *= mix(1., .42, wet);
      // 琉球石灰岩:黒ずんだ表面と多孔質のくぼみ
      vec3 q = vec3(vP.x, vP.y * 1.6, vP.z); float r1 = texture(uVol, q / 9.).r, r2 = texture(uVol, q / 2.6).g, r3 = texture(uVol, q / .8).g, rh = r1 * .55 + r2 * .3 + r3 * .15;
      vec3 rock = mix(vec3(.075,.074,.066), vec3(.46,.44,.385), smoothstep(.28, .72, rh)) * (.75 + .5 * texture2D(uNoise, vec2(vP.x + vP.z, vP.y * 9.) / 40.).r);
      float isS = smoothstep(.38, .62, m.a + (tuft - .5) * .75), isR = smoothstep(.76, .60, n0.y + (r1 - .5) * .22);
      vec3 c = mix(mix(grass, sand, isS), rock, isR);
      n = bump(n, vP, mix(mix(n2 * .10 + n3 * .05, rip * .010 * (1. - wet) + grain * .022 + n2 * .09, isS), rh * 1.5, isR), mix(near, 1., isR));
      float cl = 1. - .82 * cloudShade(vP.xz), sh = d < 150. ? shadow(vP, m.b) : 1. - m.b * .85; sh *= mix(.30, 1., max(max(isS, isR), far));   // 草の根もとは葉の影のなか
      float ao = mix(mix(.62, 1., max(isS, far)), .45 + .7 * rh, isR) * (1. - .35 * m.b);
      // 草原は毛足があるので、逆光で明るく、順光で落ちつく
      float ndl = max(dot(n, uSun), 0.), fuzz = (1. - isS) * (1. - isR);
      vec3 L = ambient(n) * ao + uSunCol * sh * cl * mix(ndl, ndl * .75 + .16 * smoothstep(0., .3, uSun.y), fuzz);
      c = c * L + fuzz * grassAlb(1., dry) * vec3(1.1,1.25,.6) * uSunCol * sh * cl * .34 * pow(max(dot(v, uSun), 0.), 3.) * far;
      c += uSunCol * sh * cl * ggx(n, v, mix(.85, .28, wet), .03) * isS * (wet * .8 + .1);
      gl_FragColor = vec4(haze(c, vP), 1.);
    }`));
}

export function makeSea() {
  const pos = [], idx = [], A = 128, rr = [0, 60, 130, 200, 260, 320, 400, 520, 800, 1500, 3500, 9000];
  for (const r of rr) for (let i = 0; i <= A; i++) pos.push(Math.cos(i / A * 6.283185) * r, 0, Math.sin(i / A * 6.283185) * r);
  for (let j = 0; j < rr.length - 1; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i, b = a + A + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, mat(`varying vec3 vP; void main(){ vP = position; vP.y = .05 * sin(uTime * .55); gl_Position = projectionMatrix * viewMatrix * vec4(vP,1.); }`, `
    varying vec3 vP;
    void main(){
      vec2 p = vP.xz; vec3 v = vP - uCam; float d = length(v); v /= d;
      float inside = step(max(abs(p.x), abs(p.y)), ${(SIZE / 2 - 1).toFixed(1)}), dep = max(mix(16., vP.y - land(p).r, inside), 0.);
      float open = smoothstep(2.5, 10., dep), T = uTime;
      vec2 w = uWind, s1 = texture2D(uWave, p / 37. - w * T * .035).xy - .5, s2 = texture2D(uWave, p.yx / 11.3 - w.yx * T * .075).yx - .5, s3 = texture2D(uWave, p / 3.1 - w * T * .19).xy - .5, s4 = texture2D(uWave, p / 163. - w * T * .012).xy - .5;
      float gs = .55 + .75 * gust(p);
      vec2 sl = (s1 * mix(.10, .24, open) + s2 * .16 * gs + s3 * .16 * gs + s4 * .22 * open) * smoothstep(0., .25, dep + .05);
      vec3 n = normalize(vec3(-sl.x, 1., -sl.y));
      float cl = 1. - .8 * cloudShade(p), sh = cl;
      // 水の中:白砂に届いて返る光を、深さで吸収させる
      vec3 rf = refract(v, n, .75); float path = dep * (1. / max(-rf.y, .3) + 1. / max(uSun.y, .35));
      vec2 bp = p + rf.xz / max(-rf.y, .3) * dep; float bn = texture2D(uNoise, bp / 17.).r, bf = texture2D(uNoise, bp / 4.1).r;
      float coral = smoothstep(.54, .66, bn * .7 + bf * .3) * smoothstep(.6, 1.2, dep) * inside;
      vec3 bed = mix(vec3(.60,.55,.43), vec3(.085,.080,.045), coral * .85);
      float cau = texture2D(uWave, bp / 5.3 + T * .021).x + texture2D(uWave, bp.yx / 4.1 - T * .025).y; cau = pow(clamp(1. - abs(cau - 1.) * 5., 0., 1.), 3.) * smoothstep(.1, .7, dep) * smoothstep(4., 1., dep);
      vec3 in0 = uSunCol * cl * max(uSun.y, 0.) * .93, tr = exp(-vec3(.36,.062,.048) * path);
      vec3 sub = bed * (in0 * (.8 + 1.5 * cau) + uAmbUp) * tr;
      sub += vec3(.0045,.040,.066) * (in0 * 1.5 + uAmbUp) * (1. - exp(-vec3(.45,.16,.13) * path));
      // 水面:フレネル反射と陽のきらめき
      float nv = max(dot(n, -v), 0.), F = .02 + .98 * pow(1. - nv, 5.); F *= .66;   // さざ波のぶん、浅い角度でも鏡になりきらない
      vec3 r = reflect(v, n); r.y = abs(r.y) + .02 + .10 * smoothstep(50., 1200., d); r = normalize(r); vec4 k = cloud(r); vec3 sk = air(r) * k.a + k.rgb;
      vec3 c = mix(sub, sk, F);
      float ro = mix(.13, .30, smoothstep(20., 900., d)); c += uSunCol * cl * min(ggx(n, v, ro, .02), 60.);
      // 泡:波打ちぎわを寄せては返し、礁のふちで砕ける
      float lace = texture(uVol, vec3(p / 2.3, T * .03)).g * .6 + texture(uVol, vec3(p / .74, T * .05)).g * .4, big = texture2D(uNoise, p / 26. + T * .004).r;
      float ph = T * .55 + big * 7., band = 0.;
      for (int i = 0; i < 3; i++) { float f = fract(ph / 6.283 + float(i) / 3.), at = mix(1.15, -.02, f) ; band = max(band, smoothstep(.02 + .16 * f, 0., abs(dep - at) ) * smoothstep(0., .4, f) * smoothstep(1., .85, f)); }
      band = max(band, smoothstep(.12, .0, dep));
      float reef = smoothstep(1.9, 2.8, dep) * smoothstep(8.5, 3.5, dep) * smoothstep(.45, .72, texture2D(uNoise, p / 48. + vec2(T * .010, T * .004)).r) * inside;
      float foam = smoothstep(.62, .30, 1. - lace - .55 * max(band, reef * .95) + .28) * smoothstep(0., .25, max(band, reef));
      foam = clamp(max(foam, .5 * smoothstep(.6, 1., band)), 0., 1.);
      c = mix(c, vec3(.82,.86,.86) * (uAmbUp + in0), foam * .92);
      gl_FragColor = vec4(haze(c, vP), 1.);
    }`));
  m.frustumCulled = false; return m;
}
