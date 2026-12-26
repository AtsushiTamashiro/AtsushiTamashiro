// node docs/neji/test.js — 全ステージに解があることと、難しさの目安(何も考えない腕前での勝率)を確かめる
const C = require('./core.js'), assert = require('assert');
for (let lv = 1; lv <= C.LEVELS; lv++) {
  const G = C.make(lv), S = C.newState(G);
  assert.equal(G.screws.length % 3, 0);
  for (const w of G.screws) assert(Math.max(Math.abs(w.x), Math.abs(w.y)) < 95, `lv${lv} ねじが盤外`);
  for (const s of G.sol) { assert(C.exposed(G, S, s)); assert(C.place(G, S, s)); }
  assert(C.won(S) && S.slots.every(x => x === null) && S.gone.every(Boolean));
  const st = C.newState(G); const open = G.screws.filter((_, s) => C.exposed(G, st, s)).length;
  const play = smart => { const S = C.newState(G); while (!C.won(S)) { if (C.stuck(G, S)) return 0; const o = G.screws.map((_, s) => s).filter(s => C.exposed(G, S, s)), m = o.filter(s => C.boxFor(G, S, G.screws[s].c) >= 0), a = smart && m.length ? m : o; C.place(G, S, a[Math.random() * a.length | 0]); } return 1; };
  let r = 0, g = 0; for (let i = 0; i < 200; i++) { r += play(false); g += play(true); }
  // 磁石を限界まで使っても個数が合うこと
  const M = C.newState(G); M.items.magnet = 999; while (!C.won(M)) assert(C.useMagnet(G, M));
  if (lv <= 24 || lv % 10 === 0) console.log(String(lv).padStart(2), `板${G.planks.length} ねじ${G.screws.length} 最初に外せる${open} 適当${r / 2}% 同色優先${g / 2}%`, G.name);
}
console.log('OK');
