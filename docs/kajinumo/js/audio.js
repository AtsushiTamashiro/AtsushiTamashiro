// 音はすべてその場で合成:風・葉ずれ・波・足音・鳥・虫・琉球音階の弦
import { clamp, rng } from './land.js';

export class Sound {
  on = true; music = true;
  start() {
    if (this.c) { this.c.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.c = new AC(), sr = c.sampleRate, r = this.r = rng(Date.now() & 0xffff);
    this.out = c.createGain(); this.out.gain.value = 0; const cmp = c.createDynamicsCompressor(); this.out.connect(cmp).connect(c.destination);
    const nb = this.nb = c.createBuffer(1, sr * 5, sr), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // 残響
    const ir = c.createBuffer(2, sr * 3.2, sr); for (let k = 0; k < 2; k++) { const q = ir.getChannelData(k); let lp = 0; for (let i = 0; i < q.length; i++) { lp += (Math.random() * 2 - 1 - lp) * .35; q[i] = lp * Math.pow(1 - i / q.length, 2.6); } }
    const rev = this.rev = c.createConvolver(); rev.buffer = ir; rev.connect(this.out);
    this.mus = c.createGain(); this.mus.gain.value = this.music ? .5 : 0; this.mus.connect(this.out); const send = c.createGain(); send.gain.value = .55; this.mus.connect(send).connect(rev);
    const bed = (type, f, q) => { const s = c.createBufferSource(); s.buffer = nb; s.loop = true; const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(b).connect(g).connect(this.out); s.start(0, Math.random() * 4); return { b, g }; };
    this.wind = bed('lowpass', 300, .6); this.whis = bed('bandpass', 520, 3); this.leaf = bed('bandpass', 4200, .5); this.sea = bed('lowpass', 600, .3);
    // 虫(夜)
    const o = c.createOscillator(), am = c.createOscillator(), ag = c.createGain(), ig = c.createGain(); o.frequency.value = 4300; am.type = 'square'; am.frequency.value = 17; ag.gain.value = .5; ig.gain.value = .5; am.connect(ag).connect(ig.gain); this.bug = c.createGain(); this.bug.gain.value = 0; o.connect(ig).connect(this.bug).connect(this.out); o.start(); am.start();
    // 弦(Karplus–Strong)。ド・ミ・ファ・ソ・シ
    this.notes = []; const sc = [0, 4, 5, 7, 11];
    for (let oct = 0; oct < 2; oct++) for (const s of sc) this.notes.push(this.pluck(174.61 * 2 ** (oct + s / 12), sr));
    this.notes.push(this.pluck(174.61 * 4, sr)); this.low = [this.pluck(87.3, sr), this.pluck(130.8, sr)];
    this.next = c.currentTime + 2.5; this.left = 5; this.i = 5; this.chirp = c.currentTime + 4; this.setOn(this.on);
  }
  pluck(f, sr) {
    const b = this.c.createBuffer(1, sr * 3.4, sr), d = b.getChannelData(0), P = sr / f - .5, n = Math.floor(P), fr = P - n; let lp = 0;
    for (let i = 0; i <= n; i++) { lp += (this.r() * 2 - 1 - lp) * .42; d[i] = lp; }
    for (let i = n + 1; i < d.length; i++) { const a = d[i - n], z = d[i - n - 1] || 0, y = i - n - 2 >= 0 ? d[i - n - 2] : 0; const u = a * (1 - fr) + z * fr, w = z * (1 - fr) + y * fr; d[i] = .4985 * (u + w); }
    for (let i = 0; i < d.length; i++) d[i] *= Math.min(1, i / 60) * Math.min(1, (d.length - i) / 9000); return b;
  }
  play(buf, t, g, to = this.mus, rate = 1, pan = 0) {
    const s = this.c.createBufferSource(), a = this.c.createGain(); s.buffer = buf; s.playbackRate.value = rate; a.gain.value = g; s.connect(a);
    if (pan && this.c.createStereoPanner) { const p = this.c.createStereoPanner(); p.pan.value = pan; a.connect(p).connect(to); } else a.connect(to); s.start(t); return a;
  }
  setOn(v) { this.on = v; if (this.c) this.out.gain.setTargetAtTime(v ? 2.4 : 0, this.c.currentTime, v ? 1.2 : .15); }
  setMusic(v) { this.music = v; if (this.c) this.mus.gain.setTargetAtTime(v ? .5 : 0, this.c.currentTime, .5); }
  step(sand, run) {
    if (!this.c) return; const c = this.c, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.nb;
    f.type = 'bandpass'; f.frequency.value = sand > .4 ? 750 + Math.random() * 200 : 2100 + Math.random() * 900; f.Q.value = .8;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(run ? .085 : .055, t + .03); g.gain.exponentialRampToValueAtTime(.0005, t + (sand > .4 ? .16 : .26)); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 4, .4);
  }
  flutter() { if (!this.c) return; const c = this.c; for (let i = 0; i < 16; i++) { const t = c.currentTime + i * .115 + Math.random() * .05, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.nb; f.type = 'bandpass'; f.frequency.value = 700 + Math.random() * 500; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.09 * (1 - i / 17), t + .02); g.gain.exponentialRampToValueAtTime(.0005, t + .1); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 4, .15); } }
  bird(t) {
    const c = this.c, p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); if (p.pan) p.pan.value = Math.random() * 1.6 - .8; p.connect(this.out); p.connect(this.rev);
    const n = 2 + (Math.random() * 4 | 0), f0 = 2300 + Math.random() * 1500; for (let i = 0; i < n; i++) { const o = c.createOscillator(), g = c.createGain(), a = t + i * (.13 + Math.random() * .05); o.frequency.setValueAtTime(f0 * (1 + .25 * Math.random()), a); o.frequency.exponentialRampToValueAtTime(f0 * (.75 + Math.random() * .5), a + .09); g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(.014, a + .015); g.gain.exponentialRampToValueAtTime(.0002, a + .11); o.connect(g).connect(p); o.start(a); o.stop(a + .13); }
  }
  update(t, gust, inl, night, cane = 0) {
    const c = this.c; if (!c || c.state !== 'running') return; const n = c.currentTime, S = (p, v, k = .35) => p.setTargetAtTime(v, n, k);
    S(this.wind.g.gain, .10 + gust * .30); S(this.wind.b.frequency, 220 + gust * 520); S(this.whis.g.gain, gust * gust * .05); S(this.whis.b.frequency, 430 + gust * 260); S(this.leaf.g.gain, .006 + gust * .035 + cane * (.012 + gust * .075)); S(this.leaf.b.frequency, 4200 - 900 * cane);
    const near = clamp(1 - (inl - 4) / 110); S(this.sea.g.gain, near * near * (.07 + .2 * Math.pow(.5 + .5 * Math.sin(t * .55), 2)) + .012); S(this.sea.b.frequency, 380 + 900 * near * (.5 + .5 * Math.sin(t * .55)));
    S(this.bug.gain, night * .006 * (.6 + .4 * Math.sin(t * .7)));
    if (n > this.chirp) { if (night < .4) this.bird(n + .05); this.chirp = n + 4 + this.r() * 11; }
    if (n > this.next - .1) {
      // 短いひと節を弾いたら、長く休む
      const r = this.r; if (n - this.next > 1) this.next = n + .1;
      this.i = clamp(this.i + [-2, -1, -1, 1, 1, 2][r() * 6 | 0], 0, 10); this.play(this.notes[this.i], this.next, .20 + r() * .16, this.mus, 1, r() * .7 - .35);
      if (r() < .16 && this.i > 1) this.play(this.notes[this.i - 1], this.next - .07, .12);
      if (this.left % 4 === 0) this.play(this.low[r() < .7 ? 0 : 1], this.next, .28);
      this.next += --this.left > 0 ? [.46, .46, .92, .92, 1.38, 1.84][r() * 6 | 0] : (this.left = 4 + (r() * 6 | 0), 4.5 + r() * 6);
    }
  }
}
