// 街の生成: 道路、歩道、ビル、看板、街路樹、信号、電柱、塔
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { P, RH, N, EDGE, LAND, LAMP, U, NOISE, rng, std, Builder } from './common.js';
import { LAYER } from './textures.js';
import { facadeMaterial } from './facade.js';
import * as S from './signs.js';

export const collide = { boxes: [], circles: [] };
export const groundY = (x, z) => {
  const f = (v) => Math.abs(v - Math.max(-N, Math.min(N, Math.round(v / P))) * P);
  const d = Math.min(f(x), f(z)) - RH;
  return .15 * Math.min(1, Math.max(0, d / .12));
};

const ROAD = /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray uTex; uniform float uWet,uRefOn,uTime; uniform sampler2D uRef; uniform vec2 uRes;
float gW,gP,gMark; vec3 gA; vec2 gN; float gR;
float ln(float d,float w,float f){return clamp((w-d)/f+.5,0.,1.);}
// a: 道路中心からの横距離, l: 交差点中心からの距離(符号つき), y: 進行方向の座標
vec2 marks(float a,float l,float y,float side,vec2 f){
  float al=abs(l),aa=abs(a),w=0.,ye=0.;
  float zeb=step(aa,6.4)*ln(abs(al-10.5),2.,f.y)*smoothstep(.5+f.x,.5-f.x,abs(fract(a/.9)-.5)*2.);
  zeb=mix(zeb,ln(abs(al-10.5),2.,f.y)*.5,smoothstep(.2,.6,f.x));
  float stop=step(0.,side)*step(.2,aa)*step(aa,6.4)*ln(abs(al-14.7),.225,f.y);
  float on=step(14.5,al);
  ye=on*ln(aa,.075,f.x);
  float dash=al<27.?1.:clamp((abs(fract(y/9.333)-.5)-.22)/(f.y/9.333)+.5,0.,1.);
  w=on*ln(abs(aa-3.3),.07,f.x)*dash; w=max(w,step(8.3,al)*ln(abs(aa-6.5),.07,f.x));
  return vec2(max(max(w,zeb),stop),ye);
}
void road(){
  vec3 w=cameraPosition+vWV; vec2 p=w.xz, f=max(fwidth(p),vec2(1e-3));
  vec2 c=clamp(floor(p/${P}.+.5),-${N}.,${N}.)*${P}., r=p-c; vec2 ar=abs(r);
  bool v=ar.x<${RH}., h=ar.y<${RH}.;
  vec4 t=texture(uTex,vec3(p/3.1,${LAYER.asphalt})), t2=texture(uTex,vec3(p.yx/11.7+.3,${LAYER.asphalt}));
  float big=fbm(p*.16), mid=fbm(p*.9+7.);
  float lat=v?ar.x:ar.y; float track=(v&&h)?.3:max(exp(-pow((abs(abs(lat-1.75)-.75))*3.,2.)),exp(-pow((abs(abs(lat-5.)-.75))*3.,2.)));
  gA=vec3(.15,.147,.15)*t.b*(.55+.6*t2.b)*mix(.8,1.18,big)*(1.-.12*track);
  // 補修跡
  vec2 cell=floor(p/vec2(7.,13.)); float pt=step(.86,h21(cell))*step(.12,min(fract(p.x/7.),1.-fract(p.x/7.)))*step(.2,min(fract(p.y/13.),1.-fract(p.y/13.))); gA*=1.-.28*pt;
  float cr=abs(fbm(p*.8)-.5); gA*=mix(.74,1.,smoothstep(.0,.005+f.x*.3,cr+step(big,.60)));
  vec2 m=vec2(0); if(v&&!h) m=marks(r.x,r.y,p.y,-r.x*r.y,f.xy); else if(h&&!v) m=marks(r.y,r.x,p.x,r.x*r.y,f.yx);
  float wear=smoothstep(.22,.62,t.b*.55+mid*.6)*(1.-.25*track); gMark=max(m.x,m.y)*wear;
  gA=mix(gA,vec3(.62,.61,.58)*(.7+.35*t.b),m.x*wear); gA=mix(gA,vec3(.62,.36,.05)*(.7+.35*t.b),m.y*wear);
  float edge=smoothstep(4.6,7.,lat)*(v&&h?0.:1.);
  float lo=fbm(p*vec2(.21,.23)+3.3)+.12*(mid-.5)+edge*.14+.05*track;
  gP=smoothstep(.66-.17*uWet,.72-.17*uWet,lo)*step(.02,uWet); gW=uWet*mix(.55,1.,smoothstep(.3,.6,lo));
  gA*=mix(1.,.6,gW); gA=mix(gA,gA*.6,gP);
  gN=(t.rg*2.-1.)*(1.-gP)*mix(1.,.55,uWet)*exp(-max(f.x,f.y)*5.);
  gR=mix(mix(t.a,.52,gW),.07,gP);
}`;

function roadMaterial() {
  return std({ roughness: 1, metalness: 0 }, {
    fPars: NOISE + ROAD,
    after: {
      color_fragment: 'road(); diffuseColor.rgb=gA;',
      roughnessmap_fragment: 'roughnessFactor=gR;',
      normal_fragment_maps: 'normal=normalize((viewMatrix*vec4(gN.x*.8,1.,gN.y*.8,0.)).xyz);',
    },
    before: {
      opaque_fragment: /* glsl */`
