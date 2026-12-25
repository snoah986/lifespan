/** The Room — five places to be asked things in, dated by what is on the wall, and the street outside each of them. */
import { byCity } from '../../world/countries';
import type { VenueId } from './skins';
import { fade, glow, line, mixColor, oval, poly, rect, round, shadeColor, withAlpha, type Ctx, type View } from './stage';
import type { City } from '../../world/historyTypes';

interface Look { readonly wall: string; readonly low: string; readonly rail: string; readonly table: string; readonly lamp: string; readonly kind: 'tiles' | 'panels' | 'paper' | 'brick' | 'plaster' }
export function lookOf(venue: VenueId, city: City, year: number): Look {
  if (venue === 'police') {
    const old = year < 1984;
    return byCity<Look>(city, {
      london: old ? { wall: '#b9ae8c', low: '#4d6b58', rail: '#2f4437', table: '#6a4a30', lamp: '#ffe6a8', kind: 'tiles' } : { wall: '#a9b3b0', low: '#6d8088', rail: '#4a585e', table: '#8d8a82', lamp: '#eaf4ff', kind: year < 2005 ? 'plaster' : 'panels' },
      new_york: old ? { wall: '#9aa37c', low: '#5c6b4a', rail: '#3b4630', table: '#5d5348', lamp: '#ffdf9a', kind: 'brick' } : { wall: '#8f979c', low: '#59636b', rail: '#3b444b', table: '#767b80', lamp: '#eef6ff', kind: 'brick' },
      berlin: old ? { wall: '#b6a583', low: '#7a6a52', rail: '#4d4233', table: '#74583a', lamp: '#ffe2a2', kind: 'plaster' } : { wall: '#b8bbb2', low: '#7f8a86', rail: '#55605d', table: '#9a958a', lamp: '#f0f6f4', kind: 'plaster' },
    });
  }
  if (venue === 'vetting') return year < 1995 ? { wall: '#8d6b45', low: '#6b4a2c', rail: '#472f1a', table: '#4c2f1b', lamp: '#ffdc9c', kind: 'panels' } : { wall: '#c3c7c6', low: '#8f9aa0', rail: '#5f6b72', table: '#b59a76', lamp: '#f2f7ff', kind: 'plaster' };
  if (venue === 'intel') return year < 1985 ? { wall: '#7d5648', low: '#5d4034', rail: '#3b2720', table: '#5a3824', lamp: '#ffcf86', kind: 'paper' } : { wall: '#8e8577', low: '#6f665a', rail: '#494138', table: '#6d5038', lamp: '#ffdba2', kind: 'paper' };
  if (venue === 'board') return { wall: '#6f7f6a', low: '#5a3f28', rail: '#3a2817', table: '#2f5a3c', lamp: '#fff0c8', kind: 'panels' };
  return { wall: '#c2bea6', low: '#7f9188', rail: '#57665f', table: '#a5835a', lamp: '#f1f7ee', kind: 'brick' };
}

