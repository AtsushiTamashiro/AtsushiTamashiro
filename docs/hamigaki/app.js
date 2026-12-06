// ぱりんこスキ — 試作版
// インカメラで顔(MediaPipe Face Landmarker)と手(Hand Landmarker)を検出し、
// 「口の近くで手が動いている」「指示した側に手がある」ときにコインを加算する。
// 映像は端末内で処理するだけで、送信も保存もしない。

const $ = id => document.getElementById(id);

// ---------------- 設定・進捗 ----------------
const DEFAULTS = { mode: 'normal', hand: 'right', sec: 10, rounds: 1, split: 0.15, voice: true, debug: false };
const settings = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('hamigaki-settings') || '{}') };
const progress = { coins: 0, sessions: 0, ...JSON.parse(localStorage.getItem('hamigaki-progress') || '{}') };
const saveSettings = () => localStorage.setItem('hamigaki-settings', JSON.stringify(settings));
const saveProgress = () => localStorage.setItem('hamigaki-progress', JSON.stringify(progress));

// 磨く順番: 下の右 → 下の左 → 上の右 → 上の左(右/左は本人から見た向き)
const AREAS = [
  { key: 'lr', side: 'right', label: 'した の みぎ', say: 'したの 歯の、みぎがわを みがこう' },
  { key: 'll', side: 'left',  label: 'した の ひだり', say: 'したの 歯の、ひだりがわを みがこう' },
  { key: 'ur', side: 'right', label: 'うえ の みぎ', say: 'うえの 歯の、みぎがわを みがこう' },
  { key: 'ul', side: 'left',  label: 'うえ の ひだり', say: 'うえの 歯の、ひだりがわを みがこう' },
];

// コインは磨けている間 0.25秒ごとに1まい(10秒で最大40まい)
const COIN_MS = 250;
const PERFECT_BONUS = 10;
// コレクションカード: 累計コイン120まいごとに1まい
const CARD_STEP = 120;
const CARDS = [
  ['🦖', 'ティラノサウルス'], ['🌍', 'ちきゅう'], ['🦕', 'ブラキオサウルス'], ['🌕', 'つき'],
  ['🦴', 'トリケラトプス'], ['🔴', 'かせい'], ['🐊', 'スピノサウルス'], ['🪐', 'どせい'],
  ['🪶', 'プテラノドン'], ['☀️', 'たいよう'], ['🐢', 'アーケロン'], ['🌌', 'ぎんが'],
];

// ---------------- ホーム画面 ----------------
function renderHome() {
  $('bankCoins').textContent = progress.coins;
  const have = Math.min(CARDS.length, Math.floor(progress.coins / CARD_STEP));
  $('cards').innerHTML = CARDS.map(([e, n], i) =>
    `<div class="card${i < have ? '' : ' locked'}"><b>${e}</b><small>${i < have ? n : '？？？'}</small></div>`).join('');
  if (have >= CARDS.length) {
    $('nextText').textContent = 'カードを ぜんぶ あつめたよ！すごい！';
  } else {
    const rest = (have + 1) * CARD_STEP - progress.coins;
    const pct = ((progress.coins % CARD_STEP) / CARD_STEP) * 100;
    $('nextText').innerHTML = `つぎの カードまで あと <b>${rest}</b> まい<div class="bar"><i style="width:${pct}%"></i></div>`;
  }
}

function bindSettings() {
  const map = { sMode: 'mode', sHand: 'hand', sSec: 'sec', sRounds: 'rounds', sSplit: 'split', sVoice: 'voice', sDebug: 'debug' };
  for (const [id, key] of Object.entries(map)) {
    const el = $(id);
    if (el.type === 'checkbox') el.checked = settings[key]; else el.value = settings[key];
    el.addEventListener('input', () => {
      let v = el.type === 'checkbox' ? el.checked : el.value;
      if (el.type === 'number' || el.type === 'range') v = Number(v);
      if (key === 'sec') v = Math.min(60, Math.max(5, v || 10));
      if (key === 'rounds') v = Math.min(3, Math.max(1, v || 1));
      settings[key] = v;
      if (key === 'split') $('sSplitVal').textContent = v.toFixed(2);
      saveSettings();
    });
  }
  $('sSplitVal').textContent = Number(settings.split).toFixed(2);
  $('resetBtn').addEventListener('click', () => {
    if (!confirm('累計コインとカードを0にもどしますか?')) return;
    progress.coins = 0; progress.sessions = 0; saveProgress(); renderHome();
  });
}

