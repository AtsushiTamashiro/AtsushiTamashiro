// 音はすべて合成: エンジン、モーター、風、スキール、クラクション
export class Sound {
  constructor() { this.on = true; }
  start() {
    if (this.c) return; const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = this.c = new C(); this.out = c.createGain(); this.out.gain.value = .5;
    const comp = c.createDynamicsCompressor(); this.out.connect(comp).connect(c.destination);
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = (type, f, q) => { const s = c.createBufferSource(); s.buffer = nb; s.loop = true; const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(b).connect(g).connect(this.out); s.start(); return { b, g }; };
    // 4 気筒の脈動を倍音の重なりで作る
    const re = new Float32Array(24), im = new Float32Array(24); for (let i = 1; i < 24; i++) im[i] = (i % 4 === 0 ? 1 : i % 2 === 0 ? .55 : .22) / Math.pow(i, .72) * (Math.random() * .5 + .75);
    this.o = c.createOscillator(); this.o.setPeriodicWave(c.createPeriodicWave(re, im)); this.o2 = c.createOscillator(); this.o2.type = 'triangle';
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.Q.value = 1.4; const ws = c.createWaveShaper(); ws.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 2.4)); this.eg = c.createGain(); this.eg.gain.value = 0;
    this.o.connect(ws); this.o2.connect(ws); ws.connect(this.lp).connect(this.eg).connect(this.out); this.o.start(); this.o2.start();
    this.wind = noise('bandpass', 500, .5); this.road = noise('lowpass', 220, .3); this.sq = noise('bandpass', 1500, 9); this.city = noise('lowpass', 160, .2); this.city.g.gain.value = .10;
    this.hg = c.createGain(); this.hg.gain.value = 0; for (const f of [415, 523]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = 1300; b.Q.value = .8; o.connect(b).connect(this.hg); o.start(); } this.hg.connect(this.out); this.thud = noise('lowpass', 170, 1);
  }
  update(rpm, load, v, slip, horn) {
    if (!this.c) return; const t = this.c.currentTime, s = (p, x, k = .05) => p.setTargetAtTime(x, t, k); const f = rpm / 60 / 2;
    s(this.o.frequency, f, .03); s(this.o2.frequency, f * 2, .03); s(this.lp.frequency, 180 + rpm * .10 + load * 420); s(this.eg.gain, (rpm > 300 ? 1 : rpm / 300) * (.045 + load * .08 + rpm / 70000));
    s(this.wind.g.gain, Math.min(.22, v * v * .00022)); s(this.wind.b.frequency, 350 + v * 22); s(this.road.g.gain, Math.min(.5, v * .018)); s(this.sq.g.gain, slip * .22); s(this.hg.gain, horn ? .16 : 0, .012); s(this.out.gain, this.on ? .5 : 0, .02);
  }
  hit(k) { if (!this.c) return; const g = this.thud.g.gain, t = this.c.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(Math.min(1.6, k * .25), t); g.exponentialRampToValueAtTime(.001, t + .3); }
}