/** What can be seen of the town, small and far off. */
export function skyline(c: Ctx, city: City, x: number, y: number, w: number, h: number, night: boolean): void {
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.fillStyle = night ? fade(c, 0, y, 0, y + h, '#141a30', '#3c3a55') : fade(c, 0, y, 0, y + h, '#9db4c4', '#dcd9cc'); c.fillRect(x, y, w, h);
  const far = night ? '#1b1e33' : '#8b98a3'; const near = night ? '#0f1120' : '#66717c'; const b = y + h; const u = w / 10;
  const block = (col: string, i: number, bw: number, bh: number): void => rect(c, col, x + i * u, b - bh * h, bw * u, bh * h);
  byCity(city, {
    london: () => { block(far, 0, 10, 0.3); oval(c, far, x + 6.6 * u, b - 0.42 * h, 1.2 * u, 0.24 * h); rect(c, far, x + 6.5 * u, b - 0.82 * h, 0.2 * u, 0.3 * h); block(far, 5.6, 2, 0.4); rect(c, near, x + 2 * u, b - 0.72 * h, 0.9 * u, 0.72 * h); poly(c, near, [x + 1.9 * u, b - 0.72 * h], [x + 2.45 * u, b - 0.94 * h], [x + 3 * u, b - 0.72 * h]); oval(c, night ? '#ffe7a0' : '#e8e2cc', x + 2.45 * u, b - 0.62 * h, 0.32 * u); },
    new_york: () => { for (const [i, bw, bh] of [[0, 1.4, 0.5], [1.5, 1, 0.68], [2.7, 1.5, 0.45], [6, 1.3, 0.62], [7.5, 1, 0.78], [8.7, 1.4, 0.5]] as const) block(far, i, bw, bh); block(near, 4.2, 1.7, 0.6); block(near, 4.55, 1, 0.78); rect(c, near, x + 4.95 * u, b - 0.98 * h, 0.16 * u, 0.3 * h); },
    berlin: () => { block(far, 0, 10, 0.28); rect(c, near, x + 5 * u, b - 0.95 * h, 0.16 * u, 0.95 * h); oval(c, near, x + 5.08 * u, b - 0.66 * h, 0.55 * u, 0.1 * h); block(near, 1, 2.2, 0.36); for (let i = 0; i < 4; i++) rect(c, near, x + (7 + i * 0.6) * u, b - 0.42 * h, 0.24 * u, 0.42 * h); rect(c, near, x + 6.9 * u, b - 0.48 * h, 2.3 * u, 0.07 * h); },
  })();
  if (night) for (let i = 0; i < 26; i++) rect(c, '#ffd98a', x + ((i * 37) % 97) / 100 * w, b - (0.06 + ((i * 53) % 24) / 100) * h, 3, 4);
  c.restore();
}

export function windowAt(c: Ctx, v: View, x: number, y: number, w: number, h: number, o: { bars?: boolean; blind?: boolean; curtain?: string; night?: boolean; frame?: string }): void {
  const frame = o.frame ?? '#d8d0ba'; rect(c, shadeColor(frame, 0.55), x - 16, y - 16, w + 32, h + 34); rect(c, frame, x - 12, y - 12, w + 24, h + 24); skyline(c, v.city, x, y, w, h, o.night ?? false);
  // Rain, and it is always raining.
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); for (let i = 0; i < 16; i++) { const px = x + ((i * 61) % 100) / 100 * w; const py = y + ((v.t * (0.55 + (i % 5) * 0.12) + i * 0.137) % 1) * (h + 40) - 20; line(c, 'rgba(235,244,250,0.5)', 2, [px, py], [px - 3, py + 18]); } c.restore();
  if (!o.bars) { rect(c, frame, x + w / 2 - 5, y, 10, h); rect(c, frame, x, y + h * 0.48, w, 9); }
  if (o.bars) for (let i = 1; i < 6; i++) { rect(c, '#2d3234', x + (w / 6) * i - 5, y - 4, 10, h + 8); rect(c, 'rgba(255,255,255,0.18)', x + (w / 6) * i - 4, y - 4, 3, h + 8); }
  if (o.blind) for (let i = 0; i < 11; i++) rect(c, i % 2 ? '#dfe3e2' : '#c9cfce', x, y + (h * 0.62 * i) / 11, w, h * 0.05);
  if (o.curtain) for (const k of [-1, 1]) { const cx = k < 0 ? x - 34 : x + w + 34; poly(c, o.curtain, [cx - 40, y - 34], [cx + 40, y - 34], [cx + 30 - k * 12, y + h + 70], [cx - 30 - k * 6, y + h + 70]); for (let i = -1; i < 2; i++) line(c, shadeColor(o.curtain, 0.7), 4, [cx + i * 20, y - 30], [cx + i * 15, y + h + 64]); }
}

