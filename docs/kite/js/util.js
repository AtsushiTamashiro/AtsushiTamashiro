// 数学・乱数・コース定義(CPU 側と海シェーダーで同じ式を使う)
export const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const wrap = (a) => a - TAU * Math.round(a / TAU);

export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
}

// ---- コース ----
// s = 進んだ距離(ワールドの -z)、lat = コース中心からの横ずれ(+ が右 = 海岸側)
export const LEN = 6000, HALF = 60, ZL = 1200;
export const cx = (s) => 60 * Math.sin(s * 0.0021) + 35 * Math.sin(s * 0.0047);
export const cxd = (s) => 0.126 * Math.cos(s * 0.0021) + 0.1645 * Math.cos(s * 0.0047);
export const GLSL_CX = 'float cx(float s){return 60.*sin(s*.0021)+35.*sin(s*.0047);}';

export const ZONES = [
  { name: '読谷・残波岬', kana: 'ざんぱみさき', line: '白い灯台と断崖の海' },
  { name: '恩納・万座毛', kana: 'まんざもう', line: '象の鼻が見守るリゾートの海' },
  { name: '古宇利大橋', kana: 'こうりおおはし', line: 'エメラルドの海を、橋ごと飛び越えろ' },
  { name: '慶良間諸島', kana: 'けらましょとう', line: '夕日に跳ねるクジラたち' },
  { name: '宜野湾・花火の夜', kana: 'ぎのわん', line: '光る夜の海、最後のひと風' },
];

// ---- 陸と海底の高さ ----
// [s, 海岸までの距離, 崖らしさ, 遠浅の傾き, 丘の高さ]
const COAST = [[-400, 105, 1, .3, 14], [900, 100, 1, .3, 16], [1150, 130, .1, .08, 20], [1500, 105, .9, .22, 18], [1950, 105, .9, .2, 20], [2150, 150, 0, .05, 26],
  [2700, 175, 0, .035, 30], [3400, 165, 0, .035, 34], [3750, 420, .4, .1, 20], [4800, 420, .3, .1, 10], [5050, 150, 0, .06, 12], [7200, 135, 0, .06, 12]];
export function coastAt(s) {
  let i = 0; while (i < COAST.length - 2 && s > COAST[i + 1][0]) i++;
  const a = COAST[i], b = COAST[i + 1], t = smooth(a[0], b[0], s);
  return { d: lerp(a[1], b[1], t) + 9 * Math.sin(s * .019) + 5 * Math.sin(s * .047 + 2), cliff: lerp(a[2], b[2], t), slope: lerp(a[3], b[3], t), hill: lerp(a[4], b[4], t) };
}
export const ISLANDS = [
  { s: 1250, lat: -340, r: 90, h: 24 }, { s: 2920, lat: -330, r: 200, h: 42 }, { s: 3800, lat: -230, r: 95, h: 62 }, { s: 4060, lat: 235, r: 110, h: 84 },
  { s: 4420, lat: -310, r: 160, h: 120 }, { s: 4680, lat: 250, r: 120, h: 66 }, { s: 4980, lat: -290, r: 90, h: 46 }, { s: 5300, lat: -420, r: 120, h: 40 },
];
export function islandH(I, lat, s) {
  const dx = lat - I.lat, dy = s - I.s, a = Math.atan2(dy, dx), r = I.r * (1 + .16 * Math.sin(a * 3 + I.s) + .09 * Math.sin(a * 5 + 2));
  const k = Math.hypot(dx, dy) / r;
  if (k > 1) return -(k - 1) * r * .11;
  const m = 1 - k; return Math.min(m * r * .07, 2) + I.h * Math.pow(smooth(.06, 1, m), .8) * (.72 + .5 * noise(dx * .025 + 50, dy * .025 + 50));
}
export function mainH(lat, s, c = coastAt(s)) {
  const d = lat - c.d;
  if (d < 0) return d * c.slope;
  const n = noise(lat * .02 + 9, s * .02 + 40), n2 = noise(lat * .07, s * .07);
  const cliff = (13 + 8 * n) * smooth(0, 5, d) + n2 * 1.5 * smooth(4, 12, d), beach = Math.min(d * .07, 2.4) + smooth(24, 60, d) * 1.2;
  return (lerp(beach, cliff, c.cliff) + c.hill * smooth(35, 170, d) * (.45 + n)) * (1 - smooth(250, 330, d)) - smooth(300, 335, d) * 3;
}
export function landH(lat, s) {
  let h = mainH(lat, s);
  for (const I of ISLANDS) if (Math.abs(I.s - s) < I.r * 2.4) h = Math.max(h, islandH(I, lat, s));
  return h;
}

// ---- 波 ----
export const BIG = []; // いま海面に出ている大波(最大4)
export function bigWave(w, x, z) {
  const u = (x - w.x) / w.w, L = Math.exp(-(u * u * u * u)); const d = z - w.z - u * u * 5;
  return { d, L, h: w.amp * L * Math.exp(-((d / (d > 0 ? 13 : 4.5)) ** 2)) };
}
export function waveH(x, z, t) {
  let h = .34 * Math.sin(z * .09 + x * .03 + t * 1.1) + .2 * Math.sin(x * .13 - z * .07 + t * 1.4) + .09 * Math.sin(z * .23 + x * .19 + t * 2);
  for (const w of BIG) if (Math.abs(z - w.z) < 60) h += bigWave(w, x, z).h;
  return h;
}
export const GLSL_WAVE = `
uniform vec4 bw[4]; uniform float t;
float big(vec2 p,out float foam){ float h=0.; foam=0.;
  for(int i=0;i<4;i++){ vec4 w=bw[i]; if(w.w<.01) continue; float u=(p.x-w.x)/34.; float L=exp(-u*u*u*u); float d=p.y-w.y-u*u*5.; float k=d/(d>0.?13.:4.5);
    float e=w.w*L*exp(-k*k); h+=e; foam=max(foam,L*smoothstep(-9.,-1.5,d)*smoothstep(3.2,.3,d)*step(.2,L)); } return h; }
float waveH(vec2 p,out float foam){ return .34*sin(p.y*.09+p.x*.03+t*1.1)+.2*sin(p.x*.13-p.y*.07+t*1.4)+.09*sin(p.y*.23+p.x*.19+t*2.)+big(p,foam); }`;
export const GLSL_NOISE = `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 h22(vec2 p){ float n=h21(p); return vec2(n,h21(p+n+7.1)); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y); }`;
