/* ねじはずし工房 — 描画・操作・音。ルールは core.js */
{
const $ = id => document.getElementById(id), cv = $('cv'), g = cv.getContext('2d'), TAU = Math.PI * 2;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
//            明るい面    本体       ふち       溝
const COLORS = [['#ff7d7d', '#e5303f', '#9c1526', '#7c0c1b'], ['#ffb163', '#f57c14', '#ab4a02', '#8a3700'], ['#ffe77a', '#f8bf0d', '#b27d00', '#8a5b00'], ['#8be56a', '#3cb52c', '#1c7414', '#0f590c'],
  ['#8dfff0', '#14d5c4', '#078578', '#046459'], ['#8fd2ff', '#2b93ea', '#0f559c', '#0a417c'], ['#cf9bff', '#9440e6', '#58189a', '#43107a'], ['#ffb3d9', '#f0609f', '#a82763', '#861a4b']];
const WOOD = [['#f6cd8e', '#e7b26a', '#b97a35', '#c98f49'], ['#dd8146', '#c9652c', '#8a3c12', '#a34d1c'], ['#96603a', '#7d4a28', '#4a260f', '#5f3518']];

/* ---------- 保存 ---------- */
const KEY = 'neji-v1';
let save = { lv: 1, max: 1, stars: {}, snd: true, shape: false, cur: null };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { } };

/* ---------- 音(すべて合成) ---------- */
let ac = null;
const audio = () => { if (!save.snd) return null; try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch { return null; } return ac; };
function tone(f, t, len, type = 'sine', vol = .16, to = f) { const a = audio(); if (!a) return; const o = a.createOscillator(), v = a.createGain(), s = a.currentTime + t; o.type = type; o.frequency.setValueAtTime(f, s); o.frequency.exponentialRampToValueAtTime(to, s + len); v.gain.setValueAtTime(vol, s); v.gain.exponentialRampToValueAtTime(.001, s + len); o.connect(v).connect(a.destination); o.start(s); o.stop(s + len); }
const sfx = {
  turn() { for (let i = 0; i < 4; i++) tone(900 + i * 130, i * .035, .03, 'square', .035); },
  land(t, n) { tone([523, 659, 784][n] || 440, t, .16, 'triangle', .2); tone(180, t, .06, 'square', .05); },
  spare(t) { tone(240, t, .1, 'triangle', .2, 170); },
  full(t) { [784, 988, 1319].forEach((f, i) => tone(f, t + i * .07, .22, 'triangle', .16)); },
  no() { tone(170, 0, .14, 'square', .06, 120); }, wood() { tone(210, 0, .16, 'triangle', .22, 70); tone(95, .02, .2, 'sine', .25, 50); },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * .1, .4, 'triangle', .16)); }, lose() { [330, 277, 220].forEach((f, i) => tone(f, i * .16, .3, 'triangle', .16)); },
};
const buzz = ms => { try { navigator.vibrate?.(ms); } catch { } };

/* ---------- 状態 ----------
   S がルール上の今。V は見た目で、時刻つきの動きが S を後から追いかける。 */
let G, S, hist, undos, pen, V, mode = null, focus = -1, endTimer = 0;
const now = () => performance.now();
const boxVis = (q, place, t0) => ({ q, place, t0, land: 0, close: Infinity });
function settleVis() { V = { boxes: S.boxes.flatMap((b, i) => b ? [boxVis(b.q, i, -1e9)] : []), scr: G.screws.map(() => ({ segs: [] })), fall: [], swing: {}, bits: [], shake: {}, flash: {}, until: 0 };
  const cnt = {}; S.loc.forEach((l, s) => { V.scr[s].at = l === 'b' ? { k: 'b' } : l === 's' ? { k: 's', i: S.slots.indexOf(s) } : null; });
  S.boxes.forEach(b => { if (b) cnt[b.q] = 0; });     // 箱の中身: どのねじが入っているかは色さえ合えばよい
  S.loc.forEach((l, s) => { if (l !== 'x') return; const b = S.boxes.find(b => b && G.queue[b.q] === G.screws[s].c && cnt[b.q] < b.n); if (b) V.scr[s].at = { k: 'x', q: b.q, i: cnt[b.q]++ }; }); }