// ---------------- 音・声 ----------------
let audio;
function tone(freq, start, dur, vol = 0.12, type = 'sine') {
  if (!audio) return;
  const t = audio.currentTime + start;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(audio.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
const sfx = {
  coin: () => { const f = [1319, 1568, 1760, 2093, 2349][Math.floor(Math.random() * 5)]; tone(f, 0, 0.12, 0.07); tone(f * 1.5, 0.05, 0.14, 0.04); },
  next: () => { tone(660, 0, 0.15, 0.1, 'triangle'); tone(880, 0.15, 0.25, 0.1, 'triangle'); },
  tick: () => tone(520, 0, 0.12, 0.08, 'triangle'),
  fanfare: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.14, i === 3 ? 0.6 : 0.18, 0.12, 'triangle')),
};
function say(text) {
  if (!settings.voice || !('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'ja-JP'; u.rate = 0.95; u.volume = 0.9;
  speechSynthesis.speak(u);
}

// ---------------- MediaPipe ----------------
let face = null, hands = null;
async function loadModels() {
  if (face && hands) return;
  const { FilesetResolver, FaceLandmarker, HandLandmarker } = await import('./vendor/mediapipe/vision_bundle.mjs');
  const fileset = await FilesetResolver.forVisionTasks(new URL('vendor/mediapipe/wasm', import.meta.url).href);
  const make = async delegate => {
    face = await FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: 'models/face_landmarker.task', delegate },
      runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: false,
      minFaceDetectionConfidence: 0.4, minTrackingConfidence: 0.4,
    });
    hands = await HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: 'models/hand_landmarker.task', delegate },
      runningMode: 'VIDEO', numHands: 2,
      minHandDetectionConfidence: 0.35, minHandPresenceConfidence: 0.35, minTrackingConfidence: 0.35,
    });
  };
  try { await make('GPU'); } catch (e) { console.warn('GPU 不可のため CPU で実行', e); await make('CPU'); }
}

let stream = null;
async function startCamera() {
  const video = $('video');
  stream = await navigator.mediaDevices.getUserMedia({
    audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
  });
  video.srcObject = stream;
  await video.play();
  if (!video.videoWidth) await new Promise(r => video.addEventListener('loadedmetadata', r, { once: true }));
}
function stopCamera() {
  stream?.getTracks().forEach(t => t.stop());
  stream = null;
  $('video').srcObject = null;
}

// ---------------- 判定 ----------------
// 座標はすべて「顔の幅 = 1」に正規化した、口の中心からの相対位置で扱う。
// 本人から見て右がプラス(カメラの生映像では左側)。
const tracker = {
  lastFace: null, lastFaceAt: -1e9,   // { mouth:{x,y}, axis:{x,y}, faceW }
  history: [],                         // [{t, x, y}] 手(ブラシを持つ位置)の相対座標
  lastHandAt: -1e9, flip: false,
  reset() { this.lastFace = null; this.lastFaceAt = -1e9; this.history = []; this.lastHandAt = -1e9; },
};

function detect(now) {
  const v = $('video');
  if (v.readyState < 2) return;
  const W = v.videoWidth, H = v.videoHeight;
  tracker.flip = !tracker.flip;
  if (tracker.flip) {
    // 顔(1フレームおき)
    const r = face.detectForVideo(v, now);
    const lm = r.faceLandmarks?.[0];
    if (lm) {
      const P = i => ({ x: lm[i].x * W, y: lm[i].y * H });
      const a = P(61), b = P(291), up = P(13), lo = P(14), c1 = P(234), c2 = P(454);
      let ax = { x: a.x - b.x, y: a.y - b.y };
      if (ax.x > 0) ax = { x: -ax.x, y: -ax.y };          // 生映像の左向き = 本人の右
      const n = Math.hypot(ax.x, ax.y) || 1;
      tracker.lastFace = {
        mouth: { x: (up.x + lo.x) / 2, y: (up.y + lo.y) / 2 },
        axis: { x: ax.x / n, y: ax.y / n },
        faceW: Math.hypot(c1.x - c2.x, c1.y - c2.y),
        W, H,
      };
      tracker.lastFaceAt = now;
    }
  } else if (tracker.lastFace) {
    // 手(1フレームおき)。口に一番近い手を「ブラシを持つ手」とみなす
    const r = hands.detectForVideo(v, now);
    const F = tracker.lastFace;
    let best = null;
    for (const lm of r.landmarks || []) {
      // 親指先・人差し指先・人差し指付け根の平均 ≒ ブラシを握っている位置
      const gx = (lm[4].x + lm[8].x + lm[5].x) / 3 * W, gy = (lm[4].y + lm[8].y + lm[5].y) / 3 * H;
      const dx = gx - F.mouth.x, dy = gy - F.mouth.y;
      const rel = {
        x: (dx * F.axis.x + dy * F.axis.y) / F.faceW,      // 本人の右がプラス
        y: (-dx * F.axis.y + dy * F.axis.x) / F.faceW,     // 下がプラス
        gx, gy,
      };
      rel.d = Math.hypot(rel.x, rel.y);
      if (!best || rel.d < best.d) best = rel;
    }
    if (best) {
      tracker.history.push({ t: now, x: best.x, y: best.y, gx: best.gx, gy: best.gy, d: best.d });
      tracker.lastHandAt = now;
    }
  }
  while (tracker.history.length && now - tracker.history[0].t > 1000) tracker.history.shift();
}

