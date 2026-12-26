// node docs/neji/tune.js — 図案や配色の規則を変えたら実行し、core.js の SEEDS を選び直す(同時に GEN も増やすこと)
const fs = require('fs'), path = require('path'), C = require('./core.js'), LEVELS = 60;
// 「同じ色があれば外し、なければ適当」という遊び方での勝率の狙い(%)。5面ごとに山場、その次は息抜き
const goal = lv => lv < 13 ? [100, 97, 85, 75, 62, 52, 45, 38, 45, 25, 28, 24][lv - 1] : lv % 5 === 0 ? 4 : lv % 5 === 1 ? 35 : Math.max(10, 24 - lv * .25);
function rate(G, n) {
  let w = 0;
  for (let i = 0; i < n; i++) { const S = C.newState(G); while (!C.won(S) && !C.stuck(G, S)) { const o = G.screws.map((_, s) => s).filter(s => C.exposed(G, S, s)), m = o.filter(s => C.boxFor(G, S, G.screws[s].c) >= 0), a = m.length ? m : o; C.place(G, S, a[Math.random() * a.length | 0]); } w += C.won(S); }
  return w / n * 100;
}
const seeds = [];
for (let lv = 1; lv <= LEVELS; lv++) {
  let best = null;
  for (let k = 0; k < 90; k++) {
    const seed = lv * 1000 + k, G = C.make(lv, seed);
    if (G.screws.some(w => Math.max(Math.abs(w.x), Math.abs(w.y)) > 92)) continue;
    let r = rate(G, 24), e = Math.abs(r - goal(lv)); if (e < 14) { r = rate(G, 150); e = Math.abs(r - goal(lv)); }
    if (!best || e < best.e) best = { seed, e, r }; if (e < 2) break;
  }
  seeds.push(best.seed); console.log(lv, C.info(lv).name, '狙い', goal(lv).toFixed(0), '結果', best.r.toFixed(0));
}
const f = path.join(__dirname, 'core.js');
fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/const SEEDS = \[[^\]]*\]/, 'const SEEDS = [' + seeds.join(', ') + ']'));