if(uRefOn>.5){ vec3 V=normalize(vWV); float c=clamp(-V.y,0.,1.); float F=.02+.98*pow(1.-c,5.);
  vec2 uv=vec2(gl_FragCoord.x/uRes.x,1.-gl_FragCoord.y/uRes.y); float D=length(vWV);
  uv+=gN*vec2(.05,.11)*(1.-gP); float sp=mix(.075,.0025,gP)*mix(1.,.45,smoothstep(4.,60.,D)), j=h21(gl_FragCoord.xy+fract(uTime)*61.);
  vec3 s=vec3(0); float ws=0.; for(int i=0;i<7;i++){ float o=(float(i)+j)/7.*2.-1.; float g=exp(-o*o*2.); s+=min(textureLod(uRef,uv+vec2(o*sp*.12,o*sp),mix(2.6,.3,gP)).rgb,vec3(14.))*g; ws+=g; }
  s/=ws; float k=mix(gW*.62,1.,gP)*(1.-.45*gMark*(1.-gP)); outgoingLight=mix(outgoingLight,s,clamp(F*1.25,0.,1.)*k);
}`,
    },
  });
}

function walkMaterial() {
  return std({ roughness: 1, vertexColors: true }, {
    vPars: 'varying vec3 vNw;', vMain: 'vNw=normal;',
    fPars: NOISE + `precision highp sampler2DArray; uniform sampler2DArray uTex; uniform float uWet; varying vec3 vNw; vec4 gT; float gY; vec3 gA; uniform float uLit,uGlow;