function analyze(now) {
  const faceOk = now - tracker.lastFaceAt < 700;      // 手で顔が隠れても少しの間は保持
  const h = tracker.history;
  const handOk = h.length >= 3 && now - tracker.lastHandAt < 500;
  const out = { faceOk, handOk, near: false, motion: 0, offset: 0, side: null, moving: false };
  if (!faceOk || !handOk) return out;
  // 直近1秒の手の移動量(顔の幅単位)= ゴシゴシ度
  let path = 0;
  for (let i = 1; i < h.length; i++) path += Math.hypot(h[i].x - h[i - 1].x, h[i].y - h[i - 1].y);
  const span = (h[h.length - 1].t - h[0].t) / 1000 || 1;
  out.motion = path / span;
  const recent = h.slice(-4);
  out.offset = recent.reduce((s, p) => s + p.x, 0) / recent.length;
  const dist = recent.reduce((s, p) => s + p.d, 0) / recent.length;
  out.near = dist < 1.3;
  out.moving = out.motion > 0.25;
  // 左右判定: 境目より右なら「みぎ」。左ききは向きを反転して同じ境目を使う
  const o = settings.hand === 'left' ? -out.offset : out.offset;
  const s = o > settings.split ? 'right' : 'left';
  out.side = settings.hand === 'left' ? (s === 'right' ? 'left' : 'right') : s;
  return out;
}

// カメラなしのお試しモード: 判定結果を擬似的に作る
function analyzeSim(now, area) {
  const good = Math.sin(now / 1300) > -0.4;
  return { faceOk: true, handOk: true, near: true, moving: good, motion: good ? 0.8 : 0.05, offset: 0, side: area.side };
}

// ---------------- 描画(調整用) ----------------
function drawOverlay(an) {
  const cv = $('overlay'), v = $('video');
  const dpr = devicePixelRatio || 1;
  const cw = cv.clientWidth, ch = cv.clientHeight;
  if (cv.width !== Math.round(cw * dpr)) { cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr); }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  const dbg = $('debug');
  dbg.hidden = !settings.debug;
  if (!settings.debug || !v.videoWidth) return;
  // object-fit: cover と同じ変換
  const s = Math.max(cw / v.videoWidth, ch / v.videoHeight);
  const ox = (cw - v.videoWidth * s) / 2, oy = (ch - v.videoHeight * s) / 2;
  const X = x => ox + x * s, Y = y => oy + y * s;
  const F = tracker.lastFace;
  if (F && an.faceOk) {
    ctx.fillStyle = '#2E9BFF';
    ctx.beginPath(); ctx.arc(X(F.mouth.x), Y(F.mouth.y), 7, 0, 7); ctx.fill();
    // 左右の境目ライン
    const k = (settings.hand === 'left' ? -settings.split : settings.split) * F.faceW;
    const bx = F.mouth.x + F.axis.x * k, by = F.mouth.y + F.axis.y * k;
    ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.setLineDash([6, 6]); ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(X(bx + F.axis.y * F.faceW), Y(by - F.axis.x * F.faceW));
    ctx.lineTo(X(bx - F.axis.y * F.faceW), Y(by + F.axis.x * F.faceW));
    ctx.stroke(); ctx.setLineDash([]);
  }
  const last = tracker.history[tracker.history.length - 1];
  if (last && an.handOk) {
    ctx.fillStyle = '#FF8A3D';
    ctx.beginPath(); ctx.arc(X(last.gx), Y(last.gy), 9, 0, 7); ctx.fill();
  }
  dbg.textContent =
    `face   ${an.faceOk ? 'OK' : '--'}\nhand   ${an.handOk ? 'OK' : '--'}\n` +
    `offset ${an.offset.toFixed(2)} (+=みぎ)\nmotion ${an.motion.toFixed(2)} (>0.25)\n` +
    `near   ${an.near ? 'OK' : '--'}\nside   ${an.side ?? '-'}`;
}

