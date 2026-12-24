// 看板・自販機・路面表示のアトラス (2048 x 2048)
import * as THREE from 'three';
import { rng } from './common.js';

const V = ['カフェ', '美容室', '整骨院', '歯科', '学習塾', '薬局', 'ジム', '不動産', '居酒屋', '焼鳥', 'ラーメン', '保険相談', '内科', '眼科', 'ネイル', 'パン', '弁当', '鍼灸院', '英会話', '接骨院', 'カレー', '寿司', '写真館', '小児科', '行政書士', 'ヨガ', '買取', '駐車場', '餃子', '皮膚科', '保育園', '焼肉'];
const H = ['そらいろ薬局', 'HONGO COFFEE', 'まくはり整骨院', 'さくら歯科クリニック', '個別学習 ひらく塾', 'ヘアサロン mina', '24h ジム アクト', 'らーめん 海風', 'こもれびベーカリー', '本郷内科クリニック', '不動産のまちなか', '焼鳥 とり道', 'スマホ修理 なおす', 'コインランドリー しろ', '弁当 おむすび屋', 'カレーと豆', 'ネイル & アイ luce', 'サイクルショップ 輪', '保険の窓辺', '花と緑 はなの木', '英会話 HELLO ROOM', '居酒屋 まるよし', '回転寿司 うみ', 'クリーニング きらり'];
const PAL = [['#ffffff', '#1d6fb8'], ['#1f8a5b', '#ffffff'], ['#22262b', '#ffffff'], ['#ffffff', '#d5352b'], ['#f7f7f4', '#2b2b2b'], ['#e8632a', '#ffffff'], ['#17508f', '#ffffff'], ['#ffffff', '#1f8a5b'], ['#f2c230', '#22262b']];
const F = '"Zen Kaku Gothic New","Hiragino Sans","Yu Gothic","Noto Sans CJK JP",sans-serif', G = '"Hiragino Kaku Gothic StdN","Yu Gothic","Noto Sans JP","Noto Sans CJK JP","Meiryo",sans-serif';

export const uvV = (i) => { i %= 32; const x = (i % 16) * 128, y = (i >> 4) * 512; return rect(x, y, 128, 512); };
export const uvH = (i) => { i %= 24; return rect((i % 4) * 512, 1024 + (i >> 2) * 128, 512, 128); };
export const uvVend = (i) => rect((i % 3) * 128, 1792, 128, 256);
export const uv40 = () => rect(384, 1792, 128, 256);
export const uvHole = () => rect(512, 1792, 256, 256);
export const uvPlate = () => rect(768, 1792, 256, 128);
export const uvStation = () => rect(1100, 1792, 512, 128);
export const uvStreet = () => rect(1100, 1920, 512, 128);
export const uvStop = () => rect(1640, 1792, 128, 256);
export const uvBlack = () => rect(1032, 1800, 8, 8);
function rect(x, y, w, h) { const a = 1.5, s = 2048; return [(x + a) / s, 1 - (y + h - a) / s, (x + w - a) / s, 1 - (y + h - a) / s, (x + w - a) / s, 1 - (y + a) / s, (x + a) / s, 1 - (y + a) / s]; }

