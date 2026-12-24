// 幕張本郷: data/hongo.json (Overture Maps / OpenStreetMap ほか) から街を起こす
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { U, NOISE, rng, std, Builder } from './common.js';
import { LAYER } from './textures.js';
import { facadeMaterial } from './facade.js';
import * as S from './signs.js';

const CELL = 24, WALK = .14, LOT = .10;
// 当たり判定: 壁は線分、柱は円。CELL ごとの升目に入れておく。y0〜y1 は効く高さ (橋の上と下を分ける)
export const collide = {
  g: new Map(),
  add(o, x0, z0, x1, z1) { for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) { const k = i * 4096 + j; let a = this.g.get(k); if (!a) this.g.set(k, a = []); a.push(o); } },
  seg(ax, az, bx, bz, h, y = 0) { this.add({ ax, az, bx, bz, h, y0: y - .6, y1: y + h }, Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz)); },
  dot(x, z, r, y = 0) { this.add({ x, z, r, y0: y - .6, y1: y + 6 }, x, z, x, z); },
  near(x, z, r, y = 0) { const s = new Set(); for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (const o of this.g.get(i * 4096 + j) || []) if (y + 1.1 > o.y0 && y + .25 < o.y1) s.add(o); return [...s]; },
};
// --- 高さ ---
// 5 m 格子の高さの場。g 地面 / d 橋 / m 京葉道路の地上部。描画も走行もこの同じ三角形の面を使う
let F, GS, NX, NZ, OX, OZ, RAS, RW, RH; const RS = 2; // RAS: 0.5 m 升の路面の種類。下位 2 bit = 地面 (0 車道 1 歩道 2 その他)、4 = 橋あり、8 = 橋の歩道
const lim = (v, a, b) => (v < a ? a : v > b ? b : v);
export const field = (k, x, z) => { const f = F[k], fx = lim((x - OX) / GS, 0, NX - 1.001), fz = lim((z - OZ) / GS, 0, NZ - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, o = j * NX + i, a = f[o], b = f[o + 1], c = f[o + NX], d = f[o + NX + 1]; return u > v ? a + u * (b - a) + v * (d - b) : a + v * (c - a) + u * (d - c); };
const slope = (k, x, z) => { const e = 2.5, a = field(k, x - e, z) - field(k, x + e, z), b = field(k, x, z - e) - field(k, x, z + e), l = Math.hypot(a, b, 2 * e); return [a / l, 2 * e / l, b / l]; };
const ras = (x, z) => { const i = ((x - OX) * RS) | 0, j = ((z - OZ) * RS) | 0; return i < 0 || j < 0 || i >= RW || j >= RH ? 2 : RAS[j * RW + i]; };
const OFF = [0, WALK, LOT, LOT];
// 足もとの面: ref (いまの高さ) を渡すと、橋の上と下を区別する。省くといちばん上の面
export const onDeck = (x, z, ref) => { const r = ras(x, z); return !!(r & 4) && (ref === undefined || field('d', x, z) < ref + 1.7); };
export const groundY = (x, z, ref) => { const r = ras(x, z); return onDeck(x, z, ref) ? field('d', x, z) + (r & 8 ? WALK : 0) : field('g', x, z) + OFF[r & 3]; };
export const layerY = (x, z, deck) => field(deck ? 'd' : 'g', x, z);
const isRoad = (x, z) => { const r = ras(x, z); return r & 4 ? !(r & 8) : (r & 3) === 0; };

const ROAD = /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray uTex; varying vec3 vNw; uniform vec4 uPl; uniform float uWet,uRefOn,uTime; uniform sampler2D uRef; uniform vec2 uRes;
float gW,gP; vec3 gA; vec2 gN; float gR;
void road(){
  vec3 w=cameraPosition+vWV; vec2 p=w.xz, f=max(fwidth(p),vec2(1e-3));
  vec4 t=texture(uTex,vec3(p/3.1,${LAYER.asphalt})), t2=texture(uTex,vec3(p.yx/11.7+.3,${LAYER.asphalt}));
  float big=fbm(p*.16), mid=fbm(p*.9+7.);
  gA=vec3(.15,.147,.15)*t.b*(.55+.6*t2.b)*mix(.8,1.18,big);
  vec2 cell=floor(p/vec2(7.,13.)); float pt=step(.86,h21(cell))*step(.12,min(fract(p.x/7.),1.-fract(p.x/7.)))*step(.2,min(fract(p.y/13.),1.-fract(p.y/13.))); gA*=1.-.25*pt;
  float cr=abs(fbm(p*.8)-.5); gA*=mix(.74,1.,smoothstep(.0,.005+f.x*.3,cr+step(big,.60)));
  #ifdef MARK
  float wear=smoothstep(.20,.60,t.b*.55+mid*.62); gA=mix(gA,(vColor.r>1.5?vec3(.62,.36,.05):vec3(.62,.61,.58))*(.7+.35*t.b),wear);
  #endif
  float lo=fbm(p*vec2(.21,.23)+3.3)+.12*(mid-.5)+.03;
  gP=smoothstep(.66-.17*uWet,.72-.17*uWet,lo)*step(.02,uWet); gW=uWet*mix(.55,1.,smoothstep(.3,.6,lo));
  gA*=mix(1.,.6,gW); gA=mix(gA,gA*.6,gP);
  gN=(t.rg*2.-1.)*(1.-gP)*mix(1.,.55,uWet)*exp(-max(f.x,f.y)*5.);
  gR=mix(mix(t.a,.52,gW),.07,gP);
}`;
const roadMaterial = (mark) => {
  const m = std({ roughness: 1, metalness: 0, vertexColors: mark, side: THREE.DoubleSide, ...(mark ? { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 } : {}) }, {
    vPars: 'varying vec3 vNw;', vMain: 'vNw=normal;',
    fPars: (mark ? '#define MARK\n' : '') + NOISE + ROAD,
    after: { color_fragment: 'road(); diffuseColor.rgb=gA;', roughnessmap_fragment: 'roughnessFactor=gR;', normal_fragment_maps: 'normal=normalize((viewMatrix*vec4(vNw*sign(vNw.y)+vec3(gN.x*.8,0.,gN.y*.8),0.)).xyz);' },
    before: { opaque_fragment: /* glsl */`
float pd=abs(dot(uPl.xyz,cameraPosition+vWV)+uPl.w)-.012*length(vWV); if(uRefOn>.5&&pd<1.3){ vec3 V=normalize(vWV); float c=clamp(-dot(V,vNw*sign(vNw.y)),0.,1.); float F=.02+.98*pow(1.-c,5.);
  vec2 uv=vec2(gl_FragCoord.x/uRes.x,1.-gl_FragCoord.y/uRes.y); float D=length(vWV);
  uv+=gN*vec2(.05,.11)*(1.-gP); float sp=mix(.075,.0025,gP)*mix(1.,.45,smoothstep(4.,60.,D)), j=h21(gl_FragCoord.xy+fract(uTime)*61.);
  vec3 s=vec3(0); float ws=0.; for(int i=0;i<7;i++){ float o=(float(i)+j)/7.*2.-1.; float g=exp(-o*o*2.); s+=min(textureLod(uRef,uv+vec2(o*sp*.12,o*sp),mix(2.6,.3,gP)).rgb,vec3(14.))*g; ws+=g; }
  outgoingLight=mix(outgoingLight,s/ws,clamp(F*1.25,0.,1.)*mix(gW*${mark ? '.38' : '.62'},1.,gP)*smoothstep(1.3,.4,pd));
}` },
  });
  return m;
};

// 地面: aT = 0 宅地 1 芝 2 畑 3 校庭 4 歩道 5 縁石 6 点字ブロック 7 砕石 8 枕木
const groundMaterial = () => std({ roughness: 1, side: THREE.DoubleSide }, {
  vPars: 'attribute float aT; varying float vT; varying vec2 vU; varying vec3 vNw;', vMain: 'vT=aT; vU=uv; vNw=normal;',
  fPars: NOISE + `precision highp sampler2DArray; uniform sampler2DArray uTex; uniform float uWet,uLit,uGlow; varying float vT; varying vec2 vU; varying vec3 vNw; vec4 gT; vec3 gA; float gS;
void ground(){ vec3 w=cameraPosition+vWV; vec2 p=w.xz; float n=fbm(p*.5), m=fbm(p*3.), f=max(fwidth(p.x),fwidth(p.y)); float t=vT+.5; bool top=abs(vNw.y)>.5; gS=0.;
  #define L(s,l) texture(uTex,vec3(s,float(l)))
  if(!top||(t>5.&&t<6.)){ gT=L(vec2(p.x+p.y,w.y)/2.,${LAYER.concrete}); gA=vec3(.36,.35,.33)*gT.b*mix(.7,1.15,n); }
  else if(t<1.){ float k=smoothstep(.44,.52,fbm(p*.055+5.)); vec4 a=L(p/3.4,${LAYER.concrete}),b=L(p/2.2,${LAYER.asphalt}); gT=mix(a,b,k); gA=mix(vec3(.40,.385,.36)*a.b,vec3(.36,.32,.26)*b.b*(.7+.6*m),k)*mix(.72,1.12,n); gS=1.; }
  else if(t<2.){ gT=vec4(.5+.35*(m-.5),.5+.35*(h21(floor(p*40.))-.5),1.,.95); gA=mix(vec3(.10,.13,.035),vec3(.24,.21,.09),smoothstep(.35,.65,n))*(.55+.9*fbm(p*14.)); }
  else if(t<3.){ float s=sin(p.x*4.4+p.y*4.4+n); gT=vec4(.5+.2*s,.5+.2*s,1.,.95); gA=mix(vec3(.17,.115,.075),vec3(.13,.17,.05),smoothstep(.2,.9,s)*step(.45,fbm(p*.03)))*(.6+.8*m); }
  else if(t<4.){ gT=L(p/3.,${LAYER.asphalt}); gA=vec3(.50,.41,.29)*mix(.85,1.1,n)*(.8+.3*gT.b); }
  else if(t<5.){ gT=L(p/2.4,${LAYER.paver}); gA=mix(vec3(.30,.255,.225),vec3(.27,.27,.28),step(.5,fract((p.x+p.y)/9.6)))*gT.b*mix(.7,1.15,n); gS=1.; }
  else if(t<7.){ vec2 k=fract(vU/.06)-.5; gT=vec4(.5,.5,1.,.7); gA=vec3(.62,.40,.05)*mix(.72+.5*smoothstep(.42,.25,length(k)),.95,smoothstep(.01,.03,f))*mix(.7,1.1,n); gS=1.; }
  else if(t<8.){ gT=L(p/1.3,${LAYER.asphalt}); gA=mix(vec3(.24,.20,.17),vec3(.19,.17,.16),n)*(.5+.8*h21(floor(p*16.)))*(.6+.6*gT.b); }
  else { gT=vec4(.5,.5,1.,.9); float s=smoothstep(.27,.25,abs(fract(vU.y/.62)-.5)); gA=mix(vec3(.21,.18,.155)*(.6+.7*h21(floor(p*16.))),vec3(.27,.255,.24),s*smoothstep(1.02,1.,abs(vU.x))); }
  float wet=uWet*smoothstep(.25,.7,n+.15)*(t>1.&&t<4.?.5:1.); gA*=1.-.42*wet; gT.a=mix(gT.a,.32,wet*.75); }`,
  after: {
    color_fragment: 'ground(); diffuseColor.rgb=gA;', roughnessmap_fragment: 'roughnessFactor=gT.a;',
    normal_fragment_maps: 'if(vNw.y>.5){vec2 k=(gT.rg*2.-1.)*exp(-length(vWV)*.03);normal=normalize((viewMatrix*vec4(vNw*sign(vNw.y)+vec3(k.x,0.,k.y),0.)).xyz);}',
    emissivemap_fragment: 'totalEmissiveRadiance+=gA*vec3(1.,.84,.64)*texture2D(uLampMap,(cameraPosition.xz+vWV.xz-uArea.xy)*uArea.zw).g*gS*uGlow*uLit*2.2;',
  },
});
const miscMaterial = (o = {}, roof = false) => std({ vertexColors: true, roughness: .8, side: THREE.DoubleSide, ...o }, {
  vPars: 'varying vec3 vNw; varying vec2 vU;', vMain: 'vNw=normal; vU=uv;',
  fPars: 'precision highp sampler2DArray; uniform sampler2DArray uTex; varying vec3 vNw; varying vec2 vU; vec4 gT;',
  after: roof ? { // 瓦: 横の段と縦の波
    color_fragment: '{vec2 q=fract(vU/vec2(.27,.29));float f=max(fwidth(vU.x),fwidth(vU.y)),k=exp(-f*9.);diffuseColor.rgb*=mix(.78,mix(.5,1.,smoothstep(0.,.22,q.y))*(.72+.4*sin(q.x*3.14159)),k)*(.8+.4*texture(uTex,vec3(vU/5.,5.)).b);}',
    normal_fragment_maps: '{float k=exp(-max(fwidth(vU.x),fwidth(vU.y))*9.);vec3 d=normalize(cross(vNw,vec3(0,1,0))+1e-4);normal=normalize(normal+(viewMatrix*vec4(d,0.)).xyz*cos(fract(vU.x/.27)*3.14159)*.35*k);}',
  } : { color_fragment: `{vec3 w=cameraPosition+vWV,a=abs(vNw);vec2 u=a.y>.6?w.xz:vec2(dot(w.xz,normalize(vec2(-vNw.z,vNw.x)+1e-5)),w.y);gT=texture(uTex,vec3(u/2.7,${LAYER.stucco}));diffuseColor.rgb*=gT.b;}` },
});

const TINT = [[[.55, .62, .66], [.42, .5, .55], [.62, .65, .67]], [[.80, .77, .71], [.62, .57, .52], [.72, .72, .71], [.50, .47, .45], [.86, .85, .82]], [[.88, .87, .84], [.80, .77, .71], [.72, .74, .75], [.90, .88, .84], [.55, .50, .46]], [[.82, .82, .80], [.64, .64, .63], [.74, .72, .68], [.44, .45, .46]], [[.90, .89, .86], [.82, .78, .71], [.66, .66, .65], [.92, .92, .91], [.40, .39, .38], [.30, .31, .33], [.74, .68, .60], [.72, .76, .78]]];
const ROOF = [[.15, .15, .16], [.21, .21, .225], [.20, .16, .14], [.12, .14, .18], [.27, .26, .25], [.36, .37, .38]];

// data/start.json は任意: { name, label, at: [x, z, 向き], bld: [x, z], floors }。あれば出発地にし、近くの建物に名札をつける
export async function loadTown() {
  const [r, s] = await Promise.all([fetch('data/hongo.json'), fetch('data/start.json').then((r) => (r.ok ? r.json() : null)).catch(() => null)]); if (!r.ok) throw new Error('地図データ ' + r.status); const D = await r.json();
  if (s?.at) { D.start = s; if (s.bld) { const d = (b) => Math.hypot(b.r.reduce((t, p) => t + p[0], 0) / b.r.length - s.bld[0], b.r.reduce((t, p) => t + p[1], 0) / b.r.length - s.bld[1]); let k = 0; D.bld.forEach((b, i) => { if (d(b) < d(D.bld[k])) k = i; }); if (s.floors) D.bld[k].f = s.floors; D.bld[k].t = 2; D.bld[k].c = s.col; D.places.push([s.name, s.at[0], s.at[1], k]); } }
  return D;
}

export function buildTown(scene, D, q, aniso) {
  const R = rng(1964), pick = (a) => a[Math.floor(R() * a.length)], rr = (a, b) => a + (b - a) * R(), [X0, X1, Z0, Z1] = D.box;
  const low = q === 'low', TILE = 215;
  // 区画ごとに分けて貯める (視野外を描かないため)
  const cull = []; // [メッシュ, 見せる距離]
  const packs = {}, get = (n, x, z) => { const p = packs[n] ||= new Map(), k = Math.floor(x / TILE) * 64 + Math.floor(z / TILE); let b = p.get(k); if (!b) p.set(k, b = new Builder(n === 'wall' ? { aF: 4, aS: 4 } : n === 'ground' ? { aT: 1 } : {})); b.rot = null; return b; };
  const add = (g, m, o = {}) => { const k = new THREE.Mesh(g, m); k.castShadow = o.cast ?? true; k.receiveShadow = true; if (o.ground) k.layers.set(1); k.matrixAutoUpdate = false; if (o.far) { g.computeBoundingSphere(); cull.push([k, o.far]); } scene.add(k); return k; };
  const flush = (n, m, o) => { for (const b of packs[n]?.values() || []) if (b.idx.length) add(b.build(), m, o); };

  // --- 高さの場と、路面の種類の地図 ---
  { const h = D.hf, dec = (t) => { const b = atob(t), u = new Uint8Array(b.length); for (let i = 0; i < u.length; i++) u[i] = b.charCodeAt(i); return Float32Array.from(new Int16Array(u.buffer), (v) => v / 100); }; F = { g: dec(h.g), d: dec(h.d), m: dec(h.m) }; GS = h.s; NX = h.nx; NZ = h.nz; OX = X0; OZ = Z0; }
  const plan = (w, h, s, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.setTransform(s, 0, 0, s, -X0 * s, -Z0 * s); fn(g); return c; };
  const path = (g, poly) => { g.beginPath(); for (const r of poly) { r.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.closePath(); } g.fill('evenodd'); };
  RW = (X1 - X0) * RS; RH = (Z1 - Z0) * RS; RAS = new Uint8Array(RW * RH);
  { const scan = (fn, put) => { const c = plan(RW, RH, RS, fn), g = c.getContext('2d'); for (let y = 0; y < RH; y += 512) { const n = Math.min(512, RH - y), d = g.getImageData(0, y, RW, n).data; for (let i = 0, o = y * RW; i < n * RW; i++, o++) put(o, d[i * 4], d[i * 4 + 1]); } c.width = 0; };
    scan((g) => { g.fillStyle = '#ff0000'; D.walk.forEach((p) => path(g, p)); g.fillStyle = '#00ff00'; D.road.forEach((p) => path(g, p)); }, (o, r, G) => { RAS[o] = G > 127 ? 0 : r > 127 ? 1 : 2; });
    scan((g) => { g.fillStyle = '#ff0000'; D.dwalk.forEach((p) => path(g, p)); g.fillStyle = '#00ff00'; D.deck.forEach((p) => path(g, p)); }, (o, r, G) => { if (G > 127) RAS[o] |= 4; else if (r > 127) RAS[o] |= 12; }); }
  const shopGlow = [], gy = (x, z) => groundY(x, z), g0 = (x, z) => field('g', x, z);

  // --- 面を高さの場に張りつける: 三角形を格子と対角線で切り分け、切り口の高さを場から取る ---
  const sheet = { road: new Map(), ground: new Map(), mark: new Map(), rail: new Map(), under: new Map() };
  const cut = (P, a, b, c) => { const o = []; for (let i = 0, n = P.length; i < n; i++) { const p = P[i], q = P[(i + 1) % n], dp = a * p[0] + b * p[1] - c, dq = a * q[0] + b * q[1] - c; if (dp >= 0) o.push(p); if (dp > 0 !== dq > 0 && dp !== 0 && dq !== 0) { const t = dp / (dp - dq); o.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t, p[3] + (q[3] - p[3]) * t]); } } return o; };
  const emit = (name, k, P, off, t, down) => { const n = P.length; if (n < 3) return; const cx = P[0][0], cz = P[0][1], key = Math.floor(cx / TILE) * 64 + Math.floor(cz / TILE), S = sheet[name]; let b = S.get(key); if (!b) S.set(key, b = { p: [], n: [], u: [], t: [], i: [] }); const o = b.p.length / 3; for (const q of P) { const m = slope(k, q[0], q[1]), s = down ? -1 : 1; b.p.push(q[0], field(k, q[0], q[1]) + off, q[1]); b.n.push(m[0] * s, m[1] * s, m[2] * s); b.u.push(q[2], q[3]); b.t.push(t); } for (let i = 1; i < n - 1; i++) down ? b.i.push(o, o + i + 1, o + i) : b.i.push(o, o + i, o + i + 1); };
  const drape = (name, k, A, B, C, off, t = 0, down = false) => { // 上から見て表が上を向く順にそろえる
    let P = [A, B, C]; const ar = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); if (Math.abs(ar) < 1e-4) return; if (ar > 0) P = [A, C, B];
    const zs = P.map((p) => p[1]), xs = P.map((p) => p[0]), j0 = Math.floor((Math.min(...zs) - OZ) / GS), j1 = Math.ceil((Math.max(...zs) - OZ) / GS); if (j1 < 0 || Math.max(...xs) < X0 || Math.min(...xs) > X1) return;
    for (let j = j0; j < j1; j++) { const z0 = OZ + j * GS; let R = j1 - j0 > 1 ? cut(cut(P, 0, 1, z0), 0, -1, -z0 - GS) : P; if (R.length < 3) continue; let a = 1e9, b = -1e9; for (const p of R) { if (p[0] < a) a = p[0]; if (p[0] > b) b = p[0]; } const i0 = Math.floor((a - OX) / GS), i1 = Math.ceil((b - OX) / GS);
      for (let i = i0; i < i1; i++) { const x0 = OX + i * GS, Q = i1 - i0 > 1 ? cut(cut(R, 1, 0, x0), -1, 0, -x0 - GS) : R; if (Q.length < 3) continue; const c = x0 - z0; emit(name, k, cut(Q, 1, -1, c), off, t, down); emit(name, k, cut(Q, -1, 1, -c), off, t, down); } } };
  const flat = (name, k, poly, off, t, down) => { const rings = poly.map((r) => r.map(([x, z]) => new THREE.Vector2(x, z))), pts = rings.flat(); for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(rings[0], rings.slice(1))) drape(name, k, [pts[a].x, pts[a].y, 0, 0], [pts[b].x, pts[b].y, 0, 0], [pts[c].x, pts[c].y, 0, 0], off, t, down); };
  // 折れ線に沿った帯
  const ribbon = (name, k, line, w, y, t = 0, off = 0) => { let s = 0; for (let i = 0; i + 1 < line.length; i++) { const [ax, az] = line[i], [bx, bz] = line[i + 1], l = Math.hypot(bx - ax, bz - az); if (l < .02) continue; const nx = -(bz - az) / l, nz = (bx - ax) / l, h = w / 2, o0 = off - h, o1 = off + h, A = [ax + nx * o1, az + nz * o1, h, s], B = [bx + nx * o1, bz + nz * o1, h, s + l], C = [bx + nx * o0, bz + nz * o0, -h, s + l], E = [ax + nx * o0, az + nz * o0, -h, s]; drape(name, k, A, B, C, y, t); drape(name, k, A, C, E, y, t); s += l; } };
  // 折れ線に沿った壁。lo, hi は (x, z) => 高さ。solid は当たり判定の高さ
  const fine = (line, m = 4) => { const o = [line[0]]; for (let i = 0; i + 1 < line.length; i++) { const [ax, az] = line[i], [bx, bz] = line[i + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / m)); for (let k = 1; k <= n; k++) o.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]); } return o; };
  const wallLine = (name, line, w, lo, hi, col, solid = 0, ex) => { const L = fine(line); for (let i = 0; i + 1 < L.length; i++) { const [ax, az] = L[i], [bx, bz] = L[i + 1], l = Math.hypot(bx - ax, bz - az); if (l < .05) continue; const a0 = lo(ax, az), a1 = hi(ax, az), b0 = lo(bx, bz), b1 = hi(bx, bz); if (a1 - a0 < .03 && b1 - b0 < .03) continue; const h = w / 2, b = get(name, ax, az).at(ax, az, (bx - ax) / l, (bz - az) / l), uv = [0, a0, l, b0, l, b1, 0, a1];
    b.quad([0, a0, h], [l, b0, h], [l, b1, h], [0, a1, h], [0, 0, 1], col, uv, ex); if (w > 0) { b.quad([l, b0, -h], [0, a0, -h], [0, a1, -h], [l, b1, -h], [0, 0, -1], col, uv, ex); b.quad([0, a1, h], [l, b1, h], [l, b1, -h], [0, a1, -h], [0, 1, 0], col, uv, ex); if (i === 0) b.quad([0, a0, -h], [0, a0, h], [0, a1, h], [0, a1, -h], [-1, 0, 0], col, uv, ex); if (i === L.length - 2) b.quad([l, b0, h], [l, b0, -h], [l, b1, -h], [l, b1, h], [1, 0, 0], col, uv, ex); }
    if (solid) collide.seg(ax, az, bx, bz, solid, Math.max(a1 - solid, Math.min(a0, b0)) ); } };
  const up = (f, h) => (x, z) => f(x, z) + h, fd = (x, z) => field('d', x, z), fm = (x, z) => field('m', x, z);

  D.road.forEach((p) => flat('road', 'g', p, 0)); D.motoG.forEach((p) => flat('road', 'm', p, 0)); [...D.deck, ...D.mdeck].forEach((p) => flat('road', 'd', p, 0));
  D.walk.forEach((p) => flat('ground', 'g', p, WALK, 4)); D.dwalk.forEach((p) => flat('ground', 'd', p, WALK, 4)); D.land.forEach(([k, ps]) => ps.forEach((p) => flat('ground', 'g', p, LOT, k)));
  [...D.deck, ...D.dwalk, ...D.mdeck].forEach((p) => flat('under', 'd', p, -.75, 5, true)); // 桁の下面
  const ring = (r) => [...r, r[0]], kerb = (ps, y, k) => ps.forEach((p) => p.forEach((r) => wallLine('ground', ring(r), 0, up((x, z) => field(k, x, z), -.06), up((x, z) => field(k, x, z), y), [1, 1, 1], 0, { aT_: [5] })));
  kerb(D.walk, WALK, 'g'); kerb(D.dwalk, WALK, 'd'); D.land.forEach(([, ps]) => kerb(ps, LOT, 'g'));
  D.tact.forEach((l) => { const k = l.at(-1); ribbon('ground', k ? 'd' : 'g', l.slice(0, -1), .3, WALK + .004, 6); });

  // --- 路面標示 (t: 1 白 / 2 橙) ---
  for (const [k, w, dk, l] of D.marks) {
    const f = dk ? 'd' : 'g'; if (k !== 'd') { ribbon('mark', f, l, w, .004, k === 'y' ? 2 : 1); continue; }
    let s = 0; for (let i = 0; i + 1 < l.length; i++) { const [ax, az] = l[i], [bx, bz] = l[i + 1], L = Math.hypot(bx - ax, bz - az); let t = -(s % 10); for (; t < L; t += 10) { const a = Math.max(0, t), b = Math.min(L, t + 5); if (b > a) ribbon('mark', f, [[ax + (bx - ax) * a / L, az + (bz - az) * a / L], [ax + (bx - ax) * b / L, az + (bz - az) * b / L]], w, .004, 1); } s += L; }
  }
  for (const [a, b, c, d] of D.stops) ribbon('mark', 'g', [[a, b], [c, d]], .45, .004, 1);
  for (const [x, z, ux, uz, h] of D.cross) for (let o = -h + .5; o < h - .2; o += .9) ribbon('mark', 'g', [[x - uz * o - ux * 1.8, z + ux * o - uz * 1.8], [x - uz * o + ux * 1.8, z + ux * o + uz * 1.8]], .45, .005, 1);
  for (const [l0, h, dk] of D.moto) { const l = fine(l0, 8), f = dk ? 'd' : 'm'; for (const s of [-1, 1]) ribbon('mark', f, l, .18, .006, 1, s * (h - .6)); if (h > 4) for (let i = 0; i + 1 < l.length; i += 2) ribbon('mark', f, [l[i], l[i + 1]], .15, .006, 1); }

  // --- 線路と柵 ---
  const CON = [.56, .55, .52], GAL = [.55, .6, .56];
  for (const l of D.rails) { ribbon('ground', 'g', l, 2.5, LOT + .03, 8); for (const s of [-1, 1]) ribbon('rail', 'g', l, .07, LOT + .16, 0, s * .55); }
  const mesh = (l, f) => { const L = fine(l, 2.6); for (let i = 0; i + 1 < L.length; i++) { const [ax, az] = L[i], [bx, bz] = L[i + 1], w = Math.hypot(bx - ax, bz - az); if (w < .05) continue; const dx = (bx - ax) / w, dz = (bz - az) / w, a = f(ax, az), b = f(bx, bz); get('fence', ax, az).at(ax, az, dx, dz).quad([0, a + .3, 0], [w, b + .3, 0], [w, b + 1.9, 0], [0, a + 1.9, 0], [0, 0, 1], [1, 1, 1], [0, 0, w / 1.6, 0, w / 1.6, 1, 0, 1]); get('misc', ax, az).at(ax, az, dx, dz).box(0, a + 1.05, 0, .055, 1.75, .055, GAL, 51); } wallLine('misc', l, .05, up(f, 1.88), up(f, 1.94), GAL); };
  const lot = up(g0, LOT); for (const l of D.fence) { wallLine('misc', l, .2, up(g0, -.1), up(g0, .42), CON); mesh(l, lot); const L = fine(l); for (let i = 0; i + 1 < L.length; i++) collide.seg(...L[i], ...L[i + 1], 1.2, g0(...L[i])); }
  // 京葉道路の地上部: 掘割の擁壁または盛土の壁
  for (const l of D.cutE) { const lo = (x, z) => Math.min(fm(x, z), g0(x, z)) - .2, hi = (x, z) => Math.max(fm(x, z), g0(x, z)) + .5; wallLine('misc', l, .3, lo, hi, CON); mesh(l, up(hi, -.35)); const L = fine(l); for (let i = 0; i + 1 < L.length; i++) collide.seg(...L[i], ...L[i + 1], 3, g0(...L[i])); }

  // --- 橋: 高欄、桁の側面、取り付け部の擁壁、橋脚 ---
  const under = (x, z) => { const d = fd(x, z), g = g0(x, z); return d - g < 1.3 ? Math.min(d, g) - .15 : d - .8; };
  for (const l of D.deckE) { wallLine('misc', l, .3, under, up(fd, .55), [.66, .65, .62]); wallLine('misc', l, .07, up(fd, 1.12), up(fd, 1.2), GAL); const L = fine(l, 2); for (let i = 0; i + 1 < L.length; i++) { const [x, z] = L[i], y = fd(x, z); get('misc', x, z).at(x, z, 1, 0, y).box(0, .85, 0, .06, .62, .06, GAL, 51); } const M = fine(l); for (let i = 0; i + 1 < M.length; i++) collide.seg(...M[i], ...M[i + 1], 1.1, fd(...M[i])); }
  for (const l of D.mdeckE) { wallLine('misc', l, .3, up(fd, -1.1), up(fd, .95), [.62, .61, .58]); wallLine('misc', l, .06, up(fd, .95), up(fd, 2.6), [.52, .60, .60]); }
  for (const l of D.solidE) { wallLine('misc', l, .24, up(g0, -.2), up(fd, -.05), [.60, .59, .56]); const L = fine(l); for (let i = 0; i + 1 < L.length; i++) { const [ax, az] = L[i], [bx, bz] = L[i + 1], h = Math.min(fd(ax, az) - g0(ax, az), fd(bx, bz) - g0(bx, bz)) - 1.2; if (h > .3) collide.seg(ax, az, bx, bz, h, g0(ax, az)); } }
  for (const [x, z, ux, uz] of D.piers) { const y0 = g0(x, z) - .3, y1 = fd(x, z) - .7; if (y1 - y0 < 1) continue; const m = get('misc', x, z).at(x, z, ux, uz); m.box(0, (y0 + y1) / 2, 0, 1.1, y1 - y0, 1.1, CON, 51); m.box(0, y1 - .45, 0, 1.3, .9, 4.6, CON); for (const [a, b, c, d] of [[-.55, -.55, .55, -.55], [.55, -.55, .55, .55], [.55, .55, -.55, .55], [-.55, .55, -.55, -.55]]) collide.seg(x + ux * a - uz * b, z + uz * a + ux * b, x + ux * c - uz * d, z + uz * c + ux * d, 3, y0); }

  // --- 建物 ---
  let nb = 0; const BK = S.uvBlack(), DK = [.12, .12, .125];
  const signAt = (rot, cx, cy, cz, sx, sy, sz, uv, show, name = 'sign') => { const b = get(name, rot[0], rot[1]); b.at(...rot); const st = b.idx.length / 6; b.box(cx, cy, cz, sx, sy, sz, [1, 1, 1]); [1, 2, 4, 8, 16, 32].forEach((k, i) => { const o = (st + i) * 8, src = show & k ? uv : BK; for (let j = 0; j < 8; j++) b.uv[o + j] = src[j]; }); };
  for (const B of D.bld) {
    const ring = B.r, n = ring.length; let A = 0; for (let i = 0; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n]; A += a[0] * b[1] - b[0] * a[1]; } if (A > 0) ring.reverse(); A = Math.abs(A / 2);
    const cx = ring.reduce((s, p) => s + p[0], 0) / n, cz = ring.reduce((s, p) => s + p[1], 0) / n, seed = ++nb * 1.37;
    const edges = ring.map((a, i) => { const b = ring[(i + 1) % n], w = Math.hypot(b[0] - a[0], b[1] - a[1]) || .01; return { a, w, dx: (b[0] - a[0]) / w, dz: (b[1] - a[1]) / w, b }; });
    const gs = ring.map(([x, z]) => gy(x, z)), lo = Math.min(...gs), by = Math.max(lo, gs.reduce((s, v) => s + v, 0) / n - .5) - .08; // 建物の床の高さ
    if (B.b === 0 || B.s === 'S') for (const e of edges) collide.seg(e.a[0], e.a[1], e.b[0], e.b[1], B.s === 'C' ? 2.2 : 13, by - 4);
    if (by - lo > .05) for (const e of edges) if (e.w > .1) get('misc', cx, cz).at(e.a[0], e.a[1], e.dx, e.dz, by).quad([0, lo - by - .3, 0], [e.w, lo - by - .3, 0], [e.w, .02, 0], [0, .02, 0], [0, 0, 1], [.5, .49, .47]);
    const cap = (y, t, name = 'misc', col = [.32, .31, .3]) => { const f = THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), []), b = get(name, cx, cz), o = b.p.length / 3; for (const [x, z] of ring) { b.p.push(x, y + by, z); b.n.push(0, t, 0); b.c.push(...col); b.uv.push(0, 0); } for (const k of f) b.idx.push(o + k[0], o + k[1], o + k[2]); };
    const band = (y0, y1, w, col) => { for (const e of edges) if (e.w > .3) get('misc', cx, cz).at(e.a[0], e.a[1], e.dx, e.dz, by).box(e.w / 2, (y0 + y1) / 2, 0, e.w + w, y1 - y0, w, col, 63); };
    if (B.s === 'C') { // 上屋: 屋根と柱だけ
      const p = B.b < 0, y = p ? 5 : 2.7; cap(y, 1, 'misc', [.5, .52, .52]); band(y - .28, y + .05, .12, [.62, .63, .62]); if (p) { cap(1.1, 1, 'misc', [.45, .44, .42]); band(-.2, 1.1, .1, CON); }
      for (const e of edges) for (let t = Math.min(1, e.w / 2); t < e.w; t += 7) get('misc', cx, cz).at(e.a[0], e.a[1], e.dx, e.dz, by).box(t, y / 2, -.4, .16, y, .16, [.6, .62, .62], 51); continue;
    }
    const st = B.t ?? (B.s === 'H' ? 4 : B.s === 'S' ? 3 : B.f > 9 ? 2 : B.s === 'a' ? pick([2, 2, 2, 1, 3]) : pick([0, 1, 1, 2, 3, 3]));
    const fh = st === 4 ? 2.85 : st === 2 ? 2.95 : 3.4, shop = B.s === 's', gh = st === 4 ? .42 : shop ? (st === 0 ? 5 : 4.2) : .4, tint = B.c ?? pick(TINT[st]).map((c) => c * rr(.86, 1.06)), bay = st === 0 ? rr(1.3, 1.9) : st === 1 ? rr(2.2, 3.1) : st === 2 ? rr(3.4, 4.4) : st === 4 ? rr(2.7, 3.6) : rr(3, 4);
    const base = 0, h = B.s === 'S' ? 13.4 : gh + (shop ? B.f - 1 : B.f) * fh + (st === 4 ? .15 : 1.1), top = base + h, c1 = tint.map((c) => c * .82);
    const W = get('wall', cx, cz);
    for (const e of edges) { const w = e.w; W.at(e.a[0], e.a[1], e.dx, e.dz, by).quad([0, base, 0], [w, base, 0], [w, top, 0], [0, top, 0], [0, 0, 1], tint, undefined, { aF: [[0, 0, w, h], [w, 0, w, h], [w, h, w, h], [0, h, w, h]], aS_: [seed, w < 2.1 ? 5 : st, bay, shop ? fh : -fh] }); }
    const pi = D.places.findIndex((p) => p[3] === nb - 1); if (pi >= 0) { const [, px, pz] = D.places[pi], e = edges.reduce((a, b) => { const f = (e) => { const mx = e.a[0] + e.dx * e.w / 2, mz = e.a[1] + e.dz * e.w / 2, l = Math.hypot(px - mx, pz - mz); return (-e.dz * (px - mx) + e.dx * (pz - mz)) / l * Math.min(e.w, 14); }; return f(b) > f(a) ? b : a; }), w = Math.min(9, e.w - .4); signAt([e.a[0], e.a[1], e.dx, e.dz, by], e.w / 2, h - 1.1, .14, w, w / 8, .2, [0, 1 - (pi + 1) / 16, 1, 1 - (pi + 1) / 16, 1, 1 - pi / 16, 0, 1 - pi / 16], 16, 'place'); }
    if (B.s === 'S') { cap(top, 1); band(top - .3, top + .1, .4, c1); for (const e of edges) if (e.w > 9 && e.dz * -1 > .2 && e.dx > -.9) signAt([e.a[0], e.a[1], e.dx, e.dz, by], e.w / 2, 11.6, .25, Math.min(e.w - 1, 9), Math.min(e.w - 1, 9) / 4, .3, S.uvStation(), 16); continue; }

    if (st === 4) {
      // 住宅: 最長辺の向きに合わせた外接矩形へ屋根をかける
      const L = edges.reduce((a, b) => (b.w > a.w ? b : a)), rot = [L.a[0], L.a[1], L.dx, L.dz, by]; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const [x, z] of ring) { const px = x - L.a[0], pz = z - L.a[1], u = px * L.dx + pz * L.dz, v = -px * L.dz + pz * L.dx; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      if (B.g) {
        const o = .42, su = u1 - u0, sv = v1 - v0, along = su >= sv, col = pick(ROOF).map((c) => c * rr(.85, 1.15)), b = get('roof', cx, cz), m = get('misc', cx, cz); b.rot = along ? rot : [L.a[0] - L.dz * v0 + L.dx * u1, L.a[1] + L.dx * v0 + L.dz * u1, -L.dz, L.dx, by]; // 棟を局所 x 軸へ
        const lx0 = along ? u0 : 0, lx1 = along ? u1 : sv, lz0 = along ? v0 : 0, lz1 = along ? v1 : su, hw = (lz1 - lz0) / 2 + o, mz = (lz0 + lz1) / 2, rise = hw * rr(.42, .6), y0 = top - .04, y1 = y0 + rise, xa = lx0 - o, xb = lx1 + o, hip = R() < .42 ? Math.min(hw, (xb - xa) / 2 - .3) : 0, sl = Math.hypot(hw, rise), ny = hw / sl, nz = rise / sl, za = mz - hw, zb = mz + hw; m.rot = b.rot;
        b.quad([xa, y0, zb], [xb, y0, zb], [xb - hip, y1, mz], [xa + hip, y1, mz], [0, ny, nz], col, [xa, 0, xb, 0, xb - hip, sl, xa + hip, sl]); b.quad([xb, y0, za], [xa, y0, za], [xa + hip, y1, mz], [xb - hip, y1, mz], [0, ny, -nz], col, [xb, 0, xa, 0, xa + hip, sl, xb - hip, sl]);
        if (hip) { const s2 = Math.hypot(hip, rise), a = rise / s2, c = hip / s2; b.quad([xb, y0, zb], [xb, y0, za], [xb - hip, y1, mz], [xb - hip, y1, mz], [a, c, 0], col, [zb, 0, za, 0, mz, s2, mz, s2]); b.quad([xa, y0, za], [xa, y0, zb], [xa + hip, y1, mz], [xa + hip, y1, mz], [-a, c, 0], col, [za, 0, zb, 0, mz, s2, mz, s2]); }
        else for (const [x, s] of [[lx1 - .02, 1], [lx0 + .02, -1]]) { const k = rise * (hw - o) / hw; m.quad([x, y0 + .2, mz + s * (hw - o)], [x, y0 + .2, mz - s * (hw - o)], [x, y0 + k + .2, mz], [x, y0 + k + .2, mz], [s, 0, 0], tint); m.box(s > 0 ? xb - .06 : xa + .06, y0 + .02, mz, .1, .16, hw * 2, c1, 63); }
        m.quad([xa, y0 - .02, za], [xb, y0 - .02, za], [xb, y0 - .02, zb], [xa, y0 - .02, zb], [0, -1, 0], [.62, .6, .56]); for (const z of [za, zb]) m.box((xa + xb) / 2, y0 + .01, z, xb - xa, .13, .1, [.72, .71, .68]); m.box((xa + xb) / 2, y1 + .03, mz, xb - xa - 2 * hip, .16, .24, col.map((c) => c * .9));
      } else { cap(top, 1, 'misc', [.4, .4, .39]); band(top - .25, top + .12, .16, c1); }
      // 南向きのベランダ・玄関庇・室外機
      const E = edges.filter((e) => e.w > 3.4), so = E.reduce((a, b) => (!a || b.dx > a.dx ? b : a), null);
      if (so && so.dx > .35 && B.f > 1) { const w = Math.min(so.w - .8, rr(2.6, 5)), m = get('misc', cx, cz).at(so.a[0], so.a[1], so.dx, so.dz, by), y = 3.35, u = so.w / 2; m.box(u, y, .5, w, .12, 1, c1); m.box(u, y + .55, 1, w, 1.05, .06, R() < .5 ? tint : [.75, .77, .78]); m.box(u - w / 2, y + .55, .5, .06, 1.05, 1, c1); m.box(u + w / 2, y + .55, .5, .06, 1.05, 1, c1); }
      if (E.length) { const e = pick(E), m = get('misc', cx, cz).at(e.a[0], e.a[1], e.dx, e.dz, by); m.box(rr(.8, e.w - .8), 2.55, .45, 1.5, .1, .9, c1); m.box(rr(.6, e.w - .6), .4, .25, .75, .6, .3, [.75, .75, .72]); }
      continue;
    }
    // 中高層: 屋上・笠木・バルコニー・店先
    cap(top - .02, 1); band(top - .3, top + .1, .3, c1); const big = A > 90; if (big) { const m = get('misc', cx, cz); m.rot = null; const L = edges.reduce((a, b) => (b.w > a.w ? b : a)); m.at(cx, cz, L.dx, L.dz, by); m.box(0, top + 1.3, 0, Math.min(4, Math.sqrt(A) * .3), 2.6, Math.min(4.5, Math.sqrt(A) * .32), c1, 55); if (R() < .4) m.box(.3, top + 3.5, 0, 1.8, 1.7, 1.8, [.62, .64, .63]); for (let i = 0; i < 3; i++) m.box(rr(-.25, .25) * Math.sqrt(A), top + .5, rr(-.25, .25) * Math.sqrt(A), 1.4, 1, .9, [.55, .56, .55], 55); }
    const E = edges.filter((e) => e.w > 4); if (!E.length) continue; const south = E.reduce((a, b) => (b.dx * Math.min(b.w, 25) > a.dx * Math.min(a.w, 25) ? b : a)), y0 = gh + base, nf = shop ? B.f - 1 : B.f;
    if (st === 2 && nf > 0) { const e = south, m = get('misc', cx, cz).at(e.a[0], e.a[1], e.dx, e.dz, by), bw = e.w - 1, bars = R() < .4, n = Math.max(1, Math.floor((e.w - 1.4) / bay)); for (let i = shop ? 0 : 1; i < nf; i++) { const y = y0 + i * fh, u = e.w / 2; m.box(u, y, .6, bw, .16, 1.2, c1); if (bars && !low) { m.box(u, y + 1.12, 1.14, bw, .06, .06, DK); for (let k = .1; k < bw; k += .4) m.box(u - bw / 2 + k, y + .6, 1.14, .03, 1.05, .03, DK, 51); } else m.box(u, y + .6, 1.16, bw, 1.06, .07, tint); for (let k = 0; k <= n; k++) m.box(u - bw / 2 + k * bw / n, y + fh / 2, .56, .07, fh - .1, 1.1, c1, 55); } }
    for (const e of E) {
      const nx = -e.dz, nz = e.dx, mx = e.a[0] + e.dx * e.w / 2, mz = e.a[1] + e.dz * e.w / 2; let front = false; for (const o of [2, 4, 6]) if ((ras(mx + nx * o, mz + nz * o) & 3) < 2) front = true;
      const rot = [e.a[0], e.a[1], e.dx, e.dz, by], m = get('misc', cx, cz).at(...rot);
      if (st === 3) for (let i = 0; i <= nf; i++) m.box(e.w / 2, y0 + i * fh, .12, e.w + .24, .16, .26, tint);
      if (st === 1) for (let i = 0; i <= nf; i++) m.box(e.w / 2, y0 + i * fh, .06, e.w + .12, .2, .14, c1);
      if (!front || !shop) continue; shopGlow.push([mx + nx * 1.5, mz + nz * 1.5, e.w]);
      const n = Math.max(1, Math.floor(e.w / 5)), cw = e.w / n; for (let i = 0; i < n; i++) if (R() < (st ? .85 : .3)) { const u = (i + .5) * cw, w = Math.min(cw - .5, 4); signAt(rot, u, gh - .37, .1, w, .82, .2, S.uvH(Math.floor(R() * 24)), 16); if (R() < .45) { const c = pick([[.10, .10, .11], [.62, .63, .63], [.30, .31, .32]]); m.box(u, gh - .93, .55, cw - .3, .07, 1.1, c); } }
      if (st !== 2 || e !== south) { let y = gh + 1.6; const u = R() < .5 ? .5 : e.w - .5; for (let i = 0, k = Math.floor(rr(0, 2.3)); i < k && y + 2.6 < h; i++) { const sy = rr(2.2, 3.4); signAt(rot, u, y + sy / 2, .85, .22, sy, sy / 4 + .05, S.uvV(Math.floor(R() * 32)), 3); y += sy + .2; } }
      if (R() < .3) signAt(rot, rr(.8, e.w - .8), 1.05, .45, 1, 1.85, .75, S.uvVend(Math.floor(R() * 3)), 16);
    }
  }
  // 塀と生垣
  const WC = [[.55, .54, .51], [.80, .77, .70], [.33, .22, .14], [.10, .15, .04]]; for (const w of D.walls) { const k = w[w.length - 1], l = w.slice(0, -1), hh = [1.25, 1.35, 1.5, 1.15][k]; wallLine('misc', l, k === 3 ? .5 : .13, up(g0, -.1), up(g0, hh), WC[k], hh); if (k < 2) wallLine('misc', l, .2, up(g0, hh), up(g0, hh + .06), WC[k].map((c) => c * .85)); }

  // --- 路面の文字とマンホール ---
  const signT = S.makeSigns(aniso);
  const dq = (x, z, w, l, uv, ux, uz) => { const Y = (a, b) => groundY(x - uz * a - ux * b, z + ux * a - uz * b, gy(x, z)) + .014, h = l / 2, q = w / 2; get('decal', x, z).at(x, z, -uz, ux).quad([-q, Y(-q, h), -h], [q, Y(q, h), -h], [q, Y(q, -h), h], [-q, Y(-q, -h), h], [0, 1, 0], [1, 1, 1], uv); };
  for (const [x, z, ux, uz, h] of D.tomare) { const lx = uz, lz = -ux; dq(x - ux * 3.2 + lx * h * .48, z - uz * 3.2 + lz * h * .48, 1.7, 3.8, S.uvStop(), ux, uz); }
  for (const [k, l] of D.lines) for (let i = 0; i + 1 < l.length; i++) { const [ax, az] = l[i], [bx, bz] = l[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 14) continue; const ux = (bx - ax) / L, uz = (bz - az) / L; for (let t = rr(4, 20); t < L; t += rr(28, 60)) { const o = rr(-1.2, 1.2), x = ax + ux * t - uz * o, z = az + uz * t + ux * o; if (isRoad(x, z)) dq(x, z, .66, .66, S.uvHole(), ux, uz); } if (k === 2 && L > 45) { const x = ax + ux * L / 2 + uz * 1.8, z = az + uz * L / 2 - ux * 1.8; if (isRoad(x, z)) dq(x, z, 1.5, 4.4, S.uv40(), ux, uz); } }

  // --- 標識・並木・街灯・電柱 (インスタンス) ---
  const cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n).translate(0, h / 2, 0);
  const inst = (g, m, list, o = {}) => { const k = new THREE.InstancedMesh(g, m, list.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0); list.forEach(([x, y, z, r = 0, s = 1], i) => k.setMatrixAt(i, M.compose(new THREE.Vector3(x, y, z), Q.setFromAxisAngle(Y, r), new THREE.Vector3(s, s, s)))); k.castShadow = o.cast ?? true; k.receiveShadow = true; k.computeBoundingSphere(); if (o.far) cull.push([k, o.far]); scene.add(k); return k; };
  const tiled = (list) => { const m = new Map(); for (const p of list) { const k = Math.floor(p[0] / TILE) * 64 + Math.floor(p[2] / TILE); (m.get(k) || m.set(k, []).get(k)).push(p); } return [...m.values()]; };
  const many = (g, m, list, o) => tiled(list).map((l) => inst(g, m, l, { far: 480, ...o }));
  const pole = std({ color: 0x777c7e, roughness: .45, metalness: .5 }), galv = std({ color: 0x8c9090, roughness: .5, metalness: .55 }), bulb = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const lamps = D.lamps.map(([x, z, nx, nz]) => { collide.dot(x, z, .16, gy(x, z)); return [x, gy(x, z), z, Math.atan2(-nz, nx)]; }); // +x が車道側
  many(mergeGeometries([cyl(.055, .085, 7.75), new THREE.CylinderGeometry(.035, .04, 1.7, 6).rotateZ(Math.PI / 2).translate(.8, 7.7, 0), new THREE.CylinderGeometry(.12, .13, .35, 8).translate(0, .17, 0), new THREE.BoxGeometry(.78, .07, .30).translate(1.95, 7.71, 0)]), pole, lamps);
  many(new THREE.BoxGeometry(.60, .02, .22).translate(1.98, 7.668, 0), bulb, lamps, { cast: false, far: 900 });
  const polesL = [], homeL = [], wp = []; D.chains.forEach((c) => c.forEach(([x, z], i) => { const a = c[Math.max(0, i - 1)], b = c[Math.min(c.length - 1, i + 1)], r = Math.atan2(-(b[1] - a[1]), b[0] - a[0]) + Math.PI / 2; const h0 = gy(x, z); polesL.push([x, h0 - .02, z, c.length > 1 ? r : 0]); collide.dot(x, z, .2, h0); if (i % 2 === 0) homeL.push([x, h0 - .02, z, r]);
    if (i + 1 < c.length) { const [x2, z2] = c[i + 1], h1 = gy(x2, z2), l = Math.hypot(x2 - x, z2 - z), nx = -(z2 - z) / l, nz = (x2 - x) / l; if (l < 70) for (const [o, h] of low ? [[0, 10.3], [.2, 7]] : [[-.85, 10.3], [0, 10.3], [.85, 10.3], [-.6, 9.4], [.6, 9.4], [.2, 7], [.25, 6.7]]) for (let t = 0; t < 6; t++) for (const e of [t / 6, (t + 1) / 6]) wp.push(x + (x2 - x) * e + nx * o, h0 + (h1 - h0) * e + h - 4 * e * (1 - e), z + (z2 - z) * e + nz * o); } }));
  many(mergeGeometries([cyl(.13, .19, 11, 8), new THREE.BoxGeometry(1.9, .1, .1).translate(0, 10.2, 0), new THREE.BoxGeometry(1.5, .1, .1).translate(0, 9.3, 0), new THREE.CylinderGeometry(.32, .32, .95, 10).translate(.42, 8, 0)]), std({ color: 0x77736c, roughness: .85 }), polesL);
  many(new THREE.BoxGeometry(.5, .1, .16).translate(.45, 5, 0), bulb, homeL, { cast: false });
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); const m = new THREE.LineBasicMaterial({ color: 0x0b0b0c }); m.onBeforeCompile = (s) => Object.assign(s.uniforms, U); scene.add(new THREE.LineSegments(g, m)); }

  const trees = D.trees.map(([x, z, s]) => { collide.dot(x, z, .2, gy(x, z)); return [x, gy(x, z), z, R() * 6, s]; }); const cr = rng(9), tr = [];
  { const t = new THREE.CylinderGeometry(.09, .17, 3.4, 7, 4, true), p = t.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + Math.sin(p.getY(i) * 1.7) * .06); t.translate(0, 1.7, 0); tr.push(t); for (let i = 0; i < 9; i++) { const l = 1.6 + cr(); tr.push(new THREE.CylinderGeometry(.018, .06, l, 3, 1, true).translate(0, l / 2, 0).rotateZ(.5 + cr() * .5).rotateY(i * 2.4).translate(0, 2.5 + i * .17, 0)); } }
  many(mergeGeometries(tr), std({ color: 0x4a3f35, roughness: .95 }), trees);
  const lp = [], ln = [], lu = [], li = [], nl = low ? 110 : 220, v3 = () => new THREE.Vector3();
  const clumps = Array.from({ length: 21 }, (_, i) => { const k = i / 20, a = i * 2.399, d = (1.65 * Math.sin(Math.PI * Math.min(1, .2 + k * .8)) + .1) * (.55 + .5 * cr()); return new THREE.Vector3(Math.cos(a) * d, 2.7 + k * 4.9, Math.sin(a) * d); });
  for (let i = 0; i < nl; i++) {
    const c = clumps[i % 21].clone().add(new THREE.Vector3(cr() - .5, (cr() - .5) * .75, cr() - .5).multiplyScalar(1.55)), n = new THREE.Vector3(c.x, (c.y - 4.6) * .6 + .5, c.z).normalize(), s = (.46 + cr() * .34) * (low ? 1.3 : 1.05), t = v3().set(cr() - .5, cr() - .5, cr() - .5).normalize(), e = v3().crossVectors(t, n).normalize(), f = v3().crossVectors(e, t).normalize(), o = lp.length / 3;
    for (const [p, r] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const w = c.clone().addScaledVector(e, p * s).addScaledVector(f, r * s); lp.push(w.x, w.y, w.z); ln.push(n.x, n.y, n.z); lu.push((p + 1) / 2, (r + 1) / 2); } li.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setAttribute('normal', new THREE.Float32BufferAttribute(ln, 3)); lg.setAttribute('uv', new THREE.Float32BufferAttribute(lu, 2)); lg.setIndex(li);
  const leafT = S.makeLeaves(), tc = new THREE.Color(), leaf = std({ map: leafT, alphaTest: .42, side: THREE.DoubleSide, roughness: .75 }, {
    vPars: 'uniform float uTime;', vMain: 'transformed+=vec3(sin(uTime*1.3+position.y*1.7+instanceMatrix[3].x),0.,cos(uTime*1.1+position.x*2.+instanceMatrix[3].z))*.028*(position.y-2.);', fPars: 'uniform vec3 uSunCol;',
    after: { map_fragment: 'if(length(vWV)<2.6+1.8*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))) discard;', normal_fragment_begin: 'normal=normalize(vNormal);', emissivemap_fragment: 'totalEmissiveRadiance+=diffuseColor.rgb*uSunCol*(.05+.16*pow(max(dot(normalize(vWV),uSunDir),0.),4.));' },
  });
  const ld = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafT, alphaTest: .42 });
  for (const m of many(lg, leaf, trees, { far: 650 })) { m.customDepthMaterial = ld; for (let i = 0; i < m.count; i++) m.setColorAt(i, tc.setHSL(.11 + R() * .07, .45, .50 + R() * .16)); }
  const fall = []; for (const [x, , z] of trees) for (let i = 0; i < (low ? 4 : 10); i++) { const a = R() * 6.28, d = Math.abs(R() + R() - 1) * 3.6, fx = x + Math.cos(a) * d, fz = z + Math.sin(a) * d; fall.push([fx, gy(fx, fz) + .013, fz, R() * 6, rr(.045, .085)]); }
  for (const m of many(new THREE.CircleGeometry(1, 5).rotateX(-Math.PI / 2), std({ color: 0xa87a14, roughness: .7 }), fall, { cast: false, far: 60 })) m.layers.set(1);

  // --- 信号機 ---
  const sig = D.signals.map(([x, z, ux, uz, ax, az, p, o, ok, arm]) => ({ x, z, ux, uz, ax, az, p, o, ok, arm, y: gy(x, z), rot: Math.atan2(-ux, -uz) })), sv = sig.filter((s) => s.ok), RX = (s, d) => [s.x - s.uz * d, s.z + s.ux * d];
  many(cyl(.09, .12, 6.2, 10), galv, sv.map((s) => { collide.dot(s.x, s.z, .16, s.y); return [s.x, s.y, s.z]; })); many(new THREE.CylinderGeometry(.05, .06, 5, 8).rotateZ(Math.PI / 2).translate(2.3, 5.75, 0), galv, sv.map((s) => [s.x, s.y, s.z, s.rot]));
  const hg = [new THREE.BoxGeometry(1.16, .36, .09).translate(0, 0, .05)]; for (let k = -1; k <= 1; k++) hg.push(new THREE.CylinderGeometry(.165, .165, .02, 20, 1, true).rotateX(Math.PI / 2).translate(k * .38, 0, .10));
  many(mergeGeometries(hg.map((g) => g.toNonIndexed())), std({ color: 0xb9bdbd, roughness: .45, metalness: .3, side: THREE.DoubleSide }), sv.map((s) => { const [x, z] = RX(s, s.arm); return [x, s.y + 5.75, z, s.rot]; }));
  const lens = new THREE.InstancedMesh(new THREE.CircleGeometry(.150, 20).translate(0, 0, .115), new THREE.MeshBasicMaterial(), sv.length * 3), M = new THREE.Matrix4(); lens.frustumCulled = false; sv.forEach((s, i) => { for (let k = 0; k < 3; k++) { const [x, z] = RX(s, s.arm + (k - 1) * .38); lens.setMatrixAt(i * 3 + k, M.makeRotationY(s.rot).setPosition(x, s.y + 5.75, z)); lens.setColorAt(i * 3 + k, new THREE.Color(0)); } }); scene.add(lens);
  const LC = [new THREE.Color(.05, 2.2, 1.5), new THREE.Color(3, 1.5, .1), new THREE.Color(3.2, .16, .08)], OFF = [new THREE.Color(.006, .03, .025), new THREE.Color(.035, .025, .005), new THREE.Color(.04, .008, .006)]; let ph = '';
  // 0 青 / 1 黄 / 2 赤
  const signal = (s, t) => { const c = (t + s.o * 6.5) % 30; return s.p === 0 ? (c < 13 ? 0 : c < 15.2 ? 1 : 2) : c < 16.5 ? 2 : c < 26.5 ? 0 : c < 28.5 ? 1 : 2; };
  const updateSignals = (t) => { const v = sv.map((s) => signal(s, t)), k = v.join(''); if (k === ph) return; ph = k; v.forEach((x, i) => { for (let j = 0; j < 3; j++) lens.setColorAt(i * 3 + j, x === j ? LC[j] : OFF[j]); }); lens.instanceColor.needsUpdate = true; };
  // 通り名の標識は、駅前通り (北東-南西) を向く信号に添える
  for (const s of sv) if (s.p === 0 && Math.abs(Math.abs(s.ux) - .71) < .09 && s.ux * s.uz < 0 && Math.hypot(s.x, s.z) < 420) signAt([s.x, s.z, -s.uz, s.ux, s.y], 1.5, 5.25, -.12, 1.5, .38, .05, S.uvStreet(), 32);

  // --- 車止め (ここから先は走れない) ---
  for (const [x, z, h, v] of D.bars) { const m = get('misc', x, z).at(x, z, v ? 0 : 1, v ? 1 : 0, gy(x, z)); for (let i = 0, n = Math.round(h * 2 / .5); i < n; i++) for (const y of [.55, .95]) m.box(-h + .25 + i * .5, y, 0, .5, .2, .05, i % 2 ? [.86, .84, .8] : [.75, .12, .05]); for (const o of [-h + .3, h - .3]) m.box(o, .55, 0, .07, 1.1, .4, DK); }

  // --- 電車 ---
  const cars = []; { const g = [], c = (geo, col) => { const n = geo.toNonIndexed(); n.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n.attributes.position.count }, () => col).flat(), 3)); g.push(n); }; c(new THREE.BoxGeometry(2.8, 2.5, 19.4).translate(0, 2.45, 0), [.62, .64, .66]); c(new THREE.BoxGeometry(2.5, .3, 19.2).translate(0, 3.8, 0), [.4, .41, .42]); c(new THREE.BoxGeometry(2.4, .8, 17).translate(0, .75, 0), [.08, .08, .09]); c(new THREE.BoxGeometry(2.83, .32, 19.42).translate(0, 1.75, 0), [.92, .72, .05]); const w = []; for (let i = -4; i <= 4; i++) w.push(new THREE.BoxGeometry(2.84, .95, 1.6).translate(0, 2.75, i * 2.05));
    const tm = std({ vertexColors: true, roughness: .35, metalness: .5 }), wm = std({ color: 0x223038, roughness: .1, emissive: 0xfff0d8, emissiveIntensity: 1 }, { fPars: 'uniform float uGlow,uLit;', after: { emissivemap_fragment: 'totalEmissiveRadiance*=uGlow*uLit*1.4;' } });
    D.trains.slice(0, 2).forEach((l, k) => { const cum = [0]; for (let i = 1; i < l.length; i++) cum.push(cum[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1])); const a = new THREE.InstancedMesh(mergeGeometries(g), tm, 8), b = new THREE.InstancedMesh(mergeGeometries(w), wm, 8); for (const m of [a, b]) { m.frustumCulled = false; scene.add(m); } cars.push({ l, cum, L: cum.at(-1), s: k ? 900 : 260, d: k ? -1 : 1, a, b }); }); }
  const Q4 = new THREE.Quaternion(), YY = new THREE.Vector3(0, 1, 0), on = (t, s) => { s = Math.min(t.L, Math.max(0, s)); let i = 1; while (i < t.cum.length - 1 && t.cum[i] < s) i++; const k = (s - t.cum[i - 1]) / (t.cum[i] - t.cum[i - 1] || 1), p = t.l[i - 1], n = t.l[i]; return [p[0] + (n[0] - p[0]) * k, p[1] + (n[1] - p[1]) * k]; };
  const updateTrains = (dt) => { for (const t of cars) { t.s += t.d * 17 * dt; if (t.s > t.L + 500 || t.s < -660) t.d *= -1; for (let i = 0; i < 8; i++) { const s = t.s + i * 20, ok = s > 10 && s < t.L - 10, p = on(t, s - 7), n = on(t, s + 7); M.compose(new THREE.Vector3((p[0] + n[0]) / 2, ok ? (g0(...p) + g0(...n)) / 2 + LOT + .16 : -90, (p[1] + n[1]) / 2), Q4.setFromAxisAngle(YY, Math.atan2(n[0] - p[0], n[1] - p[1])), new THREE.Vector3(1, 1, 1)); t.a.setMatrixAt(i, M); t.b.setMatrixAt(i, M); } t.a.instanceMatrix.needsUpdate = t.b.instanceMatrix.needsUpdate = true; } };

  // --- 照度マップ ---
  { const s = .6, w = Math.round((X1 - X0) * s), h = Math.round((Z1 - Z0) * s); const c = plan(w, h, s, (g) => { g.fillStyle = '#000'; g.fillRect(X0, Z0, X1 - X0, Z1 - Z0); g.globalCompositeOperation = 'lighter'; const spot = (x, z, r, col, k) => { const G = g.createRadialGradient(x, z, 0, x, z, r); for (const [t, v] of [[0, 1], [.24, .74], [.48, .38], [.72, .13], [1, 0]]) G.addColorStop(t, col(Math.round(v * k * 255))); g.fillStyle = G; g.fillRect(x - r, z - r, r * 2, r * 2); }; const red = (v) => `rgb(${v},0,0)`, grn = (v) => `rgb(0,${v},0)`; for (const [x, z, nx, nz] of D.lamps) spot(x + nx * 2, z + nz * 2, 17, red, .72); for (const [x, , z] of homeL) spot(x, z, 11, red, .5); for (const [x, z, l] of shopGlow) for (let t = 0; t < Math.max(1, l / 6); t++) spot(x, z, Math.min(9, 4 + l * .3), grn, .55); });
    const t = new THREE.CanvasTexture(c); t.flipY = false; U.uLampMap.value = t;
    const q = 2.5, tw = Math.round((X1 - X0) / q), th = Math.round((Z1 - Z0) / q), a = new Uint16Array(tw * th); for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) a[j * tw + i] = THREE.DataUtils.toHalfFloat(groundY(X0 + (i + .5) * q, Z0 + (j + .5) * q)); const T = new THREE.DataTexture(a, tw, th, THREE.RedFormat, THREE.HalfFloatType); T.minFilter = T.magFilter = THREE.LinearFilter; T.needsUpdate = true; U.uTop.value = T; U.uArea.value.set(X0, Z0, 1 / (X1 - X0), 1 / (Z1 - Z0)); }

  // --- まとめて配置 ---
  const road = roadMaterial(false), ground = groundMaterial();
  const steel = std({ vertexColors: false, color: 0x9a9088, roughness: .3, metalness: .8, side: THREE.DoubleSide }), SM = { road, ground, mark: roadMaterial(true), rail: steel, under: ground };
  for (const [n, S] of Object.entries(sheet)) for (const b of S.values()) { if (!b.i.length) continue; const g = new THREE.BufferGeometry(), f = (a, k) => new THREE.Float32BufferAttribute(a, k); g.setAttribute('position', f(b.p, 3)); g.setAttribute('normal', f(b.n, 3)); if (n === 'mark') g.setAttribute('color', f(b.t.flatMap((t) => [t, 1, 1]), 3)); if (n === 'ground' || n === 'under') { g.setAttribute('uv', f(b.u, 2)); g.setAttribute('aT', f(b.t, 1)); } g.setIndex(b.i); add(g, SM[n], n === 'under' ? {} : { cast: false, ground: true, far: n === 'mark' || n === 'rail' ? 420 : 0 }); b.p = b.n = b.u = b.t = b.i = null; }
  flush('ground', ground, { cast: false, ground: true, far: 260 });
  flush('wall', facadeMaterial()); flush('misc', miscMaterial(), { far: 620 }); flush('roof', miscMaterial({ roughness: .62 }, true)); 
  flush('sign', std({ map: signT, roughness: .42 }, { fPars: 'uniform float uSign;', after: { emissivemap_fragment: 'totalEmissiveRadiance+=diffuseColor.rgb*uSign;' } }));
  { const c = document.createElement('canvas'); c.width = 1024; c.height = 2048; const g = c.getContext('2d'); g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, 1024, 2048); g.fillStyle = '#23405e'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 84px "Zen Kaku Gothic New","Hiragino Sans","Yu Gothic",sans-serif'; D.places.forEach(([n], i) => g.fillText(n, 512, i * 128 + 66, 960)); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; flush('place', std({ map: t, roughness: .5 }, { fPars: 'uniform float uSign;', after: { emissivemap_fragment: 'totalEmissiveRadiance+=diffuseColor.rgb*uSign*.35;' } })); }
  flush('decal', std({ map: signT, transparent: true, roughness: .7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4, depthWrite: false, opacity: .82, side: THREE.DoubleSide }), { cast: false, ground: true, far: 160 });
  const fc = document.createElement('canvas'); fc.width = fc.height = 128; { const g = fc.getContext('2d'); g.strokeStyle = '#a9b5ac'; g.lineWidth = 2; for (let i = -128; i < 256; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.moveTo(i + 128, 0); g.lineTo(i, 128); g.stroke(); } } const ft = new THREE.CanvasTexture(fc); ft.wrapS = THREE.RepeatWrapping; ft.colorSpace = THREE.SRGBColorSpace; ft.anisotropy = aniso;
  flush('fence', std({ map: ft, transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: .5, metalness: .4 }), { cast: false, far: 420 });
  const updateCull = (x, z) => { const m = low ? .7 : 1; for (const [k, d] of cull) { const b = k.isInstancedMesh ? k.boundingSphere : k.geometry.boundingSphere; k.visible = Math.hypot(b.center.x - x, b.center.z - z) - b.radius < d * m; } };
  return { updateCull, bulb, signT, sig, signal, updateSignals, updateTrains };
}