// ---------------- ゲーム進行 ----------------
let game = null, raf = 0, wakeLock = null;

function show(id) {
  document.body.classList.toggle('at-home', id === 'home');
  document.body.classList.toggle('at-result', id === 'result');
  for (const s of ['home', 'play', 'result']) $(s).hidden = s !== id;
}
function loading(text, sub = '') {
  $('loading').hidden = !text;
  $('loadingText').textContent = text || '';
  $('loadingSub').textContent = sub;
}

async function start(sim = false) {
  audio ??= new (window.AudioContext || window.webkitAudioContext)();
  audio.resume();
  if (!sim) {
    try {
      loading('じゅんび ちゅう…', 'はじめての ときは すこし じかんが かかります');
      await loadModels();
      loading('カメラを ひらいて います…');
      await startCamera();
    } catch (e) {
      console.error(e);
      loading('');
      stopCamera();
      alert('カメラまたは顔認識を開始できませんでした。\nカメラの許可を確認してください。\n\n' + (e?.message || e));
      return;
    }
    loading('');
  }
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch {}
  tracker.reset();
  const order = [];
  for (let r = 0; r < settings.rounds; r++) order.push(...AREAS);
  game = { sim, order, idx: -1, phase: 'count', phaseStart: performance.now(), coins: 0,
           good: 0, awarded: 0, lastOkAt: -1e9, last: performance.now(), results: [], lastTick: 4 };
  $('scoreNum').textContent = '0';
  document.querySelectorAll('.q').forEach(q => q.classList.remove('now', 'done'));
  $('instr').innerHTML = 'はぶらしを もってね<small>かおを がめんに うつそう</small>';
  $('secLeft').textContent = '';
  banner('3');
  show('play');
  say('はみがき、はじめるよ');
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(loop);
}

function banner(text) {
  $('banner').hidden = !text;
  $('banner').innerHTML = text || '';
}

function beginArea(now) {
  game.idx++;
  if (game.idx >= game.order.length) return finish();
  const a = game.order[game.idx];
  game.phase = 'switch'; game.phaseStart = now; game.good = 0; game.awarded = 0; game.lastTick = 4;
  document.querySelectorAll('.q').forEach(q => q.classList.toggle('now', q.dataset.area === a.key));
  const round = settings.rounds > 1 ? `<small>${Math.floor(game.idx / 4) + 1}しゅうめ</small>` : '<small>つぎは ここ！</small>';
  $('instr').innerHTML = `${a.label}${round}`;
  banner(`${game.idx === 0 ? 'まずは' : 'つぎは'}<br>${a.label}`);
  sfx.next();
  say(a.say);
}

function endArea() {
  const a = game.order[game.idx];
  const ratio = game.good / (settings.sec * 1000);
  const star = ratio >= 0.7 ? 3 : ratio >= 0.4 ? 2 : ratio > 0.1 ? 1 : 0;
  if (star === 3) addCoins(PERFECT_BONUS, '🌟'); // パーフェクトボーナス
  game.results.push({ label: a.label, star });
  document.querySelector(`.q[data-area="${a.key}"]`)?.classList.add('done');
}

const POPS = ['🪙', '⭐', '🌼', '🍄', '🪙', '🦔', '🐦', '🌲'];
function addCoins(n, emoji) {
  emoji ??= POPS[Math.floor(Math.random() * POPS.length)];
  game.coins += n;
  $('scoreNum').textContent = game.coins;
  const sc = $('score'); sc.classList.remove('bump'); void sc.offsetWidth; sc.classList.add('bump');
  const p = document.createElement('div');
  p.className = 'pop'; p.textContent = n > 1 ? `${emoji}+${n}` : emoji;
  p.style.left = `${25 + Math.random() * 50}%`;
  p.style.top = `${30 + Math.random() * 25}%`;
  $('pops').appendChild(p);
  setTimeout(() => p.remove(), 1000);
  sfx.coin();
}

