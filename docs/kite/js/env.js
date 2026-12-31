// 空・雲・海・時間帯の色
import * as THREE from '../vendor/three.module.min.js';
import { U, FOG, build } from './toon.js';
import { GLSL_CX, GLSL_WAVE, GLSL_NOISE, landH, BIG, rng, smooth, lerp, LEN } from './util.js';
const C = (h) => new THREE.Color(h);

// 進行度ごとの配色。top/mid/hor=空、deep/sea/shal=海、cl/cs=雲の明暗
const PAL = [
  { s: 0, top: '#0f79e0', mid: '#4fb8f7', hor: '#c9f2ff', deep: '#0465c8', sea: '#06a5d6', shal: '#7ff0de', sun: '#fffaf0', shade: '#7d9fdc', cl: '#ffffff', cs: '#a4cbf4', dir: [-.55, .75, .5], night: 0, gold: 0 },
  { s: 1900, top: '#0d74dd', mid: '#45b6f5', hor: '#d3f7ff', deep: '#0467c6', sea: '#08b4d2', shal: '#8cf5dd', sun: '#fffaf0', shade: '#7fa4de', cl: '#ffffff', cs: '#a4cff4', dir: [-.5, .8, .35], night: 0, gold: 0 },
  { s: 2900, top: '#1585e6', mid: '#5fc8f6', hor: '#e2fbf6', deep: '#0580c4', sea: '#13cbc6', shal: '#b4fbe0', sun: '#fff8e6', shade: '#86abdc', cl: '#ffffff', cs: '#b0d8f2', dir: [-.4, .85, .1], night: 0, gold: 0 },
  { s: 3650, top: '#3f8fdc', mid: '#8fcfe8', hor: '#ffeec2', deep: '#1676bd', sea: '#2bb4c4', shal: '#d0f2cd', sun: '#ffedc4', shade: '#8f9fd2', cl: '#fff6e0', cs: '#c9bfe0', dir: [-.35, .45, -.55], night: 0, gold: .4 },
  { s: 4250, top: '#5b4fb4', mid: '#ff8f66', hor: '#ffd685', deep: '#3a4aa4', sea: '#7a6cb8', shal: '#ffb59a', sun: '#ffc98e', shade: '#9a70b4', cl: '#ffd9ae', cs: '#c9709c', dir: [-.2, .13, -1], night: .05, gold: 1 },
  { s: 4850, top: '#2a2674', mid: '#a04f9e', hor: '#ff9d7e', deep: '#262f86', sea: '#5a58a8', shal: '#e58fae', sun: '#ffa98e', shade: '#8c74bc', cl: '#f2a0a4', cs: '#7a4c94', dir: [-.15, .07, -1], night: .35, gold: .8 },
  { s: 5250, top: '#060a30', mid: '#142a72', hor: '#4a69bb', deep: '#0a1c5a', sea: '#124c92', shal: '#33c4cc', sun: '#c4dcff', shade: '#7383cc', cl: '#8ba3e2', cs: '#34468e', dir: [.22, .42, -.9], night: 1, gold: 0 },
  { s: 9000, top: '#060a30', mid: '#142a72', hor: '#4a69bb', deep: '#0a1c5a', sea: '#124c92', shal: '#33c4cc', sun: '#c4dcff', shade: '#7383cc', cl: '#8ba3e2', cs: '#34468e', dir: [.22, .42, -.9], night: 1, gold: 0 },
].map((p) => { const o = { ...p }; for (const k of ['top', 'mid', 'hor', 'deep', 'sea', 'shal', 'sun', 'shade', 'cl', 'cs']) o[k] = C(p[k]); o.dir = new THREE.Vector3(...p.dir).normalize(); return o; });

