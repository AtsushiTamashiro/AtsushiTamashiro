// 幕張本郷: data/hongo.json (Overture Maps / OpenStreetMap ほか) から街を起こす
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { U, NOISE, rng, std, Builder } from './common.js';
import { LAYER } from './textures.js';
import { facadeMaterial } from './facade.js';
import * as S from './signs.js';

const CELL = 24, DEEP = -6.5, WALK = .14, LOT = .10;
// 当たり判定: 壁は線分、柱は円。CELL ごとの升目に入れておく
export const collide = {
  g: new Map(),
  add(o, x0, z0, x1, z1) { for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) { const k = i * 4096 + j; let a = this.g.get(k); if (!a) this.g.set(k, a = []); a.push(o); } },
  seg(ax, az, bx, bz, h, soft) { this.add({ ax, az, bx, bz, h, soft }, Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz)); },
  dot(x, z, r) { this.add({ x, z, r }, x, z, x, z); },
  near(x, z, r) { const s = new Set(); for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (const o of this.g.get(i * 4096 + j) || []) s.add(o); return [...s]; },
};
let H, HW, HH, HX, HZ; const HS = 2; // 地面の高さ (0.5 m 升)
export const groundY = (x, z) => { const i = ((x - HX) * HS) | 0, j = ((z - HZ) * HS) | 0; return i < 0 || j < 0 || i >= HW || j >= HH ? 0 : H[j * HW + i] / 255 * .3; };

