// 鳥(アジサシの群れ・草地のアマサギ)、オオゴマダラ、風のすじ、綿毛とホタル
import * as THREE from '../vendor/three.module.min.js';
import { mat, U } from './shaders.js';
import { ground, inland, sandAt, slope, rng, clamp, lerp } from './land.js';

const birdMat = (h0, L1) => mat(`
  attribute vec3 aCol; attribute float aW; attribute vec3 aFlap; varying vec3 vC, vP, vN;
  void main(){
    vec3 p = position, n = normal;
    if (aW > .5) {
      float s = sign(p.x), d = (abs(p.x) - ${h0.toFixed(3)}) * mix(1., .1, aFlap.z), L = ${L1.toFixed(3)} * mix(1., .1, aFlap.z);
      float a = aFlap.x, b = aFlap.y, i = min(d, L), o = max(d - L, 0.);
      p.x = s * (${h0.toFixed(3)} + i * cos(a) + o * cos(b)); p.y += i * sin(a) + o * sin(b);
      p.z -= aFlap.z * abs(position.x) * .55; n = vec3(-s * sin(a), cos(a), 0.);
    }
    vec4 w = instanceMatrix * vec4(p, 1.); vP = w.xyz; vC = aCol; vN = mat3(instanceMatrix) * n;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`, `
  varying vec3 vC, vP, vN;
  void main(){ float l = abs(dot(normalize(vN), uSun)); gl_FragColor = vec4(haze(vC * min(uAmb * 1.05 + uSunCol * (.25 + .5 * l), vec3(1.08)), vP), 1.); }`, { side: THREE.DoubleSide });

// tris: [x,y,z ×3, 色, 翼か]
function birdGeo(tris) {
  const p = [], c = [], w = [];
  for (const [a, h, k] of tris) { const q = new THREE.Color(h); p.push(...a); for (let i = 0; i < 3; i++) { c.push(q.r, q.g, q.b); w.push(k); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('aCol', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(w, 1)); g.computeVertexNormals(); return g;
}
// 輪切り [z, 半径, y, 色] をつないで胴体にする
function body(rings) {
  const T = [], S = 6, P = (r, k) => { const a = k / S * 6.2832; return [Math.cos(a) * r[1], r[2] + Math.sin(a) * r[1], r[0]]; };
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < S; k++) { const A = rings[i], B = rings[i + 1];
    T.push([[...P(A, k), ...P(B, k), ...P(B, k + 1)], A[3], 0], [[...P(A, k), ...P(B, k + 1), ...P(A, k + 1)], A[3], 0]); }
  return T;
}
function wings(h0, L1, L2, chord, sweep, c1, c2) {
  const T = [];
  for (const s of [-1, 1]) {
    const a = [s * h0, 0, chord * .5], b = [s * h0, 0, -chord * .5], c = [s * (h0 + L1), 0, chord * .55], d = [s * (h0 + L1), 0, -chord * .32], e = [s * (h0 + L1 + L2), 0, -sweep], f = [s * (h0 + L1 + L2 * .5), 0, chord * .32 - sweep * .25];
    T.push([[...a, ...b, ...c], c1, 1], [[...c, ...b, ...d], c1, 1], [[...c, ...d, ...f], c1, 1], [[...f, ...d, ...e], c2, 1]);
  }
  return T;
}
const W = '#ffffff', TERN = birdGeo([
  ...body([[.34, .003, .0, '#d9573c'], [.25, .02, .01, '#d9573c'], [.24, .04, .015, '#39424a'], [.15, .055, .01, W], [0, .07, 0, W], [-.18, .035, 0, W], [-.24, .012, 0, W]]), ...wings(.05, .3, .42, .19, .2, '#f7fbfb', '#b9c6cc'),
  [[0, 0, -.2, .02, 0, -.22, .09, 0, -.46], W, 0], [[0, 0, -.2, -.02, 0, -.22, -.09, 0, -.46], W, 0]]);
const EGRET = birdGeo([
  ...body([[.62, .004, .42, '#e9a13b'], [.46, .018, .43, '#e9a13b'], [.45, .035, .43, '#f3cf9a'], [.36, .04, .42, '#f3cf9a'], [.27, .026, .33, W], [.27, .03, .2, W], [.2, .07, .08, W], [.02, .115, 0, W], [-.2, .07, -.02, W], [-.36, .015, -.05, W]]),
  ...wings(.09, .36, .44, .3, .14, W, '#f4f4ee'),
  ...[-.05, .05].flatMap(x => [[[x - .008, -.05, 0, x + .008, -.05, 0, x, -.5, .02], '#4b5148', 0], [[x, -.05, -.008, x, -.05, .008, x, -.5, .02], '#4b5148', 0]])]);
const FLY = birdGeo([...body([[.03, .003, 0, '#2d2a28'], [0, .005, 0, '#2d2a28'], [-.03, .002, 0, '#2d2a28']]),
  ...[-1, 1].flatMap(s => [[[0, 0, .015, s * .085, 0, .06, s * .075, 0, -.005], '#fbf8ea', 1], [[0, 0, .01, s * .075, 0, -.005, s * .05, 0, -.055], '#f1ecd6', 1], [[s * .085, 0, .06, s * .095, 0, .02, s * .075, 0, -.005], '#4a453f', 1]])]);

class Flock {
  constructor(scene, geo, m, n) {
    this.geo = geo.clone(); this.f = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); this.geo.setAttribute('aFlap', this.f);
    this.m = new THREE.InstancedMesh(this.geo, m, n); this.m.frustumCulled = false; scene.add(this.m); this.o = new THREE.Object3D();
  }
  set(i, pos, dir, roll, s, a, b, fold) {
    const o = this.o; o.position.copy(pos); o.up.set(0, 1, 0); o.lookAt(pos.x + dir.x, pos.y + dir.y, pos.z + dir.z); o.rotateZ(roll); o.scale.setScalar(s); o.updateMatrix();
    this.m.setMatrixAt(i, o.matrix); this.f.setXYZ(i, a, b, fold);
  }
  flush() { this.m.instanceMatrix.needsUpdate = this.f.needsUpdate = true; }
}
const v = new THREE.Vector3(), w = new THREE.Vector3(), Z = Math.PI * 2;

