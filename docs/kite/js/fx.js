// 水しぶき・航跡・風の軌跡・花火・画面効果
import * as THREE from '../vendor/three.module.min.js';
import { U, FOG } from './toon.js';
import { GLSL_NOISE, waveH, TAU } from './util.js';

class Points {
  constructor(scene, n, add) {
    this.n = n; this.i = 0; this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.c = new Float32Array(n * 3); this.a = new Float32Array(n * 2); this.L = new Float32Array(n); this.G = new Float32Array(n); this.S = new Float32Array(n);
    const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('col', new THREE.BufferAttribute(this.c, 3)); g.setAttribute('a', new THREE.BufferAttribute(this.a, 2));
    this.u = { px: { value: 600 }, night: U.night };
    this.m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: !add, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: this.u, vertexShader: 'attribute vec3 col; attribute vec2 a; uniform float px; varying vec3 c; varying float k; void main(){ c=col; k=a.y; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=a.x>0.?clamp(a.x*px/-p.z,0.,220.):0.; if(a.x<=0.) gl_Position=vec4(9.,9.,9.,1.); }',
      fragmentShader: add ? 'varying vec3 c; varying float k; void main(){ float r=length(gl_PointCoord*2.-1.); float s=smoothstep(1.,0.,r); gl_FragColor=vec4(mix(c,vec3(1.),smoothstep(.5,.1,r)*.8)*1.5,s*k);\n#include <colorspace_fragment>\n}'
        : 'uniform float night; varying vec3 c; varying float k; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=length(q); if(r>1.) discard; vec3 o=mix(c,c*vec3(.55,.8,.98),smoothstep(-.05,.05,r-.62+q.y*.25)); o=mix(o,o*vec3(.45,.85,1.),night*.55); gl_FragColor=vec4(o,1.);\n#include <colorspace_fragment>\n}' }));
    this.m.frustumCulled = false; this.m.renderOrder = add ? 5 : 4; scene.add(this.m);
  }
  emit(x, y, z, vx, vy, vz, size, life, col, g = 14) { const i = this.i = (this.i + 1) % this.n, j = i * 3; this.p[j] = x; this.p[j + 1] = y; this.p[j + 2] = z; this.v[j] = vx; this.v[j + 1] = vy; this.v[j + 2] = vz; this.c[j] = col.r; this.c[j + 1] = col.g; this.c[j + 2] = col.b; this.S[i] = size; this.L[i] = life; this.a[i * 2 + 1] = 1; this.G[i] = g; this.D ||= new Float32Array(this.n); this.D[i] = life; }
  update(dt, drag = .6) { const { p, v, a, L, G, S, D, n } = this, f = Math.exp(-drag * dt); if (!D) return; for (let i = 0; i < n; i++) { if (L[i] <= 0) { a[i * 2] = 0; continue; } L[i] -= dt; const j = i * 3; v[j + 1] -= G[i] * dt; v[j] *= f; v[j + 1] *= f; v[j + 2] *= f; p[j] += v[j] * dt; p[j + 1] += v[j + 1] * dt; p[j + 2] += v[j + 2] * dt; const k = Math.max(L[i] / D[i], 0); a[i * 2] = S[i] * Math.min(1, k * 2.2); a[i * 2 + 1] = Math.min(1, k * 1.8); } for (const k of ['position', 'col', 'a']) this.g.attributes[k].needsUpdate = true; }
}
class Ribbon {
  constructor(scene, n, frag, order) { this.n = n; this.q = []; const g = this.g = new THREE.BufferGeometry(), ix = [], uv = new Float32Array(n * 4); for (let i = 0; i < n; i++) { uv.set([i / (n - 1), 0, i / (n - 1), 1], i * 4); if (i < n - 1) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); } this.p = new Float32Array(n * 6); this.k = new Float32Array(n * 2); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('k', new THREE.BufferAttribute(this.k, 1)); g.setIndex(ix);
    this.u = { t: U.t, night: U.night, col: { value: new THREE.Color('#fff') } }; this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.u, vertexShader: 'attribute float k; varying float K; varying vec2 u; varying vec3 w; void main(){ u=uv; K=k; w=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: frag })); this.m.frustumCulled = false; this.m.renderOrder = order; scene.add(this.m); }
  push(a, b, k) { this.q.unshift([a.x, a.y, a.z, b.x, b.y, b.z, k]); if (this.q.length > this.n) this.q.pop(); }
  flush(fn) { for (let i = 0; i < this.n; i++) { const q = this.q[Math.min(i, this.q.length - 1)]; if (!q) return; if (fn) fn(q, i / this.n); this.p.set(q.slice(0, 6), i * 6); this.k[i * 2] = this.k[i * 2 + 1] = q[6]; } for (const k of ['position', 'k']) this.g.attributes[k].needsUpdate = true; }
}
const WHITE = new THREE.Color('#fff');
export class FX {
  constructor(scene) {
    this.w = new Points(scene, 1100, false); this.l = new Points(scene, 2600, true); this.scene = scene; this.acc = 0;
    this.wake = new Ribbon(scene, 70, `uniform float t,night; varying vec2 u; varying float K; varying vec3 w; ${GLSL_NOISE}
void main(){ float e=abs(u.y*2.-1.); float n=vn(w.xz*1.1)*.6+vn(w.xz*2.9)*.4; float edge=smoothstep(.16,.10,abs(e-.86)-(n-.5)*.16); float in_=smoothstep(.52,.57,n+(1.-e)*.1-u.x*.45)*step(.02,u.x); float a=max(edge*step(u.x+n*.35,.95),in_)*K; if(a<.35) discard; vec3 c=mix(vec3(1.),vec3(.35,.95,1.),night*.85); gl_FragColor=vec4(c*mix(1.,1.35,night),.92-u.x*.35);
#include <colorspace_fragment>
}`, 2);
    this.tr = [0, 1].map(() => new Ribbon(scene, 34, 'uniform vec3 col; varying vec2 u; varying float K; varying vec3 w; void main(){ float e=abs(u.y*2.-1.); float a=(1.-u.x)*K*step(e,1.-u.x*.8); if(a<.02) discard; gl_FragColor=vec4(mix(col,vec3(1.),step(e,.35))*1.1,a*.85);\n#include <colorspace_fragment>\n}', 3));
    const rm = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { k: { value: 1 }, night: U.night }, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `uniform float k,night; varying vec2 u; ${GLSL_NOISE}
void main(){ float r=length(u); float n=vn(vec2(atan(u.y,u.x)*4.,k*3.)); float w=.3*(1.-k)*(.5+n); if(r>.97||r<.97-w||w<.02) discard; gl_FragColor=vec4(mix(vec3(1.),vec3(.4,.95,1.),night),1.);
#include <colorspace_fragment>
}` });
    this.rings = [0, 1, 2, 3, 4, 5].map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), rm()); m.visible = false; m.renderOrder = 2; scene.add(m); return { m, k: 1, s: 1 }; }); this.ri = 0; this.shells = [];
  }
  splash(x, y, z, n = 40, pw = 9, sz = 1, vz = 0) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, r = Math.pow(Math.random(), .6) * pw * .8; this.w.emit(x + Math.cos(a) * .4, y, z + Math.sin(a) * .4, Math.cos(a) * r, pw * (.35 + Math.random() * .75), Math.sin(a) * r + vz, (.05 + Math.random() ** 2 * .26) * Math.sqrt(sz) * (1 + pw * .04), .6 + Math.random() * .7 + pw * .02, WHITE); } this.ring(x, z, pw * .45 * Math.sqrt(sz)); }
  ring(x, z, s) { const r = this.rings[this.ri = (this.ri + 1) % 6]; r.k = 0; r.s = s; r.x = x; r.z = z; }
  drip(x, y, z, n) { for (let i = 0; i < n; i++) this.w.emit(x + (Math.random() - .5) * 5, y + (Math.random() - .5) * 2, z + (Math.random() - .5) * 8, 0, 1, 0, .2 + Math.random() * .2, .9, WHITE); }
  spray(x, y, z, dx, dz, pw, n) { for (let i = 0; i < n; i++) { const r = Math.random(); this.w.emit(x + (Math.random() - .5) * .3, y + .1, z + (Math.random() - .5) * .7, dx * pw * (.4 + r * .8), pw * (.3 + Math.random() * .5), dz * pw * (.4 + r * .8), .05 + Math.random() * .12 + pw * .006, .35 + Math.random() * .45, WHITE); } }
  spark(x, y, z, n, col, pw = 7, sz = .5) { const c = new THREE.Color(col); for (let i = 0; i < n; i++) { const a = Math.random() * TAU, b = Math.random() * 2 - 1, q = Math.sqrt(1 - b * b), s = pw * (.4 + Math.random() * .7); this.l.emit(x, y, z, Math.cos(a) * q * s, b * s, Math.sin(a) * q * s, sz * (.5 + Math.random() * .7), .35 + Math.random() * .4, c, 2); } }
  firework(x, z, h = 90) { this.shells.push({ x, y: 2, z, h, vy: h / 1.15 }); }
  burst(x, y, z) { const H = [.0, .08, .13, .33, .5, .58, .8, .92], h = H[Math.random() * 8 | 0], c1 = new THREE.Color().setHSL(h, 1, .58), c2 = new THREE.Color().setHSL((h + .15) % 1, 1, .7), ty = Math.random(), n = 170, R = 30 + Math.random() * 16; for (let i = 0; i < n; i++) { const b = 1 - 2 * (i + .5) / n, q = Math.sqrt(1 - b * b), a = i * 2.39996; let s = R * (ty < .4 ? (i % 3 ? 1 : .55) : ty < .7 ? .92 + Math.random() * .16 : .4 + Math.random() * .7); this.l.emit(x, y, z, Math.cos(a) * q * s, b * s, Math.sin(a) * q * s, 3.6 + Math.random() * 1.6, 1.7 + Math.random() * .8, i % 3 ? c1 : c2, 5); } if (this.onBurst) this.onBurst(); }
  update(dt, t) {
    this.w.update(dt, .8); this.l.update(dt, 1.15); this.wake.flush((q, k) => { q[1] = waveH(q[0], q[2], t) + .07; q[4] = waveH(q[3], q[5], t) + .07; });
    for (const r of this.rings) { r.k += dt * 1.5; r.m.visible = r.k < 1; if (r.k < 1) { r.m.position.set(r.x, waveH(r.x, r.z, t) + .25, r.z); r.m.scale.setScalar(r.s * (.4 + 2.2 * (1 - (1 - r.k) ** 2))); r.m.material.uniforms.k.value = r.k; } }
    const gold = this.gold || (this.gold = new THREE.Color('#ffd48a')); for (const s of this.shells) { s.y += s.vy * dt; s.vy *= Math.exp(-.35 * dt); this.l.emit(s.x + Math.sin(s.y) * .4, s.y, s.z, 0, -4, 0, 2.2, .5, gold, 3); if (s.y >= s.h) { s.dead = 1; this.burst(s.x, s.y, s.z); } } this.shells = this.shells.filter((s) => !s.dead);
  }
}