const ROAD = /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray uTex; uniform float uWet,uRefOn,uTime; uniform sampler2D uRef; uniform vec2 uRes;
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
    fPars: (mark ? '#define MARK\n' : '') + NOISE + ROAD,
    after: { color_fragment: 'road(); diffuseColor.rgb=gA;', roughnessmap_fragment: 'roughnessFactor=gR;', normal_fragment_maps: 'normal=normalize((viewMatrix*vec4(gN.x*.8,1.,gN.y*.8,0.)).xyz);' },
    before: { opaque_fragment: /* glsl */`
if(uRefOn>.5&&cameraPosition.y+vWV.y>-1.){ vec3 V=normalize(vWV); float c=clamp(-V.y,0.,1.); float F=.02+.98*pow(1.-c,5.);
  vec2 uv=vec2(gl_FragCoord.x/uRes.x,1.-gl_FragCoord.y/uRes.y); float D=length(vWV);
  uv+=gN*vec2(.05,.11)*(1.-gP); float sp=mix(.075,.0025,gP)*mix(1.,.45,smoothstep(4.,60.,D)), j=h21(gl_FragCoord.xy+fract(uTime)*61.);
  vec3 s=vec3(0); float ws=0.; for(int i=0;i<7;i++){ float o=(float(i)+j)/7.*2.-1.; float g=exp(-o*o*2.); s+=min(textureLod(uRef,uv+vec2(o*sp*.12,o*sp),mix(2.6,.3,gP)).rgb,vec3(14.))*g; ws+=g; }
  outgoingLight=mix(outgoingLight,s/ws,clamp(F*1.25,0.,1.)*mix(gW*${mark ? '.38' : '.62'},1.,gP));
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
    normal_fragment_maps: 'if(abs(vNw.y)>.5){vec2 k=(gT.rg*2.-1.)*exp(-length(vWV)*.03);normal=normalize((viewMatrix*vec4(k.x,1.,k.y,0.)).xyz);}',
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

const TINT = [[[.55, .62, .66], [.42, .5, .55], [.6, .58, .52]], [[.78, .7, .58], [.62, .40, .28], [.70, .66, .60], [.55, .34, .26], [.82, .78, .70]], [[.86, .82, .74], [.80, .72, .62], [.74, .76, .76], [.88, .84, .80], [.66, .45, .34]], [[.80, .78, .74], [.62, .60, .57], [.72, .62, .50], [.50, .47, .45]], [[.88, .85, .78], [.80, .74, .63], [.70, .68, .64], [.90, .89, .86], [.62, .54, .45], [.44, .40, .37], [.76, .62, .48], [.72, .76, .78]]];
const ROOF = [[.17, .17, .18], [.23, .23, .245], [.27, .17, .12], [.13, .16, .23], [.31, .25, .20], [.36, .37, .38]];

export async function loadTown() { const r = await fetch('data/hongo.json'); if (!r.ok) throw new Error('地図データ ' + r.status); return r.json(); }

export function buildTown(scene, D, q, aniso) {
  const R = rng(1964), pick = (a) => a[Math.floor(R() * a.length)], rr = (a, b) => a + (b - a) * R(), [X0, X1, Z0, Z1] = D.box;
  const low = q === 'low', TILE = 215;
  // 区画ごとに分けて貯める (視野外を描かないため)
  const packs = {}, get = (n, x, z) => { const p = packs[n] ||= new Map(), k = Math.floor(x / TILE) * 64 + Math.floor(z / TILE); let b = p.get(k); if (!b) p.set(k, b = new Builder(n === 'wall' ? { aF: 4, aS: 4 } : n === 'ground' ? { aT: 1 } : {})); b.rot = null; return b; };
  const add = (g, m, o = {}) => { const k = new THREE.Mesh(g, m); k.castShadow = o.cast ?? true; k.receiveShadow = true; if (o.ground) k.layers.set(1); k.matrixAutoUpdate = false; scene.add(k); return k; };
  const flush = (n, m, o) => { for (const b of packs[n]?.values() || []) if (b.idx.length) add(b.build(), m, o); };

  // --- 地面の高さと照度の地図を、上空から描いて作る ---
  const plan = (w, h, s, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.setTransform(s, 0, 0, s, -X0 * s, -Z0 * s); fn(g); return c; };
  const path = (g, poly) => { g.beginPath(); for (const r of poly) { r.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.closePath(); } g.fill('evenodd'); };
  HX = X0; HZ = Z0; HW = (X1 - X0) * HS; HH = (Z1 - Z0) * HS;
  { const c = plan(HW, HH, HS, (g) => { const v = (h) => { const k = Math.round(h / .3 * 255); g.fillStyle = `rgb(${k},${k},${k})`; }; v(LOT); g.fillRect(X0, Z0, X1 - X0, Z1 - Z0); v(WALK); D.walk.forEach((p) => path(g, p)); v(0); D.road.forEach((p) => path(g, p)); }); const d = c.getContext('2d').getImageData(0, 0, HW, HH).data; H = new Uint8Array(HW * HH); for (let i = 0; i < H.length; i++) H[i] = d[i * 4]; c.width = 0; }
  const shopGlow = [];

  // --- 面の三角形分割 ---
  const flat = (name, poly, y, t) => {
    const rings = poly.map((r) => r.map(([x, z]) => new THREE.Vector2(x, z))), pts = rings.flat(), f = THREE.ShapeUtils.triangulateShape(rings[0], rings.slice(1));
    const g = new THREE.BufferGeometry(), p = new Float32Array(pts.length * 3), n = new Float32Array(pts.length * 3), T = new Float32Array(pts.length).fill(t); pts.forEach((v, i) => { p[i * 3] = v.x; p[i * 3 + 1] = y; p[i * 3 + 2] = v.y; n[i * 3 + 1] = 1; });
    const ix = []; for (const [a, b, c] of f) { const A = pts[a], B = pts[b], C = pts[c]; ((B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) < 0) ? ix.push(a, b, c) : ix.push(a, c, b); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pts.length * 2), 2)); g.setAttribute('aT', new THREE.BufferAttribute(T, 1)); g.setIndex(ix); (flats[name] ||= []).push(g);
  };
  const flats = {};
  // 折れ線に沿った帯。y は数値または関数
  const ribbon = (name, line, w, y, col, ex, off = 0) => { let s = 0; const Y = typeof y === 'function' ? y : () => y;
    for (let i = 0; i + 1 < line.length; i++) { const [ax, az] = line[i], [bx, bz] = line[i + 1], l = Math.hypot(bx - ax, bz - az); if (l < .02) continue; const nx = -(bz - az) / l, nz = (bx - ax) / l, h = w / 2, o0 = off - h, o1 = off + h, b = get(name, ax, az); const ya = Y(ax, az), yb = Y(bx, bz);
      b.quad([ax + nx * o1, ya, az + nz * o1], [bx + nx * o1, yb, bz + nz * o1], [bx + nx * o0, yb, bz + nz * o0], [ax + nx * o0, ya, az + nz * o0], [0, 1, 0], col, [h, s, h, s + l, -h, s + l, -h, s], ex); s += l; } };
  // 折れ線に沿った壁
  const wallLine = (name, line, w, y0, y1, col, faces = 55, solid = 0) => { for (let i = 0; i + 1 < line.length; i++) { const [ax, az] = line[i], [bx, bz] = line[i + 1], l = Math.hypot(bx - ax, bz - az); if (l < .05) continue; get(name, ax, az).at(ax, az, (bx - ax) / l, (bz - az) / l).box(l / 2, (y0 + y1) / 2, 0, l + w * .5, y1 - y0, w, col, faces); if (solid) collide.seg(ax, az, bx, bz, solid); } };
  const T = (t) => ({ aT_: [t] });

  D.road.forEach((p) => flat('road', p, 0, 0)); D.motoTop.forEach((p) => flat('road', p, -.03, 0));
  D.walk.forEach((p) => flat('ground', p, WALK, 4)); D.land.forEach(([k, ps]) => ps.forEach((p) => flat('ground', p, LOT, k)));
  D.hole.forEach((p) => flat('ground', p, DEEP, 7));
  const kerb = (ps, y) => ps.forEach((p) => p.forEach((r) => r.forEach(([ax, az], i) => { const [bx, bz] = r[(i + 1) % r.length], l = Math.hypot(bx - ax, bz - az); if (l < .05) return; get('ground', ax, az).at(ax, az, (bx - ax) / l, (bz - az) / l).quad([0, 0, 0], [l, 0, 0], [l, y, 0], [0, y, 0], [0, 0, 1], undefined, undefined, T(5)); })));
  kerb(D.walk, WALK); D.land.forEach(([, ps]) => kerb(ps, LOT));
  D.tact.forEach((l) => ribbon('ground', l, .3, WALK + .004, undefined, T(6)));

  // --- 路面標示 ---
  const WH = [1, 1, 1], YE = [2, 1, 1];
  for (const [k, w, l] of D.marks) {
    if (k !== 'd') { ribbon('mark', l, w, .004, k === 'y' ? YE : WH); continue; }
    let s = 0; for (let i = 0; i + 1 < l.length; i++) { const [ax, az] = l[i], [bx, bz] = l[i + 1], L = Math.hypot(bx - ax, bz - az); let t = -(s % 10); for (; t < L; t += 10) { const a = Math.max(0, t), b = Math.min(L, t + 5); if (b > a) ribbon('mark', [[ax + (bx - ax) * a / L, az + (bz - az) * a / L], [ax + (bx - ax) * b / L, az + (bz - az) * b / L]], w, .004, WH); } s += L; }
  }
  for (const [a, b, c, d] of D.stops) ribbon('mark', [[a, b], [c, d]], .45, .004, WH);
  for (const [x, z, ux, uz, h] of D.cross) for (let o = -h + .5; o < h - .2; o += .9) ribbon('mark', [[x - uz * o - ux * 1.8, z + ux * o - uz * 1.8], [x - uz * o + ux * 1.8, z + ux * o + uz * 1.8]], .45, .005, WH);

  // --- 京葉道路: 掘割から地表へ ---
  const my = (x) => { const t = Math.min(1, Math.max(0, (x - 110) / 105)); return -6.35 + 6.35 * t * t * (3 - 2 * t) - .02; };
  const dense = (l, m) => { const o = [l[0]]; for (let i = 0; i + 1 < l.length; i++) { const L = Math.hypot(l[i + 1][0] - l[i][0], l[i + 1][1] - l[i][1]), n = Math.ceil(L / m); for (let k = 1; k <= n; k++) o.push([l[i][0] + (l[i + 1][0] - l[i][0]) * k / n, l[i][1] + (l[i + 1][1] - l[i][1]) * k / n]); } return o; };
  for (const [l0, h] of D.moto) { const l = dense(l0, 8); ribbon('mroad', l, h * 2 + 1.6, (x) => my(x)); for (const s of [-1, 1]) { ribbon('mark', l, .18, (x) => my(x) + .012, WH, undefined, s * (h - .6)); } if (h > 4) for (let i = 0; i + 1 < l.length; i += 2) ribbon('mark', [l[i], l[i + 1]], .15, (x) => my(x) + .012, WH); }

  // --- 掘割の擁壁・柵・橋の高欄 ---
  const CON = [.56, .55, .52], cuts = [...D.fence, ...D.rim];
  for (const l of cuts) wallLine('misc', l, .3, DEEP - .2, LOT, CON, 48);
  for (const l of D.rim) { wallLine('misc', l, .28, -.7, .95, [.66, .65, .62], 63, 1); wallLine('misc', l, .34, .95, 1.03, [.5, .5, .48], 55); }
  for (const l of D.fence) { wallLine('misc', l, .22, LOT, .42, CON, 52, 1.2); for (let i = 0; i + 1 < l.length; i++) { const [ax, az] = l[i], [bx, bz] = l[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < .05) continue; const dx = (bx - ax) / L, dz = (bz - az) / L; get('fence', ax, az).at(ax, az, dx, dz).quad([0, .4, 0], [L, .4, 0], [L, 2, 0], [0, 2, 0], [0, 0, 1], [1, 1, 1], [0, 0, L / 1.6, 0, L / 1.6, 1, 0, 1]); const m = get('misc', ax, az).at(ax, az, dx, dz); m.box(L / 2, 2, 0, L, .05, .05, [.55, .6, .56]); if (!low || L > 1) for (let t = 1; t < L; t += 2.6) m.box(t, 1.2, 0, .055, 1.65, .055, [.55, .6, .56], 51); } }
  for (const l of D.topEdge) { wallLine('misc', l, .2, -.1, 1, [.62, .61, .58], 55, 3); wallLine('misc', l, .08, 1, 3.2, [.52, .60, .60], 55); }

  // --- 線路 ---
  for (const l of D.rails) { ribbon('ground', l, 2.5, DEEP + .05, undefined, T(8)); for (const s of [-1, 1]) ribbon('rail', l, .07, DEEP + .2, [.6, .56, .52], undefined, s * .55); }

  // --- 建物 ---
  let nb = 0; const BK = S.uvBlack(), DK = [.12, .12, .125];
  const signAt = (rot, cx, cy, cz, sx, sy, sz, uv, show) => { const b = get('sign', rot[0], rot[1]); b.at(...rot); const st = b.idx.length / 6; b.box(cx, cy, cz, sx, sy, sz, [1, 1, 1]); [1, 2, 4, 8, 16, 32].forEach((k, i) => { const o = (st + i) * 8, src = show & k ? uv : BK; for (let j = 0; j < 8; j++) b.uv[o + j] = src[j]; }); };
  for (const B of D.bld) {
    const ring = B.r, n = ring.length; let A = 0; for (let i = 0; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n]; A += a[0] * b[1] - b[0] * a[1]; } if (A > 0) ring.reverse(); A = Math.abs(A / 2);
    const cx = ring.reduce((s, p) => s + p[0], 0) / n, cz = ring.reduce((s, p) => s + p[1], 0) / n, seed = ++nb * 1.37;
    const edges = ring.map((a, i) => { const b = ring[(i + 1) % n], w = Math.hypot(b[0] - a[0], b[1] - a[1]) || .01; return { a, w, dx: (b[0] - a[0]) / w, dz: (b[1] - a[1]) / w, b }; });
    if (B.b === 0 || B.s === 'S') for (const e of edges) collide.seg(e.a[0], e.a[1], e.b[0], e.b[1], B.s === 'C' ? 2.2 : 9);
    const cap = (y, t, name = 'misc', col = [.32, .31, .3]) => { const f = THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), []), b = get(name, cx, cz), o = b.p.length / 3; for (const [x, z] of ring) { b.p.push(x, y, z); b.n.push(0, t, 0); b.c.push(...col); b.uv.push(0, 0); } for (const k of f) b.idx.push(o + k[0], o + k[1], o + k[2]); };
    const band = (y0, y1, w, col) => { for (const e of edges) if (e.w > .3) get('misc', cx, cz).at(e.a[0], e.a[1], e.dx, e.dz).box(e.w / 2, (y0 + y1) / 2, 0, e.w + w, y1 - y0, w, col, 63); };
    if (B.s === 'C') { // 上屋: 屋根と柱だけ
      const p = B.b < 0, y = p ? DEEP + 5 : 2.7; cap(y, 1, 'misc', [.5, .52, .52]); band(y - .28, y + .05, .12, [.62, .63, .62]); if (p) { cap(DEEP + 1.1, 1, 'misc', [.45, .44, .42]); band(DEEP, DEEP + 1.1, .1, CON); }
      for (const e of edges) for (let t = Math.min(1, e.w / 2); t < e.w; t += 7) get('misc', cx, cz).at(e.a[0], e.a[1], e.dx, e.dz).box(t, (y + (p ? DEEP : 0)) / 2, -.4, .16, y - (p ? DEEP : 0), .16, [.6, .62, .62], 51); continue;
    }
    const st = B.s === 'H' ? 4 : B.s === 'S' ? 3 : B.f > 9 ? 2 : B.s === 'a' ? pick([2, 2, 2, 1, 3]) : pick([0, 1, 1, 2, 3, 3]);
    const fh = st === 4 ? 2.85 : st === 2 ? 2.95 : 3.4, shop = B.s === 's', gh = st === 4 ? .42 : shop ? (st === 0 ? 5 : 4.2) : .4, tint = pick(TINT[st]).map((c) => c * rr(.86, 1.06)), bay = st === 0 ? rr(1.3, 1.9) : st === 1 ? rr(2.2, 3.1) : st === 2 ? rr(3.4, 4.4) : st === 4 ? rr(2.7, 3.6) : rr(3, 4);
    const base = B.s === 'S' ? DEEP : .05, h = B.s === 'S' ? 15 : gh + (shop ? B.f - 1 : B.f) * fh + (st === 4 ? .15 : 1.1), top = base + h, c1 = tint.map((c) => c * .82);
    const W = get('wall', cx, cz);
    for (const e of edges) { const w = e.w; W.at(e.a[0], e.a[1], e.dx, e.dz).quad([0, base, 0], [w, base, 0], [w, top, 0], [0, top, 0], [0, 0, 1], tint, undefined, { aF: [[0, 0, w, h], [w, 0, w, h], [w, h, w, h], [0, h, w, h]], aS_: [seed, w < 2.1 ? 5 : st, bay, shop ? fh : -fh] }); }
    if (B.s === 'S') { cap(top, 1); band(top - .3, top + .1, .4, c1); for (const e of edges) if (e.w > 9 && e.dz * -1 > .2 && e.dx > -.9) signAt([e.a[0], e.a[1], e.dx, e.dz], e.w / 2, 5.6, .25, Math.min(e.w - 1, 9), Math.min(e.w - 1, 9) / 4, .3, S.uvStation(), 16); continue; }

    if (st === 4) {
      // 住宅: 最長辺の向きに合わせた外接矩形へ屋根をかける
      const L = edges.reduce((a, b) => (b.w > a.w ? b : a)), rot = [L.a[0], L.a[1], L.dx, L.dz]; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const [x, z] of ring) { const px = x - L.a[0], pz = z - L.a[1], u = px * L.dx + pz * L.dz, v = -px * L.dz + pz * L.dx; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      if (B.g) {
        const o = .42, su = u1 - u0, sv = v1 - v0, along = su >= sv, col = pick(ROOF).map((c) => c * rr(.85, 1.15)), b = get('roof', cx, cz), m = get('misc', cx, cz); b.rot = along ? rot : [L.a[0] - L.dz * v0 + L.dx * u1, L.a[1] + L.dx * v0 + L.dz * u1, -L.dz, L.dx]; // 棟を局所 x 軸へ
        const lx0 = along ? u0 : 0, lx1 = along ? u1 : sv, lz0 = along ? v0 : 0, lz1 = along ? v1 : su, hw = (lz1 - lz0) / 2 + o, mz = (lz0 + lz1) / 2, rise = hw * rr(.42, .6), y0 = top - .04, y1 = y0 + rise, xa = lx0 - o, xb = lx1 + o, hip = R() < .42 ? Math.min(hw, (xb - xa) / 2 - .3) : 0, sl = Math.hypot(hw, rise), ny = hw / sl, nz = rise / sl, za = mz - hw, zb = mz + hw; m.rot = b.rot;
        b.quad([xa, y0, zb], [xb, y0, zb], [xb - hip, y1, mz], [xa + hip, y1, mz], [0, ny, nz], col, [xa, 0, xb, 0, xb - hip, sl, xa + hip, sl]); b.quad([xb, y0, za], [xa, y0, za], [xa + hip, y1, mz], [xb - hip, y1, mz], [0, ny, -nz], col, [xb, 0, xa, 0, xa + hip, sl, xb - hip, sl]);
        if (hip) { const s2 = Math.hypot(hip, rise), a = rise / s2, c = hip / s2; b.quad([xb, y0, zb], [xb, y0, za], [xb - hip, y1, mz], [xb - hip, y1, mz], [a, c, 0], col, [zb, 0, za, 0, mz, s2, mz, s2]); b.quad([xa, y0, za], [xa, y0, zb], [xa + hip, y1, mz], [xa + hip, y1, mz], [-a, c, 0], col, [za, 0, zb, 0, mz, s2, mz, s2]); }
        else for (const [x, s] of [[lx1 - .02, 1], [lx0 + .02, -1]]) { const k = rise * (hw - o) / hw; m.quad([x, y0 + .2, mz + s * (hw - o)], [x, y0 + .2, mz - s * (hw - o)], [x, y0 + k + .2, mz], [x, y0 + k + .2, mz], [s, 0, 0], tint); m.box(s > 0 ? xb - .06 : xa + .06, y0 + .02, mz, .1, .16, hw * 2, c1, 63); }
        m.quad([xa, y0 - .02, za], [xb, y0 - .02, za], [xb, y0 - .02, zb], [xa, y0 - .02, zb], [0, -1, 0], [.62, .6, .56]); for (const z of [za, zb]) m.box((xa + xb) / 2, y0 + .01, z, xb - xa, .13, .1, [.72, .71, .68]); m.box((xa + xb) / 2, y1 + .03, mz, xb - xa - 2 * hip, .16, .24, col.map((c) => c * .9));
      } else { cap(top, 1, 'misc', [.4, .4, .39]); band(top - .25, top + .12, .16, c1); }
      // 南向きのベランダ・玄関庇・室外機
      const E = edges.filter((e) => e.w > 3.4), so = E.reduce((a, b) => (!a || b.dx > a.dx ? b : a), null);
      if (so && so.dx > .35 && B.f > 1) { const w = Math.min(so.w - .8, rr(2.6, 5)), m = get('misc', cx, cz).at(so.a[0], so.a[1], so.dx, so.dz), y = 3.35, u = so.w / 2; m.box(u, y, .5, w, .12, 1, c1); m.box(u, y + .55, 1, w, 1.05, .06, R() < .5 ? tint : [.75, .77, .78]); m.box(u - w / 2, y + .55, .5, .06, 1.05, 1, c1); m.box(u + w / 2, y + .55, .5, .06, 1.05, 1, c1); }
      if (E.length) { const e = pick(E), m = get('misc', cx, cz).at(e.a[0], e.a[1], e.dx, e.dz); m.box(rr(.8, e.w - .8), 2.55, .45, 1.5, .1, .9, c1); m.box(rr(.6, e.w - .6), .4, .25, .75, .6, .3, [.75, .75, .72]); }
      continue;
    }
    // 中高層: 屋上・笠木・バルコニー・店先
    cap(top - .02, 1); band(top - .3, top + .1, .3, c1); const big = A > 90; if (big) { const m = get('misc', cx, cz); m.rot = null; const L = edges.reduce((a, b) => (b.w > a.w ? b : a)); m.at(cx, cz, L.dx, L.dz); m.box(0, top + 1.3, 0, Math.min(4, Math.sqrt(A) * .3), 2.6, Math.min(4.5, Math.sqrt(A) * .32), c1, 55); if (R() < .4) m.box(.3, top + 3.5, 0, 1.8, 1.7, 1.8, [.62, .64, .63]); for (let i = 0; i < 3; i++) m.box(rr(-.25, .25) * Math.sqrt(A), top + .5, rr(-.25, .25) * Math.sqrt(A), 1.4, 1, .9, [.55, .56, .55], 55); }
    const E = edges.filter((e) => e.w > 4); if (!E.length) continue; const south = E.reduce((a, b) => (b.dx * Math.min(b.w, 25) > a.dx * Math.min(a.w, 25) ? b : a)), y0 = gh + base, nf = shop ? B.f - 1 : B.f;
    if (st === 2 && nf > 0) { const e = south, m = get('misc', cx, cz).at(e.a[0], e.a[1], e.dx, e.dz), bw = e.w - 1, bars = R() < .4, n = Math.max(1, Math.floor((e.w - 1.4) / bay)); for (let i = shop ? 0 : 1; i < nf; i++) { const y = y0 + i * fh, u = e.w / 2; m.box(u, y, .6, bw, .16, 1.2, c1); if (bars && !low) { m.box(u, y + 1.12, 1.14, bw, .06, .06, DK); for (let k = .1; k < bw; k += .4) m.box(u - bw / 2 + k, y + .6, 1.14, .03, 1.05, .03, DK, 51); } else m.box(u, y + .6, 1.16, bw, 1.06, .07, tint); for (let k = 0; k <= n; k++) m.box(u - bw / 2 + k * bw / n, y + fh / 2, .56, .07, fh - .1, 1.1, c1, 55); } }
    for (const e of E) {
      const nx = -e.dz, nz = e.dx, mx = e.a[0] + e.dx * e.w / 2, mz = e.a[1] + e.dz * e.w / 2; let front = false; for (const o of [2, 4, 6]) if (groundY(mx + nx * o, mz + nz * o) < .02 || groundY(mx + nx * o, mz + nz * o) > .125) front = true;
      const rot = [e.a[0], e.a[1], e.dx, e.dz], m = get('misc', cx, cz).at(...rot);
      if (st === 3) for (let i = 0; i <= nf; i++) m.box(e.w / 2, y0 + i * fh, .12, e.w + .24, .16, .26, tint);
      if (st === 1) for (let i = 0; i <= nf; i++) m.box(e.w / 2, y0 + i * fh, .06, e.w + .12, .2, .14, c1);
      if (!front || !shop) continue; shopGlow.push([mx + nx * 1.5, mz + nz * 1.5, e.w]);
      const n = Math.max(1, Math.floor(e.w / 5)), cw = e.w / n; for (let i = 0; i < n; i++) if (R() < (st ? .85 : .3)) { const u = (i + .5) * cw, w = Math.min(cw - .5, 4); signAt(rot, u, gh - .37, .1, w, .82, .2, S.uvH(Math.floor(R() * 24)), 16); if (R() < .45) { const c = pick([[.5, .08, .06], [.06, .26, .2], [.62, .5, .3], [.08, .14, .32]]); m.box(u, gh - .97, .62, cw - .5, .05, 1.25, c); m.box(u, gh - 1.09, 1.23, cw - .5, .24, .03, c); } }
      if (st !== 2 || e !== south) { let y = gh + 1.6; const u = R() < .5 ? .5 : e.w - .5; for (let i = 0, k = Math.floor(rr(0, 3.4)); i < k && y + 2.6 < h; i++) { const sy = rr(2.2, 3.4); signAt(rot, u, y + sy / 2, .85, .22, sy, sy / 4 + .05, S.uvV(Math.floor(R() * 32)), 3); y += sy + .2; } }
      if (R() < .3) signAt(rot, rr(.8, e.w - .8), 1.05, .45, 1, 1.85, .75, S.uvVend(Math.floor(R() * 3)), 16);
    }
  }
  // 塀と生垣
  const WC = [[.55, .54, .51], [.80, .77, .70], [.33, .22, .14], [.10, .15, .04]]; for (const w of D.walls) { const k = w[w.length - 1], l = w.slice(0, -1), hh = [1.25, 1.35, 1.5, 1.15][k]; wallLine('misc', l, k === 3 ? .5 : .13, .05, hh, WC[k], 55, 1); if (k < 2) wallLine('misc', l, .2, hh, hh + .06, WC[k].map((c) => c * .85), 55); }

  // --- 路面の文字とマンホール ---
  const signT = S.makeSigns(aniso);
  const dq = (x, z, w, l, uv, ux, uz) => { get('decal', x, z).at(x, z, -uz, ux).quad([-w / 2, .012, -l / 2], [w / 2, .012, -l / 2], [w / 2, .012, l / 2], [-w / 2, .012, l / 2], [0, 1, 0], [1, 1, 1], uv); };
  for (const [x, z, ux, uz, h] of D.tomare) { const lx = uz, lz = -ux; dq(x - ux * 3.2 + lx * h * .48, z - uz * 3.2 + lz * h * .48, 1.7, 3.8, S.uvStop(), ux, uz); }
  for (const [k, l] of D.lines) for (let i = 0; i + 1 < l.length; i++) { const [ax, az] = l[i], [bx, bz] = l[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 14) continue; const ux = (bx - ax) / L, uz = (bz - az) / L; for (let t = rr(4, 20); t < L; t += rr(28, 60)) { const o = rr(-1.2, 1.2), x = ax + ux * t - uz * o, z = az + uz * t + ux * o; if (groundY(x, z) === 0) dq(x, z, .66, .66, S.uvHole(), ux, uz); } if (k === 2 && L > 45) { const x = ax + ux * L / 2 + uz * 1.8, z = az + uz * L / 2 - ux * 1.8; if (groundY(x, z) === 0) dq(x, z, 1.5, 4.4, S.uv40(), ux, uz); } }

  // --- 標識・並木・街灯・電柱 (インスタンス) ---
  const cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n).translate(0, h / 2, 0);
  const inst = (g, m, list, o = {}) => { const k = new THREE.InstancedMesh(g, m, list.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0); list.forEach(([x, y, z, r = 0, s = 1], i) => k.setMatrixAt(i, M.compose(new THREE.Vector3(x, y, z), Q.setFromAxisAngle(Y, r), new THREE.Vector3(s, s, s)))); k.castShadow = o.cast ?? true; k.receiveShadow = true; k.computeBoundingSphere(); scene.add(k); return k; };
  const tiled = (list) => { const m = new Map(); for (const p of list) { const k = Math.floor(p[0] / TILE) * 64 + Math.floor(p[2] / TILE); (m.get(k) || m.set(k, []).get(k)).push(p); } return [...m.values()]; };
  const many = (g, m, list, o) => tiled(list).map((l) => inst(g, m, l, o));
  const pole = std({ color: 0x3a4440, roughness: .45, metalness: .6 }), galv = std({ color: 0x8c9090, roughness: .5, metalness: .55 }), bulb = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const lamps = D.lamps.map(([x, z, nx, nz]) => { collide.dot(x, z, .16); return [x, groundY(x, z), z, Math.atan2(-nz, nx)]; }); // +x が車道側
  many(mergeGeometries([cyl(.06, .1, 7.6), new THREE.CylinderGeometry(.045, .05, 2.1, 6).rotateZ(Math.PI / 2 - .12).translate(.95, 7.62, 0), new THREE.CylinderGeometry(.14, .16, .5, 8).translate(0, .25, 0), new THREE.SphereGeometry(.27, 10, 6).scale(1.5, .42, 1).translate(2, 7.7, 0)]), pole, lamps);
  many(new THREE.SphereGeometry(.22, 8, 5).scale(1.5, .4, 1).translate(2, 7.63, 0), bulb, lamps, { cast: false });
  const polesL = [], homeL = [], wp = []; D.chains.forEach((c) => c.forEach(([x, z], i) => { const a = c[Math.max(0, i - 1)], b = c[Math.min(c.length - 1, i + 1)], r = Math.atan2(-(b[1] - a[1]), b[0] - a[0]) + Math.PI / 2; polesL.push([x, .08, z, c.length > 1 ? r : 0]); collide.dot(x, z, .2); if (i % 2 === 0) homeL.push([x, .08, z, r]);
    if (i + 1 < c.length) { const [x2, z2] = c[i + 1], l = Math.hypot(x2 - x, z2 - z), nx = -(z2 - z) / l, nz = (x2 - x) / l; if (l < 70) for (const [o, h] of low ? [[0, 10.3], [.2, 7]] : [[-.85, 10.3], [0, 10.3], [.85, 10.3], [-.6, 9.4], [.6, 9.4], [.2, 7], [.25, 6.7]]) for (let t = 0; t < 6; t++) for (const e of [t / 6, (t + 1) / 6]) wp.push(x + (x2 - x) * e + nx * o, .15 + h - 1 * 4 * e * (1 - e), z + (z2 - z) * e + nz * o); } }));
  many(mergeGeometries([cyl(.13, .19, 11, 8), new THREE.BoxGeometry(1.9, .1, .1).translate(0, 10.2, 0), new THREE.BoxGeometry(1.5, .1, .1).translate(0, 9.3, 0), new THREE.CylinderGeometry(.32, .32, .95, 10).translate(.42, 8, 0)]), std({ color: 0x77736c, roughness: .85 }), polesL);
  many(new THREE.BoxGeometry(.5, .1, .16).translate(.45, 5, 0), bulb, homeL, { cast: false });
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); const m = new THREE.LineBasicMaterial({ color: 0x0b0b0c }); m.onBeforeCompile = (s) => Object.assign(s.uniforms, U); scene.add(new THREE.LineSegments(g, m)); }

  const trees = D.trees.map(([x, z, s]) => { collide.dot(x, z, .2); return [x, groundY(x, z), z, R() * 6, s]; }); const cr = rng(9), tr = [];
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
  for (const m of many(lg, leaf, trees)) { m.customDepthMaterial = ld; for (let i = 0; i < m.count; i++) m.setColorAt(i, tc.setHSL(.11 + R() * .07, .45, .50 + R() * .16)); }
  const fall = []; for (const [x, , z] of trees) for (let i = 0; i < (low ? 4 : 10); i++) { const a = R() * 6.28, d = Math.abs(R() + R() - 1) * 3.6, fx = x + Math.cos(a) * d, fz = z + Math.sin(a) * d; fall.push([fx, groundY(fx, fz) + .013, fz, R() * 6, rr(.045, .085)]); }
  for (const m of many(new THREE.CircleGeometry(1, 5).rotateX(-Math.PI / 2), std({ color: 0xa87a14, roughness: .7 }), fall, { cast: false })) m.layers.set(1);

  // --- 信号機 ---
  const sig = D.signals.map(([x, z, ux, uz, ax, az, p, o, ok, arm]) => ({ x, z, ux, uz, ax, az, p, o, ok, arm, rot: Math.atan2(-ux, -uz) })), sv = sig.filter((s) => s.ok), RX = (s, d) => [s.x - s.uz * d, s.z + s.ux * d];
  many(cyl(.09, .12, 6.2, 10), galv, sv.map((s) => { collide.dot(s.x, s.z, .16); return [s.x, .1, s.z]; })); many(new THREE.CylinderGeometry(.05, .06, 5, 8).rotateZ(Math.PI / 2).translate(2.3, 5.75, 0), galv, sv.map((s) => [s.x, 0, s.z, s.rot]));
  const hg = [new THREE.BoxGeometry(1.24, .44, .2)]; for (let k = -1; k <= 1; k++) hg.push(new THREE.CylinderGeometry(.19, .19, .3, 12, 1, true, Math.PI * .5, Math.PI).rotateX(Math.PI / 2).translate(k * .38, 0, .2));
  many(mergeGeometries(hg.map((g) => g.toNonIndexed())), std({ color: 0x5d6664, roughness: .5, metalness: .3, side: THREE.DoubleSide }), sv.map((s) => { const [x, z] = RX(s, s.arm); return [x, 5.75, z, s.rot]; }));
  const lens = new THREE.InstancedMesh(new THREE.CircleGeometry(.155, 18).translate(0, 0, .115), new THREE.MeshBasicMaterial(), sv.length * 3), M = new THREE.Matrix4(); lens.frustumCulled = false; sv.forEach((s, i) => { for (let k = 0; k < 3; k++) { const [x, z] = RX(s, s.arm + (k - 1) * .38); lens.setMatrixAt(i * 3 + k, M.makeRotationY(s.rot).setPosition(x, 5.75, z)); lens.setColorAt(i * 3 + k, new THREE.Color(0)); } }); scene.add(lens);
  const LC = [new THREE.Color(.05, 2.2, 1.5), new THREE.Color(3, 1.5, .1), new THREE.Color(3.2, .16, .08)], OFF = [new THREE.Color(.006, .03, .025), new THREE.Color(.035, .025, .005), new THREE.Color(.04, .008, .006)]; let ph = '';
  // 0 青 / 1 黄 / 2 赤
  const signal = (s, t) => { const c = (t + s.o * 6.5) % 30; return s.p === 0 ? (c < 13 ? 0 : c < 15.2 ? 1 : 2) : c < 16.5 ? 2 : c < 26.5 ? 0 : c < 28.5 ? 1 : 2; };
  const updateSignals = (t) => { const v = sv.map((s) => signal(s, t)), k = v.join(''); if (k === ph) return; ph = k; v.forEach((x, i) => { for (let j = 0; j < 3; j++) lens.setColorAt(i * 3 + j, x === j ? LC[j] : OFF[j]); }); lens.instanceColor.needsUpdate = true; };
  // 通り名の標識は、駅前通り (北東-南西) を向く信号に添える
  for (const s of sv) if (s.p === 0 && Math.abs(Math.abs(s.ux) - .71) < .09 && s.ux * s.uz < 0 && Math.hypot(s.x, s.z) < 420) signAt([s.x, s.z, -s.uz, s.ux], 1.5, 5.25, -.12, 1.5, .38, .05, S.uvStreet(), 32);

  // --- 車止め (ここから先は走れない) ---
  for (const [x, z, h, v] of D.bars) { const m = get('misc', x, z).at(x, z, v ? 0 : 1, v ? 1 : 0); for (let i = 0, n = Math.round(h * 2 / .5); i < n; i++) for (const y of [.55, .95]) m.box(-h + .25 + i * .5, y, 0, .5, .2, .05, i % 2 ? [.86, .84, .8] : [.75, .12, .05]); for (const o of [-h + .3, h - .3]) m.box(o, .55, 0, .07, 1.1, .4, DK); }

  // --- 電車 ---
  const cars = []; { const g = [], c = (geo, col) => { const n = geo.toNonIndexed(); n.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n.attributes.position.count }, () => col).flat(), 3)); g.push(n); }; c(new THREE.BoxGeometry(2.8, 2.5, 19.4).translate(0, 2.45, 0), [.62, .64, .66]); c(new THREE.BoxGeometry(2.5, .3, 19.2).translate(0, 3.8, 0), [.4, .41, .42]); c(new THREE.BoxGeometry(2.4, .8, 17).translate(0, .75, 0), [.08, .08, .09]); c(new THREE.BoxGeometry(2.83, .32, 19.42).translate(0, 1.75, 0), [.92, .72, .05]); const w = []; for (let i = -4; i <= 4; i++) w.push(new THREE.BoxGeometry(2.84, .95, 1.6).translate(0, 2.75, i * 2.05));
    const tm = std({ vertexColors: true, roughness: .35, metalness: .5 }), wm = std({ color: 0x223038, roughness: .1, emissive: 0xfff0d8, emissiveIntensity: 1 }, { fPars: 'uniform float uGlow,uLit;', after: { emissivemap_fragment: 'totalEmissiveRadiance*=uGlow*uLit*1.4;' } });
    D.trains.slice(0, 2).forEach((l, k) => { const cum = [0]; for (let i = 1; i < l.length; i++) cum.push(cum[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1])); const a = new THREE.InstancedMesh(mergeGeometries(g), tm, 8), b = new THREE.InstancedMesh(mergeGeometries(w), wm, 8); for (const m of [a, b]) { m.frustumCulled = false; scene.add(m); } cars.push({ l, cum, L: cum.at(-1), s: k ? 900 : 260, d: k ? -1 : 1, a, b }); }); }
  const Q4 = new THREE.Quaternion(), YY = new THREE.Vector3(0, 1, 0), on = (t, s) => { s = Math.min(t.L, Math.max(0, s)); let i = 1; while (i < t.cum.length - 1 && t.cum[i] < s) i++; const k = (s - t.cum[i - 1]) / (t.cum[i] - t.cum[i - 1] || 1), p = t.l[i - 1], n = t.l[i]; return [p[0] + (n[0] - p[0]) * k, p[1] + (n[1] - p[1]) * k]; };
  const updateTrains = (dt) => { for (const t of cars) { t.s += t.d * 17 * dt; if (t.s > t.L + 500 || t.s < -660) t.d *= -1; for (let i = 0; i < 8; i++) { const s = t.s + i * 20, ok = s > 10 && s < t.L - 10, p = on(t, s - 7), n = on(t, s + 7); M.compose(new THREE.Vector3((p[0] + n[0]) / 2, ok ? DEEP + .2 : -60, (p[1] + n[1]) / 2), Q4.setFromAxisAngle(YY, Math.atan2(n[0] - p[0], n[1] - p[1])), new THREE.Vector3(1, 1, 1)); t.a.setMatrixAt(i, M); t.b.setMatrixAt(i, M); } t.a.instanceMatrix.needsUpdate = t.b.instanceMatrix.needsUpdate = true; } };

  // --- 照度マップ ---
  { const s = .6, w = Math.round((X1 - X0) * s), h = Math.round((Z1 - Z0) * s); const c = plan(w, h, s, (g) => { g.fillStyle = '#000'; g.fillRect(X0, Z0, X1 - X0, Z1 - Z0); g.globalCompositeOperation = 'lighter'; const spot = (x, z, r, col, k) => { const G = g.createRadialGradient(x, z, 0, x, z, r); for (const [t, v] of [[0, 1], [.24, .74], [.48, .38], [.72, .13], [1, 0]]) G.addColorStop(t, col(Math.round(v * k * 255))); g.fillStyle = G; g.fillRect(x - r, z - r, r * 2, r * 2); }; const red = (v) => `rgb(${v},0,0)`, grn = (v) => `rgb(0,${v},0)`; for (const [x, z, nx, nz] of D.lamps) spot(x + nx * 2, z + nz * 2, 17, red, .72); for (const [x, , z] of homeL) spot(x, z, 11, red, .5); for (const [x, z, l] of shopGlow) for (let t = 0; t < Math.max(1, l / 6); t++) spot(x, z, Math.min(9, 4 + l * .3), grn, .55); });
    const t = new THREE.CanvasTexture(c); t.flipY = false; U.uLampMap.value = t; U.uArea.value.set(X0, Z0, 1 / (X1 - X0), 1 / (Z1 - Z0)); }

  // --- まとめて配置 ---
  const road = roadMaterial(false), ground = groundMaterial();
  add(mergeGeometries(flats.road), road, { cast: false, ground: true }); add(mergeGeometries(flats.ground), ground, { cast: false, ground: true });
  flush('ground', ground, { cast: false, ground: true }); flush('mroad', road, { cast: false, ground: true }); flush('mark', roadMaterial(true), { cast: false, ground: true });
  flush('wall', facadeMaterial()); flush('misc', miscMaterial()); flush('roof', miscMaterial({ roughness: .62 }, true)); flush('rail', std({ vertexColors: true, roughness: .3, metalness: .8, side: THREE.DoubleSide }), { cast: false, ground: true });
  flush('sign', std({ map: signT, roughness: .42 }, { fPars: 'uniform float uSign;', after: { emissivemap_fragment: 'totalEmissiveRadiance+=diffuseColor.rgb*uSign;' } }));
  flush('decal', std({ map: signT, transparent: true, roughness: .7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4, depthWrite: false, opacity: .82, side: THREE.DoubleSide }), { cast: false, ground: true });
  const fc = document.createElement('canvas'); fc.width = fc.height = 128; { const g = fc.getContext('2d'); g.strokeStyle = '#a9b5ac'; g.lineWidth = 2; for (let i = -128; i < 256; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.moveTo(i + 128, 0); g.lineTo(i, 128); g.stroke(); } } const ft = new THREE.CanvasTexture(fc); ft.wrapS = THREE.RepeatWrapping; ft.colorSpace = THREE.SRGBColorSpace; ft.anisotropy = aniso;
  flush('fence', std({ map: ft, transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: .5, metalness: .4 }), { cast: false });
  return { bulb, signT, sig, signal, updateSignals, updateTrains };
}