export function makeSigns(aniso) {
  const c = document.createElement('canvas'); c.width = c.height = 2048;
  const g = c.getContext('2d'), R = rng(77);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const plate = (x, y, w, h, i) => {
    const [b, f] = PAL[(i * 5 + (i >> 2)) % PAL.length];
    const gr = g.createLinearGradient(x, y, x + w * .3, y + h); gr.addColorStop(0, b); gr.addColorStop(1, b);
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    g.strokeStyle = f; g.lineWidth = 4; if (i % 7 === 3) g.strokeRect(x + 9, y + 9, w - 18, h - 18);
    g.fillStyle = f;
  };
  V.forEach((t, i) => {
    const x = (i % 16) * 128, y = (i >> 4) * 512; plate(x, y, 128, 512, i);
    const n = t.length, s = Math.min(96, 460 / n); g.font = `700 ${s}px ${i % 2 ? F : G}`;
    [...t].forEach((k, j) => {
      const cy = y + 256 + (j - (n - 1) / 2) * Math.min(480 / n, s * 1.25);
      if ('ー－'.includes(k)) { g.save(); g.translate(x + 64, cy); g.rotate(Math.PI / 2); g.scale(1, -1); g.fillText(k, 0, 0); g.restore(); } else g.fillText(k, x + 64, cy);
    });
  });
  H.forEach((t, i) => { const x = (i % 4) * 512, y = 1024 + (i >> 2) * 128; plate(x, y, 512, 128, i + 3); g.font = `700 ${Math.min(74, 440 / t.length)}px ${i % 2 ? G : F}`; g.fillText(t, x + 256, y + 66); });
  // 自販機
  ['#f4f5f5', '#c81e25', '#1c3f8f'].forEach((b, i) => {
    const x = i * 128, y = 1792; g.fillStyle = b; g.fillRect(x, y, 128, 256); g.fillStyle = '#fdfdf6'; g.fillRect(x + 9, y + 12, 110, 118);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 7; k++) { g.fillStyle = `hsl(${R() * 360} 70% ${35 + R() * 25}%)`; g.fillRect(x + 14 + k * 15, y + 18 + r * 38, 10, 24); g.fillStyle = '#d33'; g.fillRect(x + 15 + k * 15, y + 46 + r * 38, 8, 4); }
    g.fillStyle = '#222'; g.fillRect(x + 20, y + 200, 88, 30); g.fillStyle = '#999'; g.fillRect(x + 88, y + 142, 24, 34); g.fillStyle = i ? '#fff' : '#333'; g.font = `800 22px ${G}`; g.fillText('つめた〜い', x + 48, y + 160, 74);
  });
  // 速度表示 (黄) とマンホール: 背景は透過
  g.clearRect(384, 1792, 128, 256); g.fillStyle = '#e2a52c'; g.save(); g.translate(448, 1920); g.scale(1, 2.1); g.font = '700 104px Arial,sans-serif'; g.fillText('40', 0, 4, 116); g.restore();
  g.clearRect(512, 1792, 256, 256); g.save(); g.translate(640, 1920);
  g.fillStyle = '#3c3a38'; g.beginPath(); g.arc(0, 0, 122, 0, 7); g.fill(); g.strokeStyle = '#1c1b1a'; g.lineWidth = 6;
  for (const r of [112, 84, 50, 20]) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
  for (let a = 0; a < 24; a++) { g.save(); g.rotate(a * Math.PI / 12); g.beginPath(); g.moveTo(50, 0); g.lineTo(a % 2 ? 84 : 112, 0); g.stroke(); g.restore(); } g.restore();
  // ナンバープレート
  g.fillStyle = '#f4f4ee'; g.fillRect(768, 1792, 256, 128); g.fillStyle = '#14532d'; g.font = `700 30px ${G}`; g.fillText('千葉 500', 896, 1816); g.font = '700 66px Arial,sans-serif'; g.fillText('20-26', 912, 1874); g.font = `700 30px ${G}`; g.fillText('へ', 790, 1874);
  g.fillStyle = '#0a0a0a'; g.fillRect(1024, 1792, 32, 32);
  g.fillStyle = '#f5f5f0'; g.fillRect(1100, 1792, 512, 128); g.fillStyle = '#1b2f55'; g.font = `700 74px ${G}`; g.fillText('幕張本郷駅', 1356, 1848, 470); g.font = '600 24px Arial,sans-serif'; g.fillText('Makuharihongo Station', 1356, 1902);
  g.fillStyle = '#0c3f94'; g.fillRect(1100, 1920, 512, 128); g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(1108, 1928, 496, 112); g.fillStyle = '#fff'; g.font = `700 66px ${G}`; g.fillText('本郷並木通り', 1356, 1974, 450); g.font = '600 24px Arial,sans-serif'; g.fillText('Hongo Namiki dori', 1356, 2022);
  g.clearRect(1640, 1792, 128, 256); g.fillStyle = '#e8e6df'; g.font = `800 84px ${G}`; ['止', 'ま', 'れ'].forEach((k, i) => g.fillText(k, 1704, 1836 + i * 84, 118));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t;
}

// 銀杏の葉の房
export function makeLeaves() {
  const s = 512, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d'), R = rng(5);
  for (let i = 0; i < 330; i++) {
    const a = R() * 6.28, d = Math.sqrt(R()) * 222; g.save(); g.translate(s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d); g.rotate(R() * 6.28); const k = 12 + R() * 11, l = 50 + R() * 40;
    g.fillStyle = `hsl(${42 + R() * 16} ${58 + R() * 22}% ${l * .66}%)`;
    g.beginPath(); g.moveTo(0, k); g.quadraticCurveTo(-k * .5, k * .1, -k, -k * .25); g.quadraticCurveTo(-k * .6, -k * .75, -k * .08, -k * .62); g.lineTo(0, -k * .3); g.lineTo(k * .08, -k * .62); g.quadraticCurveTo(k * .6, -k * .75, k, -k * .25); g.quadraticCurveTo(k * .5, k * .1, 0, k); g.fill();
    g.strokeStyle = 'rgba(90,70,10,.25)'; g.lineWidth = 1.5; for (let j = -2; j < 3; j++) { g.beginPath(); g.moveTo(0, k); g.lineTo(j * k * .38, -k * .4); g.stroke(); } g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