void walk(){ vec3 w=cameraPosition+vWV; vec2 p=w.xz; bool top=vNw.y>.5; float f=max(fwidth(p.x),fwidth(p.y));
  vec2 c=clamp(floor(p/${P}.+.5),-${N}.,${N}.)*${P}.; vec2 q=abs(p-c)-${RH}.; float e=min(q.x,q.y); gY=top&&e>0.?exp(-abs(4.6-e)*.55)*(.45+.8*vn(vec2((q.x<q.y?p.y:p.x)*.2,31.))):0.;
  if(top&&e<.2) gT=texture(uTex,vec3(p/3.,${LAYER.concrete}))*vec4(1,1,1.0,1); else if(top) gT=texture(uTex,vec3(p/2.4,${LAYER.paver})); else gT=texture(uTex,vec3(vec2(p.x+p.y,w.y)/2.,${LAYER.concrete}));
  float n=fbm(p*.5); gA=(top&&e>=.2?mix(vec3(.30,.255,.225),vec3(.27,.27,.28),step(.5,fract((p.x+p.y)/9.6))):vec3(.36,.35,.33))*gT.b*mix(.7,1.15,n);
  if(top&&abs(e-1.75)<.15){ vec2 k=fract(p/.06)-.5; gA=vec3(.62,.40,.05)*(mix(.72+.5*smoothstep(.42,.25,length(k)),.95,smoothstep(.01,.03,f)))*mix(.7,1.1,n); }
  float wet=uWet*smoothstep(.25,.7,n+.15); gA*=1.-.42*wet; gT.a=mix(gT.a,.3,wet*.8); }`,
    after: {
      color_fragment: 'walk(); diffuseColor.rgb=gA;', roughnessmap_fragment: 'roughnessFactor=gT.a;', emissivemap_fragment: 'totalEmissiveRadiance+=gA*vec3(1.,.84,.64)*gY*uGlow*uLit*1.5;',
      normal_fragment_maps: 'if(vNw.y>.5){vec2 k=(gT.rg*2.-1.)*exp(-length(vWV)*.03);normal=normalize((viewMatrix*vec4(k.x,1.,k.y,0.)).xyz);}',
    },
  });
}

// 頂点カラー + コンクリートの質感
export const miscMaterial = (o = {}) => std({ vertexColors: true, roughness: .8, ...o }, {
  vPars: 'varying vec3 vNw;', vMain: `vNw=normal;`,
  fPars: `precision highp sampler2DArray; uniform sampler2DArray uTex; varying vec3 vNw; vec4 gT;`,
  after: {
    color_fragment: `{vec3 w=cameraPosition+vWV,a=abs(vNw);vec2 u=a.y>.6?w.xz:(a.x>.6?w.zy:w.xy);gT=texture(uTex,vec3(u/2.7,${LAYER.stucco}));diffuseColor.rgb*=gT.b;}`,
  },
});

const FACE = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const bits = [1, 2, 16, 32];

export function buildCity(scene, q, aniso) {
  const R = rng(1964), pick = (a) => a[Math.floor(R() * a.length)], rr = (a, b) => a + (b - a) * R();
  const walls = new Builder({ aF: 4, aS: 4 }), misc = new Builder(), sign = new Builder(), decal = new Builder();
  const add = (g, m, o = {}) => { const k = new THREE.Mesh(g, m); k.castShadow = o.cast ?? true; k.receiveShadow = true; if (o.ground) k.layers.set(1); k.matrixAutoUpdate = false; scene.add(k); return k; };
  const BLACK = S.uvBlack();

  // --- 路面と歩道 ---
  const road = add(new THREE.PlaneGeometry(2 * EDGE + 40, 2 * EDGE + 40).rotateX(-Math.PI / 2), roadMaterial(), { cast: false, ground: true });
  const slabs = [], slab = (x, z, w, d, r) => {
    const s = new THREE.Shape(), a = w / 2, b = d / 2;
    s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.absarc(a - r, -b + r, r, -Math.PI / 2, 0); s.lineTo(a, b - r); s.absarc(a - r, b - r, r, 0, Math.PI / 2); s.lineTo(-a + r, b); s.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI); s.lineTo(-a, -b + r); s.absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5);
    const g = new THREE.ExtrudeGeometry(s, { depth: .15, bevelEnabled: false, curveSegments: 6 }); g.rotateX(-Math.PI / 2); g.translate(x, 0, z);
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3)); slabs.push(g);
  };
  const O = EDGE + RH, W = 330;
  for (let i = -N; i < N; i++) for (let j = -N; j < N; j++) slab((i + .5) * P, (j + .5) * P, P - 2 * RH, P - 2 * RH, 3.5);
  slab(0, -(O + W / 2), 2 * (O + W), W, 1); slab(0, O + W / 2, 2 * (O + W), W, 1); slab(-(O + W / 2), 0, W, 2 * O, .01); slab(O + W / 2, 0, W, 2 * O, .01);
  add(mergeGeometries(slabs), walkMaterial(), { cast: false, ground: true });

  // --- ビル ---
  const TINT = { 0: [[.55, .62, .66], [.42, .5, .55], [.6, .58, .52], [.35, .4, .46]], 1: [[.78, .7, .58], [.62, .40, .28], [.70, .66, .60], [.55, .34, .26], [.82, .78, .70]], 2: [[.86, .82, .74], [.80, .72, .62], [.74, .76, .76], [.88, .84, .80]], 3: [[.80, .78, .74], [.62, .60, .57], [.72, .62, .50], [.50, .47, .45]] };
  const wall = (x, y, z, sx, sy, sz, tint, seed, st, bay, fh) => {
    const x0 = x - sx / 2, x1 = x + sx / 2, z0 = z - sz / 2, z1 = z + sz / 2, y1 = y + sy;
    const f = (a, b, n, w) => walls.quad([a[0], y, a[1]], [b[0], y, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], n, tint, undefined, { aF: [[0, 0, w, sy], [w, 0, w, sy], [w, sy, w, sy], [0, sy, w, sy]], aS_: [seed, st, bay, fh] });
    f([x1, z1], [x1, z0], [1, 0, 0], sz); f([x0, z0], [x0, z1], [-1, 0, 0], sz); f([x0, z1], [x1, z1], [0, 0, 1], sx); f([x1, z0], [x0, z0], [0, 0, -1], sx);
  };
  // 面 d に沿ったローカル座標 (u:横, y, o:外向き) で箱を置く
  const on = (b, d, bld, u, y, o, su, sy, so, col) => { // 細い縦棒は上下の面を省く
    const [nx, nz] = FACE[d], half = nx ? bld.sx / 2 : bld.sz / 2; const cx = bld.x + nx * (half + o) + (nz ? u : 0), cz = bld.z + nz * (half + o) + (nx ? u : 0);
    b.box(cx, y, cz, nx ? so : su, sy, nx ? su : so, col, su < .05 ? 51 : 63); return [cx, cz];
  };
  const panel = (d, bld, u, y, o, su, sy, so, uv) => { // 看板: 正面と側面
    const [nx, nz] = FACE[d], half = nx ? bld.sx / 2 : bld.sz / 2, cx = bld.x + nx * (half + o) + (nz ? u : 0), cz = bld.z + nz * (half + o) + (nx ? u : 0);
    const s = [nx ? so : su, sy, nx ? su : so]; signBox(cx, y, cz, s, uv, su > so ? d : -1, nx);
  };
  const signBox = (cx, cy, cz, [sx, sy, sz], uv, d, nx) => { // d>=0: その面だけ, d=-1: 袖看板 (両面)
    const show = d >= 0 ? bits[d] : (nx ? 48 : 3);
    const st = sign.idx.length; sign.box(cx, cy, cz, sx, sy, sz, [1, 1, 1]);
    [1, 2, 4, 8, 16, 32].forEach((b, k) => { const o = (st / 6 + k) * 8, src = (show & b) ? uv : BLACK; for (let i = 0; i < 8; i++) sign.uv[o + i] = src[i]; });
  };
  let nb = 0;
  function building(x, z, sx, sz, fronts, h) {
    const seed = ++nb * 1.37, st = h > 46 ? pick([0, 0, 3]) : pick([0, 1, 1, 2, 2, 3, 3]), fh = st === 2 ? 2.95 : 3.5, gh = st === 0 ? 5 : 4.2;
    const fl = Math.max(2, Math.round((h - gh) / fh)); h = gh + fl * fh + 1.1;
    const tint = pick(TINT[st]).map((c) => c * rr(.85, 1.08)), bay = st === 0 ? rr(1.3, 1.9) : st === 1 ? rr(2.2, 3.1) : st === 2 ? rr(3.4, 4.4) : rr(3, 4);
    const b = { x, z, sx, sz, h };
    wall(x, .15, z, sx, h, sz, tint, seed, st, bay, fh);
    misc.box(x, h + .1, z, sx - .1, .1, sz - .1, [.32, .31, .3], 4);
    collide.boxes.push({ x0: x - sx / 2, x1: x + sx / 2, z0: z - sz / 2, z1: z + sz / 2, h });
    const c1 = tint.map((c) => c * .82), dk = [.12, .12, .125], top = h + .15;
    // 笠木と塔屋
    for (let d = 0; d < 4; d++) { const w = d < 2 ? sz : sx; on(misc, d, b, 0, top - .12, 0, w + .3, .26, .34, c1); }
    const px = x + rr(-.2, .2) * sx, pz = z + rr(-.2, .2) * sz; misc.box(px, top + 1.5, pz, 4.5, 3, 5.5, c1, 55);
    if (R() < .4) { misc.box(px, top + 4.3, pz, 2.2, 1.8, 2.2, [.62, .64, .63], 63); for (const a of [-1, 1]) for (const e of [-1, 1]) misc.box(px + a, top + 3.2, pz + e, .12, .6, .12, dk, 51); }
    for (let i = 0; i < 4; i++) misc.box(x + rr(-.42, .42) * sx, top + .55, z + rr(-.42, .42) * sz, rr(1, 2.2), 1.1, rr(.8, 1.4), [.55, .56, .55], 55);
    if (R() < .5) misc.box(px + 1.6, top + 6, pz + 1, .07, 7, .07, [.4, .4, .4], 51);
    for (const d of fronts) {
      const w = d < 2 ? sz : sx, y0 = gh + .15;
      if (st === 0) { const n = Math.floor(w / bay / 2); for (let i = 0; i <= n; i++) on(misc, d, b, -w / 2 + i * w / n, y0 + (h - gh) / 2, .09, .09, h - gh - .3, .2, tint.map((c) => c * .5)); }
      if (st === 3) for (let i = 0; i <= fl; i++) on(misc, d, b, 0, y0 + i * fh + .02, .14, w + .28, .16, .3, tint);
      if (st === 1) { const k = R() < .5; for (let i = 0; i <= fl; i += k ? 1 : fl) on(misc, d, b, 0, y0 + i * fh, .07, w + .14, .22, .16, c1); if (R() < .5) { const n = Math.round(w / bay); for (let i = 0; i <= n; i++) on(misc, d, b, -w / 2 + .25 + i * (w - .5) / n, y0 + (h - gh) / 2, .06, .42, h - gh, .14, tint); } }
      if (st === 2) { const bw = w - 1.4, bars = R() < .45; for (let i = 0; i < fl; i++) {
        const y = y0 + i * fh; on(misc, d, b, 0, y, .65, bw, .16, 1.3, c1);
        if (bars) { on(misc, d, b, 0, y + 1.12, 1.24, bw, .06, .06, dk); for (let k = -bw / 2; k < bw / 2; k += .36) on(misc, d, b, k, y + .6, 1.24, .028, 1.05, .028, dk); } else on(misc, d, b, 0, y + .6, 1.25, bw, 1.06, .08, tint);
        const n = Math.max(1, Math.floor((w - 1.4) / bay)); for (let k = 0; k <= n; k++) on(misc, d, b, -bw / 2 + k * bw / n, y + fh / 2, .62, .07, fh - .1, 1.2, c1);
        for (let k = 0; k < n; k++) if (R() < .55) on(misc, d, b, -bw / 2 + (k + .82) * bw / n, y + .42, .45, .75, .62, .3, [.72, .72, .68]);
      } }
      // 店の帯看板・袖看板・庇
      const n = Math.max(1, Math.floor(w / 5)), cw = w / n;
      for (let i = 0; i < n; i++) if (st !== 0 ? R() < .85 : R() < .3) {
        const u = -w / 2 + (i + .5) * cw; panel(d, b, u, gh - .42, .1, Math.min(cw - .5, 4), .82, .2, S.uvH(Math.floor(R() * 24)));
        if (R() < .5) { const c = pick([[.5, .08, .06], [.06, .26, .2], [.62, .5, .3], [.08, .14, .32]]); on(misc, d, b, u, gh - 1.02, .62, cw - .5, .05, 1.25, c); on(misc, d, b, u, gh - 1.14, 1.23, cw - .5, .24, .03, c); }
      }
      if (st !== 0) { const m = Math.floor(rr(1, 4.4)); let y = gh + 2.6; const u = (R() < .5 ? -1 : 1) * (w / 2 - .5); for (let i = 0; i < m && y + 2.4 < h; i++) { const sy = rr(2.6, 4.2); panel(d, b, u, y + sy / 2 - 1.4, st === 2 ? 1.95 : .95, .24, sy, sy / 4 + .05, S.uvV(Math.floor(R() * 32))); on(misc, d, b, u, y + sy / 2 - 1.4, .4, .08, .08, .9, dk); y += sy + .25; } }
      if (h < 30 && R() < .35) { const bw = Math.min(w * .8, 11); panel(d, b, 0, top + 2.5, -.6, bw, bw / 4, .3, S.uvH(Math.floor(R() * 24))); for (const k of [-.35, 0, .35]) on(misc, d, b, k * bw, top + 1.4, -1, .12, 2.8, .12, dk); }
      if (R() < .55) vend.push([d, b, rr(-.4, .4) * w]);
    }
  }
  const vend = [];
  const tall = (x, z) => { const d = Math.hypot(x, z); return R() < .16 && d < 150 ? rr(48, 82) : rr(14, 20) + R() * R() * 34; };
  const park = (i, j) => i === 0 && j === 0;
  for (let i = -N; i < N; i++) for (let j = -N; j < N; j++) {
    if (park(i, j)) continue;
    const cx = (i + .5) * P, cz = (j + .5) * P;
    for (const s of [-1, 1]) {
      let u = -LAND; const lots = []; while (u < LAND - .1) { let w = rr(11, 20); if (LAND - u - w < 10) w = LAND - u; lots.push([u, w]); u += w; }
      lots.forEach(([a, w], k) => { const f = [s > 0 ? 2 : 3]; if (k === 0) f.push(1); if (k === lots.length - 1) f.push(0); const g = .35, dep = rr(24, 28); building(cx + a + w / 2, cz + s * (LAND - dep / 2), w - g, dep, f, tall(cx, cz)); });
    }
  }
  // 外周の街並み (正面だけ作り込む)。北の軸線は塔が見えるように空ける
  for (let d = 0; d < 4; d++) {
    const [nx, nz] = FACE[d]; let u = -O - 30;
    while (u < O + 30) { const w = rr(13, 22), m = u + w / 2, dep = 26, k = O + 4.5 + dep / 2; if (!(d === 3 && Math.abs(m) < 26)) building(nx ? nx * k : m, nx ? m : nz * k, nx ? dep : w - .4, nx ? w - .4 : dep, [d ^ 1], rr(16, 26) + R() * R() * 40); u += w; }
  }
  // 遠景
  for (let i = 0; i < 150; i++) { const a = R() * 6.283, d = rr(268, 470), x = Math.sin(a) * d, z = -Math.cos(a) * d; if (Math.abs(x) < 34 && z < 0) continue; if (Math.max(Math.abs(x), Math.abs(z)) < 232) continue; const h = rr(28, 60) + R() * R() * 90; wall(x, 0, z, rr(18, 34), h, rr(18, 34), pick(TINT[3]), i + 500.3, pick([0, 1, 3]), rr(1.6, 3), 3.5); }

  const facade = facadeMaterial(); add(walls.build(), facade);

  // --- 路面のデカール ---
  const dq = (x, z, w, l, uv, r) => { const c = Math.cos(r), s = Math.sin(r), v = (a, b) => [x + a * c + b * s, .012, z - a * s + b * c]; decal.quad(v(-w / 2, l / 2), v(w / 2, l / 2), v(w / 2, -l / 2), v(-w / 2, -l / 2), [0, 1, 0], [1, 1, 1], uv); };
  for (let i = -N; i <= N; i++) for (let k = -N; k < N; k++) for (const s of [-1, 1]) {
    const c = i * P, m = (k + .5) * P, off = 5;
    if (R() < .6) { dq(c - s * off, m + s * 14, 1.5, 4.6, S.uv40(), s > 0 ? 0 : Math.PI); }
    if (R() < .6) { dq(m + s * 14, c + s * off, 1.5, 4.6, S.uv40(), s > 0 ? Math.PI / 2 : -Math.PI / 2); }
    if (R() < .7) dq(c + s * rr(1, 5), m + rr(-24, 24), .66, .66, S.uvHole(), R() * 6);
    if (R() < .7) dq(m + rr(-24, 24), c + s * rr(1, 5), .66, .66, S.uvHole(), R() * 6);
  }

  // --- 自販機 ---
  for (const [d, b, u] of vend) { const [nx, nz] = FACE[d], half = nx ? b.sx / 2 : b.sz / 2; signBox(b.x + nx * (half + .45) + (nz ? u : 0), 1.1, b.z + nz * (half + .45) + (nx ? u : 0), [nx ? .75 : 1, 1.85, nx ? 1 : .75], S.uvVend(Math.floor(R() * 3)), d, nx); }

  // --- 街灯・信号・電柱・植栽 (インスタンス) ---
  const cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n).translate(0, h / 2, 0);
  const inst = (g, m, list, o = {}) => { const k = new THREE.InstancedMesh(g, m, list.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0); list.forEach(([x, y, z, r = 0, s = 1], i) => k.setMatrixAt(i, M.compose(new THREE.Vector3(x, y, z), Q.setFromAxisAngle(Y, r), new THREE.Vector3(s, s, s)))); k.castShadow = o.cast ?? true; k.receiveShadow = true; k.frustumCulled = false; scene.add(k); return k; };
  const pole = std({ color: 0x3a4440, roughness: .45, metalness: .6 }), galv = std({ color: 0x8c9090, roughness: .5, metalness: .55 });
  const lamps = [], trees = [], polesL = [], fence = [];
  const kerb = (fn) => { for (let i = -N; i <= N; i++) for (const s of [-1, 1]) for (let ax = 0; ax < 2; ax++) fn(i, s, ax, (a, b) => ax ? [b, i * P + s * a] : [i * P + s * a, b], ax ? (s > 0 ? Math.PI / 2 : -Math.PI / 2) : (s > 0 ? Math.PI : 0)); };
  kerb((i, s, ax, at, rot) => {
    for (let t = -EDGE + 14; t < EDGE; t += LAMP) {
      const [x, z] = at(RH + .6, t); lamps.push([x, .15, z, rot]); collide.circles.push({ x, z, r: .16 });
    }
    for (let k = -N; k < N; k++) for (const o of [21, 28, 35, 49, 56, 63]) {
      const t = k * P + o, [x, z] = at(RH + .75, t); const wires = !ax && Math.abs(i) === 1 && s > 0;
      if (wires) { if (o === 28 || o === 56) { polesL.push([...at(RH + .7, t), t, i]); collide.circles.push({ x, z, r: .2 }); } }
      else if (R() < .93) { trees.push([x, .15, z, R() * 6, rr(.8, 1.12)]); collide.circles.push({ x, z, r: .22 }); }
      if (o !== 28 && o !== 56) fence.push([...at(RH + .38, t + (o < 42 ? 3.5 : -3.5)), rot]);
    }
  });
  // 公園
  { const cx = P / 2, cz = P / 2; for (let i = 0; i < 46; i++) { const a = i * 2.399, d = 7 + Math.sqrt(i / 46) * 24; const x = cx + Math.max(-29, Math.min(29, Math.cos(a) * d * 1.2)), z = cz + Math.max(-29, Math.min(29, Math.sin(a) * d * 1.2)); trees.push([x, .15, z, a, rr(1, 1.45)]); collide.circles.push({ x, z, r: .3 }); }
    misc.box(cx, .5, cz, 7, .7, 7, [.5, .48, .44]); misc.box(cx, 1.7, cz, 2, 2, 2, [.42, .4, .37]); misc.box(cx, 5, cz, .9, 5, .9, [.52, .5, .46]); collide.boxes.push({ x0: cx - 3.5, x1: cx + 3.5, z0: cz - 3.5, z1: cz + 3.5, h: 7 }); }
  for (let i = 0; i < 14; i++) for (const s of [-1, 1]) trees.push([s * (9 + (i % 2) * 6), .15, -O - 8 - i * 9, i, rr(1, 1.4)]);

  const arm = mergeGeometries([cyl(.06, .1, 7.6), new THREE.CylinderGeometry(.045, .05, 2.1, 6).rotateZ(Math.PI / 2 - .12).translate(.95, 7.62, 0), new THREE.CylinderGeometry(.14, .16, .5, 8).translate(0, .25, 0)]);
  // 街灯の腕は +x が車道側
  inst(arm, pole, lamps);
  inst(new THREE.SphereGeometry(.27, 12, 8).scale(1.5, .42, 1).translate(2, 7.7, 0), pole, lamps, { cast: false });
  const bulb = new THREE.MeshBasicMaterial({ color: 0xffffff });
  inst(new THREE.SphereGeometry(.22, 10, 6).scale(1.5, .4, 1).translate(2, 7.63, 0), bulb, lamps, { cast: false });

  const fg = []; for (const y of [.32, .72]) fg.push(new THREE.CylinderGeometry(.028, .028, 6.4, 6).rotateX(Math.PI / 2).translate(0, y, 0)); for (let k = -1; k <= 1; k++) fg.push(new THREE.CylinderGeometry(.034, .034, .78, 6).translate(0, .39, k * 3));
  inst(mergeGeometries(fg), std({ color: 0xd8d6cc, roughness: .4, metalness: .1 }), fence.map(([x, z, r]) => [x, .15, z, r]));
  for (const [x, z, r] of fence) { const along = Math.abs(Math.cos(r)) > .5; collide.boxes.push({ x0: x - (along ? .08 : 3.2), x1: x + (along ? .08 : 3.2), z0: z - (along ? 3.2 : .08), z1: z + (along ? 3.2 : .08), h: 1, soft: 1 }); }

  // 電柱と電線
  const pg = mergeGeometries([cyl(.13, .19, 11, 10), new THREE.BoxGeometry(1.9, .1, .1).translate(0, 10.2, 0), new THREE.BoxGeometry(1.5, .1, .1).translate(0, 9.3, 0), new THREE.CylinderGeometry(.32, .32, .95, 12).translate(.42, 8, 0), new THREE.BoxGeometry(.3, .5, .22).translate(-.22, 3, 0)]);
  inst(pg, std({ color: 0x77736c, roughness: .85 }), polesL.map(([x, z]) => [x, .15, z]));
  const wp = []; for (const c of [-1, 1]) { const l = polesL.filter((p) => p[3] === c).sort((a, b) => a[1] - b[1]); for (let k = 0; k + 1 < l.length; k++) for (const [o, h] of [[-.85, 10.3], [0, 10.3], [.85, 10.3], [-.6, 9.4], [.6, 9.4], [.2, 7], [.25, 6.7]]) for (let t = 0; t < 10; t++) for (const e of [t / 10, (t + 1) / 10]) wp.push(l[k][0] + o, .15 + h - 1.1 * 4 * e * (1 - e), l[k][1] + (l[k + 1][1] - l[k][1]) * e); }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); const wm = new THREE.LineBasicMaterial({ color: 0x0b0b0c }); wm.onBeforeCompile = (s) => Object.assign(s.uniforms, U); scene.add(new THREE.LineSegments(wg, wm));

  // 銀杏並木
  const tr = [], cr = rng(9); { const t = new THREE.CylinderGeometry(.09, .17, 3.4, 7, 4, true), p = t.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + Math.sin(y * 1.7) * .06); } t.translate(0, 1.7, 0); tr.push(t); for (let i = 0; i < 9; i++) { const l = 1.6 + cr(); tr.push(new THREE.CylinderGeometry(.018, .06, l, 3, 1, true).translate(0, l / 2, 0).rotateZ(.5 + cr() * .5).rotateY(i * 2.4).translate(0, 2.5 + i * .17, 0)); } }
  inst(mergeGeometries(tr), std({ color: 0x4a3f35, roughness: .95 }), trees);
  const lp = [], ln = [], lu = [], li = [], nl = q === 'low' ? 110 : 250; const v3 = () => new THREE.Vector3();
  const clumps = Array.from({ length: 21 }, (_, i) => { const k = i / 20, a = i * 2.399, d = (1.65 * Math.sin(Math.PI * Math.min(1, .2 + k * .8)) + .1) * (.55 + .5 * cr()); return new THREE.Vector3(Math.cos(a) * d, 2.7 + k * 4.9, Math.sin(a) * d); });
  for (let i = 0; i < nl; i++) {
    const g = clumps[i % clumps.length], c = g.clone().add(new THREE.Vector3(cr() - .5, (cr() - .5) * .75, cr() - .5).multiplyScalar(1.55)), y = c.y;
    const n = new THREE.Vector3(c.x, (y - 4.6) * .6 + .5, c.z).normalize(), s = .46 + cr() * .34, t = v3().set(cr() - .5, cr() - .5, cr() - .5).normalize(), e = v3().crossVectors(t, n).normalize(), f = v3().crossVectors(e, t).normalize(); const o = lp.length / 3;
    for (const [p, r] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const w = c.clone().addScaledVector(e, p * s).addScaledVector(f, r * s); lp.push(w.x, w.y, w.z); ln.push(n.x, n.y, n.z); lu.push((p + 1) / 2, (r + 1) / 2); } li.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setAttribute('normal', new THREE.Float32BufferAttribute(ln, 3)); lg.setAttribute('uv', new THREE.Float32BufferAttribute(lu, 2)); lg.setIndex(li);
  const leafT = S.makeLeaves();
  const leaf = std({ map: leafT, alphaTest: .42, side: THREE.DoubleSide, roughness: .75 }, {
    vPars: 'uniform float uTime;', vMain: 'transformed+=vec3(sin(uTime*1.3+position.y*1.7+instanceMatrix[3].x),0.,cos(uTime*1.1+position.x*2.+instanceMatrix[3].z))*.028*(position.y-2.);',
    fPars: 'uniform vec3 uSunCol;',
    after: { map_fragment: 'if(length(vWV)<2.6+1.8*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))) discard;', normal_fragment_begin: 'normal=normalize(vNormal);', emissivemap_fragment: 'totalEmissiveRadiance+=diffuseColor.rgb*uSunCol*(.05+.16*pow(max(dot(normalize(vWV),uSunDir),0.),4.));' },
  });
  const lm = inst(lg, leaf, trees); const tc = new THREE.Color(); trees.forEach((_, i) => lm.setColorAt(i, tc.setHSL(.11 + R() * .07, .45, .50 + R() * .16)));
  lm.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafT, alphaTest: .42 });
  // 落ち葉
  const fall = []; for (const [x, , z] of trees) for (let i = 0; i < (q === 'low' ? 6 : 16); i++) { const a = R() * 6.28, d = Math.abs(R() + R() - 1) * 3.6; const fx = x + Math.cos(a) * d, fz = z + Math.sin(a) * d; fall.push([fx, groundY(fx, fz) + .013, fz, R() * 6, rr(.045, .085)]); }
  const fgm = new THREE.CircleGeometry(1, 5).rotateX(-Math.PI / 2); inst(fgm, std({ color: 0xa87a14, roughness: .7 }), fall, { cast: false }).layers.set(1);

  // 信号機 (横型 3 灯)
  const sig = [], sp = [], arms = [];
  for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) FACE.forEach(([dx, dz], d) => { // d: 車が来る側
    if ((dx && Math.abs(i + dx) > N) || (dz && Math.abs(j + dz) > N)) return;
    // 進行方向 f=-d, 左 = (fz,-fx)。交差点の向こう側、左手に立つ
    const fx = -dx, fz = -dz, lx = fz, lz = -fx, bx = i * P + fx * (RH + 1.3) + lx * (RH + 1.1), bz = j * P + fz * (RH + 1.3) + lz * (RH + 1.1);
    sp.push([bx, .15, bz]); collide.circles.push({ x: bx, z: bz, r: .16 });
    const rot = Math.atan2(dx, dz); arms.push([bx, 0, bz, rot]);
    sig.push({ x: bx - lx * 4.4, z: bz - lz * 4.4, rot, ns: dz !== 0 });
  });
  inst(cyl(.09, .12, 6.2, 10), galv, sp);
  inst(new THREE.CylinderGeometry(.05, .06, 5, 8).rotateZ(Math.PI / 2).translate(2.5, 5.75, 0), galv, arms); // +x = 運転者から見て右
  const hg = [new THREE.BoxGeometry(1.24, .44, .2)]; for (let k = -1; k <= 1; k++) hg.push(new THREE.CylinderGeometry(.19, .19, .3, 14, 1, true, Math.PI * .5, Math.PI).rotateX(Math.PI / 2).translate(k * .38, 0, .2));
  inst(mergeGeometries(hg.map((g) => g.toNonIndexed())), std({ color: 0x5d6664, roughness: .5, metalness: .3, side: THREE.DoubleSide }), sig.map((s) => [s.x, 5.75, s.z, s.rot]));
  const lens = new THREE.InstancedMesh(new THREE.CircleGeometry(.155, 20).translate(0, 0, .115), new THREE.MeshBasicMaterial(), sig.length * 3); lens.frustumCulled = false;
  const M = new THREE.Matrix4(); sig.forEach((s, i) => { for (let k = 0; k < 3; k++) { const o = (k - 1) * .38; M.makeRotationY(s.rot).setPosition(s.x + Math.cos(s.rot) * o, 5.75, s.z - Math.sin(s.rot) * o); lens.setMatrixAt(i * 3 + k, M); lens.setColorAt(i * 3 + k, new THREE.Color(0)); } }); scene.add(lens);
  const LC = [new THREE.Color(.05, 2.2, 1.5), new THREE.Color(3, 1.5, .1), new THREE.Color(3.2, .16, .08)], OFF = [new THREE.Color(.006, .03, .025), new THREE.Color(.035, .025, .005), new THREE.Color(.04, .008, .006)];
  let ph = -1;
  // 0 青 / 1 黄 / 2 赤。南北と東西で交互
  const signal = (t) => { const c = t % 26, ns = c < 10 ? 0 : c < 12.2 ? 1 : 2, ew = c < 13 ? 2 : c < 23 ? 0 : c < 25.2 ? 1 : 2; return { ns, ew }; };
  function updateSignals(t) { const { ns, ew } = signal(t), k = ns * 3 + ew; if (k === ph) return; ph = k; sig.forEach((s, i) => { const v = s.ns ? ns : ew; for (let j = 0; j < 3; j++) lens.setColorAt(i * 3 + j, v === j ? LC[j] : OFF[j]); }); lens.instanceColor.needsUpdate = true; }

  // --- 塔 ---
  const tw = [], TH = 150, wd = (y) => 1.6 + 21 * Math.pow(1 - y / TH, 2.3); const bar = (a, b, r) => { const d = new THREE.Vector3().subVectors(b, a), l = d.length(); const g = new THREE.BoxGeometry(r, l, r); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); const m = (a.y + b.y) / 2, w = Math.floor(m / 21) % 2 === 1; const c = w ? [.85, .82, .78] : [.80, .13, .04]; g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => c).flat(), 3)); tw.push(g); };
  const cr4 = (y, k) => { const w = wd(y), a = [[1, 1], [1, -1], [-1, -1], [-1, 1]][k & 3]; return new THREE.Vector3(a[0] * w, y, a[1] * w); };
  for (let i = 0, y = 0; y < TH - 14; i++) { const n = y + Math.max(4, wd(y) * .9); for (let k = 0; k < 4; k++) { bar(cr4(y, k), cr4(n, k), .55 + wd(y) * .045); bar(cr4(n, k), cr4(n, k + 1), .3); if (y > 14 || i > 0) { bar(cr4(y, k), cr4(n, k + 1), .26); bar(cr4(y, k + 1), cr4(n, k), .26); } } y = n; }
  bar(new THREE.Vector3(0, TH - 16, 0), new THREE.Vector3(0, TH + 18, 0), 1); const TX = -7, TZ = -395;
  const tm = mergeGeometries(tw); tm.translate(TX, 0, TZ); add(tm, std({ vertexColors: true, roughness: .5, emissive: 0xffffff, emissiveIntensity: 1 }, { fPars: 'uniform float uGlow;', after: { emissivemap_fragment: 'totalEmissiveRadiance=diffuseColor.rgb*vec3(1.,.62,.3)*max(uGlow-.7,0.)*1.6;' } }), { cast: false });
  misc.box(TX, 78, TZ, 17, 5, 17, [.86, .84, .8]); misc.box(TX, 118, TZ, 7, 3.4, 7, [.86, .84, .8]);

  add(misc.build(), miscMaterial());
  const signT = S.makeSigns(aniso);
  add(sign.build(), std({ map: signT, roughness: .42 }, { fPars: 'uniform float uSign;', after: { emissivemap_fragment: 'totalEmissiveRadiance+=diffuseColor.rgb*uSign;' } }));
  add(decal.build(), std({ map: signT, transparent: true, roughness: .7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false, opacity: .82 }), { cast: false, ground: true });
  return { road, bulb, signT, signal, updateSignals };
}
