// 鳥(アジサシの群れ・草地のアマサギ)、オオゴマダラ、綿毛とホタル
import * as THREE from '../vendor/three.module.min.js';
import { mat, U } from './shaders.js';
import { Flock, egret, tern, butterfly, EGRET_LEG } from './birds.js';
import { nearSite, SITES } from './houses.js';
import { ground, noiseAt,  inland, sandAt, slope, rng, clamp, lerp, smooth } from './land.js';

const v = new THREE.Vector3(), w = new THREE.Vector3(), Z = Math.PI * 2;

export function makeLife(scene, flora, start) {
  const r = rng(77), R = (a, b) => a + r() * (b - a);
  /* アジサシ:見えない先導役を追って滑空する */
  const TERN = tern();
  const flocks = [[9, 1.55], [6, 1.45], [3, 1.6]].map(([n, s], k) => ({
    fl: new Flock(scene, TERN, n), s, ph: k * 2.1, c: new THREE.Vector3(start.x, 0, start.z - 40), day: 1,
    b: Array.from({ length: n }, (_, i) => ({ p: new THREE.Vector3(start.x + R(-20, 20), 20 + k * 6, start.z - 45 + R(-15, 15)), v: new THREE.Vector3(5, 0, -3), off: new THREE.Vector3((i % 2 ? 1 : -1) * Math.ceil(i / 2) * R(1.3, 2.1), R(-1, 1), -Math.ceil(i / 2) * R(1.4, 2.2)), ph: R(0, Z), roll: 0, fl: 1 })) }));
  /* アマサギ:近づくと飛び立ち、少し先に降りる */
  const eg = new Flock(scene, egret(), 10);
  // 草の低いところを選んで降りる(草の背たけは flora.js の式と同じノイズ)
  const tall = (x, z) => .34 * noiseAt(x / 9.7, z / 9.7) + .20 * noiseAt(x / 71, z / 71) - .3 * sandAt(x, z);
  const spot = (cx, cz, a, b) => { let best = [start.x, start.z - 30], m = 9; for (let i = 0; i < 60; i++) { const q = R(0, Z), d = R(a, b), x = cx + Math.cos(q) * d, z = cz + Math.sin(q) * d, h = tall(x, z) + slope(x, z) * .3; if (inland(x, z) > 25 && slope(x, z) < .4 && h < m && !nearSite(x, z, 9)) { m = h; best = [x, z]; } } return best; };
  let home = [start.x - 5, start.z - 21];
  const birds = Array.from({ length: 10 }, (_, i) => { const x = home[0] + R(-6, 6), z = home[1] + R(-5, 5); return { p: new THREE.Vector3(x, ground(x, z) + .36, z), a: R(0, Z), st: 0, t: 0, ph: R(0, Z), s: R(1.45, 1.65), i, br: Math.max(0, R(-.7, 1)), g: 0, wk: 0, pk: 0 }; });
  const foot = b => ground(b.p.x, b.p.z) + EGRET_LEG * b.s;
  /* 蝶 */
  const bf = new Flock(scene, butterfly(), 12);
  const flies = Array.from({ length: 12 }, (_, i) => { const p = flora.lilies[i % flora.lilies.length]; return { x: p[0], z: p[1], ph: R(0, 99), last: new THREE.Vector3() }; });
  /* 綿毛(昼)/ ホタル(夜) */
  const PN = 170, pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(Float32Array.from({ length: PN * 3 }, r), 3));
  const dots = new THREE.Points(pg, mat(`
    varying float vA; uniform float uPx;
    void main(){
      vec3 s = position; vec2 q = s.xz * 46. + uWindOff * mix(.38, .015, uNight) + vec2(sin(uTime * .6 + s.y * 40.), cos(uTime * .5 + s.x * 40.)) * 1.2;
      q = mod(q - uCam.xz, 46.) - 23. + uCam.xz; vec4 m = land(q);
      vec3 p = vec3(q.x, max(m.r, 0.) + .35 + fract(s.y * 7.) * mix(3.2, 1.3, uNight) + sin(uTime * .8 + s.x * 50.) * .25, q.y);
      float d = distance(p, uCam); vA = smoothstep(23., 14., d) * smoothstep(.8, 2.5, d) * step(.1, m.g);
      vA *= mix(.45, pow(.5 + .5 * sin(uTime * 1.3 + s.x * 90.), 3.) * step(.45, s.y), uNight);
      vec4 v = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; gl_PointSize = uPx * mix(.016, .13, uNight) / -v.z;
    }`, `varying float vA; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = mix(smoothstep(1., .6, d), pow(max(1. - d, 0.), 2.2) + smoothstep(.22, .1, d), uNight); gl_FragColor = vec4(mix((uAmbUp + uSunCol * .5) * .8, vec3(.75,1.,.22) * 2.2 / uExp, uNight), a * vA); }`,
    { transparent: true, depthWrite: false, uniforms: { uPx: { value: 900 } } }));
  dots.frustumCulled = false; scene.add(dots);

  return {
    dots, birds, flocks, eg, onTakeoff: () => {}, near: () => Math.min(...flocks.map(f => f.b[0].p.distanceTo(U.uCam.value))),
    update(dt, t, pl) {
      const night = U.uNight.value;
      for (const f of flocks) {
        // 先導役はプレイヤーの近くをゆっくり大きく回る
        const a = t * .075 + f.ph, D = 27 + 13 * Math.sin(t * .05 + f.ph * 3); f.c.lerp(v.set(pl.x + Math.cos(a) * D, 0, pl.z + Math.sin(a) * D), Math.min(1, dt * .5));
        const roof = Math.max(...SITES.map(q => (q.roof ?? 7) * (1 - smooth(16, 30, Math.hypot(f.c.x - q.x, f.c.z - q.z))))), cy = Math.max(ground(f.c.x, f.c.z), 0) + 9.5 + roof + 4.5 * Math.sin(t * .11 + f.ph) + night * 60, hx = -Math.sin(a), hz = Math.cos(a);
        f.b.forEach((b, i) => {
          w.set(f.c.x + hx * b.off.z + hz * b.off.x, cy + b.off.y + Math.sin(t * .7 + b.ph) * .7, f.c.z + hz * b.off.z - hx * b.off.x).sub(b.p);
          const far = w.length(); w.multiplyScalar(Math.min(1, 11 / far)); w.x += hx * 5.5; w.z += hz * 5.5;
          v.copy(b.v); b.v.lerp(w, Math.min(1, dt * .9));
          if (b.v.lengthSq() > 169) b.v.setLength(13);
          b.p.addScaledVector(b.v, dt);
          const turn = (v.x * b.v.z - v.z * b.v.x) / (v.lengthSq() + 1) / Math.max(dt, .004); b.roll = lerp(b.roll, clamp(turn * 1.6, -.8, .8), Math.min(1, dt * 3));
          // はばたきと滑空を行き来する
          b.fl = lerp(b.fl, Math.sin(t * .5 + b.ph) > .1 || b.v.y > 1 ? 1 : .08, Math.min(1, dt * 2)); b.ph += 0; const q = t * 15 + b.ph * 3;
          f.fl.set(i, b.p, b.v, b.roll, f.s, [.20 + Math.sin(q) * .55 * b.fl, -.10 + Math.sin(q - .9) * .85 * b.fl, 0, 0]);
        }); f.fl.m.visible = night < .95; f.fl.flush();
      }
      let scare = false, left = true;
      for (const b of birds) { if (b.st === 0 && Math.hypot(b.p.x - pl.x, b.p.z - pl.z) < 9.5 && !pl.sit) scare = true; }
      const gone = Math.hypot(home[0] - pl.x, home[1] - pl.z) > 130;
      if ((scare || gone) && birds.every(b => b.st === 0)) {
        const d = Math.atan2(home[1] - pl.z, home[0] - pl.x); let s;
        for (let k = 0; k < 6; k++) { s = spot(pl.x, pl.z, 38, 75); if (Math.cos(Math.atan2(s[1] - pl.z, s[0] - pl.x) - d) > .2) break; }
        home = s; for (const b of birds) { const x = s[0] + R(-7, 7), z = s[1] + R(-6, 6); b.from = b.p.clone(); b.to = new THREE.Vector3(x, ground(x, z) + EGRET_LEG * b.s, z); b.st = 1; b.t = -R(0, 1.1); b.T = Math.max(6, b.from.distanceTo(b.to) / 7.5); b.arc = R(6, 11); }
        if (scare) this.onTakeoff();
      }
      for (const b of birds) {
        if (b.st === 1) {
          const last = v.copy(b.p); b.t += dt; const k = clamp(b.t / b.T), e = k * k * (3 - 2 * k), h = Math.sin(Math.PI * Math.min(1, Math.pow(k, .75)));
          if (b.t > 0) { b.p.lerpVectors(b.from, b.to, e); b.p.y += h * b.arc; const s = Math.sin(e * Math.PI) * 9 * (home[0] > pl.x ? 1 : -1); b.p.x += s * .5; b.p.z += s * .4; }
          w.subVectors(b.p, last); if (w.lengthSq() < 1e-8) w.set(Math.sin(b.a), 0, Math.cos(b.a)); else { w.y *= .5; b.a = Math.atan2(w.x, w.z); } w.normalize();
          const fold = b.t < 0 ? 1 : 1 - clamp(b.t * 3) * clamp((1 - k) * 16), q = t * 13 + b.ph, amp = k > .75 ? .3 : .7;
          b.pk = lerp(b.pk, 0, Math.min(1, dt * 8)); eg.set(b.i, b.p, w, 0, b.s, [.14 + Math.sin(q) * amp, Math.sin(q - .8) * amp * 1.2, fold, b.br], [0, b.pk, 0, 0]); if (k >= 1) b.st = 0;
        } else {
          // 数歩あるいては立ち止まり、草の虫をついばむ
          const go = Math.sin(t * .23 + b.ph * 4) > .15 ? 1 : 0; b.wk = lerp(b.wk, go, Math.min(1, dt * 3)); const hx = home[0] - b.p.x, hz = home[1] - b.p.z;
          let turn = .35 * Math.sin(t * .17 + b.ph * 9); if (hx * hx + hz * hz > 64) { const e = Math.atan2(hx, hz) - b.a; turn = Math.atan2(Math.sin(e), Math.cos(e)); } b.a += turn * dt * b.wk;
          const sp = .24 * b.wk; b.p.x += Math.sin(b.a) * sp * dt; b.p.z += Math.cos(b.a) * sp * dt; b.g += dt * 4.6 * b.wk; const fy = foot(b); b.p.y = Math.abs(fy - b.p.y) > .5 ? fy : lerp(b.p.y, fy, Math.min(1, dt * 8));
          const pk = Math.sin(t * .9 + b.ph * 3) > .72 ? .85 + .15 * Math.sin(t * 9) : 0; b.pk = lerp(b.pk, pk * (1 - b.wk), Math.min(1, dt * 5));
          eg.set(b.i, b.p, w.set(Math.sin(b.a), 0, Math.cos(b.a)), 0, b.s, [0, 0, 1, b.br], [b.g, b.pk + .05 * b.wk * Math.sin(b.g * 2), .7 * Math.sin(t * .41 + b.ph * 7) * (1 - b.pk) * smooth(.2, .8, Math.abs(Math.sin(t * .19 + b.ph))), b.wk]);
        }
      }
      eg.flush();
      flies.forEach((b, i) => {
        const q = t * .55 + b.ph, x = b.x + Math.sin(q) * 2.6 + Math.sin(q * 2.3) * .8, z = b.z + Math.cos(q * .8) * 2.6 + Math.sin(q * 1.9) * .7;
        v.set(x, ground(x, z) + .95 + Math.sin(q * 3.1) * .3, z); w.subVectors(v, b.last).setY(0); if (w.lengthSq() < 1e-9) w.set(0, 0, 1);
        bf.set(i, v, w.normalize(), 0, 1.15, [.35 + Math.sin(t * 13 + b.ph * 7) * .85, 0, 0, 0]); b.last.copy(v);
      }); bf.m.visible = night < .6; bf.flush();
    },
  };
}