function start(lv, cur) {
  clearTimeout(endTimer); lv = Math.max(1, Math.min(Core.LEVELS, lv | 0)); G = Core.make(lv); save.lv = lv;
  if (cur && cur.lv === lv && cur.gen === Core.GEN) ({ S, hist, undos, pen } = cur); else { S = Core.newState(G); hist = []; undos = 3; pen = 0; }
  setMode(null); focus = -1; G.planks.forEach(p => p.img = null); settleVis(); commit(); layout(); check();
}
function commit() { save.cur = { lv: G.lv, gen: Core.GEN, S, hist, undos, pen }; store(); hud(); }
function remember() { hist.push(JSON.parse(JSON.stringify(S))); if (hist.length > 6) hist.shift(); }

function hud() {
  $('name').textContent = `${G.lv}  ${G.name}`; const n = G.queue.length - S.loc.filter(l => l === 'x').length / 3;
  $('left').textContent = `のこり ${Math.ceil(n)} 箱`;
  for (const k of ['drill', 'hammer', 'magnet']) { $(k).querySelector('b').textContent = S.items[k]; $(k).disabled = !S.items[k] || k === 'drill' && S.slots.length >= Core.SPARE_MAX; }
  $('undo').disabled = !undos || !hist.length; $('undo').style.opacity = $('undo').disabled ? .45 : 1; $('undo').setAttribute('aria-label', `1手もどす(のこり${undos}回)`);
  const taken = S.loc.filter(l => l !== 'b').length;
  $('tip').textContent = mode === 'hammer' ? 'こわす板をタップ' : G.lv === 1 && taken < 3 ? 'ねじをタップ。同じ色の工具箱に入ります' : G.lv === 1 && taken < 6 ? '合う箱がないねじは、下の予備の穴へ' : G.lv === 2 && !taken ? '上の板を外すと、下のねじも外せます' : '';
}

