/** Six places to play a tune: what is behind the crowd, and what is over it. */
import { byCity } from '../../world/countries';
import { mixColor, shadeColor } from '../kit/palette';
import type { Rows } from './crowd';
import { INK, fade, glow, rect, type Ctx } from './pen';
import type { PlaceId } from './skins';
import { skyline, type View } from './stage';
import type { LiveConfig } from './logic';

export type GigPlace = Extract<PlaceId, 'club' | 'studio' | 'church' | 'ballroom' | 'theatre' | 'stadium'>;
export interface GigRoom { readonly crowd: Omit<Rows, 'year'>; readonly seated: boolean; readonly floor: string; readonly edge: number; back(c: Ctx, v: View, k: Room): void; over?(c: Ctx, v: View, k: Room): void }
export interface Room { readonly config: LiveConfig; readonly dark: number; readonly beat: number; readonly lively: number; readonly full: number; readonly lamps: readonly string[] }

const rows = (n: number, u0: number, u1: number, y0: number, y1: number, n0: number, n1: number): Rows['rows'] => Array.from({ length: n }, (_, i) => { const k = i / (n - 1); const e = k ** 1.35; return { u: u0 + (u1 - u0) * e, y: y0 + (y1 - y0) * e, n: Math.round(n0 + (n1 - n0) * k) }; });
const hall = (c: Ctx, v: View, top: string, low: string, y: number): void => rect(c, fade(c, 0, v.y0, 0, y, top, low), v.x0, v.y0, v.x1 - v.x0, y - v.y0 + 2);
const rgb = (hex: string, a: number): string => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