// ---- 画面効果:発光のにじみ・集中線・色収差・周辺減光 ----
export class Post {
  constructor(r) {
    this.r = r; this.on = true; const T = (s) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: s, depthBuffer: s >= 0 }); this.a = T(4); this.b = T(0); this.c = T(0); this.b.depthBuffer = this.c.depthBuffer = false;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.sc = new THREE.Scene(); this.sc.add(this.q); this.q.frustumCulled = false; const VS = 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }', M = (u, f) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: f, depthTest: false, depthWrite: false });
    this.br = M({ s: { value: null }, px: { value: new THREE.Vector2() }, th: { value: 1 } }, 'uniform sampler2D s; uniform vec2 px; uniform float th; varying vec2 u; void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 o=vec2(i%2,i/2)*2.-1.; vec3 k=min(texture2D(s,u+o*px).rgb,vec3(4.)); float l=max(k.r,max(k.g,k.b)); c+=k*smoothstep(th,th+.45,l); } gl_FragColor=vec4(c*.25,1.); }');
    this.bl = M({ s: { value: null }, d: { value: new THREE.Vector2() } }, 'uniform sampler2D s; uniform vec2 d; varying vec2 u; void main(){ vec3 c=texture2D(s,u).rgb*.2; for(int i=1;i<6;i++){ float w=.2*exp(-float(i*i)*.11); c+=(texture2D(s,u+d*float(i)).rgb+texture2D(s,u-d*float(i)).rgb)*w; } gl_FragColor=vec4(c*.72,1.); }');
    this.fu = { s: { value: null }, b: { value: null }, sp: { value: 0 }, t: { value: 0 }, asp: { value: 1 }, bs: { value: .5 }, fl: { value: 0 }, ctr: { value: new THREE.Vector2(.5, .5) } };
    this.fi = M(this.fu, `uniform sampler2D s,b; uniform float sp,t,asp,bs,fl; uniform vec2 ctr; varying vec2 u; float h1(float n){ return fract(sin(n*127.1)*43758.5); }
void main(){ vec2 d=u-ctr; float r=length(d*vec2(asp,1.)); vec2 o=d*sp*.018*smoothstep(.15,.9,r); vec3 c=vec3(texture2D(s,u-o).r,texture2D(s,u).g,texture2D(s,u+o).b); if(sp>.02){ vec3 m=c; for(int i=1;i<5;i++) m+=texture2D(s,u-d*float(i)*.012*sp*smoothstep(.2,.9,r)).rgb; c=m/5.; }
 c+=texture2D(b,u).rgb*bs; float an=atan(d.y,d.x*asp)*24.; float i=floor(an); float k=h1(i+floor(t*16.)*7.); float ln=smoothstep(.5,.0,abs(fract(an)-.5)*(1.+k*2.)+.06)*step(.62,k)*smoothstep(.40+k*.25,.95,r); c=mix(c,vec3(1.),ln*sp*.6);
 float g=dot(c,vec3(.3,.59,.11)); c=mix(vec3(g),c,1.07); c*=1.-smoothstep(.55,1.25,r)*.22; c=mix(c,vec3(1.),fl); gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
}`);
  }
  size(w, h) { this.a.setSize(w, h); const q = [Math.max(w >> 2, 1), Math.max(h >> 2, 1)]; this.b.setSize(...q); this.c.setSize(...q); this.br.uniforms.px.value.set(1 / w, 1 / h); this.d = [1.2 / q[0], 1.2 / q[1]]; this.fu.asp.value = w / h; }
  pass(m, t) { this.q.material = m; this.r.setRenderTarget(t); this.r.render(this.sc, this.cam); }
  render(scene, cam) { const R = this.r; if (!this.on) { R.setRenderTarget(null); R.render(scene, cam); return; } R.setRenderTarget(this.a); R.render(scene, cam); this.br.uniforms.s.value = this.a.texture; this.br.uniforms.th.value = 1.0 - U.night.value * .32; this.pass(this.br, this.b); for (let i = 0; i < 2; i++) { const k = 1 + i * 1.6; this.bl.uniforms.s.value = this.b.texture; this.bl.uniforms.d.value.set(this.d[0] * k, 0); this.pass(this.bl, this.c); this.bl.uniforms.s.value = this.c.texture; this.bl.uniforms.d.value.set(0, this.d[1] * k); this.pass(this.bl, this.b); } this.fu.s.value = this.a.texture; this.fu.b.value = this.b.texture; this.fu.bs.value = .38 + U.night.value * .4; this.fu.t.value = U.t.value; this.pass(this.fi, null); }
}
