// 琉球音階のサマーチューンと効果音(すべて WebAudio で合成)
const F = (n) => 261.63 * Math.pow(2, n / 12), _ = null;
// 琉球音階: ド ミ ファ ソ シ。8分音符・1行=2小節
const LEAD = {
  A: [12, _, 11, 7, 5, 7, _, 4, 5, _, 7, 11, 7, _, _, _, 12, _, 11, 7, 5, 7, _, 4, 0, _, 4, 5, 4, _, _, _,
    12, _, 11, 7, 5, 7, _, 4, 5, _, 7, 11, 12, _, _, 16, 17, 16, 12, 11, 7, _, 11, _, 12, _, _, _, _, _, 7, 11],
  B: [16, _, 16, 17, 19, _, 16, _, 17, 16, 12, _, 11, 12, _, _, 16, _, 16, 17, 19, _, 23, _, 24, _, 23, 19, 17, _, 16, _,
    16, _, 16, 17, 19, _, 16, _, 17, 16, 12, _, 11, 7, _, _, 5, 7, 11, 12, 16, _, 11, _, 12, _, _, _, 12, _, _, _],
  C: [_, _, 7, 11, 12, _, 11, 7, 5, _, _, 4, 5, _, 7, _, _, _, 7, 11, 12, _, 16, 12, 11, _, _, _, 7, _, _, _,
    _, _, 7, 11, 12, _, 11, 7, 5, _, _, 7, 11, _, 12, _, 17, _, 16, _, 12, _, 11, _, 7, _, 11, _, 12, _, 16, _],
};
const CH = { A: [0, 0, 5, 7, 0, 0, 5, 7], B: [5, 7, 4, 9, 5, 7, 0, 0], C: [9, 5, 0, 7, 9, 5, 5, 7] }, TR = { 0: [0, 4, 7], 5: [0, 4, 7], 7: [0, 4, 7], 4: [0, 3, 7], 9: [0, 3, 7] };
const ORDER = ['A', 'A', 'B', 'C', 'B', 'A', 'C', 'B'];
export class Audio {
  constructor() { this.ctx = null; this.mute = false; this.step = 0; this.mode = 'title'; this.star = 0; this.st = 0; }
  init() {
    if (this.ctx) { this.ctx.resume(); return; } const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; const c = this.ctx = new AC();
    const G = (v, d) => { const g = c.createGain(); g.gain.value = v; g.connect(d); return g; }; this.cmp = c.createDynamicsCompressor(); this.cmp.connect(c.destination); this.out = G(this.mute ? 0 : .85, this.cmp); this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 18000; this.lp.connect(this.out); this.mus = G(.42, this.lp); this.sfx = G(.75, this.out);
    const n = c.sampleRate, b = c.createBuffer(2, n * 1.8, n); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; } const rv = c.createConvolver(); rv.buffer = b; rv.connect(G(.22, this.lp)); this.rev = rv;
    this.nb = c.createBuffer(1, n * 2, n); const d = this.nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type, f, q) => { const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = G(0, this.sfx); s.buffer = this.nb; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; s.connect(fl); fl.connect(g); s.start(); return { fl, g }; }; this.wind = loop('bandpass', 700, .8); this.water = loop('highpass', 2400, .3);
    this.next = c.currentTime + .1; setInterval(() => this.tick(), 40);
  }
  setMute(m) { this.mute = m; if (this.out) this.out.gain.value = m ? 0 : .85; }
  pause(p) { if (this.ctx) p ? this.ctx.suspend() : this.ctx.resume(); }
  env(speed, air, h, carve) { if (!this.ctx) return; const t = this.ctx.currentTime, k = Math.min(speed / 50, 1); this.wind.g.gain.setTargetAtTime(.03 + k * k * .2 + (air ? .08 : 0), t, .12); this.wind.fl.frequency.setTargetAtTime(350 + k * 900 + (air ? 500 : 0), t, .15); this.water.g.gain.setTargetAtTime(air ? 0 : k * .07 + carve * .09, t, .05); this.lp.frequency.setTargetAtTime(air && h > 5 ? 1500 : 18000, t, air ? .18 : .04); }
  tick() { const c = this.ctx; if (c.state !== 'running') return; if (this.next < c.currentTime - .5) this.next = c.currentTime + .05; const e = 60 / 136 / 2; while (this.next < c.currentTime + .2) { this.beat(this.step++, this.next, e); this.next += e; } }
  beat(n, t, e) {
    const S = ORDER[Math.floor(n / 64) % 8], i = n % 64, bar = i >> 3, b = i % 8, ti = this.mode === 'title', L = LEAD[S][i], ch = CH[S][bar], tr = TR[ch];
    if (L !== _ && L !== undefined) this.san(F(L), t, .2, .8); if (!ti && S === 'B' && L != null) this.san(F(L - 12), t, .08, .5);
    if (b % 2 === (ti ? 0 : 1)) for (const k of tr) this.pluck(F(ch + k - (ch > 6 ? 12 : 0)), t, ti ? .035 : .05, ti ? .5 : .16);
    if (b === 0) for (const k of tr) this.pad(F(ch + k - 12), t, e * 8, .022);
    if (ti) { if (b === 0) this.bass(F(ch - 24), t, .22, e * 5); return; }
    this.bass(F(ch - (ch > 6 ? 36 : 24) + (b % 2 ? 12 : 0)), t, b % 2 ? .14 : .22, e * .8);
    if (b % 2 === 0) this.kick(t, .75); if (b % 4 === 2) this.nz(t, .13, 1800, .3, this.mus, 'bandpass', .7); this.nz(t, .035, 8000, b % 2 ? .16 : .06, this.mus, 'highpass');
    if (bar === 7 && b > 3) this.tai(t, .55 + b * .05, 150 - b * 6); if (S === 'B' && (b === 0 || b === 3 || b === 6)) this.tai(t, .5, 105); if (S !== 'C' && b % 4 === 3) this.nz(t + e / 2, .03, 3200, .16, this.mus, 'bandpass', 4);
  }
  osc(type, f, t, d, v, dst, f1) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + d); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + .005); g.gain.exponentialRampToValueAtTime(.0005, t + d); o.connect(g); g.connect(dst); o.start(t); o.stop(t + d + .03); return [o, g]; }
  san(f, t, v, d) { const c = this.ctx, fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = 4; fl.frequency.setValueAtTime(f * 9, t); fl.frequency.exponentialRampToValueAtTime(f * 1.6, t + d * .5); fl.connect(this.mus); fl.connect(this.rev); const [o] = this.osc('sawtooth', f * 1.015, t, d, v, fl); o.frequency.exponentialRampToValueAtTime(f, t + .04); this.osc('square', f * 2.004, t, d * .5, v * .16, fl); this.nz(t, .015, 3000, v * .5, this.mus, 'bandpass'); }
  pluck(f, t, v, d) { this.osc('triangle', f * 2, t, d, v * 1.4, this.mus); this.osc('square', f, t, d, v * .4, this.mus); }
  pad(f, t, d, v) { const c = this.ctx; for (const k of [.997, 1.004]) { const o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.value = f * k; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .15); g.gain.linearRampToValueAtTime(0, t + d); const l = c.createBiquadFilter(); l.frequency.value = 1300; o.connect(l); l.connect(g); g.connect(this.mus); g.connect(this.rev); o.start(t); o.stop(t + d + .02); } }
  bass(f, t, v, d) { this.osc('triangle', f, t, d, v * 1.7, this.mus); this.osc('square', f, t, d * .7, v * .22, this.mus); }
  kick(t, v) { this.osc('sine', 130, t, .22, v, this.mus, 42); } tai(t, v, f) { this.osc('sine', f, t, .3, v, this.mus, f * .55); this.nz(t, .05, 900, v * .3, this.mus, 'lowpass'); }
  nz(t, d, f, v, dst, type = 'bandpass', q = 1, f1) { const c = this.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.nb; fl.type = type; fl.frequency.setValueAtTime(f, t); if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + d); fl.Q.value = q; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + d); s.connect(fl); fl.connect(g); g.connect(dst); s.start(t, Math.random()); s.stop(t + d + .02); }
  play(n, k = 1) {
    const c = this.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime, S = this.sfx, sc = [12, 16, 17, 19, 23, 24, 28, 29, 31, 35, 36];
    if (n === 'star') { this.star = t - this.st < .7 ? Math.min(this.star + 1, 10) : 0; this.st = t; const f = F(sc[this.star]); this.osc('triangle', f, t, .22, .16, S); this.osc('sine', f * 2, t + .03, .25, .09, S); }
    if (n === 'jump') { this.nz(t, .5, 500, .4 * k, S, 'bandpass', 1, 2600); this.osc('sine', 220, t, .35, .18, S, 700); }
    if (n === 'splash') { this.nz(t, .55, 1400, .5 * k, S, 'lowpass', .5, 300); this.nz(t, .3, 4200, .22 * k, S, 'highpass'); }
    if (n === 'boost') { this.nz(t, .9, 300, .5, S, 'bandpass', 1.4, 3400); this.osc('sawtooth', 110, t, .5, .08, S, 440); }
    if (n === 'ring') [0, 7, 12, 19].forEach((q, i) => this.osc('triangle', F(12 + q), t + i * .045, .4, .15, S));
    if (n === 'perfect') [12, 16, 19, 24].forEach((q, i) => { this.osc('triangle', F(q), t + i * .05, .5, .16, S); this.osc('sine', F(q + 12), t + i * .05, .5, .08, S); });
    if (n === 'whistle') { // 指笛
      const w = (a, b, t0, d) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(a, t0); o.frequency.exponentialRampToValueAtTime(b, t0 + d * .55); o.frequency.exponentialRampToValueAtTime(b * .93, t0 + d); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(.11, t0 + .03); g.gain.setValueAtTime(.11, t0 + d * .7); g.gain.linearRampToValueAtTime(0, t0 + d); o.connect(g); g.connect(S); g.connect(this.rev); o.start(t0); o.stop(t0 + d + .02); }; w(1500, 2700, t, .22); w(1500, 2900, t + .26, .2); w(1600, 3100, t + .5, .45); }
    if (n === 'crash') { this.nz(t, .7, 900, .7, S, 'lowpass', .6, 160); this.osc('sawtooth', 300, t, .45, .14, S, 70); }
    if (n === 'gate') { [0, 4, 7, 12, 16, 19].forEach((q, i) => this.osc('square', F(q + 12), t + i * .06, .3, .06, S)); this.osc('sine', 100, t, .4, .6, S, 50); }
    if (n === 'burst') { this.nz(t, .9, 420, .32, S, 'lowpass', .5, 90); this.nz(t + .3, .7, 5200, .05, S, 'highpass'); }
    if (n === 'tick') this.osc('square', 880, t, .08, .07, S); if (n === 'ui') this.osc('triangle', 660, t, .12, .15, S, 990); if (n === 'go') this.osc('square', 1320, t, .4, .09, S);
  }
}