export const GIG_ROOMS: Readonly<Record<GigPlace, GigRoom>> = {
  // A back room with a bar in it. The barman has heard better, and worse, tonight.
  club: {
    crowd: { rows: rows(5, 14, 28, 330, 545, 17, 15), x0: 120, x1: 1500, shade: '#1a1020', depth: 0.62, jitter: 0.6 }, seated: false, floor: '#3a2a26', edge: 640,
    back(c, v, k) {
      const brick = byCity(k.config.city, { london: '#5a3430', new_york: '#5c2f28', berlin: '#4a4a50' }); hall(c, v, shadeColor(brick, 0.45), shadeColor(brick, 0.8), 560); c.strokeStyle = shadeColor(brick, 0.42); c.lineWidth = 1.5;
      for (let y = 96; y < 420; y += 24) { c.beginPath(); c.moveTo(v.x0, y); c.lineTo(v.x1, y); for (let x = v.x0 + ((y / 24) % 2 ? 30 : 0); x < v.x1; x += 60) { c.moveTo(x, y); c.lineTo(x, y + 24); } c.stroke(); }
      // The bar, along the right hand wall, lit like a chapel.
      rect(c, '#241714', 1110, 150, v.x1 - 1110, 190); glow(c, 1330, 200, 300, '#ffc26a', 0.4); for (const y of [214, 278]) { rect(c, '#7a4f2c', 1130, y, v.x1 - 1130, 8); for (let i = 0; i < 18; i++) { const x = 1140 + i * 27; const h = 26 + ((i * 37 + y) % 20); c.fillStyle = ['#5f8a4a', '#b8652c', '#d9c48a', '#8a2f2a', '#4a6f8a'][(i * 3 + y) % 5]!; c.fillRect(x, y - h, 13, h); c.fillRect(x + 4, y - h - 9, 5, 10); } }
      person(c, 1250, 292, 22, '#e6b48a', '#f0e6d0', '#3a2418', Math.sin(v.t * 2.2) * 5); rect(c, '#6a3f22', 1080, 338, v.x1 - 1080, 90); rect(c, '#9a6234', 1070, 330, v.x1 - 1070, 14);
      byCity(k.config.city, { london: () => { for (let i = 0; i < 3; i++) { rect(c, '#d9b04a', 1380 + i * 44, 288, 8, 44); rect(c, '#f4ead2', 1372 + i * 44, 268, 24, 26); } }, new_york: () => { c.strokeStyle = '#ff5a6a'; c.lineWidth = 5; c.beginPath(); c.moveTo(1400, 180); c.lineTo(1470, 180); c.lineTo(1440, 214); c.lineTo(1440, 248); c.moveTo(1420, 250); c.lineTo(1462, 250); c.stroke(); glow(c, 1436, 210, 90, '#ff5a6a', 0.45); }, berlin: () => { rect(c, '#d9b04a', 1370, 264, 40, 68); c.fillStyle = '#f7f0dc'; c.fillRect(1430, 292, 24, 38); c.fillRect(1462, 292, 24, 38); } })();
      // Bills on bills on bills.
      for (let i = 0; i < 9; i++) { const x = 60 + i * 108 + (i % 2) * 20; const y = 130 + (i % 3) * 34; c.save(); c.translate(x, y); c.rotate(((i * 7) % 5 - 2) * 0.03); rect(c, ['#e8c24a', '#d9563a', '#e8e0c8', '#4f8f9a', '#c96a9a'][i % 5]!, 0, 0, 78, 106); c.fillStyle = INK; if (i % 3 === 0) { c.beginPath(); c.arc(39, 46, 22, 0, 7); c.fill(); } else if (i % 3 === 1) { c.fillRect(34, 16, 9, 58); c.beginPath(); c.arc(39, 74, 15, 0, 7); c.fill(); } else for (let q = 0; q < 4; q++) c.fillRect(12, 16 + q * 18, 54 - q * 9, 9); c.fillRect(10, 88, 58, 6); c.restore(); }
      rect(c, '#120c0f', v.x0, v.y0, v.x1 - v.x0, 60 - v.y0); for (let x = v.x0; x < v.x1; x += 260) rect(c, '#1d1417', x, 40, 60, 60);
      rect(c, '#20352a', 548, 150, 118, 250); rect(c, '#2f6a4a', 566, 116, 82, 26); glow(c, 607, 130, 70, '#5fe0a0', 0.3); c.fillStyle = '#d8ffe8'; c.beginPath(); c.arc(592, 124, 4, 0, 7); c.fill(); c.fillRect(588, 128, 12, 9); c.fillRect(604, 127, 26, 4);
    },
  },
  // A studio with the red light on, and thirty-odd friends told to breathe through their noses.
  studio: {
    crowd: { rows: rows(4, 18, 30, 372, 560, 11, 12), x0: 110, x1: 1500, shade: '#2a1f1a', depth: 0.3, jitter: 0.5 }, seated: false, floor: '#7a4f30', edge: 650,
    back(c, v, k) {
      hall(c, v, '#4a382c', '#8a6a4c', 600); for (let i = 0; i < 26; i++) for (let j = 0; j < 4; j++) { const x = v.x0 + i * 74; const y = 60 + j * 74; if (x > 430 && x < 1150 && y < 330) continue; c.fillStyle = (i + j) % 2 ? '#a5855c' : '#7d6040'; c.fillRect(x, y, 70, 70); c.strokeStyle = 'rgba(40,24,14,0.35)'; c.lineWidth = 2; for (let q = 1; q < 5; q++) { c.beginPath(); if ((i + j) % 2) { c.moveTo(x + q * 14, y); c.lineTo(x + q * 14, y + 70); } else { c.moveTo(x, y + q * 14); c.lineTo(x + 70, y + q * 14); } c.stroke(); } }
      // The control room: the people who will tell you afterwards what you meant.
      rect(c, '#2a1d16', 470, 74, 664, 252); rect(c, fade(c, 0, 86, 0, 314, '#20303a', '#3c5560'), 484, 88, 636, 224); const y = k.config.year; for (let i = 0; i < 2; i++) { const x = 560 + i * 460; rect(c, '#15110f', x - 46, 104, 92, 92); for (const o of y < 1990 ? [-22, 22] : [-22]) { c.fillStyle = y < 1990 ? '#b8a88c' : '#2f3a44'; c.beginPath(); c.arc(x + o, 146, 19, 0, 7); c.fill(); c.strokeStyle = '#15110f'; c.lineWidth = 4; for (let q = 0; q < 3; q++) { const a = v.t * 2.4 + (q * Math.PI * 2) / 3; c.beginPath(); c.moveTo(x + o, 146); c.lineTo(x + o + Math.cos(a) * 17, 146 + Math.sin(a) * 17); c.stroke(); } } }
      const nod = Math.sin(k.beat * Math.PI) * 4 * k.lively; person(c, 720, 214 + nod, 26, '#e6b48a', '#c8803a', '#3a2418', 0); person(c, 850, 222 - nod, 25, '#a56c45', '#4a6c7a', '#1a1310', 0); person(c, 970, 218, 24, '#f1c8a4', '#6a3a4a', '#8a5a2c', 0);
      rect(c, '#1a1512', 600, 278, 440, 34); for (let i = 0; i < 26; i++) { c.fillStyle = (i * 7 + Math.floor(k.beat * 4)) % 5 < 2 ? '#7be08a' : '#e8b13c'; c.fillRect(612 + i * 16, 284, 9, 5 + ((i * 13) % 14)); } c.fillStyle = 'rgba(255,255,255,0.07)'; c.beginPath(); c.moveTo(520, 88); c.lineTo(640, 88); c.lineTo(520, 312); c.lineTo(484, 312); c.closePath(); c.fill();
      const on = v.ending < 0; rect(c, '#241612', 752, 26, 100, 42); c.fillStyle = on ? '#ff3a2a' : '#4a1a14'; c.fillRect(760, 33, 84, 28); if (on) glow(c, 802, 46, 130, '#ff4a34', 0.5);
      for (const x of [250, 1330]) { rect(c, '#e8dcc0', x - 60, 330, 120, 160); c.strokeStyle = '#5a4634'; c.lineWidth = 5; c.strokeRect(x - 60, 330, 120, 160); }
    },
    over(c, v, k) { c.strokeStyle = '#2a2422'; c.lineWidth = 9; c.beginPath(); c.moveTo(v.x0, 210); c.lineTo(420, 486); c.stroke(); const mic = k.config.year < 1965 ? 26 : 19; c.fillStyle = '#9aa0a4'; c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.ellipse(440, 505, mic * 0.72, mic * 1.3, 0.4, 0, 7); c.fill(); c.stroke(); for (let i = -2; i < 3; i++) { c.beginPath(); c.moveTo(426, 505 + i * 8); c.lineTo(456, 505 + i * 8); c.lineWidth = 2; c.stroke(); } },
  },
  // They hired a church for the sound, and the sound is the coldest thing in it.
  church: {
    crowd: { rows: rows(6, 9.5, 24, 372, 566, 22, 15), x0: 150, x1: 1450, shade: '#26303c', depth: 0.42, jitter: 0.3, aisle: 90 }, seated: true, floor: '#6a5a4c', edge: 650,
    back(c, v, k) {
      hall(c, v, '#39424e', '#7f8790', 600); for (let i = 0; i < 7; i++) { const x = 800 + (i - 3) * 236; c.fillStyle = '#9aa2a8'; c.fillRect(x + 92, 40, 52, 420); c.fillStyle = '#6a727a'; c.fillRect(x + 126, 40, 18, 420); c.beginPath(); c.moveTo(x - 74, 330); c.lineTo(x - 74, 160); c.quadraticCurveTo(x - 60, 70, x, 40); c.quadraticCurveTo(x + 60, 70, x + 74, 160); c.lineTo(x + 74, 330); c.closePath(); c.fillStyle = '#2a3038'; c.fill(); c.save(); c.clip(); const day = 0.5 + 0.5 * k.lively; for (let a = 0; a < 6; a++) for (let b = 0; b < 8; b++) { c.fillStyle = mixColor(['#c8453a', '#e0b13a', '#3f77b0', '#4f9a6a', '#8a4a9a', '#e8d9b0'][(a * 5 + b * 3 + i) % 6]!, '#1a2028', 0.5 - day * 0.4); c.fillRect(x - 70 + a * 24, 44 + b * 36, 21, 33); } c.restore(); c.strokeStyle = '#c9ccc8'; c.lineWidth = 7; c.stroke(); glow(c, x, 210, 190, ['#ffd98a', '#a8c8f0', '#f0a890'][i % 3]!, 0.16 + k.lively * 0.14); }
      c.fillStyle = '#4a3422'; c.fillRect(742, 330, 116, 110); c.fillStyle = '#6a4c30'; c.fillRect(752, 340, 46, 100); c.fillRect(802, 340, 46, 100); for (const x of [330, 1270]) for (let i = 0; i < 5; i++) { rect(c, '#f0e6cc', x + i * 16 - 32, 336 - (i === 2 ? 20 : 0), 7, 34); glow(c, x + i * 16 - 28, 330 - (i === 2 ? 20 : 0), 26, '#ffcf6a', 0.75); }
    },
  },
  // Sprung floor, mirror ball, a balcony for sulking in.
  ballroom: {
    crowd: { rows: rows(8, 7.5, 25, 300, 555, 34, 16), x0: 90, x1: 1510, shade: '#1c1230', depth: 0.66, jitter: 0.6 }, seated: false, floor: '#6a4428', edge: 640,
    back(c, v, k) {
      const wall = byCity(k.config.city, { london: '#6a2f48', new_york: '#2f4a6a', berlin: '#4a5a4a' }); hall(c, v, shadeColor(wall, 0.4), wall, 560); for (let i = -4; i <= 4; i++) { const x = 800 + i * 200; rect(c, shadeColor(wall, 1.35), x - 12, 40, 24, 260); c.strokeStyle = '#d9b45a'; c.lineWidth = 5; c.beginPath(); c.arc(x + 100, 150, 74, Math.PI, 0); c.stroke(); }
      // The balcony, with its own small weather.
      rect(c, shadeColor(wall, 0.5), v.x0, 176, v.x1 - v.x0, 70); for (let i = 0; i < 62; i++) { const x = v.x0 + 10 + i * ((v.x1 - v.x0) / 62); if ((i * 13) % 17 > 4 + k.full * 13) continue; const up = k.lively > 0.7 ? Math.abs(Math.sin(k.beat * Math.PI + i)) * 6 : 0; person(c, x, 206 - up, 8.5, ['#c9987a', '#8a5a40', '#e0b494'][i % 3]!, ['#8a4a5a', '#5a6a8a', '#a8804a', '#4a7a6a'][i % 4]!, '#1c1418', 0); } rect(c, '#caa14a', v.x0, 226, v.x1 - v.x0, 9); rect(c, shadeColor(wall, 0.8), v.x0, 235, v.x1 - v.x0, 46); for (let x = v.x0; x < v.x1; x += 74) { c.fillStyle = '#e0bc62'; c.beginPath(); c.arc(x, 258, 11, 0, 7); c.fill(); }
      c.strokeStyle = '#c8c8d8'; c.lineWidth = 3; c.beginPath(); c.moveTo(800, v.y0); c.lineTo(800, 74); c.stroke(); for (let i = 0; i < 6; i++) for (let j = 0; j < 9; j++) { const a = (j + ((v.t * 0.7) % 1)) / 9 * Math.PI; const b = ((i + 0.5) / 6) * Math.PI; const x = 800 - Math.cos(a) * 46 * Math.sin(b); const y = 118 - Math.cos(b) * 46; c.fillStyle = (i * 3 + j + Math.floor(v.t * 6)) % 4 ? '#7a86a8' : '#ffffff'; c.fillRect(x - 6, y - 6, 11, 11); }
      if (k.dark < 0.5) for (let i = 0; i < 26; i++) { const a = v.t * 0.35 + i * 2.4; c.fillStyle = rgb(k.lamps[i % k.lamps.length]!, 0.28); c.beginPath(); c.ellipse(800 + Math.cos(a) * (240 + i * 26), 210 + Math.sin(a * 1.3) * 170, 15, 9, 0, 0, 7); c.fill(); }
    },
  },
  // Red plush. They kept the ticket stubs from the first time.
  theatre: {
    crowd: { rows: rows(7, 9, 25, 330, 562, 28, 16), x0: 170, x1: 1430, shade: '#3a0f16', depth: 0.58, jitter: 0.22, aisle: 70 }, seated: true, floor: '#7a4a2a', edge: 650,
    back(c, v, k) {
      hall(c, v, '#1c0a10', '#4a141c', 600);
      for (let tier = 0; tier < 2; tier++) { const y = 120 + tier * 108; c.fillStyle = '#2a0c12'; c.fillRect(v.x0, y - 40, v.x1 - v.x0, 60); for (let i = 0; i < 44; i++) { const a = (i / 43) * 2 - 1; const x = 800 + a * 700; const yy = y - 8 + a * a * 22; if ((i * 11 + tier * 5) % 19 > 3 + k.full * 16) continue; const up = k.lively > 0.8 ? -7 : 0; person(c, x, yy + up, 8 + tier * 2, ['#c9987a', '#8a5a40', '#e0b494'][(i + tier) % 3]!, ['#3a2a3a', '#7a5a4a', '#5a3a4a', '#4a4a5a'][i % 4]!, ['#241a1a', '#b8b0a4', '#5a3a24'][i % 3]!, 0); }
        c.beginPath(); c.moveTo(v.x0, y + 40); c.quadraticCurveTo(800, y - 4, v.x1, y + 40); c.lineTo(v.x1, y + 80); c.quadraticCurveTo(800, y + 40, v.x0, y + 80); c.closePath(); c.fillStyle = '#8a2430'; c.fill(); c.strokeStyle = '#e0b85a'; c.lineWidth = 5; c.stroke(); for (let i = 0; i < 15; i++) { const a = (i / 14) * 2 - 1; const x = 800 + a * 740; const yy = y + 40 + a * a * 20; c.fillStyle = '#e0b85a'; c.beginPath(); c.arc(x, yy, 8, 0, 7); c.fill(); glow(c, x, yy - 14, 34, '#ffd98a', 0.4); } }
      c.strokeStyle = '#e0b85a'; c.lineWidth = 3; for (let i = 0; i < 9; i++) { const x = 720 + i * 20; c.beginPath(); c.moveTo(800, v.y0); c.lineTo(x, 60 + Math.sin((i / 8) * Math.PI) * 26); c.stroke(); glow(c, x, 66 + Math.sin((i / 8) * Math.PI) * 26, 30, '#ffe6ae', 0.7); }
    },
    over(c, v) { for (const k of [-1, 1]) { const x = k < 0 ? v.x0 : v.x1; c.fillStyle = '#7a1822'; c.beginPath(); c.moveTo(x, v.y0); c.lineTo(x - k * 150, v.y0); c.quadraticCurveTo(x - k * 170, 300, x - k * 74, 470); c.quadraticCurveTo(x - k * 120, 640, x - k * 104, 660); c.lineTo(x, 660); c.closePath(); c.fill(); c.strokeStyle = '#4a0c14'; c.lineWidth = 6; for (let i = 1; i < 5; i++) { c.beginPath(); c.moveTo(x - k * i * 30, v.y0); c.quadraticCurveTo(x - k * i * 34, 300, x - k * i * 16, 470); c.lineTo(x - k * i * 21, 656); c.stroke(); } c.fillStyle = '#e0b85a'; c.fillRect(Math.min(x, x - k * 84), 462, 84, 14); } },
  },
  // Sixty thousand, give or take the ones in the queue for the toilets.
  stadium: {
    crowd: { rows: rows(10, 5.4, 25, 330, 562, 54, 17), x0: 20, x1: 1580, shade: '#141a34', depth: 0.7, jitter: 0.7 }, seated: false, floor: '#3a3f4c', edge: 640,
    back(c, v, k) {
      const dusk = 1 - k.dark; hall(c, v, '#0b1030', mixColor('#1a2044', '#d9785a', 0.55 * dusk), 330); for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(255,255,240,${0.2 + 0.5 * Math.abs(Math.sin(v.t * 0.8 + i))})`; c.fillRect(v.x0 + ((i * 397) % (v.x1 - v.x0)), v.y0 + ((i * 131) % 190), 2, 2); } skyline(c, k.config.city, v, 246, '#141a36', '#f0c45a', 0.62);
      // The far stand: people as weather.
      c.beginPath(); c.moveTo(v.x0, 180); c.quadraticCurveTo(800, 262, v.x1, 180); c.lineTo(v.x1, 360); c.lineTo(v.x0, 360); c.closePath(); c.fillStyle = '#1c2340'; c.fill(); for (let r = 0; r < 6; r++) for (let i = 0; i < 90; i++) { const a = (i + (r % 2) * 0.5) / 90; const x = v.x0 + a * (v.x1 - v.x0); const bow = (1 - (a * 2 - 1) ** 2) * 41; if (((i * 31 + r * 17) % 53) / 53 > 0.18 + k.full * 0.85) continue; const jump = k.lively > 0.6 ? Math.max(0, Math.sin(k.beat * Math.PI + a * 9)) * 5 : 0; c.fillStyle = ['#c08a6a', '#8f94b8', '#b05a6a', '#5a7ab0', '#d0b48a'][(i * 7 + r) % 5]!; c.fillRect(x, 192 + bow + r * 16 - jump, 6, 8); if (k.dark > 0.4 && (i + r * 3) % 4 === 0) { c.fillStyle = k.config.year < 2006 ? '#ffcf7a' : '#e8f4ff'; c.fillRect(x + 1, 186 + bow + r * 16, 4, 4); } }
      for (const x of [150, 1450]) { rect(c, '#0d1228', x - 6, 40, 12, 240); rect(c, '#0d1228', x - 62, 20, 124, 60); for (let i = 0; i < 8; i++) { const lit = k.dark < 0.4; c.fillStyle = lit ? '#fffbe0' : '#3a4060'; c.beginPath(); c.arc(x - 44 + (i % 4) * 29, 36 + Math.floor(i / 4) * 27, 10, 0, 7); c.fill(); } if (k.dark < 0.4) glow(c, x, 50, 200, '#fff4c8', 0.45); }
    },
  },
};

/** Somebody a long way off: a head, a coat, a way of leaning. */
export function person(c: Ctx, x: number, y: number, u: number, skin: string, coat: string, hair: string, lean: number): void {
  c.fillStyle = coat; c.beginPath(); c.moveTo(x - u * 1.5, y + u * 3.6); c.quadraticCurveTo(x - u * 1.5, y + u * 1.2, x, y + u * 1); c.quadraticCurveTo(x + u * 1.5, y + u * 1.2, x + u * 1.5, y + u * 3.6); c.closePath(); c.fill(); c.fillStyle = hair; c.beginPath(); c.arc(x + lean, y - u * 0.16, u * 1.06, 0, Math.PI * 2); c.fill(); c.fillStyle = skin; c.beginPath(); c.ellipse(x + lean, y + u * 0.16, u * 0.82, u * 0.92, 0, 0, Math.PI * 2); c.fill();
}