export function makeLife(scene, flora, start) {
  const r = rng(77), R = (a, b) => a + r() * (b - a);
  /* アジサシ:見えない先導役を追って滑空する */
  const flocks = [[9, 1.5], [6, 1.35], [3, 1.6]].map(([n, s], k) => ({
    fl: new Flock(scene, TERN, birdMat(.05, .3), n), s, ph: k * 2.1, c: new THREE.Vector3(start.x, 0, start.z - 40), day: 1,
    b: Array.from({ length: n }, (_, i) => ({ p: new THREE.Vector3(start.x + R(-20, 20), 20 + k * 6, start.z - 45 + R(-15, 15)), v: new THREE.Vector3(5, 0, -3), off: new THREE.Vector3((i % 2 ? 1 : -1) * Math.ceil(i / 2) * R(1.8, 2.6), R(-1, 1), -Math.ceil(i / 2) * R(1.4, 2.2)), ph: R(0, Z), roll: 0, fl: 1 })) }));
  /* アマサギ:近づくと飛び立ち、少し先に降りる */
  const eg = new Flock(scene, EGRET, birdMat(.09, .36), 10);
  const spot = (cx, cz, a, b) => { for (let i = 0; i < 80; i++) { const q = R(0, Z), d = R(a, b), x = cx + Math.cos(q) * d, z = cz + Math.sin(q) * d; if (inland(x, z) > 25 && slope(x, z) < .4) return [x, z]; } return [start.x, start.z - 30]; };
  let home = [start.x - 5, start.z - 21];
  const birds = Array.from({ length: 10 }, (_, i) => { const x = home[0] + R(-6, 6), z = home[1] + R(-5, 5); return { p: new THREE.Vector3(x, ground(x, z) + .72, z), a: R(0, Z), st: 0, t: 0, ph: R(0, Z), s: R(1.25, 1.5), i }; });
  /* 蝶 */
  const bf = new Flock(scene, FLY, birdMat(.001, 9), 12);
  const flies = Array.from({ length: 12 }, (_, i) => { const p = flora.lilies[i % flora.lilies.length]; return { x: p[0], z: p[1], ph: R(0, 99), last: new THREE.Vector3() }; });
  /* 風のすじ */
  const SN = 9, sg = new THREE.InstancedBufferGeometry(), seg = 40, sp = [], si = [];
  for (let i = 0; i <= seg; i++) { sp.push(i / seg, -1, 0, i / seg, 1, 0); if (i < seg) si.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); }
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setIndex(si);
  const sa = new THREE.InstancedBufferAttribute(new Float32Array(SN * 4), 4), sb = new THREE.InstancedBufferAttribute(new Float32Array(SN * 2), 2);
  sg.setAttribute('aO', sa); sg.setAttribute('aT', sb); sg.instanceCount = SN;
  const streak = new THREE.Mesh(sg, mat(`
    attribute vec4 aO; attribute vec2 aT; varying float vA; varying vec3 vP;
    vec3 at(float s){
      float L = 26., x = s * L; vec2 n = vec2(-uWind.y, uWind.x);
      float q = clamp((s - .5) * 6., -3.1416, 3.1416);
      float loop = step(.6, aO.w);                              // ときどき、くるりと輪を描く
      vec3 p = vec3(aO.x, aO.y, aO.z); p.xz += uWind * (x + loop * sin(q) * -2.2) + n * sin(s * 7. + aO.w * 9.) * .8;
      p.y += sin(s * 5. + aO.w * 20.) * .5 + loop * (1. + cos(q)) * .9; return p;
    }
    void main(){
      float s = position.x; vec3 p = at(s), t = normalize(at(s + .01) - p), sd = normalize(cross(t, p - uCam));
      float head = aT.x * 1.7; vA = smoothstep(head - .7, head - .15, s) * smoothstep(head, head - .12, s) * smoothstep(0., .1, s) * smoothstep(1., .85, s) * aT.y;
      p += sd * position.y * .0011 * distance(p, uCam) * (.3 + vA); vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
    }`, `varying float vA; varying vec3 vP; void main(){ gl_FragColor = vec4(mix(vec3(1.), uAmb, uNight * .5), vA * .6); }`, { transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  streak.frustumCulled = false; scene.add(streak);
  const st = Array.from({ length: SN }, (_, i) => ({ t: 1 + i / SN * 1.4, k: 0 }));
  /* 綿毛(昼)/ ホタル(夜) */
  const PN = 170, pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(Float32Array.from({ length: PN * 3 }, r), 3));
  const dots = new THREE.Points(pg, mat(`
    varying float vA; uniform float uPx;
    void main(){
      vec3 s = position; vec2 q = s.xz * 46. + uWindOff * mix(.38, .015, uNight) + vec2(sin(uTime * .6 + s.y * 40.), cos(uTime * .5 + s.x * 40.)) * 1.2;
      q = mod(q - uCam.xz, 46.) - 23. + uCam.xz; vec4 m = land(q);
      vec3 p = vec3(q.x, max(m.r, 0.) + .35 + fract(s.y * 7.) * mix(3.2, 1.3, uNight) + sin(uTime * .8 + s.x * 50.) * .25, q.y);
      float d = distance(p, uCam); vA = smoothstep(23., 14., d) * smoothstep(.8, 2.5, d) * step(.1, m.g);
      vA *= mix(.75, pow(.5 + .5 * sin(uTime * 1.3 + s.x * 90.), 3.) * step(.45, s.y), uNight);
      vec4 v = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; gl_PointSize = uPx * mix(.035, .2, uNight) / -v.z;
    }`, `varying float vA; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = mix(smoothstep(1., .6, d), pow(max(1. - d, 0.), 2.2) + smoothstep(.22, .1, d), uNight); gl_FragColor = vec4(mix(vec3(1.,1.,.96), vec3(.86,1.,.45), uNight), a * vA); }`,
    { transparent: true, depthWrite: false, uniforms: { uPx: { value: 900 } } }));
  dots.frustumCulled = false; scene.add(dots);

  return {
    dots, onTakeoff: () => {}, near: () => Math.min(...flocks.map(f => f.b[0].p.distanceTo(U.uCam.value))),
    update(dt, t, pl) {
      const wd = U.uWind.value, night = U.uNight.value;
      for (const f of flocks) {
        // 先導役はプレイヤーの近くをゆっくり大きく回る
        const a = t * .075 + f.ph, D = 38 + 18 * Math.sin(t * .05 + f.ph * 3); f.c.lerp(v.set(pl.x + Math.cos(a) * D, 0, pl.z + Math.sin(a) * D), Math.min(1, dt * .5));
        const cy = Math.max(ground(f.c.x, f.c.z), 0) + 13 + 6 * Math.sin(t * .11 + f.ph) + night * 60, hx = -Math.sin(a), hz = Math.cos(a);
        f.b.forEach((b, i) => {
          w.set(f.c.x + hx * b.off.z + hz * b.off.x, cy + b.off.y + Math.sin(t * .7 + b.ph) * .7, f.c.z + hz * b.off.z - hx * b.off.x).sub(b.p);
          const far = w.length(); w.multiplyScalar(Math.min(1, 11 / far)); w.x += hx * 5.5; w.z += hz * 5.5;
          v.copy(b.v); b.v.lerp(w, Math.min(1, dt * .9));
          if (b.v.lengthSq() > 169) b.v.setLength(13);
          b.p.addScaledVector(b.v, dt);
          const turn = (v.x * b.v.z - v.z * b.v.x) / (v.lengthSq() + 1) / Math.max(dt, .004); b.roll = lerp(b.roll, clamp(turn * 1.6, -.8, .8), Math.min(1, dt * 3));
          // はばたきと滑空を行き来する
          b.fl = lerp(b.fl, Math.sin(t * .5 + b.ph) > .1 || b.v.y > 1 ? 1 : .08, Math.min(1, dt * 2)); b.ph += 0; const q = t * 8.5 + b.ph * 3;
          f.fl.set(i, b.p, b.v, b.roll, f.s, .16 + Math.sin(q) * .55 * b.fl, -.05 + Math.sin(q - .9) * .8 * b.fl, 0);
        }); f.fl.m.visible = night < .95; f.fl.flush();
      }
      let scare = false, left = true;
      for (const b of birds) { if (b.st === 0 && Math.hypot(b.p.x - pl.x, b.p.z - pl.z) < 9.5 && !pl.sit) scare = true; }
      const gone = Math.hypot(home[0] - pl.x, home[1] - pl.z) > 130;
      if ((scare || gone) && birds.every(b => b.st === 0)) {
        const d = Math.atan2(home[1] - pl.z, home[0] - pl.x); let s;
        for (let k = 0; k < 6; k++) { s = spot(pl.x, pl.z, 38, 75); if (Math.cos(Math.atan2(s[1] - pl.z, s[0] - pl.x) - d) > .2) break; }
        home = s; for (const b of birds) { const x = s[0] + R(-7, 7), z = s[1] + R(-6, 6); b.from = b.p.clone(); b.to = new THREE.Vector3(x, ground(x, z) + .72, z); b.st = 1; b.t = -R(0, 1.1); b.T = Math.max(6, b.from.distanceTo(b.to) / 7.5); b.arc = R(6, 11); }
        if (scare) this.onTakeoff();
      }
      for (const b of birds) {
        if (b.st === 1) {
          const last = v.copy(b.p); b.t += dt; const k = clamp(b.t / b.T), e = k * k * (3 - 2 * k), h = Math.sin(Math.PI * Math.min(1, Math.pow(k, .75)));
          if (b.t > 0) { b.p.lerpVectors(b.from, b.to, e); b.p.y += h * b.arc; const s = Math.sin(e * Math.PI) * 9 * (home[0] > pl.x ? 1 : -1); b.p.x += s * .5; b.p.z += s * .4; }
          w.subVectors(b.p, last); if (w.lengthSq() < 1e-8) w.set(Math.sin(b.a), 0, Math.cos(b.a)); else { w.y *= .5; b.a = Math.atan2(w.x, w.z); } w.normalize();
          const fold = b.t < 0 ? 1 : 1 - clamp(b.t * 4) * clamp((1 - k) * 14), q = t * 7 + b.ph, amp = k > .75 ? .3 : .7;
          eg.set(b.i, b.p, w, 0, b.s, .12 + Math.sin(q) * amp, Math.sin(q - .8) * amp * 1.2, fold); if (k >= 1) b.st = 0;
        } else {
          if (Math.sin(t * .3 + b.ph * 5) > .985) b.a += dt * .8;
          const peck = Math.pow(Math.max(0, Math.sin(t * .37 + b.ph * 3)), 24) * -.9;
          eg.set(b.i, b.p, w.set(Math.sin(b.a), peck, Math.cos(b.a)), 0, b.s, -.5, -.9, 1);
        }
      }
      eg.flush();
      flies.forEach((b, i) => {
        const q = t * .55 + b.ph, x = b.x + Math.sin(q) * 2.6 + Math.sin(q * 2.3) * .8, z = b.z + Math.cos(q * .8) * 2.6 + Math.sin(q * 1.9) * .7;
        v.set(x, ground(x, z) + .95 + Math.sin(q * 3.1) * .3, z); w.subVectors(v, b.last).setY(0); if (w.lengthSq() < 1e-9) w.set(0, 0, 1);
        bf.set(i, v, w.normalize(), 0, 1.5, .25 + Math.sin(t * 11 + b.ph * 7) * .95, 0, 0); b.last.copy(v);
      }); bf.m.visible = night < .6; bf.flush();
      st.forEach((s, i) => {
        s.t += dt / 3.4;
        if (s.t > 1.35 + i * .07) { const a = R(0, Z), d = R(7, 30), x = pl.x + Math.cos(a) * d - wd.x * 13, z = pl.z + Math.sin(a) * d - wd.y * 13; s.t = 0; sa.setXYZW(i, x, Math.max(ground(x + wd.x * 13, z + wd.y * 13), 0) + R(1.2, 5), z, r()); sa.needsUpdate = true; }
        sb.setXY(i, s.t, s.t < 1.01 ? 1 : 0);
      }); sb.needsUpdate = true;
    },
  };
}
