// ライダーとカイト:手続き的な全身ポーズ
import * as THREE from '../vendor/three.module.min.js';
import { build, model, toon, hull, MAT, canvasTex, smoothHull } from './toon.js';
import { damp, lerp, clamp, TAU } from './util.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
const Ball = (r, d = 2) => new THREE.IcosahedronGeometry(r, d), Cap = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 10);

// カイトの絵柄(横長の翼を1枚に描く)
const hib = (c, x, y, r, col) => { c.save(); c.translate(x, y); for (let i = 0; i < 5; i++) { c.rotate(TAU / 5); c.fillStyle = col; c.beginPath(); c.ellipse(0, -r * .6, r * .42, r * .6, 0, 0, TAU); c.fill(); c.strokeStyle = 'rgba(120,0,40,.35)'; c.lineWidth = r * .06; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -r * .9); c.stroke(); } c.fillStyle = '#ffd83b'; c.beginPath(); c.arc(0, 0, r * .2, 0, TAU); c.fill(); c.restore(); };
const wave = (c, x, y, r, a, b) => { [[1, a], [.78, b], [.56, a], [.34, b]].forEach(([k, col]) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r * k, Math.PI, 0); c.fill(); }); };
export const KITES = [
  { id: 'bingata', name: '紅型', sub: 'びんがた', col: '#ffc629', edge: '#e2332e', vest: '#ffcf33', board: '#e2332e', trail: '#ffe05a', draw(c, w, h) { c.fillStyle = '#ffc629'; c.fillRect(0, 0, w, h); for (let j = 0; j < 2; j++) for (let i = 0; i < 9; i++) wave(c, (i + (j % 2) * .5) * w / 8, h - j * h * .13, w / 15, '#1f5fc4', '#fff6dc'); [[.12, .4, 62], [.31, .34, 84], [.5, .42, 104], [.69, .34, 84], [.88, .4, 62]].forEach(([x, y, r], i) => hib(c, x * w, y * h, r, i % 2 ? '#ff7fa6' : '#e2332e')); c.fillStyle = '#18a08a'; for (let i = 0; i < 12; i++) { c.beginPath(); c.ellipse((i + .5) * w / 12, h * (.62 + (i % 2) * .06), 26, 11, i, 0, TAU); c.fill(); } } },
  { id: 'umi', name: '慶良間', sub: 'けらま', col: '#1fb6e8', edge: '#ffffff', vest: '#ff5f7e', board: '#ffffff', trail: '#8ff6ff', draw(c, w, h) { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0b62c9'); g.addColorStop(.55, '#17b5e4'); g.addColorStop(1, '#8ff3dc'); c.fillStyle = g; c.fillRect(0, 0, w, h); for (let i = 0; i < 10; i++) wave(c, i * w / 9, h, w / 13, '#ffffff', '#46d3e6'); c.fillStyle = '#fff'; const whale = (x, y, k, f) => { c.save(); c.translate(x, y); c.scale(k * f, k); c.beginPath(); c.moveTo(-90, 0); c.quadraticCurveTo(-60, -52, 10, -36); c.quadraticCurveTo(64, -22, 88, -50); c.lineTo(122, -74); c.lineTo(112, -36); c.lineTo(136, -14); c.lineTo(96, -20); c.quadraticCurveTo(52, 44, -30, 36); c.quadraticCurveTo(-88, 30, -90, 0); c.fill(); c.fillStyle = '#0b62c9'; c.beginPath(); c.arc(-58, -4, 6, 0, TAU); c.fill(); c.restore(); }; whale(w * .28, h * .42, 1.25, 1); whale(w * .72, h * .42, 1.25, -1); c.fillStyle = '#ffd640'; c.beginPath(); c.arc(w / 2, h * .36, 62, 0, TAU); c.fill(); } },
  { id: 'shisa', name: 'シーサー', sub: 'まもりがみ', col: '#ff6a3c', edge: '#2a2a5e', vest: '#4fd06b', board: '#ff8a2c', trail: '#ffb15a', draw(c, w, h) { c.fillStyle = '#ff6a3c'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffd34d'; for (let i = 0; i < 14; i++) { c.beginPath(); const a = i / 14 * w; c.moveTo(a, 0); c.lineTo(a + w / 28, 0); c.lineTo(w / 2, h * 1.4); c.fill(); } const X = w / 2, Y = h * .5; for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; c.fillStyle = i % 2 ? '#d43a2a' : '#fff1c9'; c.beginPath(); c.arc(X + Math.cos(a) * 118, Y + Math.sin(a) * 104, 42, 0, TAU); c.fill(); } c.fillStyle = '#ffa04a'; c.beginPath(); c.ellipse(X, Y, 118, 104, 0, 0, TAU); c.fill(); for (const s of [-1, 1]) { c.fillStyle = '#fff'; c.beginPath(); c.arc(X + s * 46, Y - 26, 30, 0, TAU); c.fill(); c.fillStyle = '#2a2a5e'; c.beginPath(); c.arc(X + s * 40, Y - 24, 15, 0, TAU); c.fill(); c.lineWidth = 14; c.strokeStyle = '#d43a2a'; c.beginPath(); c.moveTo(X + s * 80, Y - 74); c.lineTo(X + s * 22, Y - 56); c.stroke(); } c.fillStyle = '#2a2a5e'; c.beginPath(); c.ellipse(X, Y + 12, 24, 14, 0, 0, TAU); c.fill(); c.fillStyle = '#a3182a'; c.beginPath(); c.ellipse(X, Y + 54, 60, 26, 0, 0, TAU); c.fill(); c.fillStyle = '#fff'; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(X + s * 44, Y + 36); c.lineTo(X + s * 24, Y + 32); c.lineTo(X + s * 32, Y + 62); c.fill(); } hib(c, w * .16, h * .5, 74, '#fff'); hib(c, w * .84, h * .5, 74, '#fff'); } },
];

const NU = 28, NV = 7;
function kiteGeo() {
  const f = (u, v) => { const a = u * 1.32, R = 2.9, chord = 1.75 * Math.pow(Math.cos(u * 1.34), .55); const cam = Math.sin(v * Math.PI) * .22 * (1 - u * u * .5) - (Math.cos(u * Math.PI * 7) * .05) * v; const r = R + cam; return [Math.sin(a) * r * 1.16, Math.cos(a) * r - R, -.75 * (1 - u * u * .75) + v * chord + u * u * .25]; };
  const p = [], uv = [], ix = []; for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const u = i / NU * 2 - 1; p.push(...f(u, j / NV)); uv.push(i / NU, 1 - j / NV); }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + NU + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
  const tube = (pts, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => V(...q))), 30, r, 8); const le = []; for (let i = 0; i <= 16; i++) le.push(f(i / 8 - 1, 0));
  const st = [[tube(le, .13), '#ffffff'], [Ball(.14, 1), '#ffffff', le[0]], [Ball(.14, 1), '#ffffff', le[16]]]; for (const u of [-.72, -.38, 0, .38, .72]) st.push([tube([0, .25, .5, .75, .96].map((v) => { const q = f(u, v); q[1] -= .07; return q; }), .06), '#ffffff']);
  return { g, frame: build(st), tips: [f(-.98, .15), f(.98, .15), f(-.98, .85), f(.98, .85)], tail: [f(-1, 1), f(1, 1)] };
}

export class Rider {
  constructor(scene) {
    this.root = new THREE.Group(); this.root.rotation.order = 'YXZ'; scene.add(this.root);
    this.piv = new THREE.Group(); this.piv.position.y = .85; this.root.add(this.piv); this.spin = new THREE.Group(); this.spin.rotation.order = 'XYZ'; this.piv.add(this.spin); this.body = new THREE.Group(); this.body.position.y = -.85; this.spin.add(this.body);
    this.mats = []; const M = (o) => { const m = toon(o); this.mats.push(m); return m; };
    this.main = M({}); this.vestM = M({}); this.boardM = M({}); const L = hull(.028), add = (parts, m = this.main) => { const g = model(build(parts), m, L); this.body.add(g); return g; };
    // ボード
    const bs = new THREE.Shape(), bw = .27, bl = .88; bs.moveTo(-bw, -bl * .72); bs.quadraticCurveTo(-bw, -bl, 0, -bl); bs.quadraticCurveTo(bw, -bl, bw, -bl * .72); bs.quadraticCurveTo(bw * .86, 0, bw, bl * .72); bs.quadraticCurveTo(bw, bl, 0, bl); bs.quadraticCurveTo(-bw, bl, -bw, bl * .72); bs.quadraticCurveTo(-bw * .86, 0, -bw, -bl * .72);
    const bg = new THREE.ExtrudeGeometry(bs, { depth: .05, bevelEnabled: true, bevelSize: .02, bevelThickness: .02, bevelSegments: 1, curveSegments: 10 }).rotateX(-Math.PI / 2); const ba = bg.attributes.position; for (let i = 0; i < ba.count; i++) { const z = ba.getZ(i); ba.setY(i, ba.getY(i) + z * z * .12); } bg.computeVertexNormals();
    this.board = add([[bg, '#ffffff']], this.boardM); this.pads = add([[new THREE.BoxGeometry(.3, .05, .2), '#26345e', [0, .1, -.42]], [new THREE.BoxGeometry(.3, .05, .2), '#26345e', [0, .1, .42]], [new THREE.TorusGeometry(.12, .035, 6, 12, Math.PI), '#ffd34d', [.03, .13, -.42], [0, Math.PI / 2, 0]], [new THREE.TorusGeometry(.12, .035, 6, 12, Math.PI), '#ffd34d', [.03, .13, .42], [0, Math.PI / 2, 0]], [new THREE.BoxGeometry(.05, .16, .04), '#ffd34d', [0, -.08, -.76]], [new THREE.BoxGeometry(.05, .16, .04), '#ffd34d', [0, -.08, .76]]]);
    // 胴(原点=腰、+Y=頭方向、+X=正面)
    const SK = '#f2b27c'; this.torso = add([[Ball(.2), '#1f4fa8', [0, .0, 0], [0, 0, 0], [.95, .8, 1.05]], [Cap(.155, .3), SK, [0, .28, 0], [0, 0, 0], [.9, 1, 1.15]], [new THREE.CylinderGeometry(.09, .1, .12, 8), SK, [.0, .57, 0]], [new THREE.TorusGeometry(.19, .045, 6, 16), '#26345e', [0, .1, 0], [Math.PI / 2, 0, 0], [.95, 1.08, 1]], [new THREE.BoxGeometry(.06, .1, .16), '#dfe6f2', [.2, .1, 0]]]);
    this.vest = add([[Cap(.185, .2), '#ffffff', [0, .33, 0], [0, 0, 0], [.92, 1, 1.18]], [new THREE.BoxGeometry(.03, .34, .03), '#26345e', [.172, .33, 0]], [new THREE.BoxGeometry(.03, .05, .34), '#26345e', [.16, .4, 0]], [new THREE.BoxGeometry(.03, .05, .34), '#26345e', [.16, .25, 0]]], this.vestM); this.torso.add(this.vest);
    // 頭(+X が顔)
    const HR = '#4a2a1c'; const h = [[Ball(.235, 3), SK, [0, .2, 0], [0, 0, 0], [.95, 1.02, .96]], [Ball(.05, 1), SK, [0, .18, .23]], [Ball(.05, 1), SK, [0, .18, -.23]], [Ball(.035, 1), '#e2986a', [.235, .165, 0]], [Ball(.25, 2), HR, [-.045, .26, 0], [0, 0, 0], [.98, .92, 1.03]]];
    for (const z of [-.085, .085]) h.push([Ball(.042, 2), '#1c1a2e', [.2, .215, z], [0, 0, 0], [.5, 1.25, .8]], [Ball(.014, 1), '#ffffff', [.222, .235, z + .012]], [new THREE.BoxGeometry(.03, .02, .08), HR, [.2, .305, z], [z * 2, 0, 0]], [Ball(.032, 1), '#ff9a86', [.19, .13, z * 1.65], [0, 0, 0], [.4, .7, 1]]);
    h.push([Ball(.06, 1), '#b8323a', [.2, .09, 0], [0, 0, 0], [.35, .62, 1.05]], [new THREE.BoxGeometry(.02, .018, .1), '#ffffff', [.218, .113, 0]]);
    for (let i = 0; i < 9; i++) { const a = -1.1 + i * .275; h.push([new THREE.ConeGeometry(.075, .24, 5), HR, [.13 - Math.abs(a) * .09, .41 - Math.abs(a) * .06, a * .17], [a * .8, 0, -1.0 + (i % 2) * .4]]); } for (let i = 0; i < 9; i++) h.push([new THREE.ConeGeometry(.085, .26, 5), HR, [-.2, .36 - (i % 3) * .13, (Math.floor(i / 3) - 1) * .13], [(Math.floor(i / 3) - 1) * .4, 0, 1.75 + (i % 3) * .3]]);
    h.push([new THREE.TorusGeometry(.238, .028, 6, 20), '#ff4d5e', [-.005, .335, 0], [Math.PI / 2, -.12, 0], [.98, 1, 1]]); this.head = add(h);
    // 手足
    const limb = (r1, r2, l, c1) => { const g = build([[new THREE.CylinderGeometry(r2, r1, l, 8), c1, [0, l / 2, 0]], [Ball(r1, 1), c1], [Ball(r2, 1), c1, [0, l, 0]]]); const m = model(g, this.main, L); this.body.add(m); return m; };
    this.legs = [-1, 1].map((s) => ({ s, up: limb(.12, .095, .42, '#1f4fa8'), lo: limb(.082, .055, .42, SK), foot: add([[Ball(.085, 1), SK, [.05, 0, 0], [0, 0, 0], [1.7, .7, .9]]]), k: V(), f: V() }));
    this.arms = [-1, 1].map((s) => ({ s, up: limb(.068, .055, .27, SK), lo: limb(.055, .043, .27, SK), hand: add([[Ball(.062, 1), SK]]), k: V(), f: V() }));
    this.bar = add([[new THREE.CylinderGeometry(.026, .026, .72, 8), '#26345e', [0, 0, 0], [Math.PI / 2, 0, 0]], [Ball(.045, 1), '#ff4d5e', [0, 0, .37]], [Ball(.045, 1), '#ff4d5e', [0, 0, -.37]]]);
    // カイト
    const K = kiteGeo(); this.tips = K.tips.map((q) => V(...q)); this.tail = K.tail.map((q) => V(...q)); this.kite = new THREE.Group(); scene.add(this.kite); this.tex = KITES.map((k) => canvasTex(1024, 512, (c, w, h) => k.draw(c, w, h)));
    this.kiteM = toon({ map: this.tex[0], vc: false, side: THREE.DoubleSide, rim: .4 }); this.kite.add(new THREE.Mesh(K.g, this.kiteM)); this.frameM = toon({}); this.kite.add(model(K.frame, this.frameM, hull(.05))); this.kite.scale.setScalar(1.45);
    this.lineG = new THREE.BufferGeometry(); this.lineG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24), 3)); this.lines = new THREE.LineSegments(this.lineG, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: .8 })); this.lines.frustumCulled = false; scene.add(this.lines);
    this.kp = V(4, 8, -8); this.kv = V(); this.pose = { crouch: .3, lean: .6, grab: 0, tuck: 0, armUp: 0 }; this.loopT = 0; this.first = true; this.setKite(0);
  }
  setKite(i) { const k = KITES[i]; this.ki = i; this.kiteM.uniforms.map.value = this.tex[i]; this.frameM.uniforms.tint.value.set(k.edge); this.vestM.uniforms.tint.value.set(k.vest); this.boardM.uniforms.tint.value.set(k.board); this.trailCol = k.trail; }
  _limb(o, a, b, l1, l2, bend) { // 2関節IK
    const d = this._d || (this._d = V()); d.subVectors(b, a); let L = d.length(); const mx = (l1 + l2) * .999; if (L > mx) { b = o.f.copy(a).addScaledVector(d, mx / L); d.subVectors(b, a); L = mx; } d.normalize(); const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(l1 * l1 - x * x, 0)); const n = this._n || (this._n = V()); n.copy(bend).addScaledVector(d, -bend.dot(d)).normalize(); o.k.copy(a).addScaledVector(d, x).addScaledVector(n, h);
    const pl = (m, p, q) => { m.position.copy(p); m.quaternion.setFromUnitVectors(UP, n.subVectors(q, p).normalize()); }; pl(o.up, a, o.k); pl(o.lo, o.k, b); return b; }
  // st: {pos,yaw,pitch,roll,spin,flip,air,crouch,grab,steer,speed,charge,dead,loop,vy}
  update(dt, t, st) {
    const P = this.pose, D = (k, v, r = 9) => { P[k] = damp(P[k], v, r, dt); };
    D('crouch', st.charge > 0 ? .55 + st.charge * .45 : st.air ? (st.trick ? .85 : .35) : .28 + .06 * Math.sin(t * 5), st.air ? 8 : 12); D('lean', st.air ? .15 : .62 - st.steer * .5 + (st.boost ? .25 : 0)); D('grab', st.grab ? 1 : 0, 14); D('armUp', st.air && !st.grab ? .5 : 0); D('dead', st.dead ? 1 : 0); P.dead ||= 0;
    this.root.position.copy(st.pos); this.root.rotation.set(st.pitch, st.yaw, st.roll); this.spin.rotation.set(st.flip, 0, 0); this.body.rotation.y = 0; this.spin.quaternion.setFromEuler(new THREE.Euler(st.flip, st.spin, 0, 'XYZ'));
    const c = P.crouch, l = P.lean, g = P.grab; const hip = V(-.12 - .42 * l - .1 * c, .92 - .4 * c - .14 * l, 0), ch = V(-.02 - .34 * l + .3 * c, .56, 0).normalize();
    this.torso.position.copy(hip); this.torso.quaternion.setFromUnitVectors(UP, ch); const sh = hip.clone().addScaledVector(ch, .47), nk = hip.clone().addScaledVector(ch, .58);
    this.head.position.copy(nk); this.head.rotation.set(0, .75 - g * .5 + (st.look || 0), .1 * c); 
    for (const L of this.legs) { const f = V(.02, .17, L.s * .42), h = hip.clone().add(V(0, -.04, L.s * .11)); const e = this._limb(L, h, f, .42, .42, V(1, .25, L.s * .5)); L.foot.position.copy(e).add(V(.02, -.03, 0)); }
    const bar = sh.clone().add(V(.36, .06 + .22 * P.armUp + Math.sin(t * 7) * .012, 0)); this.bar.position.copy(bar); this.bar.rotation.set(-st.steer * .5, 0, 0);
    for (const A of this.arms) { const s0 = sh.clone().add(V(0, -.02, A.s * .23)); const to = bar.clone().add(V(0, st.steer * A.s * .09, A.s * .19)); if (A.s === 1 && g > .01) to.lerp(V(.26, .16, .12), g); if (P.dead > .05) to.lerp(V(.1, 1.8, A.s * .7), P.dead); const e = this._limb(A, s0, to, .27, .27, V(-.2, -.8, A.s * .6)); A.hand.position.copy(e); }
    this.root.updateMatrixWorld(true); const bw = this.bw || (this.bw = V()); this.bar.getWorldPosition(bw);
    // カイトの位置:進行方向の前上方。操作で左右に振れ、ジャンプで頭上へ
    const yaw = st.yaw; const fw = V(-Math.sin(yaw), 0, -Math.cos(yaw)), rt = V(Math.cos(yaw), 0, -Math.sin(yaw)); this.loopT = Math.max(0, this.loopT - dt); const lp = this.loopT > 0 ? 1 - this.loopT / .8 : 0, la = lp * TAU, le = Math.sin(lp * Math.PI);
    const up = st.air ? 9.2 : 6.6 + (st.charge || 0) * 1.6, fr = st.air ? 5.5 : 9.2, sd = 2.2 + st.steer * 3.4;
    const tgt = V().copy(st.pos).addScaledVector(fw, fr + Math.sin(t * 1.1) * .4).addScaledVector(rt, sd + Math.sin(t * .9) * .6 + Math.sin(la) * 4.5 * le).add(V(0, up + Math.sin(t * 1.7) * .25 - (1 - Math.cos(la)) * 2.4 * le, 0)); if (st.dead) tgt.y -= 3.5;
    if (this.first) { this.kp.copy(tgt); this.first = false; this.off = V(); } // 本体の移動には完全追従、相対位置だけ滑らかに
    const rel = tgt.sub(st.pos); this.rel = this.rel || rel.clone(); this.rel.lerp(rel, 1 - Math.exp(-(lp ? 16 : 5) * dt)); this.kp.copy(st.pos).add(this.rel);
    const Y = V().subVectors(this.kp, bw).normalize(), F = V().copy(fw).multiplyScalar(.45).addScaledVector(rt, .12 + st.steer * .5).addScaledVector(UP, 1.1).applyAxisAngle(Y, -la * 1).normalize(), X = V().crossVectors(Y, F.negate()).normalize(), Z = V().crossVectors(X, Y); this.kite.matrixAutoUpdate = true; this.kite.position.copy(this.kp); this.kite.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z)); this.kite.updateMatrixWorld();
    const a = this.lineG.attributes.position, q = V(); this.tips.forEach((tp, i) => { q.copy(tp); this.kite.localToWorld(q); const e = V(0, 0, (i < 2 ? .02 : .35) * (i % 2 ? 1 : -1)); this.bar.localToWorld(e); a.setXYZ(i * 2, e.x, e.y, e.z); a.setXYZ(i * 2 + 1, q.x, q.y, q.z); }); a.needsUpdate = true;
  }
  flash(v) { for (const m of this.mats) m.uniforms.flash.value = v; }
}