/* ---------- 手を動かす ---------- */
function play(ev) {
  const t = now(), D = calm.matches ? 120 : 380; let end = t;
  const fly = (s, to, notBefore = 0) => { const v = V.scr[s], last = v.segs.at(-1), t0 = Math.max(t, last ? last.t1 + 40 : 0, notBefore), t1 = t0 + D + (v.at.k === 'b' && !calm.matches ? 170 : 0); v.segs = v.segs.filter(q => q.t1 > t); v.segs.push({ from: v.at, to, t0, t1 }); v.at = to; end = Math.max(end, t1); return t1; };
  for (const e of ev) {
    if (e.t === 'slot') sfx.spare((fly(e.s, { k: 's', i: e.i }) - t) / 1000);
    if (e.t === 'box') { const b = V.boxes.find(b => b.q === e.q); b.land = Math.max(b.land, fly(e.s, { k: 'x', q: e.q, i: e.i }, b.t0 + 160)); sfx.land((b.land - t) / 1000, e.i); }
    if (e.t === 'full') { const b = V.boxes.find(b => b.q === e.q); b.close = b.land + 60; end = Math.max(end, b.close + 700); sfx.full((b.close - t) / 1000); if (e.nq >= 0) V.boxes.push(boxVis(e.nq, e.place, b.close + 420)); }
    if (e.t === 'fall') dropPlank(e.p, 200);
    if (e.t === 'swing' && !calm.matches) V.swing[e.p] = { s: e.s, t0: t + 120, a: (Math.random() < .5 ? -1 : 1) * .07 };
  }
  V.until = Math.max(V.until, end, t + 1200); wake();
}
function dropPlank(p, wait, smash) {
  const k = G.planks[p], t = now() + wait; delete V.swing[p];
  V.fall.push({ p, t0: t, vx: (Math.random() - .5) * 90 + k.cx * .5, vy: smash ? -90 : -40, vr: (Math.random() - .5) * 3 }); setTimeout(() => sfx.wood(), wait); V.until = Math.max(V.until, t + 1500);
}
function take(s) {
  if (!Core.exposed(G, S, s)) return refuse(s);
  const before = JSON.parse(JSON.stringify(S)), ev = Core.place(G, S, s);
  if (!ev) { S.slots.forEach((_, i) => V.flash['s' + i] = now()); return refuse(s); }
  hist.push(before); if (hist.length > 6) hist.shift(); sfx.turn(); buzz(12); play(ev); commit(); check();
}
function refuse(s) { V.shake[s] = now(); for (const p of G.screws[s].under) if (!S.gone[p]) V.flash['p' + p] = now(); sfx.no(); buzz([20, 30, 20]); V.until = Math.max(V.until, now() + 500); wake(); }
function check() {
  clearTimeout(endTimer); const wait = Math.max(0, V.until - now() - 500), level = G.lv;
  if (Core.won(S)) {
    const n = pen === 0 ? 3 : pen < 3 ? 2 : 1; save.stars[level] = Math.max(save.stars[level] || 0, n); save.max = Math.max(save.max, Math.min(Core.LEVELS, level + 1)); save.lv = Math.min(Core.LEVELS, level + 1); save.cur = null; store();
    endTimer = setTimeout(() => {
      sfx.win(); confetti(); $('stars').innerHTML = [0, 1, 2].map(i => `<svg viewBox="0 0 24 24" class="${i < n ? 'on' : ''}"><path d="m12 1.8 3.1 6.6 7.1.9-5.200 5 1.300 7.100L12 17.900l-6.300 3.500L7 14.300l-5.200-5 7.100-.9z"/></svg>`).join('');
      $('stars').setAttribute('aria-label', `星${n}つ`); $('wP').textContent = level === Core.LEVELS ? '全ステージ制覇。おみごとです!' : n === 3 ? '道具なしでクリア。おみごと!' : '道具ともどすを使わなければ星3つ'; $('wNext').hidden = level === Core.LEVELS; open('dWin');
    }, wait + 200);
  } else if (Core.stuck(G, S)) endTimer = setTimeout(() => {
    sfx.lose(); $('sUndo').textContent = `1手もどす(のこり${undos}回)`; $('sUndo').hidden = !undos || !hist.length; $('sDrill').hidden = $('drill').disabled; $('sMagnet').hidden = !S.items.magnet; $('sHammer').hidden = !S.items.hammer; open('dStuck');
  }, wait + 200);
}
const setMode = m => { mode = m; $('hammer').setAttribute('aria-pressed', m === 'hammer'); if (S) hud(); };
const act = {
  undo() { if (!undos || !hist.length || Core.won(S)) return; S = hist.pop(); undos--; pen++; setMode(null); settleVis(); sfx.spare(0); commit(); check(); wake(); },
  drill() { remember(); if (!Core.useDrill(S)) return void hist.pop(); pen++; sfx.turn(); V.flash['s' + (S.slots.length - 1)] = now(); V.until = Math.max(V.until, now() + 600); commit(); layout(); check(); },
  magnet() { remember(); const ev = Core.useMagnet(G, S); if (!ev) return void hist.pop(); pen++; sfx.turn(); play(ev); commit(); check(); },
  hammer() { if (S.items.hammer) setMode(mode ? null : 'hammer'); },
  smash(x, y) {
    let p = -1; G.planks.forEach((k, i) => { if (!S.gone[i] && Core.sdf(k, x, y) < 0) p = i; }); if (p < 0) return setMode(null);
    remember(); Core.useHammer(S, p); pen++; setMode(null); dropPlank(p, 0, true); buzz(40);
    const col = WOOD[G.planks[p].tone]; for (let i = 0; i < 22; i++) V.bits.push({ x: L.bx + x * L.k, y: L.by + y * L.k, vx: (Math.random() - .5) * 420, vy: -Math.random() * 380, c: col[i % 3], r: 3 + Math.random() * 6, t0: now(), life: 900 }); commit(); wake(); check();
  },
};
function confetti() { if (calm.matches) return; for (let i = 0; i < 90; i++) V.bits.push({ x: L.W / 2 + (Math.random() - .5) * L.w, y: L.by - 40, vx: (Math.random() - .5) * 500, vy: -200 - Math.random() * 450, c: COLORS[i % 8][1], r: 4 + Math.random() * 5, t0: now(), life: 2200 }); V.until = Math.max(V.until, now() + 2300); wake(); }

