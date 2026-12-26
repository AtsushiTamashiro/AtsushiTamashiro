/* ねじはずし工房 — ルールとステージ生成(描画には依存しない。node からも読める)
   盤面は中心(0,0)・半径100の座標系。y は下向き。 */
const Core = (() => {
  const GEN = 2;            // 生成結果が変わる修正をしたら増やす(途中保存の互換判定)
  const R = 6.2;            // ねじの半径
  const HOLES = 3, BOXES = 4, SPARE = 5, SPARE_MAX = 7;
  const TAU = Math.PI * 2;

  // ステージごとの乱数の種。`node tune.js` が狙いの難しさに近いものを選んで書き込む
  const SEEDS = [1000, 2000, 3000, 4000, 5047, 6039, 7018, 8004, 9014, 10034, 11021, 12016, 13014, 14039, 15019, 16047, 17088, 18047, 19024, 20032, 21065, 22004, 23068, 24046, 25023, 26037, 27026, 28073, 29018, 30024, 31019, 32003, 33004, 34002, 35006, 36027, 37035, 38033, 39030, 40001, 41041, 42002, 43002, 44059, 45026, 46066, 47049, 48001, 49016, 50002, 51076, 52011, 53019, 54016, 55006, 56020, 57079, 58046, 59053, 60082];

  const rngOf = seed => { let a = seed * 2654435761 >>> 0; return () => {
    a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  const shuffle = (a, rnd) => { for (let i = a.length - 1; i > 0; i--) { const j = rnd() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

  /* ---------- 形 ----------
     板はローカル座標(原点 cx,cy・角度 ang)で持つ。
     line: 折れ線を太らせた形(棒・弧・輪・円) / box: 角丸の四角 */
  const toLocal = (p, x, y) => { const c = Math.cos(p.ang), s = Math.sin(p.ang), dx = x - p.cx, dy = y - p.cy; return [dx * c + dy * s, dy * c - dx * s]; };
  const toWorld = (p, x, y) => { const c = Math.cos(p.ang), s = Math.sin(p.ang); return [p.cx + x * c - y * s, p.cy + x * s + y * c]; };
  function sdf(p, wx, wy) {     // 板の外なら正、中なら負
    const [x, y] = toLocal(p, wx, wy);
    if (p.kind === 'box') {
      const qx = Math.abs(x) - p.hw + p.r, qy = Math.abs(y) - p.hh + p.r;
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - p.r;
    }
    const a = p.pts, n = a.length; let d = Infinity;
    if (n === 1) d = Math.hypot(x - a[0][0], y - a[0][1]);
    for (let i = 0; i < (p.closed ? n : n - 1); i++) {
      const [ax, ay] = a[i], [bx, by] = a[(i + 1) % n], ux = bx - ax, uy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1)));
      d = Math.min(d, Math.hypot(x - ax - ux * t, y - ay - uy * t));
    }
    return d - p.w;
  }

  /* ---------- 板を並べる道具 ---------- */
  function builder(rnd) {
    const planks = [];
    const put = (p, local, tone) => {
      p.tone = tone ?? planks.length % 3; p.at = [];
      for (const [x, y] of local) { const w = toWorld(p, x, y); if (p.at.every(q => Math.hypot(q[0] - w[0], q[1] - w[1]) > R * 2.3)) p.at.push(w); }
      planks.push(p); return p;
    };
    const along = (pts, closed, t) => {
      const a = closed ? [...pts, pts[0]] : pts; let len = 0; const seg = [];
      for (let i = 1; i < a.length; i++) { const l = Math.hypot(a[i][0] - a[i - 1][0], a[i][1] - a[i - 1][1]); seg.push(l); len += l; }
      let d = t * len, i = 0; while (i < seg.length - 1 && d > seg[i]) d -= seg[i++];
      const k = seg[i] ? d / seg[i] : 0; return [a[i][0] + (a[i + 1][0] - a[i][0]) * k, a[i][1] + (a[i + 1][1] - a[i][1]) * k];
    };
    const b = {
      planks, rnd,
      path(world, w, ts, tone, closed = false) {
        const cx = world.reduce((s, q) => s + q[0], 0) / world.length, cy = world.reduce((s, q) => s + q[1], 0) / world.length;
        const pts = world.map(q => [q[0] - cx, q[1] - cy]);
        return put({ kind: 'line', cx, cy, ang: 0, pts, w, closed }, ts.map(t => along(pts, closed, t)), tone);
      },
      bar(x1, y1, x2, y2, w, ts = [0, 1], tone) {
        const l = Math.hypot(x2 - x1, y2 - y1) / 2, pts = [[-l, 0], [l, 0]];
        return put({ kind: 'line', cx: (x1 + x2) / 2, cy: (y1 + y2) / 2, ang: Math.atan2(y2 - y1, x2 - x1), pts, w }, ts.map(t => along(pts, false, t)), tone);
      },
      disc(x, y, r, tone, screws = [[0, 0]]) { return put({ kind: 'line', cx: x, cy: y, ang: 0, pts: [[0, 0]], w: r }, screws, tone); },
      tile(x, y, hw, hh, ang, screws, tone) {
        const a = hw - R - 2, c = hh - R - 2;
        return put({ kind: 'box', cx: x, cy: y, ang, hw, hh, r: 4 }, screws.map(([u, v]) => [u * a, v * c]), tone);
      },
      arc(x, y, r, a0, a1, w, ts, tone) { const q = []; for (let i = 0; i <= 18; i++) { const a = a0 + (a1 - a0) * i / 18; q.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); } return b.path(q, w, ts, tone); },
      curve(p, c, q, w, ts, tone) { const o = []; for (let i = 0; i <= 14; i++) { const t = i / 14, u = 1 - t; o.push([u * u * p[0] + 2 * u * t * c[0] + t * t * q[0], u * u * p[1] + 2 * u * t * c[1] + t * t * q[1]]); } return b.path(o, w, ts, tone); },
      loop(x, y, rx, ry, rot, w, n, tone, off = 0) { const q = [], c = Math.cos(rot), s = Math.sin(rot); for (let i = 0; i < 40; i++) { const a = i / 40 * TAU, u = Math.cos(a) * rx, v = Math.sin(a) * ry; q.push([x + u * c - v * s, y + u * s + v * c]); } return b.path(q, w, [...Array(n)].map((_, i) => (i + off) / n), tone, true); },
      poly(n, r, rot, w, tone, mid = false) { const q = [...Array(n)].map((_, i) => { const a = rot + i / n * TAU; return [Math.cos(a) * r, Math.sin(a) * r]; }); return b.path(q, w, [...Array(mid ? n * 2 : n)].map((_, i) => i / (mid ? n * 2 : n)), tone, true); },
      braces(n, reach = 62) {   // 上から打ち付ける当て板
        for (let i = 0; i < n; i++) {
          const a = rnd() * TAU, d = rnd() * reach * .6, x = Math.cos(a) * d, y = Math.sin(a) * d, t = rnd() * Math.PI, l = 22 + rnd() * 20;
          b.bar(x - Math.cos(t) * l, y - Math.sin(t) * l, x + Math.cos(t) * l, y + Math.sin(t) * l, 8.6, rnd() < .4 ? [0, .5, 1] : [0, 1]);
        }
      },
    };
    return b;
  }

  /* ---------- ステージの図案。d は 0(やさしい)〜1(むずかしい) ---------- */
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const P = {
    first(b) { b.bar(-55, 28, 55, 28, 11, [0, .5, 1], 1); b.bar(-55, -28, 55, -28, 11, [0, .5, 1], 1); b.bar(-28, -58, 28, 58, 11, [0, .5, 1], 0); },
    raft(b, d) {
      const n = d > .4 ? 5 : 4, g = 160 / n;
      for (let i = 0; i < n; i++) { const y = -80 + g * (i + .5); b.bar(-78, y, 78, y, 10.5, i % 2 ? [0, .5, 1] : [0, .3, .7, 1], i % 2 ? 1 : 2); }
      for (let i = 0; i < n - 1; i++) { const x = -80 + g * (i + 1); b.bar(x, -84, x, 84, 9, [0, .5, 1], 0); }
      b.bar(-60, 60, 60, -60, 9.5, [0, .5, 1], 1); if (d > .3) b.bar(-60, -60, 60, 60, 9.5, [0, .25, .75, 1], 2);
      if (d > .45) b.braces(d > .6 ? 5 : 4);
    },
    frames(b, d) {
      const n = d > .5 ? 7 : 5;
      for (let i = 0; i < n; i++) { const s = [3, 4, 3, 5, 3, 4, 3][i]; b.poly(s, 86 - i * (62 / n), -Math.PI / 2 + i * .52, 8.6, i % 3, i < 2 || i === 3 && d > .3); }
      b.disc(0, 0, 13, 2); if (d > .15) b.braces(d > .6 ? 4 : 2);
    },
    wheel(b, d) {
      const n = d > .7 ? 18 : d > .35 ? 16 : 10, two = d > .35 ? 1 : 2;   // two=1 なら全部の板の根元にも、隠れたねじを打つ
      const ring = (n, r, off, inner, tone) => { for (let i = 0; i < n; i++) { const a = (i + off) / n * TAU, c = Math.cos(a), s = Math.sin(a); b.bar(c * 12, s * 12, c * r, s * r, 9.2, i % inner ? [1] : [r > 80 ? .5 : .42, 1], tone(i)); } };
      ring(n, 88, 0, two, i => i % 2); if (d > .35) ring(Math.round(n * .6), 69, .4, 3, i => i % 2 ? 2 : 0);
      ring(d > .7 ? 8 : 6, d > .35 ? 52 : 60, .25, 2, i => i % 2 ? 1 : 2); ring(4, 40, .1, 9, () => 0); b.disc(0, 0, 17, 2); if (d > .35) b.braces(d > .7 ? 5 : 3, 70);
    },
    rocket(b, d) {
      for (const [x, y] of [[-78, -62], [76, -40], [-82, 14], [80, 26]]) b.disc(x, y, 11, 0);
      for (const x of [-20, 20, 0]) b.curve([x * .6, 58], [x, 74], [x * 1.3, x ? 86 : 90], 8.6, [.35, 1], x ? 1 : 0);
      for (const s of [-1, 1]) { b.bar(s * 24, 12, s * 62, 62, 10.5, [.1, .55, 1], 2); b.bar(s * 24, 40, s * 40, 70, 9, [0, 1], 1); }
      for (const x of [-24, 24, 0]) b.bar(x, -42, x, 52, 12, [0, .33, .66, 1], x ? 0 : 1);
      b.path([[-26, -50], [26, -50], [0, -88]], 9, [0, .19, .39, .7], 2, true);
      b.bar(-32, 24, 32, 24, 8.6, [0, .5, 1], 2); if (d > .3) b.bar(-32, 48, 32, 48, 8.6, [0, .5, 1], 1);
      b.loop(0, -14, 20, 20, 0, 8, 4, 2, .5); b.disc(0, -14, 10, 0); if (d > .6) b.braces(4, 50);
    },
    flower(b, d) {
      const ring = (n, r, off, z) => { for (let i = 0; i < n; i++) { const a = (i + off) / n * TAU; b.tile(Math.cos(a) * r, Math.sin(a) * r, 15.5, 15.5, a + i, z ? [corners[i % 4], corners[(i + 2) % 4]] : [corners[(i + 1) % 4], corners[(i + 3) % 4]], i % 3); } };
      ring(d > .5 ? 10 : 8, 70, 0, 0); ring(6, 42, .3, 1);
      const n = d > .4 ? 6 : 5;
      for (let i = 0; i < n; i++) { const a = i / n * TAU - Math.PI / 2, c = Math.cos(a), s = Math.sin(a), e = [c * 86, s * 86]; for (const k of d > .4 ? [-1, 1] : [i % 2 ? 1 : -1]) b.curve([c * 8, s * 8], [c * 46 - s * k * 44, s * 46 + c * k * 44], e, 8, k > 0 ? [.55, 1] : [.4, .8], k > 0 ? 0 : 1); }
      b.disc(0, 0, 18, 2); if (d > .3) b.braces(d > .6 ? 6 : 3, 76);
    },
    saturn(b, d) {
      for (const [x, y] of [[-70, -66], [74, 64], [62, -76], [-80, 58]]) b.disc(x, y, x === -70 ? 15 : 11, x > 0 ? 0 : 2);
      for (let i = 0; i < 7; i++) { const y = -51 + i * 17, h = Math.sqrt(62 * 62 - y * y) - 6; b.bar(-h, y, h, y, 9.4, i % 2 ? [0, .5, 1] : [0, .3, .7, 1], i % 3); }
      if (d > .3) for (const x of [-26, 26]) b.bar(x, -34, x, 34, 8.6, [0, .5, 1], x < 0 ? 2 : 0);
      b.loop(0, 0, 88, 27, -.36, 8.6, 9, 0); b.arc(0, 0, 40, -2.6, -.8, 8.4, [0, .5, 1], 2); b.arc(0, 0, 40, .5, 2.3, 8.4, [0, .5, 1], 1);
      b.disc(0, 0, 14, 2); if (d > .6) b.braces(4);
    },
    dino(b, d) {
      for (let i = 0; i < 6; i++) { const t = i / 5, x = -44 + t * 92, y = -24 - Math.sin(t * Math.PI) * 26; b.tile(x, y, 14, 14, Math.PI / 4 + (t - .5) * .7, i % 2 ? [[0, 0]] : [[-1, -1], [1, 1]], i % 2 ? 1 : 0); }
      for (const x of [-22, 42]) b.bar(x, 28, x + 3, 74, 10, [.35, 1], 2);
      b.curve([44, 12], [74, 14], [92, 52], 10, [0, .35, .68, 1], 1);
      b.curve([-40, 12], [-68, 4], [-64, -46], 11, [.05, .4, .7], 1); b.bar(-60, -54, -82, -47, 12, [0, 1], 0);   // 首と頭
      b.tile(2, 18, 46, 20, 0, [...corners, [0, -1], [0, 1]], 0);
      b.curve([-46, 14], [2, -52], [50, 14], 12, [0, .25, .5, .75, 1], 1);
      for (const x of [-38, 26]) b.bar(x, 22, x - 3, 76, 11, [0, .5, 1], 0);
      b.arc(0, 14, 24, .3, 2.8, 8.6, [0, .5, 1], 2); b.disc(0, 14, 13, 1);
      if (d > .4) b.braces(d > .7 ? 5 : 3, 44);
    },
    star(b, d) {
      const v = i => { const a = -Math.PI / 2 + i / 5 * TAU; return [Math.cos(a) * 86, Math.sin(a) * 86 + 4]; };
      for (let i = 0; i < 5; i++) { const a = Math.PI / 2 + i / 5 * TAU; b.tile(Math.cos(a) * 62, Math.sin(a) * 62, 15, 15, a, [[-1, 0], [1, 0]], 2); }
      for (let i = 0; i < 5; i++) { const p = v(i), q = v(i + 2); b.bar(...p, ...q, 9.4, [.06, .28, .5, .8], i % 2); }
      b.poly(5, 50, Math.PI / 2, 8.6, 2, d > .4); b.poly(5, 34, -Math.PI / 2, 8.6, 0);
      b.disc(0, 0, 16, 1); if (d > .5) b.braces(4);
    },
    pile(b, d) {
      const n = 16 + Math.round(d * 10);
      for (let i = 0; i < n; i++) {
        const a = i * 2.4, r = 74 * Math.sqrt(1 - i / n), x = Math.cos(a) * r, y = Math.sin(a) * r, t = b.rnd() * TAU, k = b.rnd();
        if (k < .4) b.tile(x, y, 17, 15, t, i % 2 ? [[-1, -1], [1, 1]] : [[-1, 1], [1, -1], [-1, -1]]);
        else if (k < .8) { const l = Math.min(30, 90 - r * .7); b.bar(x - Math.cos(t) * l * .8, y - Math.sin(t) * l * .8, x + Math.cos(t) * l * .8, y + Math.sin(t) * l * .8, 9, [0, .5, 1]); }
        else b.loop(x * .85, y * .85, 20, 20, t, 8, 3);
      }
    },
  };
  const LIST = [['first', 'はじめの板', 0], ['raft', 'いかだ', 0], ['wheel', '小さな風車', .1], ['frames', '重ね枠', .2], ['rocket', 'ロケット', .25], ['flower', '花', .35], ['saturn', '土星', .4], ['raft', '格子', .5], ['dino', '恐竜', .5], ['wheel', '大風車', .6], ['star', '一番星', .6], ['pile', 'がらくたの山', .6]];
  const LOOP = [['rocket', 'ロケット'], ['wheel', '太陽の車輪'], ['frames', '重ね枠'], ['dino', '恐竜'], ['flower', '満開の花'], ['saturn', '土星'], ['star', '一番星'], ['raft', '格子'], ['pile', 'がらくたの山']];
  const info = lv => { if (lv <= LIST.length) { const [key, name, d] = LIST[lv - 1]; return { key, name, d }; } const i = lv - LIST.length - 1, [key, name] = LOOP[i % LOOP.length]; return { key, name, d: Math.min(1, .7 + i * .03) }; };

  /* ---------- 進行ルール。S は JSON にできる素のデータ ----------
     S.loc[ねじ] = 'b'盤面 / 's'予備穴 / 'x'工具箱   S.gone[板]   S.boxes[場所]={q,n}|null  */
  const newState = G => ({ loc: G.screws.map(() => 'b'), gone: G.planks.map(() => 0), boxes: [...Array(BOXES)].map((_, i) => i < G.queue.length ? { q: i, n: 0 } : null), next: BOXES, slots: Array(SPARE).fill(null), items: { drill: 2, hammer: 1, magnet: 1 } });
  const exposed = (G, S, s) => S.loc[s] === 'b' && G.screws[s].under.every(p => S.gone[p]);
  function boxFor(G, S, c) { let best = -1; S.boxes.forEach((b, i) => { if (b && b.n < HOLES && G.queue[b.q] === c && (best < 0 || b.n > S.boxes[best].n)) best = i; }); return best; }
  function place(G, S, s, ev = []) {       // 盤面のねじを工具箱か予備穴へ。置けなければ null
    const c = G.screws[s].c, i = boxFor(G, S, c), free = S.slots.indexOf(null);
    if (i < 0 && free < 0) return null;
    if (i >= 0) intoBox(G, S, s, i, ev); else { S.slots[free] = s; S.loc[s] = 's'; ev.push({ t: 'slot', s, i: free }); }
    const p = G.screws[s].p;
    if (!S.gone[p]) { const left = G.planks[p].screws.filter(q => S.loc[q] === 'b'); if (!left.length) { S.gone[p] = 1; ev.push({ t: 'fall', p }); } else if (left.length === 1) ev.push({ t: 'swing', p, s: left[0] }); }
    return ev;
  }
  function intoBox(G, S, s, i, ev) {
    const b = S.boxes[i]; S.loc[s] = 'x'; ev.push({ t: 'box', s, q: b.q, i: b.n++ });
    if (b.n < HOLES) return;
    const nq = S.next < G.queue.length ? S.next++ : -1; S.boxes[i] = nq < 0 ? null : { q: nq, n: 0 };
    ev.push({ t: 'full', q: b.q, nq, place: i });
    if (nq >= 0) for (let k = 0; k < S.slots.length; k++) { // 予備穴の同色を自動で移す
      const w = S.slots[k]; if (w === null || G.screws[w].c !== G.queue[nq] || S.boxes[i]?.q !== nq) continue;
      S.slots[k] = null; intoBox(G, S, w, i, ev);
    }
  }
  const won = S => S.loc.every(l => l === 'x');
  const stuck = (G, S) => !won(S) && !S.slots.includes(null) && !G.screws.some((w, s) => exposed(G, S, s) && boxFor(G, S, w.c) >= 0);

  const useDrill = S => { if (!S.items.drill || S.slots.length >= SPARE_MAX) return false; S.items.drill--; S.slots.push(null); return true; };
  const useHammer = (S, p) => { if (!S.items.hammer || S.gone[p]) return false; S.items.hammer--; S.gone[p] = 1; return true; };
  function useMagnet(G, S) {               // いちばん埋まっている箱を、隠れたねじも含めて完成させる
    if (!S.items.magnet) return null;
    let i = -1; S.boxes.forEach((b, k) => { if (b && (i < 0 || b.n > S.boxes[i].n)) i = k; }); if (i < 0) return null;
    const c = G.queue[S.boxes[i].q], need = HOLES - S.boxes[i].n;
    const pick = G.screws.map((w, s) => s).filter(s => S.loc[s] === 'b' && G.screws[s].c === c).sort((a, b) => exposed(G, S, b) - exposed(G, S, a) || b - a).slice(0, need);
    if (!pick.length) return null; S.items.magnet--; const ev = []; for (const s of pick) place(G, S, s, ev); return ev;
  }

  /* ---------- 生成 ----------
     実際に外せる順番を1つ作り、その順にルールを動かしながら色を決める。
     だから、どのステージにも必ず道具なしの解き方がある。 */
  function make(lv, seed = SEEDS[lv - 1]) {
    const { key, name, d } = info(lv), rnd = rngOf(seed), b = builder(rnd); P[key](b, d);
    const planks = b.planks;
    for (let n = planks.reduce((s, p) => s + p.at.length, 0); n % HOLES; n--) planks.reduce((m, p) => p.at.length >= m.at.length ? p : m).at.pop();
    const screws = []; planks.forEach((p, i) => { p.screws = p.at.map(([x, y]) => screws.push({ p: i, x, y, c: -1 }) - 1); delete p.at; });
    for (const w of screws) w.under = planks.map((p, i) => i).filter(i => i > w.p && sdf(planks[i], w.x, w.y) < R * .3);
    const colors = shuffle([0, 1, 2, 3, 4, 5, 6, 7], rnd).slice(0, [3, 5, 6, 6, 7, 7, 8, 8][lv - 1] || 8);
    const total = screws.length / HOLES, queue = []; while (queue.length < total) queue.push(...shuffle([...colors], rnd)); queue.length = total;
    const G = { lv, name, d, planks, screws, queue }, S = newState(G), left = {}, sol = [];
    for (const c of queue) left[c] = (left[c] || 0) + HOLES;
    const dump = .16 + d * .34, cap = d < .1 ? 2 : d < .3 ? 3 : d < .7 ? 4 : 5;
    const dig = lv < 3 ? 0 : Math.min(1, .6 + d * .6); let goal = -1;
    while (!won(S)) {
      // 難しいほど「奥の1本」を狙って掘り進む順にする → 今ほしい色が下に、当分いらない色が上に残る
      let open = screws.map((_, s) => s).filter(s => exposed(G, S, s));
      if (rnd() < dig) {
        if (goal < 0 || S.loc[goal] !== 'b') { const hid = screws.map((_, s) => s).filter(s => S.loc[s] === 'b' && !exposed(G, S, s)); goal = hid.length ? hid[rnd() * hid.length | 0] : -1; }
        if (goal >= 0) { const need = new Set(), dive = s => { if (S.loc[s] !== 'b' || need.has(s)) return; need.add(s); for (const p of screws[s].under) if (!S.gone[p]) planks[p].screws.forEach(dive); }; dive(goal); open = open.filter(s => need.has(s)); }
      }
      const s = open[rnd() * open.length | 0];
      const now = S.boxes.filter(Boolean).map(b => queue[b.q]);
      const soon = queue.slice(S.next, S.next + 3).filter(c => !now.includes(c) && left[c] > 0);
      const c = soon.length && S.slots.filter(x => x !== null).length < cap && rnd() < dump ? soon[rnd() * soon.length | 0] : now[rnd() * now.length | 0];
      screws[s].c = c; left[c]--; place(G, S, s); sol.push(s);
    }
    G.sol = sol; return G;
  }
  return { GEN, R, HOLES, BOXES, SPARE_MAX, LEVELS: SEEDS.length, info, make, newState, exposed, boxFor, place, won, stuck, useDrill, useHammer, useMagnet, sdf, toWorld };
})();
if (typeof module !== 'undefined') module.exports = Core;