export function clockAt(c: Ctx, x: number, y: number, r: number, t: number): void {
  oval(c, 'rgba(0,0,0,0.3)', x + 5, y + 8, r * 1.1); oval(c, '#2c2622', x, y, r * 1.1); oval(c, '#f3edda', x, y, r * 0.94); for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; line(c, '#2c2622', i % 3 ? 2 : 5, [x + Math.cos(a) * r * 0.74, y + Math.sin(a) * r * 0.74], [x + Math.cos(a) * r * 0.88, y + Math.sin(a) * r * 0.88]); }
  const hand = (a: number, l: number, w: number, col: string): void => line(c, col, w, [x, y], [x + Math.sin(a) * l * r, y - Math.cos(a) * l * r]); hand(0.8 + t * 0.002, 0.5, 6, '#2c2622'); hand(3.6 + t * 0.025, 0.74, 4, '#2c2622'); hand(((Math.floor(t) + Math.min(1, (t % 1) * 9)) * Math.PI) / 30, 0.8, 2.5, '#b3241d'); oval(c, '#2c2622', x, y, 5);
}

/** The room behind them. `open` is how far the door has swung, 0 to 1. */
export function drawRoom(c: Ctx, v: View, venue: VenueId, open: number): Look {
  const L = lookOf(venue, v.city, v.year); const W = v.x1 - v.x0; const mid = 430;
  c.fillStyle = fade(c, 0, v.y0, 0, 620, shadeColor(L.wall, 0.62), L.wall, shadeColor(L.wall, 0.86)); c.fillRect(v.x0, v.y0, W, 640 - v.y0); c.fillStyle = fade(c, 0, mid, 0, 640, L.low, shadeColor(L.low, 0.7)); c.fillRect(v.x0, mid, W, 300);
  rect(c, shadeColor(L.low, 0.5), v.x0, 720, W, Math.max(0, v.y1 - 720)); rect(c, shadeColor(L.low, 0.36), v.x0, 720, W, 12);
  const from = Math.floor(v.x0 / 60) * 60;
  if (L.kind === 'tiles') { for (let x = from; x < v.x1; x += 60) line(c, withAlpha('#ffffff', 0.13), 2, [x, mid], [x, 640]); for (let y = mid + 40; y < 640; y += 40) line(c, withAlpha('#000000', 0.2), 2, [v.x0, y], [v.x1, y]); for (let x = from; x < v.x1; x += 180) rect(c, 'rgba(255,255,255,0.1)', x + 5, mid + 5, 24, 9); }
  if (L.kind === 'brick') for (let y = v.y0; y < 640; y += 36) { line(c, 'rgba(0,0,0,0.13)', 2, [v.x0, y], [v.x1, y]); for (let x = from + (Math.round((y - v.y0) / 36) % 2) * 42; x < v.x1; x += 84) line(c, 'rgba(0,0,0,0.1)', 2, [x, y], [x, y + 36]); }
  if (L.kind === 'panels') for (let x = from; x < v.x1; x += 180) { c.strokeStyle = withAlpha('#000000', 0.24); c.lineWidth = 4; c.strokeRect(x + 14, v.y0 + 20, 152, mid - v.y0 - 44); c.strokeRect(x + 14, mid + 26, 152, 160); line(c, 'rgba(255,255,255,0.12)', 3, [x + 18, v.y0 + 24], [x + 18, mid - 26]); }
  if (L.kind === 'paper') for (let x = from; x < v.x1; x += 60) for (let y = Math.floor(v.y0 / 70) * 70; y < mid; y += 70) { const o = (Math.round(y / 70) % 2) * 30; oval(c, withAlpha('#f0c49a', 0.16), x + o, y + 20, 9, 15); oval(c, withAlpha('#2f4a34', 0.25), x + o - 11, y + 34, 9, 4, 0.6); oval(c, withAlpha('#2f4a34', 0.25), x + o + 11, y + 34, 9, 4, -0.6); }
  rect(c, L.rail, v.x0, mid - 9, W, 18); rect(c, 'rgba(255,255,255,0.16)', v.x0, mid - 9, W, 4);

  if (venue === 'police') {
    const mirror = v.year >= 1984 || byCity(v.city, { london: false, new_york: true, berlin: false });
    windowAt(c, v, 60, 70, 210, 150, { bars: true, night: true, frame: '#8a8a7c' });
    if (mirror) { rect(c, '#23282b', 1330, 80, 400, 250); c.fillStyle = fade(c, 1340, 90, 1700, 320, '#4a5860', '#6e8088', '#39464d'); c.fillRect(1342, 92, 376, 226); poly(c, 'rgba(255,255,255,0.12)', [1400, 92], [1470, 92], [1390, 318], [1342, 318], [1342, 260]); }
    else { rect(c, '#57432e', 1400, 90, 180, 220); rect(c, '#c7ae84', 1410, 100, 160, 200); for (let i = 0; i < 5; i++) { rect(c, ['#efe8d4', '#e4d6b0', '#f4efe4'][i % 3]!, 1420 + (i % 2) * 74, 110 + Math.floor(i / 2) * 62, 64, 52); rect(c, '#b3241d', 1448 + (i % 2) * 74, 108 + Math.floor(i / 2) * 62, 7, 7); } }
    for (let i = 0; i < 7; i++) { round(c, 40 + i * 30, 470, 24, 130, 8); c.fillStyle = i % 2 ? '#8f8a78' : '#a5a08c'; c.fill(); } clockAt(c, 1230, 110, 46, v.t);
  } else if (venue === 'vetting') {
    windowAt(c, v, 40, 60, 260, 300, v.year < 1995 ? { curtain: '#5a2530', frame: '#4a331f' } : { blind: true, frame: '#e4e6e4' });
    if (v.year < 1995) { for (let s = 0; s < 3; s++) { rect(c, '#3a2514', 1370, 90 + s * 110, 330, 12); for (let i = 0; i < 11; i++) rect(c, ['#6a2f2a', '#2f4a3c', '#7a6236', '#28395a'][(i + s) % 4]!, 1376 + i * 29, 90 + s * 110 - 70 + (i % 3) * 5, 24, 70 - (i % 3) * 5); } }
    else { rect(c, '#e9ecec', 1360, 90, 260, 170); rect(c, '#28333a', 1370, 100, 240, 150); for (let i = 0; i < 5; i++) rect(c, withAlpha('#8fd0c0', 0.7), 1390, 122 + i * 22, 60 + ((i * 47) % 120), 9); }
    clockAt(c, 1240, 100, 42, v.t);
  } else if (venue === 'intel') {
    windowAt(c, v, 60, 60, 210, 290, { curtain: '#3e4a3a', night: true, frame: '#3b2720' }); rect(c, '#3b2720', 1360, 260, 300, 20); rect(c, '#2a1b15', 1385, 280, 250, 330); rect(c, '#120c0a', 1420, 330, 180, 280);
    for (let i = 0; i < 6; i++) { const f = 34 + 22 * Math.sin(v.t * 8 + i * 2); poly(c, i % 2 ? '#ff9a3c' : '#ffd06a', [1440 + i * 26, 600], [1452 + i * 26 + Math.sin(v.t * 6 + i) * 6, 600 - f], [1468 + i * 26, 600]); } glow(c, 1510, 560, 260, '#ff9a3c', 0.28 + Math.sin(v.t * 9) * 0.05); rect(c, '#caa35a', 1430, 110, 160, 120); rect(c, '#37505a', 1440, 120, 140, 100); poly(c, '#7f9aa0', [1440, 220], [1490, 160], [1530, 195], [1555, 172], [1580, 220]);
  } else if (venue === 'board') {
    for (const [x, col] of [[90, '#7a2430'], [1500, '#27406a']] as const) { rect(c, '#c9a24a', x - 5, 40, 10, 580); oval(c, '#e2c06a', x, 36, 12); const s = Math.sin(v.t * 1.3 + x) * 8; poly(c, col, [x + 4, 60], [x + 150, 90 + s], [x + 110, 260 - s], [x + 130, 420 + s], [x + 4, 400]); poly(c, '#d9c06a', [x + 40, 190 + s], [x + 70, 160 + s], [x + 100, 192 + s], [x + 70, 226 + s]); }
    rect(c, '#caa35a', 290, 60, 150, 200); rect(c, '#2f2a24', 302, 72, 126, 176); oval(c, '#c79a78', 365, 135, 27, 34); poly(c, '#5b2a2a', [318, 248], [340, 178], [390, 178], [412, 248]); rect(c, '#e8e0d0', 350, 158, 30, 8); clockAt(c, 1290, 110, 48, v.t);
  } else {
    windowAt(c, v, 60, 60, 230, 170, { bars: true, frame: '#8d948c' }); rect(c, '#f7fbf4', 560, v.y0 + 10, 480, 16); glow(c, 800, v.y0 + 20, 460, '#f4fff0', 0.35); rect(c, '#4b5a54', 1390, 80, 200, 140); rect(c, '#d9d2b8', 1400, 90, 180, 120); for (let i = 0; i < 4; i++) rect(c, '#9aa49a', 1414, 106 + i * 24, 150 - ((i * 31) % 50), 8); clockAt(c, 1260, 110, 46, v.t);
  }
  // The door, and the way out.
  if (open > 0.01) {
    const x = 1310; const w = 236; const out = byCity(v.city, { london: '#ffe9b8', new_york: '#ffe2a0', berlin: '#f6ecc2' }); rect(c, shadeColor(L.rail, 0.7), x - 20, 60, w + 40, 640); rect(c, out, x, 80, w, 620); c.fillStyle = fade(c, 0, 80, 0, 700, 'rgba(255,255,255,0.55)', 'rgba(200,160,90,0.15)'); c.fillRect(x, 80, w, 620);
    poly(c, withAlpha('#8a6a40', 0.45), [x, 700], [x + 70, 470], [x + w - 70, 470], [x + w, 700]); rect(c, withAlpha('#8a6a40', 0.4), x + 70, 190, w - 140, 280);
    const shut = (1 - open) * w; poly(c, shadeColor(L.low, 0.8), [x + w, 80], [x + w - shut - 34 * open, 80 - 20 * open], [x + w - shut - 34 * open, 720], [x + w, 700]); oval(c, '#d9b45a', x + w - shut - 18, 420, 9); glow(c, x + w / 2, 400, 420, out, 0.28 * open);
  }
  return L;
}

