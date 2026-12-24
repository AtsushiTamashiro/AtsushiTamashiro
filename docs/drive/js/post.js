// 描画後処理: MSAA → AO → モーションブラー → ブルーム → 現像
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const VS = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
const sh = (uniforms, fragmentShader, o = {}) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: 'varying vec2 v;\n' + fragmentShader, depthTest: false, depthWrite: false, ...o }));
const val = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v }]));

export class Post {
  constructor(renderer, { samples, ao, blur }) {
    this.r = renderer; this.ao = ao; this.blur = blur;
    const H = { type: THREE.HalfFloatType };
    this.main = new THREE.WebGLRenderTarget(4, 4, { ...H, samples }); this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.aoA = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }); this.aoB = this.aoA.clone();
    this.mix = new THREE.WebGLRenderTarget(4, 4, { ...H, depthBuffer: false });
    this.mips = Array.from({ length: 6 }, () => new THREE.WebGLRenderTarget(4, 4, { ...H, depthBuffer: false }));
    const RE = 'uniform sampler2D tD; uniform mat4 iP; vec3 vp(vec2 u){float d=texture2D(tD,u).r;vec4 p=iP*vec4(vec3(u,d)*2.-1.,1.);return p.xyz/p.w;}\n';
    this.qAO = sh(val({ tD: this.main.depthTexture, iP: new THREE.Matrix4(), pr: new THREE.Matrix4(), px: new THREE.Vector2() }), RE + `
uniform mat4 pr; uniform vec2 px;
void main(){ vec3 p=vp(v); if(-p.z>140.){gl_FragColor=vec4(1);return;}
  vec3 a=vp(v+vec2(px.x,0))-p,b=p-vp(v-vec2(px.x,0)),c=vp(v+vec2(0,px.y))-p,d=p-vp(v-vec2(0,px.y));
  vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));
  float R=mix(.75,2.4,smoothstep(6.,50.,-p.z)); vec2 rad=R*vec2(pr[0][0],pr[1][1])*.5/-p.z; rad=min(rad,vec2(.16));
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), o=0.;
  for(int i=0;i<14;i++){ float k=(float(i)+.5)/14.,t=(float(i)+j)*2.39996; vec3 q=vp(v+vec2(cos(t),sin(t))*rad*k)-p; float l=length(q)+1e-4;
    o+=max(dot(q/l,n)-.06-.0012*-p.z,0.)*smoothstep(R*1.6,R*.3,l); }
  gl_FragColor=vec4(pow(clamp(1.-o/14.*2.5,0.,1.),1.25),0.,0.,1.); }`);
    this.qBl = sh(val({ t: this.aoA.texture, tD: this.main.depthTexture, iP: new THREE.Matrix4(), px: new THREE.Vector2() }), RE + `
uniform sampler2D t; uniform vec2 px; void main(){ float z=vp(v).z,s=0.,w=0.; for(int x=-2;x<=2;x++)for(int y=-2;y<=2;y++){ vec2 u=v+vec2(x,y)*px; float k=exp(-abs(vp(u).z-z)*4./max(1.,-z*.12)); s+=texture2D(t,u).r*k; w+=k; } gl_FragColor=vec4(s/w); }`);
    this.qMix = sh(val({ t: this.main.texture, tA: this.aoB.texture, tD: this.main.depthTexture, iP: new THREE.Matrix4(), re: new THREE.Matrix4(), on: ao ? 1 : 0, mb: 0 }), RE + `
uniform sampler2D t,tA; uniform mat4 re; uniform float on,mb;
vec3 s1(vec2 u){ return texture2D(t,u).rgb; }
void main(){ vec4 c=texture2D(t,v); vec3 col=c.rgb;
  if(mb>0.&&c.a>.5){ vec4 q=re*vec4(vec3(v,texture2D(tD,v).r)*2.-1.,1.); vec2 d=(v-(q.xy/q.w*.5+.5))*mb; float l=length(d); d*=min(1.,.035/max(l,1e-5));
    float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))-.5, w=1.; for(int i=0;i<8;i++){ vec4 k=texture2D(t,v+d*((float(i)+.5+j)/8.-.5)); col+=k.rgb*step(.5,k.a); w+=step(.5,k.a); } col/=w; }
  if(on>.5){ float a=texture2D(tA,v).r; float z=-vp(v).z; a=mix(a,1.,smoothstep(60.,140.,z)); float L=dot(col,vec3(.3,.6,.1)); a=mix(a,1.,smoothstep(1.2,4.,L)); col*=a; }
  gl_FragColor=vec4(min(col,vec3(60.)),1.); }`);
    this.qDn = sh(val({ t: null, px: new THREE.Vector2(), first: 0 }), `
uniform sampler2D t; uniform vec2 px; uniform float first; vec3 s(vec2 o){vec3 c=texture2D(t,v+o*px).rgb; return first>.5?c/(1.+max(c.r,max(c.g,c.b))*.12):c;}
void main(){ vec3 c=s(vec2(0))*.125+(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125+(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.0625+(s(vec2(-2,-2))+s(vec2(2,-2))+s(vec2(-2,2))+s(vec2(2,2)))*.03125; 
  if(first>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.7,2.2,l); } gl_FragColor=vec4(c,1.); }`);
    this.qUp = sh(val({ t: null, px: new THREE.Vector2(), k: 1 }), `
uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c=vec3(0); for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++) c+=texture2D(t,v+vec2(x,y)*px).rgb*float((2-abs(x))*(2-abs(y))); gl_FragColor=vec4(c/16.*k,1.); }`, { blending: THREE.AdditiveBlending, transparent: true });
    this.qOut = sh(val({ t: this.mix.texture, tB: this.mips[0].texture, ex: 1, time: 0, warm: new THREE.Vector3(1, 1, 1), asp: 1 }), `
uniform sampler2D t,tB; uniform float ex,time,asp; uniform vec3 warm;
vec3 aces(vec3 c){ c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*c; vec3 a=c*(c+.0245786)-.000090537,b=c*(.983729*c+.4329510)+.238081; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.); }
void main(){ vec2 d=v-.5; float r2=dot(d,d); vec2 ca=d*r2*.0016; vec3 c=vec3(texture2D(t,v-ca).r,texture2D(t,v).g,texture2D(t,v+ca).b);
  c+=texture2D(tB,v).rgb*.055; c*=ex*warm*(1.-r2*.30); c=aces(c*1.25);
  float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.06); c=mix(c,c*c*(3.-2.*c),.16);
  c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));
  float g=fract(sin(dot(gl_FragCoord.xy+fract(time)*311.,vec2(12.9898,78.233)))*43758.5453)-.5; c+=g*.010*(1.-l*.6); gl_FragColor=vec4(c,1.); }`);
    this.prev = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.fresh = true;
  }
  setSize(w, h) {
    this.main.setSize(w, h); this.mix.setSize(w, h); const a = Math.ceil(w / 2), b = Math.ceil(h / 2); this.aoA.setSize(a, b); this.aoB.setSize(a, b);
    this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))); this.w = w; this.h = h;
  }
  pass(q, target) { this.r.setRenderTarget(target); q.render(this.r); }
  render(scene, cam, time, dt) {
    const r = this.r, { w, h } = this; r.setRenderTarget(this.main); r.clear(); r.render(scene, cam);
    const u = (q) => q.material.uniforms; const auto = r.autoClear; r.autoClear = false;
    if (this.ao) {
      u(this.qAO).iP.value.copy(cam.projectionMatrixInverse); u(this.qAO).pr.value.copy(cam.projectionMatrix); u(this.qAO).px.value.set(1 / w, 1 / h); this.pass(this.qAO, this.aoA);
      u(this.qBl).iP.value.copy(cam.projectionMatrixInverse); u(this.qBl).px.value.set(2 / w, 2 / h); this.pass(this.qBl, this.aoB);
    }
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); if (this.fresh) { this.prev.copy(this.vp); this.fresh = false; }
    const m = u(this.qMix); m.iP.value.copy(cam.projectionMatrixInverse); m.re.value.copy(this.vp).invert().premultiply(this.prev); m.mb.value = this.blur ? Math.min(1, .5 * (1 / 60) / Math.max(dt, .004)) : 0; this.prev.copy(this.vp);
    this.pass(this.qMix, this.mix);
    let src = this.mix; this.mips.forEach((d, i) => { u(this.qDn).t.value = src.texture; u(this.qDn).px.value.set(1 / src.width, 1 / src.height); u(this.qDn).first.value = i ? 0 : 1; this.pass(this.qDn, d); src = d; });
    for (let i = 5; i > 0; i--) { const s = this.mips[i]; u(this.qUp).t.value = s.texture; u(this.qUp).px.value.set(1 / s.width, 1 / s.height); this.pass(this.qUp, this.mips[i - 1]); }
    u(this.qOut).time.value = time; this.pass(this.qOut, null); r.autoClear = auto;
  }
  set exposure(e) { this.qOut.material.uniforms.ex.value = e; }
  dispose() { for (const t of [this.main, this.aoA, this.aoB, this.mix, ...this.mips]) t.dispose(); this.main.depthTexture.dispose(); for (const q of [this.qAO, this.qBl, this.qMix, this.qDn, this.qUp, this.qOut]) { q.material.dispose(); q.dispose(); } }
}