function setStatus(text, cls = '') {
  const s = $('status');
  if (s.textContent !== text) s.textContent = text;
  s.className = cls;
}

function loop(now) {
  if (!game) return;
  raf = requestAnimationFrame(loop);
  const dt = Math.min(100, now - game.last); game.last = now;
  const area = game.order[Math.max(0, game.idx)];
  let an;
  if (game.sim) an = analyzeSim(now, area);
  else { try { detect(now); } catch (e) { console.warn(e); } an = analyze(now); }
  drawOverlay(an);

  const sideOk = settings.mode === 'easy' || an.side === area.side;
  const ok = an.faceOk && an.handOk && an.near && an.moving && sideOk;
  if (ok) game.lastOkAt = now;
  const okShown = now - game.lastOkAt < 400;   // 一瞬の見失いでは途切れないように

  if (!an.faceOk) setStatus('おかおを うつしてね 📷', 'warn');
  else if (game.phase === 'count') setStatus('じゅんび OK？');
  else if (okShown) setStatus('じょうず！ゴシゴシ 🪥', 'ok');
  else if (an.handOk && an.near && an.moving && !sideOk) setStatus(`${area.side === 'right' ? 'みぎ' : 'ひだり'}がわ だよ！`, 'warn');
  else setStatus('ゴシゴシ うごかそう！');
  $('stage').classList.toggle('good', game.phase === 'brush' && okShown);

  const el = now - game.phaseStart;
  if (game.phase === 'count') {
    const n = 3 - Math.floor(el / 1000);
    if (n !== game.lastTick && n > 0) { game.lastTick = n; banner(String(n)); sfx.tick(); }
    if (el >= 3000) beginArea(now);
    return;
  }
  if (game.phase === 'switch') {
    setRing(1, settings.sec);
    if (el >= 1600) { game.phase = 'brush'; game.phaseStart = now; banner(''); }
    return;
  }
  // brush
  const total = settings.sec * 1000;
  if (okShown) game.good += dt;
  while (game.good >= (game.awarded + 1) * COIN_MS) { game.awarded++; addCoins(1); }
  const left = Math.max(0, total - el);
  setRing(left / total, Math.ceil(left / 1000));
  const sl = Math.ceil(left / 1000);
  if (sl <= 3 && sl > 0 && sl !== game.lastTick) { game.lastTick = sl; sfx.tick(); }
  if (el >= total) { endArea(); beginArea(now); }
}

function setRing(frac, sec) {
  $('ringFg').style.strokeDashoffset = String(232.5 * (1 - frac));
  $('secLeft').textContent = sec;
}

function finish() {
  const g = game;
  stopGame();
  const before = Math.floor(progress.coins / CARD_STEP);
  progress.coins += g.coins; progress.sessions++;
  saveProgress();
  const after = Math.min(CARDS.length, Math.floor(progress.coins / CARD_STEP));
  $('gotNum').textContent = g.coins;
  const allStars = g.results.every(r => r.star === 3);
  $('resultTitle').textContent = allStars ? 'パーフェクト！' : 'よく できました！';
  $('stars').innerHTML = g.results.map(r => `<div>${r.label}<br>${'⭐'.repeat(r.star) || '・'}</div>`).join('');
  $('newCards').innerHTML = CARDS.slice(before, after).map(([e, n]) =>
    `<div class="newcard">あたらしい カード！<b>${e}</b>${n}</div>`).join('');
  show('result');
  sfx.fanfare();
  say(after > before ? 'おめでとう。あたらしい カードを ゲットしたよ' : 'はみがき おしまい。よく できました');
}

function stopGame() {
  game = null;
  cancelAnimationFrame(raf);
  stopCamera();
  banner('');
  wakeLock?.release().catch(() => {}); wakeLock = null;
  speechSynthesis?.cancel();
}

// ---------------- 起動 ----------------
bindSettings();
renderHome();
$('startBtn').addEventListener('click', () => start(false));
$('simBtn').addEventListener('click', () => start(true));
$('quit').addEventListener('click', () => { stopGame(); renderHome(); show('home'); });
$('homeBtn').addEventListener('click', () => { renderHome(); show('home'); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game) { stopGame(); renderHome(); show('home'); }
});
if (new URLSearchParams(location.search).has('sim')) start(true);