/** Outside, afterwards. */
export function drawStreet(c: Ctx, v: View, night: boolean): void {
  const W = v.x1 - v.x0; skyline(c, v.city, v.x0, v.y0, W, 620 - v.y0, night);
  rect(c, night ? '#1c1c26' : '#8d857a', v.x0, 600, W, v.y1 - 600); poly(c, night ? '#2b2a35' : '#b0a796', [v.x0, v.y1], [620, 600], [980, 600], [v.x1, v.y1]);
  const wall = byCity(v.city, { london: '#8a5a44', new_york: '#7a4a3a', berlin: '#a8977a' }); const stone = night ? shadeColor(wall, 0.35) : wall;
  for (const k of [-1, 1]) { const far = k < 0 ? 560 : 1040; const near = k < 0 ? v.x0 : v.x1; poly(c, stone, [near, v.y0], [far, 330], [far, 610], [near, 800]); for (let i = 0; i < 4; i++) { const a = i / 4 + 0.05; const b = a + 0.12; const px = (q: number): number => near + (far - near) * q; for (let j = 0; j < 3; j++) { const top = (q: number): number => v.y0 + 70 + j * 190 + (330 - v.y0 - 70 - j * 190 + j * 88 + 20) * q; const lit = night && (i + j) % 3 === 0; poly(c, lit ? '#ffd98a' : night ? '#12121c' : '#4b5560', [px(a), top(a)], [px(b), top(b)], [px(b), top(b) + 110 * (1 - b * 0.72)], [px(a), top(a) + 110 * (1 - a * 0.72)]); } } }
  if (night) for (let i = 0; i < 90; i++) { const x = v.x0 + ((i * 97) % 1000) / 1000 * W; const y = v.y0 + (((v.t * 1.7 + i * 0.173) % 1)) * (v.y1 - v.y0); line(c, 'rgba(190,210,235,0.4)', 2, [x, y], [x - 7, y + 34]); }
  else glow(c, 800, 420, 620, '#ffe9b0', 0.5);
}
export { mixColor };