/* ---------- 配置 ---------- */
let L = {};
function layout() {
  const W = innerWidth, H = $('app').clientHeight, dpr = Math.min(devicePixelRatio || 1, 2.5), head = document.querySelector('header').offsetHeight, foot = document.querySelector('footer').offsetHeight + 8;
  const w = Math.min(W, 620, Math.max(300, (H - head - foot) * .86)), gap = 8, bw = Math.min((w - 24 - gap * 3) / 4, H * .15), bh = bw * 1.02;
  const top = head + 6, sy = top + bh + bw * .36, sr = bw * .13, y0 = sy + sr + 10, y1 = H - foot - 6, size = Math.min(w - 12, y1 - y0);
  L = { W, H, w, bw, bh, gap, top, sy, sr, bx: W / 2, by: (y0 + y1) / 2, k: size / 2 / 99, dpr };
  cv.width = W * dpr; cv.height = H * dpr; $('tip').style.top = Math.min(y0 - 6, H - foot - 50) + 'px';
  if (G.lv <= 2) { L.by = Math.min(L.by + 22, y1 - size / 2 + 22); if (y1 - y0 < size + 44) L.k *= .88; }
  G.planks.forEach(p => p.img = null); makeScrews(); wake();
}
const boxXY = i => [L.W / 2 + (i - 1.5) * (L.bw + L.gap), L.top + L.bh / 2];
const HOLE = [[0, -.13], [-.23, .15], [.23, .15]];
function where(at, s) {         // 行き先 → 画面座標と半径
  if (at.k === 'b') return [L.bx + G.screws[s].x * L.k, L.by + G.screws[s].y * L.k, Core.R * L.k];
  if (at.k === 's') return [L.W / 2 + (at.i - (S.slots.length - 1) / 2) * L.sr * 3.1, L.sy, L.sr * 1.02];
  const b = V.boxes.find(b => b.q === at.q); if (!b) return null; const [x, y] = boxXY(b.place), h = HOLE[at.i]; return [x + h[0] * L.bw, y + (h[1] + .02) * L.bw, L.bw * .12];
}