export class Env {
  constructor(scene) {
    this.u = { top: { value: C('#fff') }, mid: { value: C('#fff') }, deep: { value: C('#fff') }, sea: { value: C('#fff') }, shal: { value: C('#fff') }, cl: { value: C('#fff') }, cs: { value: C('#fff') }, gold: { value: 0 } };
    this.follow = new THREE.Group(); scene.add(this.follow);
    this.sky(); this.clouds(); this.water(scene);
  }
  sky() {
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { ...U, ...this.u },
      vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform vec3 top,mid,hor,sun,sunDir; uniform float night,gold,t; varying vec3 d; ${GLSL_NOISE}
void main(){ vec3 v=normalize(d); float y=max(v.y,0.);
 float w=(vn(vec2(atan(v.x,v.z)*5.,y*9.))-.5)*.035; float k=y+w*smoothstep(.02,.2,y);
 vec3 c=mix(hor,mid,smoothstep(0.,.2,k)); c=mix(c,top,smoothstep(.14,.62,k));
 float s=dot(v,sunDir); float an=atan(v.y-sunDir.y,v.x-sunDir.x);
 c+=sun*(pow(max(s,0.),18.)*.16+pow(max(s,0.),90.)*.25)*(1.-night*.5);
 float ray=smoothstep(.1,.9,sin(an*14.+t*.12)*.5+.5)*smoothstep(.72,1.,s); c+=sun*ray*.12*gold;
 float disc=smoothstep(.9982-gold*.0032,.9984-gold*.0032,s); c=mix(c,mix(vec3(1.,.97,.8),vec3(1.,.86,.5),gold)*1.5,disc);
 if(night>.01){ vec2 q=vec2(atan(v.x,-v.z),asin(v.y))*42.; vec2 i=floor(q); vec2 o=h22(i)*.7+.15; float r=h21(i+3.); float tw=.6+.4*sin(t*(1.+r*3.)+r*40.);
  float st=smoothstep(.10*r+.02,0.,length(fract(q)-o))*step(.45,r)*tw; float mw=smoothstep(.34,0.,abs(v.x*.6+v.y*.55-.38+(vn(v.xy*6.)-.5)*.25));
  vec2 q2=q*2.6; vec2 j=floor(q2); float st2=smoothstep(.16,0.,length(fract(q2)-h22(j)*.7-.15))*step(.55,h21(j+9.));
  c+=(vec3(.9,.95,1.)*st*1.4+vec3(.35,.4,.75)*mw*(.12+.25*vn(v.xy*14.))+vec3(.8,.85,1.)*st2*mw)*night*smoothstep(.02,.2,v.y)*(1.-disc); }
 gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
}` });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2600, 32, 20), m); dome.renderOrder = -10; dome.frustumCulled = false; this.follow.add(dome);
  }
  clouds() { // 入道雲:トゥーン塗りの球の塊
    const r = rng(77), parts = []; const g = new THREE.IcosahedronGeometry(1, 3);
    const tower = (a, R, size, tall) => {
      const X = Math.sin(a) * R, Z = -Math.cos(a) * R, tx = Math.cos(a), tz = Math.sin(a);
      for (let i = 0; i < 17; i++) { const h = Math.pow(r(), .8), w = (1 - h * .72) * size * 1.5, o = (r() * 2 - 1) * w, k = size * (.3 + .3 * r()) * (1 - h * .35);
        parts.push([X + tx * o, h * tall + k * .1, Z + tz * o, k]); }
    };
    tower(-.42, 1900, 210, 540); tower(-.08, 2150, 150, 260); tower(.36, 2050, 230, 640); tower(.78, 1900, 170, 380); tower(-.95, 1950, 190, 470);
    for (let i = 0; i < 9; i++) tower(1.3 + i * .44, 2000, 130 + r() * 90, 200 + r() * 330);
    const puff = (a, R, y, k) => { for (let i = 0; i < 6; i++) parts.push([Math.sin(a) * R + (i - 2.5) * k * .75, y + (r() - .3) * k * .35, -Math.cos(a) * R + r() * 60, k * (.45 + .45 * Math.sin((i + .5) / 6 * Math.PI)) * .8, .55]); };
    for (let i = 0; i < 13; i++) puff(i * .49 + r() * .3, 1100 + r() * 500, 430 + r() * 330, 50 + r() * 60);
    const m = new THREE.ShaderMaterial({ uniforms: { ...U, ...this.u },
      vertexShader: 'varying vec3 n,p; void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); p=w.xyz; n=normalize(mat3(instanceMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `uniform vec3 cl,cs,hor,sunDir,sun; uniform float gold; varying vec3 n,p; ${GLSL_NOISE}
void main(){ vec3 N=normalize(n); vec3 L=normalize(sunDir+vec3(0.,.45,0.)); float d=dot(N,L)+(vn(p.xy*.03)-.5)*.22; vec3 v=normalize(cameraPosition-p);
 vec3 c=mix(cs,cl,smoothstep(-.02,.06,d-.05)*.75+smoothstep(-.02,.05,d-.5)*.25); c+=sun*gold*.35*smoothstep(.6,.75,1.-dot(N,v))*smoothstep(.2,1.,dot(-v,sunDir));
 c=mix(hor,c,smoothstep(-40.,190.,p.y)*.93); gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
}` });
    const im = new THREE.InstancedMesh(g, m, parts.length), o = new THREE.Object3D();
    parts.forEach((p, i) => { o.position.set(p[0], p[1], p[2]); o.scale.set(p[3], p[3] * (p[4] || .9), p[3]); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    im.frustumCulled = false; this.cloud = im; this.follow.add(im);
  }
  water(scene) {
    // 水深マップ:横 -460..460 m × 縦 -300..6900 m
    const W = 256, H = 1024, D = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const h = landH(lerp(-460, 460, i / (W - 1)), lerp(-300, 6900, j / (H - 1))); D[j * W + i] = Math.max(0, Math.min(255, (-h + 2) / 16 * 255)); }
    const dm = new THREE.DataTexture(D, W, H, THREE.RedFormat); dm.magFilter = dm.minFilter = THREE.LinearFilter; dm.unpackAlignment = 1; dm.needsUpdate = true;
    // 手前ほど細かい格子
    const NX = 150, NZ = 230, pos = [], idx = [];
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const u = i / NX * 2 - 1, v = j / NZ; const x = 70 * u + 1500 * Math.pow(Math.abs(u), 4) * Math.sign(u), z = 45 - 230 * v - 2300 * v ** 5; pos.push(x, 0, z); }
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    this.w = { bw: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, dm: { value: dm }, pl: { value: new THREE.Vector4() }, kt: { value: new THREE.Vector4() } };
    const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U, ...this.u, ...this.w },
      vertexShader: `varying vec3 w; varying float D; ${GLSL_WAVE}
void main(){ vec4 p=modelMatrix*vec4(position,1.); float f; D=distance(p.xz,cameraPosition.xz); p.y+=waveH(p.xz,f)*smoothstep(900.,260.,D); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }`,
      fragmentShader: `uniform vec3 top,mid,hor,deep,sea,shal,sun,shade,sunDir; uniform float night,gold; uniform sampler2D dm; uniform vec4 pl,kt; varying vec3 w; varying float D;
${GLSL_WAVE}${GLSL_NOISE}${GLSL_CX}${FOG}
float web(vec2 p){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 o=.5+.42*sin(t*.9+6.28*h22(i+g)); float d=length(g+o-f); if(d<a){b=a;a=d;}else b=min(b,d);} return b-a; }
void main(){ vec2 p=w.xz; float foam,f2; float h=waveH(p,foam);
 float e=.35+D*.01; vec3 N=normalize(vec3(h-waveH(p+vec2(e,0.),f2),e,h-waveH(p+vec2(0.,e),f2)));
 vec3 V=normalize(cameraPosition-w); float s=-p.y; float lat=p.x-cx(s);
 float dep=texture2D(dm,vec2((lat+460.)/920.,(s+300.)/7200.)).r*16.-2.;
 if(abs(lat)>455.) dep=14.;
 float n1=vn(p*.035),n2=vn(p*.16+t*.12); float dd=dep+(n1-.5)*4.*smoothstep(.6,4.,dep)+(n2-.5)*.9;
 // 水深で色を段塗り
 float k=1.-exp(-max(dd,0.)/6.); float q=k*6.; k=(floor(q)+smoothstep(.42,.58,fract(q)))/6.;
 vec3 c=k<.45?mix(shal,sea,k/.45):mix(sea,deep,(k-.45)/.55);
 float coral=smoothstep(.60,.64,vn(p*.055+30.))*smoothstep(1.2,2.5,dep)*smoothstep(11.,7.,dep); c=mix(c,mix(sea,deep,.55)*.88,coral*.55);
 float near=smoothstep(170.,30.,D);
 // 波の明暗
 float l=dot(N,normalize(sunDir+vec3(0.,.4,0.))); c*=mix(.84,1.,smoothstep(.80,.83,l+(n2-.5)*.07)); c*=1.+.09*smoothstep(.90,.92,l+(n2-.5)*.05);
 c=mix(c,mix(sea,shal,.55),smoothstep(.35,.42,h+(n2-.5)*.3)*.4+smoothstep(1.2,3.2,h)*.42);
 // 網目模様(コースティクス)
 vec2 wp=p+vec2(vn(p*.33+t*.25),vn(p*.33+20.-t*.2))*3.4+vec2(n2,n1)*2.; float cw=web(wp*.24); float cw2=web(wp*.55+t*.1); cw+=(vn(p*.21-t*.15)-.35)*.16; cw2+=(n2-.4)*.12;
 float sh=smoothstep(9.,1.,dep); c+=mix(shal,vec3(1.),.35)*(smoothstep(.10,.05,cw)*(.17+.3*sh)*near+smoothstep(.08,.02,cw2)*.2*sh*smoothstep(60.,15.,D))*mix(1.,.6,night);
 // 空の映り込み
 float fr=pow(1.-max(dot(N,V),0.),4.); vec3 R=reflect(-V,N); vec3 sk=mix(mid,top,smoothstep(.05,.5,R.y)); fr=smoothstep(.1,.9,fr); c=mix(c,sk,fr*(.32+.3*gold));
 // きらめき
 vec3 Nn=normalize(N+vec3(vn(p*vec2(.7,.5)+t*.9)-.5,0.,vn(p*vec2(.6,.8)-t*.8+9.)-.5)*(.5-.25*smoothstep(50.,500.,D)));
 float sp=dot(reflect(-sunDir,Nn),V); float path=smoothstep(.93,.96,sp)*.35+smoothstep(.975,.985,sp); c=mix(c,sun*1.35,path*(.5+.5*max(gold,night*.7))*.85);
 float tw=vn(p*1.6+vec2(t*1.1,-t)); c+=vec3(1.)*smoothstep(.93,.96,tw*(.86+.2*l))*smoothstep(90.,20.,D)*.8;
 // 泡:大波の頭、岸辺、白波
 float fn=vn(p*.9+vec2(0.,t*1.2))*.6+vn(p*2.3)*.4; vec3 fc=mix(vec3(1.),vec3(.55,.95,1.),night*.8)*mix(vec3(1.),sun,.35)*mix(1.,.86,night);
 float F=smoothstep(.02,.08,foam-fn*.95);
 float cap=smoothstep(.46,.5,h-fn*.35+(n1-.5)*.35)*step(h,1.2)*smoothstep(260.,80.,D); F=max(F,cap*.85);
 float ph=dep*.95+t*.55+n1*1.5; float band=smoothstep(.80,.86,fract(ph))*smoothstep(2.6,.4,dep)*step(fn*.9,.62); F=max(F,band); F=max(F,smoothstep(.42,.3,dep+(fn-.5)*.5));
 fc*=mix(vec3(.72,.88,1.),vec3(1.),smoothstep(.36,.44,vn(p*vec2(.55,.28)+vec2(0.,t*.8))+foam*.12)); c=mix(c,fc,F);
 // 夜光虫
 c+=vec3(.05,.75,1.)*night*(smoothstep(.1,.02,cw)*.28*near+smoothstep(16.,0.,distance(p,pl.xy))*.22);
 // ライダーとカイトの影
 float sr=1.1+pl.z*.09; float s1=smoothstep(sr,sr-.25,length((p-pl.xy)*vec2(1.,.7))); float s2=smoothstep(2.6,2.3,length((p-kt.xy)*vec2(.8,1.7)));
 c*=1.-(s1*.42+s2*.24)*(1.-night*.4);
 gl_FragColor=vec4(fogc(c,D,.62),1.);
 #include <colorspace_fragment>
}` });
    this.sea = new THREE.Mesh(g, m); this.sea.frustumCulled = false; scene.add(this.sea);
  }
  palette(s) {
    let i = 0; while (i < PAL.length - 2 && s > PAL[i + 1].s) i++;
    const a = PAL[i], b = PAL[i + 1], k = smooth(a.s, b.s, s);
    for (const n of ['top', 'mid', 'deep', 'sea', 'shal', 'cl', 'cs']) this.u[n].value.lerpColors(a[n], b[n], k);
    for (const n of ['sun', 'shade', 'hor']) U[n].value.lerpColors(a[n], b[n], k);
    U.sunDir.value.lerpVectors(a.dir, b.dir, k).normalize(); U.night.value = lerp(a.night, b.night, k); this.u.gold.value = lerp(a.gold, b.gold, k);
  }
  update(t, s, x, cam) {
    U.t.value = t; this.palette(s); this.follow.position.set(cam.position.x, 0, cam.position.z); this.cloud.rotation.y = -t * .0012;
    this.sea.position.set(x, 0, -s);
    this.w.bw.value.forEach((v, i) => { const w = BIG[i]; if (w) v.set(w.x, w.z, w.w, w.amp); else v.set(0, 0, 1, 0); });
  }
}