/* ---------- 絵の部品 ---------- */
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
let screwImg = [];
function recess(c, r, n) {      // ねじ頭の溝。「かたち表示」では色ごとに違う形
  c.beginPath();
  const star = (k, a, b) => { for (let i = 0; i < k * 2; i++) { const t = i / k / 2 * TAU - Math.PI / 2, q = i % 2 ? b : a; c.lineTo(Math.cos(t) * q * r, Math.sin(t) * q * r); } c.closePath(); };
  if (n === 1) c.rect(-r * .62, -r * .17, r * 1.24, r * .34); else if (n === 2) star(5, .68, .3); else if (n === 3) star(3, .72, .36);
  else if (n === 4) c.rect(-r * .42, -r * .42, r * .84, r * .84); else if (n === 5) { c.arc(0, 0, r * .5, 0, TAU); c.moveTo(r * .24, 0); c.arc(0, 0, r * .24, 0, TAU, true); }
  else if (n === 6) star(2, .7, .36); else if (n === 7) { c.arc(-r * .22, -r * .1, r * .3, Math.PI * .8, 0); c.arc(r * .24, -r * .1, r * .3, Math.PI, Math.PI * .2); c.lineTo(0, r * .58); c.closePath(); }
  else star(4, .72, .24);
}
function makeScrews() {
  const r = 30; screwImg = COLORS.map((col, n) => { const c = canvas(72, 72), x = c.getContext('2d'); x.translate(36, 36);
    x.fillStyle = 'rgba(40,15,0,.4)'; x.beginPath(); x.arc(0, 4, r, 0, TAU); x.fill(); x.fillStyle = col[2]; x.beginPath(); x.arc(0, 1.5, r, 0, TAU); x.fill();
    const q = x.createLinearGradient(0, -r, 0, r); q.addColorStop(0, col[0]); q.addColorStop(.55, col[1]); x.fillStyle = q; x.beginPath(); x.arc(0, -1, r - 1.5, 0, TAU); x.fill();
    x.fillStyle = col[1]; x.beginPath(); x.arc(0, 0, r - 6, 0, TAU); x.fill(); x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 3; x.lineCap = 'round'; x.beginPath(); x.arc(0, -1, r - 6, Math.PI * 1.12, Math.PI * 1.55); x.stroke(); return c; });
}
function drawScrew(x, y, r, s, turn = 0, dim = 0) {
  const c = G.screws[s].c; g.drawImage(screwImg[c], x - r * 1.2, y - r * 1.2, r * 2.4, r * 2.4);
  g.save(); g.translate(x, y); g.rotate(turn); g.scale(r / 30, r / 30); g.fillStyle = COLORS[c][3]; recess(g, 30, save.shape ? c : 0); g.fill('evenodd'); g.restore();
  if (dim) { g.fillStyle = `rgba(52,22,4,${dim})`; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
}
function plankImg(p, id) {      // 板1枚を、その板の向きのまま描いておく
  const k = L.k * L.dpr, m = 5; let x0, y0, x1, y1;
  if (p.kind === 'box') { x0 = -p.hw; x1 = p.hw; y0 = -p.hh; y1 = p.hh; } else { const xs = p.pts.map(q => q[0]), ys = p.pts.map(q => q[1]); x0 = Math.min(...xs) - p.w; x1 = Math.max(...xs) + p.w; y0 = Math.min(...ys) - p.w; y1 = Math.max(...ys) + p.w; }
  x0 -= m; y0 -= m; x1 += m; y1 += m; const c = canvas((x1 - x0) * k, (y1 - y0) * k), x = c.getContext('2d'); x.scale(k, k); x.translate(-x0, -y0); x.lineJoin = x.lineCap = 'round';
  const W = WOOD[p.tone], dn = (d) => [Math.sin(p.ang) * d, Math.cos(p.ang) * d];   // 画面の下方向
  const shape = (grow, col, [ox, oy] = [0, 0]) => { x.beginPath(); if (p.kind === 'box') { x.fillStyle = col; x.roundRect(-p.hw - grow + ox, -p.hh - grow + oy, (p.hw + grow) * 2, (p.hh + grow) * 2, p.r + grow); x.fill(); return; } x.strokeStyle = col; x.lineWidth = (p.w + grow) * 2; p.pts.forEach((q, i) => i ? x.lineTo(q[0] + ox, q[1] + oy) : x.moveTo(q[0] + ox, q[1] + oy)); if (p.closed) x.closePath(); else if (p.pts.length === 1) x.lineTo(p.pts[0][0] + ox + .01, p.pts[0][1] + oy); x.stroke(); };
  shape(.3, 'rgba(30,10,0,.33)', dn(3)); shape(.55, '#3a1a08', dn(.9)); shape(0, W[2], dn(.9)); shape(-.1, W[0]); shape(-.9, W[1], dn(.5));
  x.strokeStyle = W[3]; x.lineWidth = .55; x.globalAlpha = .6; const rnd = i => { const t = Math.sin(i * 127.1 + id * 31.7) * 43758.5; return t - Math.floor(t); };
  if (p.kind === 'box') { x.beginPath(); x.roundRect(-p.hw + 1, -p.hh + 1, p.hw * 2 - 2, p.hh * 2 - 2, p.r); x.clip(); for (let y = -p.hh + 3, i = 0; y < p.hh; y += 3.4, i++) { x.beginPath(); x.moveTo(-p.hw, y + rnd(i)); x.bezierCurveTo(-p.hw / 3, y - 3 * rnd(i + 9), p.hw / 3, y + 3 * rnd(i + 5), p.hw, y); x.stroke(); } }
  else if (p.pts.length === 1) for (let r = p.w * .28; r < p.w - 1; r += 2.7) { x.beginPath(); x.ellipse(rnd(1) * 1.5, rnd(2), r, r * .94, rnd(3) * 3, 0, TAU); x.stroke(); }
  else { // 木目は中心線に沿わせる
    const n = p.pts.length, q = p.pts, sub = n === 2 ? [...Array(13)].map((_, i) => [q[0][0] + (q[1][0] - q[0][0]) * i / 12, q[0][1]]) : q, N = sub.length, sharp = p.closed && n < 9;
    if (sharp) for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l; for (const o of [-.5, -.05, .45]) { x.beginPath(); x.moveTo(a[0] + nx * o * p.w, a[1] + ny * o * p.w); x.lineTo(b[0] + nx * o * p.w, b[1] + ny * o * p.w); x.stroke(); } }
    else for (const o of [-.66, -.36, -.08, .22, .5, .74]) { x.beginPath(); for (let i = 0; i < N + (p.closed ? 1 : 0); i++) { const j = i % N, a = sub[p.closed ? (j + N - 1) % N : Math.max(0, j - 1)], b = sub[p.closed ? (j + 1) % N : Math.min(N - 1, j + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, w = p.w * o + Math.sin(i * .9 + o * 9 + id) * .8; x.lineTo(sub[j][0] - (b[1] - a[1]) / l * w, sub[j][1] + (b[0] - a[0]) / l * w); } x.stroke(); }
  }
  p.img = c; p.ox = x0; p.oy = y0; p.iw = x1 - x0; p.ih = y1 - y0;
}
function drawPlank(i, dx = 0, dy = 0, rot = 0, pivot = null) {
  const p = G.planks[i]; if (!p.img) plankImg(p, i); g.save(); g.translate(L.bx + dx, L.by + dy); g.scale(L.k, L.k);
  if (pivot) { g.translate(pivot.x, pivot.y); g.rotate(rot); g.translate(-pivot.x, -pivot.y); } g.translate(p.cx, p.cy); g.rotate(p.ang + (pivot ? 0 : rot)); g.drawImage(p.img, p.ox, p.oy, p.iw, p.ih);
  for (const s of p.screws) if (V.scr[s].at?.k !== 'b') { const w = G.screws[s], c = Math.cos(p.ang), n = Math.sin(p.ang), x = w.x - p.cx, y = w.y - p.cy; g.fillStyle = '#2b1205'; g.beginPath(); g.arc(x * c + y * n, y * c - x * n, 2.6, 0, TAU); g.fill(); }
  g.restore();
}
const rr = (x, y, w, h, r, col) => { g.fillStyle = col; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
function drawBox(b, t) {
  const [cx, cy] = boxXY(b.place), w = L.bw, col = COLORS[G.queue[b.q]]; let dy = 0, sc = 1, lid = 0;
  const a = Math.max(0, Math.min(1, (t - b.t0) / 300)); if (a <= 0) return; if (a < 1) dy = -((1 - a) ** 2) * w * 2.2;
  if (t > b.close) { lid = Math.min(1, (t - b.close) / 160); const o = Math.max(0, (t - b.close - 200) / 380); dy = -o * o * w * 3; sc = 1 + Math.sin(lid * Math.PI) * .08; }
  g.save(); g.translate(cx, cy + dy); g.scale(sc * w, sc * w);
  g.lineWidth = .15; g.strokeStyle = '#fff'; g.beginPath(); g.roundRect(-.24, -.46, .48, .3, .12); g.stroke(); g.lineWidth = .085; g.strokeStyle = col[2]; g.stroke();
  rr(-.5, -.37, 1, .87, .12, '#fff'); rr(-.475, -.345, .95, .82, .1, col[2]); rr(-.475, -.345, .95, .7, .1, col[1]); rr(-.475, -.345, .95, .09, .07, col[0]);
  rr(-.4, -.27, .8, .57, .07, '#eef3f6'); rr(-.4, -.27, .8, .03, .02, '#c5d0d8');
  HOLE.forEach(([x, y]) => { g.fillStyle = '#77839a'; g.beginPath(); g.arc(x, y + .02, .108, 0, TAU); g.fill(); g.fillStyle = '#a3adc0'; g.beginPath(); g.arc(x, y + .032, .096, 0, TAU); g.fill(); if (save.shape) { g.save(); g.translate(x, y + .03); g.fillStyle = col[2]; recess(g, .1, G.queue[b.q]); g.fill('evenodd'); g.restore(); } });
  G.screws.forEach((_, s) => { const v = V.scr[s]; if (v.at?.k === 'x' && v.at.q === b.q && !v.segs.some(q => q.t1 > t)) { const h = HOLE[v.at.i]; drawScrew(h[0], h[1] + .02, .12, s); } });
  if (lid) { g.save(); g.beginPath(); g.rect(-.5, -.37, 1, .72 * lid); g.clip(); rr(-.45, -.32, .9, .66, .08, col[1]); rr(-.45, -.32, .9, .08, .06, col[0]); g.strokeStyle = '#fff'; g.lineWidth = .08; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(-.16, .02); g.lineTo(-.03, .14); g.lineTo(.19, -.12); g.stroke(); g.restore(); }
  g.restore();
}

/* ---------- 1コマ ---------- */
let raf = 0; const wake = () => { raf ||= requestAnimationFrame(frame); };
const ease = u => u < .5 ? 2 * u * u : 1 - (2 - 2 * u) ** 2 / 2;
function frame() {
  raf = 0; const t = now(); g.setTransform(L.dpr, 0, 0, L.dpr, 0, 0); g.clearRect(0, 0, L.W, L.H);
  // 棚と作業台
  const shelf = L.top + L.bh + 1; g.fillStyle = '#0f5254'; g.fillRect(0, shelf + 9, L.W, 7); g.fillStyle = '#8a3c12'; g.fillRect(0, shelf + 4, L.W, 7); g.fillStyle = '#dd8146'; g.fillRect(0, shelf, L.W, 5);
  const by = L.H - document.querySelector('footer').offsetHeight * .62; g.fillStyle = '#8a3c12'; g.fillRect(0, by, L.W, L.H); g.fillStyle = '#c9652c'; g.fillRect(0, by, L.W, 12); g.fillStyle = '#e8965a'; g.fillRect(0, by, L.W, 3);
  // 予備の穴
  const n = S.slots.length, used = S.slots.filter(x => x !== null).length, tw = L.sr * 3.1 * n, hot = n - used <= 1;
  rr(L.W / 2 - tw / 2 - 4, L.sy - L.sr * 1.5, tw + 8, L.sr * 3 + 3, L.sr * 1.5, '#0b4244'); rr(L.W / 2 - tw / 2 - 4, L.sy - L.sr * 1.5, tw + 8, L.sr * 3, L.sr * 1.5, hot ? '#ffb9a8' : '#d9e2e6');
  for (let i = 0; i < n; i++) { const [x, y, r] = where({ k: 's', i }), f = Math.max(0, 1 - (t - (V.flash['s' + i] ?? -1e9)) / 500); g.fillStyle = f ? '#e2383f' : '#5b6779'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.fillStyle = '#8e99ac'; g.beginPath(); g.arc(x, y + r * .13, r * .86, 0, TAU); g.fill(); }
  // 盤面
  G.planks.forEach((p, i) => {
    const sw = V.swing[i], u = sw ? (t - sw.t0) / 1000 : 9, rot = u > 0 && u < 1.1 ? sw.a * Math.sin(u * 13) * Math.exp(-u * 3.4) : 0;
    if (!S.gone[i]) { drawPlank(i, 0, 0, rot, sw ? G.screws[sw.s] : null); const f = 1 - (t - (V.flash['p' + i] ?? -1e9)) / 450; if (f > 0) { g.globalAlpha = f * .6; g.globalCompositeOperation = 'screen'; drawPlank(i); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; } }
    for (const s of p.screws) { const v = V.scr[s]; if (v.at?.k !== 'b') continue; let [x, y, r] = where(v.at, s); const e = t - (V.shake[s] ?? -1e9), ok = Core.exposed(G, S, s); if (e < 350) x += Math.sin(e / 18) * 3 * (1 - e / 350);
      if (s === focus || G.lv === 1 && s === guide()) { const z = calm.matches ? .5 : (t / 900) % 1; g.strokeStyle = '#fff'; g.lineWidth = 3; g.globalAlpha = s === focus ? 1 : 1 - z; g.beginPath(); g.arc(x, y, r * (s === focus ? 1.35 : 1.1 + z), 0, TAU); g.stroke(); g.globalAlpha = 1; }
      drawScrew(x, y, r, s, (s * 1.7) % 1.2 - .6, ok ? 0 : .38); }
  });
  V.fall = V.fall.filter(f => t - f.t0 < 1500); for (const f of V.fall) { const u = Math.max(0, (t - f.t0) / 1000); g.globalAlpha = calm.matches ? Math.max(0, 1 - u * 5) : 1; calm.matches ? drawPlank(f.p) : drawPlank(f.p, f.vx * u, f.vy * u + 1100 * u * u, f.vr * u); g.globalAlpha = 1; }
  // 箱・予備穴・飛んでいるねじ
  V.boxes = V.boxes.filter(b => t < b.close + 600); for (const b of V.boxes) drawBox(b, t);
  const air = []; G.screws.forEach((_, s) => { const v = V.scr[s], seg = v.segs.find(q => q.t1 > t); if (seg) air.push([s, seg]); else if (v.at?.k === 's') { const [x, y, r] = where(v.at); drawScrew(x, y, r, s); } });
  for (const [s, q] of air) {
    const a = where(q.from, s), b = where(q.to, s); if (!a || !b) continue; const u = Math.max(0, (t - q.t0) / (q.t1 - q.t0)), lift = q.from.k === 'b' ? .32 : 0, m = u < lift ? 0 : ease((u - lift) / (1 - lift)), up = Math.sin(Math.min(1, u * 1.02) * Math.PI);
    const x = a[0] + (b[0] - a[0]) * m, y = a[1] + (b[1] - a[1]) * m - up * L.bw * .22, r = (a[2] + (b[2] - a[2]) * m) * (1 + up * .3); g.fillStyle = 'rgba(20,8,0,.25)'; g.beginPath(); g.arc(x, y + up * 12 + 2, r, 0, TAU); g.fill(); drawScrew(x, y, r, s, -u * 11);
  }
  V.bits = V.bits.filter(b => t - b.t0 < b.life); for (const b of V.bits) { const u = (t - b.t0) / 1000; g.save(); g.translate(b.x + b.vx * u, b.y + b.vy * u + 650 * u * u); g.rotate(u * b.vx / 40); g.globalAlpha = Math.min(1, (b.life - (t - b.t0)) / 300); g.fillStyle = b.c; g.fillRect(-b.r, -b.r / 2, b.r * 2, b.r); g.restore(); }
  if (t < V.until || V.bits.length || V.fall.length || G.lv === 1 && !calm.matches && guide() >= 0) wake();
}
const guide = () => S.loc.some(l => l !== 'b') ? -1 : G.screws.findIndex((w, s) => Core.exposed(G, S, s) && Core.boxFor(G, S, w.c) >= 0);

/* ---------- 操作 ---------- */
cv.addEventListener('pointerdown', e => {
  audio(); focus = -1; const X = e.clientX, Y = e.clientY, x = (X - L.bx) / L.k, y = (Y - L.by) / L.k; if (mode === 'hammer') return act.smash(x, y);
  let best = -1, bd = Math.max(Core.R * 1.25, 23 / L.k), hid = -1;
  G.screws.forEach((w, s) => { if (S.loc[s] !== 'b') return; const d = Math.hypot(w.x - x, w.y - y); if (Core.exposed(G, S, s)) { if (d < bd) { bd = d; best = s; } } else if (d < Core.R) hid = s; });
  // 見えている板の下のねじを、ちょうど押したときだけ「まだ外せない」と返す
  if (hid >= 0 && (best < 0 || bd > Core.R * 1.25)) refuse(hid); else if (best >= 0) take(best);
});
const press = (id, f) => $(id).addEventListener('click', f), open = id => { if (!$(id).open) $(id).showModal(); }, shut = () => document.querySelectorAll('dialog[open]').forEach(d => d.close());
for (const k of ['undo', 'drill', 'hammer', 'magnet']) press(k, act[k]);
press('sUndo', () => { shut(); act.undo(); }); press('sDrill', () => { shut(); act.drill(); }); press('sMagnet', () => { shut(); act.magnet(); }); press('sHammer', () => { shut(); act.hammer(); });
for (const k of ['sRetry', 'mRetry', 'wAgain']) press(k, () => { shut(); start(G.lv); });
press('wNext', () => { shut(); start(G.lv + 1); }); press('mClose', shut);
$('dWin').addEventListener('cancel', e => e.preventDefault());
function menu() {
  $('grid').innerHTML = [...Array(Core.LEVELS)].map((_, i) => `<button data-lv="${i + 1}" class="${i + 1 === G.lv ? 'now' : ''}" ${i + 1 > save.max ? 'disabled' : ''} aria-label="ステージ${i + 1} ${Core.info(i + 1).name}">${i + 1}<i>${'★'.repeat(save.stars[i + 1] || 0)}</i></button>`).join('');
  $('mSound').textContent = `音: ${save.snd ? 'あり' : 'なし'}`; $('mShape').textContent = `ねじの溝を色ごとに変える: ${save.shape ? 'する' : 'しない'}`;
}
press('menu', () => { menu(); open('dMenu'); $('grid').querySelector('.now').scrollIntoView({ block: 'center' }); });
press('mSound', () => { save.snd = !save.snd; store(); menu(); }); press('mShape', () => { save.shape = !save.shape; store(); menu(); wake(); });
$('grid').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { shut(); if (+b.dataset.lv !== G.lv) start(+b.dataset.lv); } });
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]')) return; if (e.key === 'Escape') return setMode(null); if (e.key === 'z') return act.undo();
  if (document.activeElement !== cv) return; const o = G.screws.map((_, s) => s).filter(s => Core.exposed(G, S, s)).sort((a, b) => G.screws[a].y - G.screws[b].y || G.screws[a].x - G.screws[b].x);
  const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (d && o.length) { e.preventDefault(); const i = o.indexOf(focus); focus = o[(i < 0 ? 0 : i + d + o.length) % o.length]; wake(); }
  if ((e.key === 'Enter' || e.key === ' ') && focus >= 0) { e.preventDefault(); const s = focus; focus = -1; mode === 'hammer' ? act.smash(G.screws[s].x, G.screws[s].y) : take(s); }
});
addEventListener('resize', layout);

const boot = d => { if (d?.save) Object.assign(save, d.save); start(save.cur?.lv ?? save.lv, save.cur); };
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ save })); hot?.ready ? hot.ready(boot) : boot(hot?.data);
}
