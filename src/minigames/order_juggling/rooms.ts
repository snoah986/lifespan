/** Ten rooms, each drawn as its own place: what is on the walls, what is on the counter, and what it does when used. */
import { byCity } from '../../world/countries';
import { shadeColor } from '../kit';
import { setOf } from './cast';
import { drawGood } from './goods';
import { Pen, dab } from './pen';
import { HORIZON, INK, boards, bricks, chair, counter, door, doorway, flames, poster, roundTable, rug, shelf, steam, stripes, tiles, wall, wallClock, windowOnStreet, type Env } from './roomkit';
import { COOK_KEEPS_MS, COOK_MS, SHOT_MS, type StationState } from './sim';
import { BEDS, CAFE_TABLES, LIBRARY_TABLES, PUB_TABLES, type GoodId, type VenueId } from './venues';

export interface Thing { readonly y: number; readonly draw: (p: Pen) => void }
export interface Room {
  back(p: Pen, e: Env): void;
  /** Furniture that people can stand in front of or behind. */
  things(e: Env): Thing[];
  /** Light, weather and anything right up against the viewer. */
  front?(p: Pen, e: Env): void;
}

interface Seen { state: StationState; level: number; since: number; x: number; y: number }
function station(e: Env, id: string): Seen {
  const i = e.sim.venue.stations.findIndex((s) => s.id === id); const def = e.sim.venue.stations[i]!; const state = e.sim.stations[i]!;
  return { state, level: e.sim.player.fill?.station === i ? e.sim.player.fill.level : 0, since: e.sim.ms - state.usedMs, x: def.bx, y: def.by };
}
const by = (e: Env, a: string, b: string, c: string, d: string): string => [a, b, c, d][e.era]!;
/** Something cooking: how done it is, and how close to ruin. */
function cooking(s: Seen): { on: boolean; done: number; ready: boolean; risk: number; ruined: boolean } {
  return { on: s.state.phase === 'running', done: s.state.phase === 'running' ? s.state.t / COOK_MS : s.state.phase === 'idle' ? 0 : 1, ready: s.state.phase === 'ready', risk: s.state.phase === 'ready' ? Math.max(0, (s.state.t / COOK_KEEPS_MS - 0.35) / 0.65) : 0, ruined: s.state.phase === 'spoilt' };
}
/** Ready: it hops about until somebody comes. */
const hop = (e: Env, on: boolean): number => (on ? -Math.abs(Math.sin(e.t * 7)) * 7 : 0);
const row = (p: Pen, good: GoodId, x: number, y: number, n: number, gap: number, size: number): void => { for (let i = 0; i < n; i++) drawGood(p, good, x + (i - (n - 1) / 2) * gap, y, size); };
/** A light over the thing that is ready, so it can be seen from across the room. */
const ready = (p: Pen, e: Env, x: number, y: number): void => { p.fade(0.28 + 0.12 * Math.sin(e.t * 9), () => p.ell(x, y, 62, 50, '#ffe07a')); };

// ---------------------------------------------------------------------------------------------------------------------

const shop: Room = {
  back(p, e) {
    const w = by(e, '#d8c79c', '#cfa45e', '#b9c4c6', '#e4e0d6');
    wall(p, e, w, shadeColor(w, 0.86), by(e, '#6b4a2b', '#7a4a25', '#5a6b74', '#8a8f92'));
    if (e.era < 2) stripes(p, e, shadeColor(w, 0.94), 48, 16, 230);
    const wood = by(e, '#7d5230', '#8f5a2c', '#a9b0b2', '#c9a978');
    boards(p, e, by(e, '#9a7148', '#8a5c34', '#9a9890', '#b89a70'));
    rug(p, 960, 700, 470, 150, by(e, '#7a3a3a', '#a8482a', '#4a6a7a', '#8fa09a'), by(e, '#d9b98a', '#e8b84a', '#c9d2d4', '#e8e0cc'));
    // The wall of stock
    p.rect(150, 62, 930, 300, shadeColor(wood, 0.45), 4).rect(160, 70, 910, 288, shadeColor(wood, 0.62));
    for (const y of [150, 238, 326]) shelf(p, 156, y, 918, wood);
    for (const x of [156, 402, 628, 848, 1066]) p.rect(x, 66, 12, 292, wood).rect(x + 9, 66, 3, 292, shadeColor(wood, 0.7));
    row(p, 'bear', 285, 150, 3, 66, 60); row(p, 'hat', 740, 238, 3, 66, 58); row(p, 'kettle', 960, 238, 3, 66, 60);
    for (let r = 0; r < 2; r++) row(p, 'tin', 520, 238 - r * 38, 5 - r, 40, 36);
    // Everything else a shop has
    const box = ['#b7382c', '#3e7d8a', '#d9a43c', '#5f7f4a', '#7a4a6a'];
    for (let i = 0; i < 20; i++) { const s = i < 7 ? 0 : i < 13 ? 1 : 2; const x = s === 0 ? 430 + i * 27 : s === 1 ? 650 + (i - 7) * 32 : 870 + (i - 13) * 27; const h = 34 + 24 * dab(i, 7); p.rect(x, 150 - h, 24, h, box[(i * 3) % 5]!, 2).rect(x + 3, 150 - h + 9, 18, 8, '#f4ecd4'); }
    for (let i = 0; i < 24; i++) { const x = 186 + i * 36.5; if (Math.abs(x - 402) < 20 || Math.abs(x - 628) < 20 || Math.abs(x - 848) < 20) continue; const h = 30 + 28 * dab(i, 8); p.rect(x - 13, 326 - h, 27, h, box[(i * 2 + 1) % 5]!, 3).rect(x - 10, 326 - h * 0.6, 21, 8, '#f4ecd4'); }
    // The ladder that rolls, which is where you are if you are after a bear
    const bear = station(e, 'bear'); const lx = bear.level > 0 ? 330 : 380;
    p.line([[160, 78], [1068, 78]], '#b9b2a0', 6).line([[lx - 24, 78], [lx - 40, 392]], '#5e3b1d', 9).line([[lx + 24, 78], [lx + 40, 392]], '#5e3b1d', 9);
    for (let i = 0; i < 7; i++) p.line([[lx - 26 - i * 2.1, 118 + i * 40], [lx + 26 + i * 2.1, 118 + i * 40]], '#8a5a2c', 7);
    if (e.era === 0) { // cash goes to the office along a wire
      const go = (e.t * 0.23) % 1; p.line([[e.x0, 52], [e.x1, 40]], '#77716a', 2.5).rect(e.x0 + (e.x1 - e.x0) * go, 48, 34, 15, '#c9a44a', 7).rect(e.x0 + (e.x1 - e.x0) * go + 8, 40, 4, 10, '#77716a');
    } else if (e.era === 1) poster(p, 1104, 84, 82, 106, '#e58a2b', (q) => { q.ell(0, 0.12, 0.28, 0.28, '#f2d06a').ell(0, 0.12, 0.17, 0.17, '#b33a2c').ell(0, 0.12, 0.07, 0.07, '#f2d06a'); });
    else if (e.era === 2) p.rect(1100, 90, 96, 72, '#22252b', 8).rect(1108, 98, 80, 52, `hsl(${Math.floor(e.t * 2) * 60 % 360} 60% 55%)`, 4);
    else p.rect(1104, 90, 96, 60, '#16191d', 4).rect(1108, 94, 88, 52, '#46a7c9', 2).ell(1152, 120, 16, 16, '#eaf4f8');
    windowOnStreet(p, e, 1206, 96, 148, 168, wood);
    p.rect(1180, 280, 190, 16, shadeColor(wood, 0.7), 3); row(p, 'hat', 1228, 282, 1, 0, 46); row(p, 'kettle', 1288, 282, 1, 0, 44); row(p, 'bear', 1336, 282, 1, 0, 40);
    wallClock(p, e, 1144, 238, 32, '#c9a24a');
    door(p, e, 1450, by(e, '#2f5a46', '#8a3a2a', '#3f5f7f', '#33393f'), '#cfe0e2', doorway(e, 1450, 410));
    p.ell(1450, 402, 76, 13, '#6b5a41');
  },
  things(e) {
    const wrap = station(e, 'wrap'); const till = station(e, 'till');
    const wood = by(e, '#8a5a30', '#9c6330', '#8f9aa0', '#c9a978');
    return [
      { y: 662, draw: (q0) => q0.turned(120, 0, 0, (p) => {
        counter(p, 60, 206, 560, 666, wood, by(e, '#c49a62', '#d8a860', '#dfe4e4', '#efe6d4'), 3);
        const spin = wrap.since < 500 ? e.t * 22 : 0;
        p.rect(78, 508, 14, 46, '#5a5f63').rect(158, 508, 14, 46, '#5a5f63').ell(125, 516, 48, 18, '#a87c42').ell(125, 512, 48, 17, '#d2a469').line([[125, 512], [125 + Math.cos(spin) * 40, 512 + Math.sin(spin) * 13]], '#a87c42', 3);
        p.poly([[150, 520], [230, 548], [186, 560], [104, 538]], '#d8b27c');
        for (const [i, c] of ['#c22f3b', '#2f6f9f', '#e2b13c'].entries()) p.ell(212 + i * 17, 538 - i * 4, 11, 13, c).ell(212 + i * 17, 538 - i * 4, 4, 5, '#f4ecd4');
        if (wrap.since < 500) for (let i = 0; i < 6; i++) p.turned(190 + Math.cos(e.t * 20 + i) * 50, 520 + Math.sin(e.t * 17 + i * 2) * 26, e.t * 9 + i, (q) => q.rect(-14, -9, 28, 18, '#e2c08c'));
      }) },
      { y: 842, draw: (q0) => q0.turned(120, 0, 0, (p) => {
        counter(p, 60, 216, 738, 846, wood, by(e, '#c49a62', '#d8a860', '#dfe4e4', '#efe6d4'), 3);
        const open = till.since < 700 ? Math.sin(Math.min(1, till.since / 140) * 1.57) * (till.since > 500 ? 0.4 : 1) : 0; const waiting = e.sim.people.some((q) => q.state === 'paying' && !q.walking);
        if (waiting) ready(p, e, 170, 690);
        if (e.era < 2) { p.poly([[104, 732], [118, 640], [222, 640], [236, 732]], '#5c4326').poly([[112, 728], [125, 647], [215, 647], [228, 728]], '#a9803f').rect(134, 616, 72, 34, '#5c4326', 6).rect(140, 621, 60, 22, '#f8f2dc', 3); for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) p.ell(136 + c * 17, 666 + r * 17, 6, 5.5, INK).ell(136 + c * 17, 664.5 + r * 17, 5, 4.5, '#f4ead0'); p.line([[232, 690], [254, 660]], '#7a7f82', 6).ell(256, 657, 7, 7, '#c22f3b'); } else p.rect(112, 664, 118, 68, '#3a4046', 8).rect(122, 672, 60, 30, '#9fe0b0', 3).rect(188, 672, 34, 50, '#c9ced2', 3).poly([[128, 664], [134, 622], [208, 622], [214, 664]], '#22262b').rect(140, 628, 62, 28, e.era === 3 ? '#5fb2dd' : '#4a8f5f', 2);
        if (open > 0) p.rect(108, 728, 126, 10 + 24 * open, '#4a3a22', 3).rect(116, 732 + 6 * open, 110, 8, '#e2c25a');
      }) },
    ];
  },
};

function cafeWall(p: Pen, e: Env): void {
  const ny = byCity(e.city, { london: false, new_york: true, berlin: false });
  const w = by(e, ny ? '#e6d8c0' : '#cfdcc8', '#e0a050', '#e6e2da', '#d9d4ca');
  wall(p, e, w, by(e, ny ? '#b8352c' : '#5f9a8c', '#8a4a24', '#4a7a92', '#6a5a4c'), '#f4eedc', 250);
  // Tiles behind the counter
  for (let r = 0; r < 4; r++) for (let i = 0; i < 27; i++) if ((i + r) % 2 === 0) p.rect(150 + i * 36, 214 + r * 36, 34, 34, e.era === 1 ? '#f0c86a' : '#fbf8ee');
}
const cafe: Room = {
  back(p, e) {
    cafeWall(p, e);
    tiles(p, e, by(e, '#efe7d2', '#d8b27c', '#d9d6cc', '#cfc4b0'), by(e, byCity(e.city, { london: '#a8453a', new_york: '#33383d', berlin: '#a8453a' }), '#8f5a34', '#8f9aa0', '#a89a82'));
    // Menu board (chalk pictures, not words), cups on hooks
    p.rect(180, 66, 230, 120, '#5e3b1d', 4).rect(190, 76, 210, 100, '#24332c');
    for (const [i, g] of (['tea', 'bun', 'fryup'] as const).entries()) { p.fade(0.9, () => drawGood(p, g, 228 + i * 66, 134, 46)); p.line([[208 + i * 66, 150], [248 + i * 66, 150]], '#cfd8d0', 3).line([[214 + i * 66, 160], [240 + i * 66, 160]], '#9fb0a4', 3); }
    shelf(p, 440, 130, 330, '#9a6a3c');
    for (let i = 0; i < 9; i++) p.rect(456 + i * 34, 102, 22, 27, ['#f5f1e6', '#7fb0a8', '#d9a43c'][i % 3]!, 5).ring(480 + i * 34, 114, 5, 7, '#cfc6b2', 3);
    for (let i = 0; i < 6; i++) p.rect(450 + i * 52, 146, 3, 12, '#6b4a2b').ring(452 + i * 52, 166, 9, 9, ['#c4453a', '#f5f1e6', '#5f9a8c'][i % 3]!, 5);
    if (e.era === 0) p.rect(800, 88, 110, 74, '#7a4a25', 16).rect(810, 98, 52, 54, '#c9a56a', 8).ell(886, 116, 13, 13, '#f4ead0').ell(886, 144, 8, 8, '#f4ead0').line([[815, 110 + 3 * Math.sin(e.t * 9)], [858, 110]], '#7a4a25', 2);
    else if (e.era === 1) poster(p, 810, 76, 86, 110, '#7b8a3a', (q) => q.ell(0, 0, 0.3, 0.3, '#f2d06a').ell(-0.1, -0.05, 0.05, 0.05, INK).ell(0.1, -0.05, 0.05, 0.05, INK).ring(0, 0.02, 0.16, 0.14, INK, 0.05, 0.3, 2.84));
    else p.rect(800, 84, 120, 78, '#1e2126', 6).rect(807, 91, 106, 62, `hsl(${(Math.floor(e.t * 1.5) * 50) % 360} 55% 60%)`, 3).ell(860, 122, 14, 18, '#e8c19b');
    wallClock(p, e, 1010, 128, 42, '#c4453a');
    windowOnStreet(p, e, 1120, 70, 250, 190, by(e, '#7d5230', '#8f5a2c', '#e6e2da', '#33393f'));
    p.poly([[1106, 54], [1384, 54], [1384, 92], [1360, 104], [1336, 92], [1312, 104], [1288, 92], [1264, 104], [1240, 92], [1216, 104], [1192, 92], [1168, 104], [1144, 92], [1120, 104], [1106, 92]], by(e, '#c4453a', '#d98a2b', '#3f7f9c', '#58705a'));
    door(p, e, 1480, by(e, '#5f8f80', '#8a4a24', '#4a7a92', '#33393f'), '#cfe0e2', doorway(e, 1480, 410));
    counter(p, 150, 968, 318, 420, by(e, byCity(e.city, { london: '#7fae9f', new_york: '#c9ced2', berlin: '#7fae9f' }), '#b5622a', '#dfe4e4', '#8a6a4a'), by(e, '#f2ead6', '#e8c07a', '#5a656c', '#d8c4a0'), 9);
    urn(p, e); dome(p, e); griddle(p, e); sink(p, e, 950);
  },
  things: (e) => CAFE_TABLES.map(([x, y], i) => ({ y: y + 14, draw: (p: Pen) => { roundTable(p, x, y, by(e, '#d8433a', '#e8b04a', '#f0f0ea', '#c49a62'), '#8f979b', e.era === 0 && byCity(e.city, { london: true, new_york: false, berlin: true })); mess(p, e, i, x + 8, y - 62); if (!e.sim.dirty[i]) p.rect(x + 34, y - 84, 9, 18, '#c4453a', 3).rect(x + 46, y - 82, 9, 16, '#e8c04a', 3); } })).concat(CAFE_TABLES.map(([x, y]) => ({ y: y - 10, draw: (p: Pen) => chair(p, x - 66, y - 10, by(e, '#8f979b', '#7a4a25', '#3f4a52', '#6b5a48')) }))),
};
function urn(p: Pen, e: Env): void {
  const s = station(e, 'tea'); const x = 270; const chrome = '#cfd6d8';
  if (e.era < 3) p.rect(x - 44, 306, 88, 10, '#6b7478', 3).blob([[x - 56, 318], [x - 46, 190], [x + 46, 190], [x + 56, 318]], '#7f898d').blob([[x - 50, 314], [x - 41, 196], [x + 41, 196], [x + 50, 314]], chrome).ell(x - 16, 246, 7, 34, '#ffffff').ell(x, 206, 30, 9, '#a9b2b5').ell(x, 196, 8, 8, INK).rect(x - 6, 276, 12, 16, '#c9a24a', 3).line([[x - 12, 272], [x + 12, 272 - (s.level > 0 ? 8 : 0)]], INK, 6);
  else p.rect(x - 70, 210, 140, 106, '#8f1f24', 10).rect(x - 64, 216, 128, 20, chrome, 4).rect(x - 50, 262, 26, 10, INK, 3).rect(x + 20, 262, 26, 10, INK, 3).ell(x, 226, 7, 7, '#fbf8ee').rect(x - 62, 302, 124, 10, INK, 3);
  steam(p, e, x + 26, 196, 0.8);
  if (s.level > 0) p.line([[x, 292], [x, 306]], '#a8622c', 5);
  row(p, 'tea', x + 100, 316, 2, 0, 0.001);
  for (let i = 0; i < 3; i++) p.rect(x + 72 + i * 4, 300 - i * 12, 36, 14, '#f5f1e6', 5).rect(x + 72 + i * 4, 304 - i * 12, 36, 3, '#5f9a8c');
}
function dome(p: Pen, e: Env): void {
  const s = station(e, 'bun'); const x = 480; const lift = s.since < 420 ? Math.sin((s.since / 420) * Math.PI) * 34 : 0;
  p.ell(x, 312, 64, 11, '#8f979b').rect(x - 6, 296, 12, 16, '#8f979b').ell(x, 296, 70, 12, '#dfe4e4');
  row(p, 'bun', x, 298, 3, 40, 42); drawGood(p, 'bun', x, 276, 40);
  p.fade(0.4, () => p.blob([[x - 70, 296 - lift], [x - 66, 206 - lift], [x + 66, 206 - lift], [x + 70, 296 - lift]], '#d5ecf2')).ell(x, 222 - lift, 8, 8, '#8f979b').line([[x - 44, 280 - lift], [x - 40, 244 - lift]], '#ffffff', 5);
}
function griddle(p: Pen, e: Env): void {
  const c = cooking(station(e, 'fryup')); const x = 720;
  p.rect(x - 92, 270, 184, 48, '#4a5054', 6).rect(x - 86, 258, 172, 18, '#23282b', 4); for (const i of [0, 1, 2, 3]) p.ell(x - 62 + i * 42, 302, 9, 9, INK).line([[x - 62 + i * 42, 302], [x - 62 + i * 42 + 6 * (c.on ? 1 : 0), 296]], '#dfe4e4', 3);
  if (c.on || c.ready) flames(p, e, x, 268, 150, 7, 9);
  if (c.ready) ready(p, e, x, 244);
  if (c.on) { p.ell(x - 26, 256, 26 * Math.min(1, c.done * 2), 9, '#fffdf4').ell(x - 26, 253, 10, 6, '#f2b02c').line([[x + 14, 256], [x + 54, 254]], shadeColor('#d98a6a', 1 - 0.4 * c.done), 11); steam(p, e, x, 246, 0.6); } else if (c.ready) { drawGood(p, 'fryup', x, 272 + hop(e, true), 84); steam(p, e, x, 236, 0.4 + c.risk, c.risk > 0.3 ? '#6b6560' : '#ffffff', 1 + c.risk); } else if (c.ruined) { p.ell(x, 256, 44, 11, '#1a1412').ell(x - 14, 252, 12, 5, '#3a2a22'); steam(p, e, x, 246, 1, '#3f3a37', 2); } else p.line([[x - 60, 254], [x - 20, 248]], '#8f979b', 5).ell(x + 40, 254, 15, 6, '#ece4d0');
}
function sink(p: Pen, e: Env, x: number): void {
  const s = station(e, 'sink'); const w = Math.max(0, 1 - s.since / 700);
  p.rect(x - 60, 290, 120, 30, '#aab4b8', 6).rect(x - 52, 294, 104, 14, '#6fa9bf', 4).line([[x + 24, 292], [x + 24, 250], [x - 4, 250], [x - 4, 262]], '#8f979b', 8);
  for (let i = 0; i < 6; i++) p.ell(x - 40 + i * 15, 294 - 3 * Math.sin(e.t * 3 + i) - 14 * w * dab(i, 3), 9 + 5 * w, 7 + 4 * w, '#f3fbfd');
  if (w > 0) p.line([[x - 4, 262], [x - 4, 296]], '#bfe6f2', 6);
  for (let i = 0; i < 4; i++) p.ell(x + 78, 312 - i * 8, 26, 6, '#cfc8b6').ell(x + 78, 310 - i * 8, 25, 5, '#f5f1e6');
}
function mess(p: Pen, e: Env, spot: number, x: number, y: number): void {
  if (!e.sim.dirty[spot]) return;
  drawGood(p, 'empties', x - 16, y + 12, 56, {}, 2);
  p.ell(x + 28, y + 6, 9, 4, '#a8622c').ell(x + 20, y - 4, 4, 2, '#cfa06a').ell(x - 38, y + 4, 4, 2, '#cfa06a').poly([[x + 18, y + 8], [x + 40, y + 2], [x + 34, y + 14]], '#fbf8ee');
}

const pub: Room = {
  back(p, e) {
    const w = by(e, '#8a3a34', '#7a3f24', '#3f5a4a', '#59626a');
    wall(p, e, w, '#5a3820', '#3a2412', 230);
    for (let r = 0; r < 5; r++) for (let i = 0; i < 24; i++) p.ell(e.x0 + 30 + i * 76 + (r % 2) * 38, 30 + r * 44, 9, 12, shadeColor(w, 1.18)).ell(e.x0 + 30 + i * 76 + (r % 2) * 38, 30 + r * 44, 3, 5, shadeColor(w, 0.8));
    p.rect(e.x0, HORIZON, e.x1 - e.x0, e.y1 - HORIZON, by(e, '#7a3a30', '#8a3f2c', '#7a2f36', '#6b5a48'));
    boards(p, e, by(e, '#7a5230', '#7a4a28', '#6b4226', '#93704a'));
    rug(p, 780, 700, 520, 130, by(e, '#8a2f34', '#a8522c', '#7a2f46', '#5a6b5a'), '#d9b04a');
    // The back bar: mirror, bottles, glasses hung up
    p.rect(180, 64, 760, 210, '#3a2412', 6).rect(192, 76, 736, 186, '#4f3018').rect(400, 84, 330, 96, '#8fa5a8', 4).rect(406, 90, 318, 84, '#b9ccce', 3).poly([[430, 90], [500, 90], [440, 174], [410, 174]], 'rgba(255,255,255,0.35)');
    shelf(p, 196, 180, 728, '#8a5a30'); shelf(p, 196, 246, 728, '#8a5a30');
    const glassy = ['#3f7a4a', '#a8622c', '#7a1f2c', '#cfa03a', '#4a6a8a', '#d9d2c0'];
    for (let i = 0; i < 26; i++) { const x = 212 + i * 27.6; if (x > 392 && x < 736) continue; const c = glassy[(i * 5) % 6]!; const h = 46 + 16 * dab(i, 3); p.rect(x, 180 - h, 18, h, c, 5).rect(x + 6, 166 - h, 6, 16, c).rect(x + 2, 156, 14, 13, '#f4ead0'); }
    for (let i = 0; i < 24; i++) p.poly([[206 + i * 30, 216], [224 + i * 30, 216], [221 + i * 30, 244], [209 + i * 30, 244]], 'rgba(225,238,242,0.5)');
    for (const x of [250, 560, 870]) { p.line([[x, 0], [x, 40]], INK, 3).poly([[x - 30, 62], [x - 16, 38], [x + 16, 38], [x + 30, 62]], '#2f6a4a').ell(x, 62, 30, 7, '#ffe9a8'); p.fade(0.14, () => p.poly([[x - 28, 64], [x + 28, 64], [x + 110, 300], [x - 110, 300]], '#ffe9a8')); }
    wallClock(p, e, 1010, 120, 40, '#c9a24a');
    // Dartboard, and a fire going
    p.ell(1118, 128, 44, 44, '#1c1713'); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; p.poly([[1118, 128], [1118 + Math.cos(a) * 37, 128 + Math.sin(a) * 37], [1118 + Math.cos(a + 0.52) * 37, 128 + Math.sin(a + 0.52) * 37]], i % 2 ? '#e9dfc4' : '#2a2420'); } p.ell(1118, 128, 8, 8, '#3f8f4a').ell(1118, 128, 4, 4, '#c5352c').line([[1108, 118], [1096, 108]], '#d9a43c', 4);
    p.rect(1204, 150, 180, 212, '#6b4a3a', 4).rect(1194, 140, 200, 20, '#8a5a30', 3).rect(1230, 206, 128, 156, '#17110e', 20).rect(1238, 336, 112, 14, '#4a2f1a', 5); flames(p, e, 1294, 338, 100, 6, 34);
    p.fade(0.12 + 0.03 * Math.sin(e.t * 11), () => p.ell(1294, 420, 190, 70, '#ff9a3c'));
    row(p, 'bitter', 1240, 142, 1, 0, 30); p.rect(1300, 108, 60, 32, '#c9a24a', 4).ell(1330, 124, 12, 12, '#f4ead0');
    door(p, e, 1480, '#3a5a48', '#d9b46a', doorway(e, 1480, 410));
    counter(p, 170, 970, 318, 420, '#6b3f20', '#a9682f', 8);
    p.line([[176, 404], [1134, 404]], '#d9b04a', 6);
    for (const [id, x, c] of [['bitter', 290, '#c5352c'], ['stout', 470, '#1c1713']] as const) {
      const s = station(e, id); const pull = s.level > 0 ? Math.min(1, 0.4 + s.level) : 0;
      p.rect(x - 34, 296, 68, 22, '#3a2412', 5);
      for (const o of [-16, 16]) p.turned(x + o, 298, o < 0 ? pull * 0.7 : 0, (q) => q.line([[0, 0], [0, -62]], '#d9b04a', 9).rect(-9, -108, 18, 50, '#f4ead0', 8).rect(-9, -92, 18, 14, c));
      p.rect(x + 40, 268, 34, 44, c, 4).ell(x + 57, 288, 12, 12, '#f4ead0'); drawGood(p, id, x + 57, 296, 15);
      if (s.level > 0) p.line([[x, 300], [x, 316]], c === '#1c1713' ? '#1f1310' : '#b8661d', 5);
      p.rect(x - 42, 312, 84, 7, '#4a7a5a', 2);
    }
    const oven = cooking(station(e, 'pie')); const x = 680;
    p.rect(x - 70, 214, 140, 104, '#2a2d30', 8).rect(x - 60, 224, 120, 74, oven.on || oven.ready ? '#e07a2c' : '#4a4038', 6).rect(x - 60, 258, 120, 5, '#8f979b').rect(x - 50, 304, 100, 8, '#c9ced2', 3);
    if (oven.ready) ready(p, e, x, 250);
    if (oven.on) { drawGood(p, 'pie', x, 294, 62); p.fade(0.35, () => p.rect(x - 60, 224, 120, 74, '#ff9a3c', 6)); } else if (oven.ready) { drawGood(p, 'pie', x, 294 + hop(e, true), 70); steam(p, e, x, 226, 0.4 + oven.risk, oven.risk > 0.3 ? '#5a5350' : '#ffffff', 1 + oven.risk); } else if (oven.ruined) { p.blob([[x - 34, 290], [x - 26, 262], [x + 26, 262], [x + 34, 290]], '#15100e'); steam(p, e, x, 226, 1, '#3a3532', 2); }
    p.rect(806, 244, 108, 74, '#8a5a30', 4).rect(812, 250, 96, 62, '#5e3b1d'); row(p, 'crisps', 860, 310, 3, 32, 44);
    sink(p, e, 1020);
    p.rect(1090, 268, 30, 46, '#c5352c', 5).rect(1095, 276, 20, 12, '#f4ead0', 2);
  },
  things: (e) => PUB_TABLES.map(([x, y], i) => ({ y: y + 14, draw: (p: Pen) => { roundTable(p, x, y, '#7a4a25', '#2a2420'); mess(p, e, i, x + 8, y - 62); if (!e.sim.dirty[i]) p.rect(x + 34, y - 68, 24, 8, '#f4ead0', 2).ell(x + 46, y - 70, 6, 3, '#c5352c'); } })).concat(PUB_TABLES.map(([x, y]) => ({ y: y - 10, draw: (p: Pen) => chair(p, x - 66, y - 10, '#5e3b1d') }))),
};

const ward: Room = {
  back(p, e) {
    const w = by(e, '#cfdcd0', '#c6d6d8', '#dfe6e2', '#e2ecef');
    wall(p, e, w, by(e, '#7fa58c', '#7f9fae', '#a9bfae', '#a8cbd6'), '#f4f6f0', 220);
    tiles(p, e, by(e, '#c9b48c', '#b9bda8', '#b3bfbf', '#c5d2d6'), by(e, '#bca67c', '#a9ae98', '#a3b1b1', '#b7c7cc'), 130);
    for (const x of [470, 750, 1030]) windowOnStreet(p, e, x - 38, 34, 100, 150, '#f4f6f0');
    wallClock(p, e, 230, 116, 42, '#5a6b74');
    // A board of who is in which bed, in pictures
    p.rect(96, 60, 78, 104, '#5e3b1d', 3).rect(102, 66, 66, 92, '#24332c'); for (let i = 0; i < 4; i++) p.ell(116, 82 + i * 20, 5, 5, '#e8c19b').line([[128, 82 + i * 20], [160, 82 + i * 20]], '#cfd8d0', 3);
    door(p, e, 1490, '#f0f2ea', '#cfe0e2', doorway(e, 1490, 420));
    p.rect(1310, 90, 78, 78, '#f4f6f0', 6).poly([[1339, 100], [1359, 100], [1359, 119], [1378, 119], [1378, 139], [1359, 139], [1359, 158], [1339, 158], [1339, 139], [1320, 139], [1320, 119], [1339, 119]], '#c5352c');
    BEDS.forEach((x, i) => bedBack(p, e, x, 470, i));
  },
  things(e) {
    const kettle = cooking(station(e, 'bottle')); const med = station(e, 'medicine');
    const cart = (p: Pen, x: number, y: number, w: number): void => { p.rect(x - w / 2, y + 6, w, 9, 'rgba(0,0,0,0.18)', 5); for (const s of [-1, 1]) p.line([[x + s * (w / 2 - 8), y - 62], [x + s * (w / 2 - 8), y]], '#9aa7ac', 6).ell(x + s * (w / 2 - 8), y + 4, 7, 7, INK); p.rect(x - w / 2, y - 30, w, 8, '#c5d0d4', 3).rect(x - w / 2 - 4, y - 72, w + 8, 14, '#8f9ca2', 4).rect(x - w / 2 - 4, y - 74, w + 8, 10, '#eef3f3', 4); };
    return [
      ...BEDS.map((x, i) => ({ y: 512, draw: (p: Pen) => bedFront(p, e, x, 470, i) })),
      { y: 652, draw: (p) => { if (e.sim.people.some((q) => q.spot === 4)) bedFront(p, e, 1450, 610, 4); } },
      { y: 604, draw: (p) => { if (e.sim.people.some((q) => q.spot === 4)) bedBack(p, e, 1450, 610, 4); } },
      { y: 800, draw: (p) => {
        cart(p, 165, 800, 200);
        for (const [i, c] of ['#a8622c', '#3f7a8a', '#b5476a', '#5f8f4a', '#a8622c'].entries()) p.rect(80 + i * 34, 686, 24, 40, c, 6).rect(87 + i * 34, 674, 10, 14, '#f4f0e4', 2).rect(82 + i * 34, 700, 20, 12, '#fbf8ee');
        if (med.level > 0) p.turned(190, 668, 1.6, (q) => q.rect(-12, -34, 24, 44, '#b5476a', 6)).line([[222, 672], [222, 702]], '#b5476a', 4);
        p.rect(78, 762, 60, 12, '#fbf8ee', 3).rect(150, 760, 70, 14, '#dfe8ea', 3);
      } },
      { y: 852, draw: (p) => { p.rect(446, 712, 228, 142, '#8fa3a4', 5).rect(452, 718, 216, 130, '#dfe8e4', 3).rect(462, 730, 196, 50, '#a9bab8').rect(462, 790, 196, 50, '#a9bab8'); row(p, 'pillow', 560, 784, 3, 62, 56); row(p, 'pillow', 560, 844, 3, 62, 56); p.rect(440, 704, 240, 14, '#f4f6f0', 4); } },
      { y: 854, draw: (p) => { cart(p, 880, 852, 200); row(p, 'water', 880, 784, 3, 58, 52); p.rect(796, 806, 56, 16, '#fbf8ee', 3).rect(866, 800, 84, 22, '#dfe8ea', 3); } },
      { y: 856, draw: (p) => {
        counter(p, 1120, 220, 786, 854, '#b9c9c6', '#f4f6f0', 3); const x = 1190;
        if (kettle.ready) ready(p, e, 1270, 740);
        p.rect(x - 34, 770, 68, 10, '#4a5054', 3); if (kettle.on) flames(p, e, x, 772, 44, 4, 11);
        p.turned(x, 770, kettle.on ? Math.sin(e.t * 34) * 0.05 * kettle.done : 0, (q) => drawGood(q, 'kettle', 0, 0, 72));
        steam(p, e, x + 36, 722, kettle.on ? kettle.done : kettle.ready ? 0.5 + kettle.risk : kettle.ruined ? 1 : 0.05, '#ffffff', 1 + kettle.risk);
        if (kettle.ready) drawGood(p, 'bottle', 1276, 778 + hop(e, true), 62); else if (kettle.ruined) { p.ell(1276, 772, 34, 8, '#8f2f28').ell(1262, 770, 14, 5, '#c4453a'); steam(p, e, 1276, 760, 1, '#d7dfe2', 2); } else p.line([[1254, 726], [1254, 776]], '#5a656c', 4).rect(1246, 728, 40, 44, 'rgba(196,69,58,0.25)', 8);
      } },
    ];
  },
};
function bedBack(p: Pen, e: Env, x: number, y: number, i: number): void {
  p.rect(x - 66, y - 176, 132, 10, '#dfe6e8', 5); for (const s of [-62, -31, 0, 31, 62]) p.line([[x + s, y - 172], [x + s, y - 100]], '#b4c0c4', s === -62 || s === 62 ? 9 : 5);
  p.rect(x - 56, y - 128, 112, 80, '#ffffff', 10).rect(x - 50, y - 120, 100, 60, '#eef3f3', 12);
  // The locker: a card, a clock, some grapes
  if (i === 4) return;
  p.rect(x + 76, 292, 52, 70, '#a9845a', 3).rect(x + 81, 300, 42, 24, '#c39a68', 2).rect(x + 81, 330, 42, 24, '#c39a68', 2);
  if (i % 2) { for (let g = 0; g < 7; g++) p.ell(x + 90 + (g % 4) * 8, 286 - Math.floor(g / 4) * 7, 5, 5, '#6a3f7a'); } else p.rect(x + 86, 268, 18, 24, '#e8b04a', 2).line([[x + 112, 292], [x + 112, 276]], '#4f8a43', 3).ell(x + 112, 272, 7, 7, ['#d8435f', '#e9b23a'][i % 2]!);
  // A lamp over the bed that is calling
  const calling = e.sim.people.some((q) => q.spot === i && q.state === 'waiting');
  p.ell(x, y - 206, 11, 11, INK).ell(x, y - 206, 8, 8, calling ? (Math.sin(e.t * 8) > 0 ? '#ff7a4a' : '#c4453a') : '#8f9ca2');
  if (calling) p.fade(0.25, () => p.ell(x, y - 206, 26, 26, '#ff7a4a'));
}
function bedFront(p: Pen, e: Env, x: number, y: number, i: number): void {
  const sleeper = e.sim.people.find((q) => q.spot === i); const warm = sleeper?.given.includes('bottle');
  p.rect(x - 74, y + 34, 148, 12, 'rgba(0,0,0,0.18)', 6).line([[x - 62, y - 6], [x - 62, y + 40]], '#b4c0c4', 9).line([[x + 62, y - 6], [x + 62, y + 40]], '#b4c0c4', 9);
  p.rect(x - 66, y - 62, 132, 86, '#a9bcc6', 14).rect(x - 62, y - 60, 124, 80, ['#7fa3c0', '#c49a9a', '#8fb39a', '#b9a77a', '#c4756a'][i]!, 12).rect(x - 64, y - 66, 128, 22, '#fbfbf8', 9);
  for (const k of [-34, 0, 34]) p.line([[x + k, y - 40], [x + k, y + 14]], 'rgba(255,255,255,0.35)', 5);
  if (warm) p.ell(x, y - 8, 28, 15, 'rgba(255,160,90,0.45)');
  p.ell(x - 20, y + 4, 20, 13, 'rgba(255,255,255,0.18)').ell(x + 22, y + 4, 20, 13, 'rgba(255,255,255,0.18)').rect(x - 68, y + 14, 136, 9, '#dfe6e8', 5);
  p.rect(x - 16, y + 16, 32, 26, '#8a6a45', 2).rect(x - 12, y + 20, 24, 20, '#fbf8ee').line([[x - 8, y + 34], [x - 2, y + 26], [x + 3, y + 32], [x + 9, y + 24]], '#c5352c', 2.5);
}

const library: Room = {
  back(p, e) {
    const wood = by(e, '#6e4526', '#7d5230', '#8a6238', '#a27a4a');
    wall(p, e, by(e, '#5f6f58', '#7a6a42', '#5a6a78', '#7a8590'), shadeColor(wood, 0.85), shadeColor(wood, 0.6), 240);
    boards(p, e, by(e, '#7a5434', '#80603a', '#6f5a44', '#94785a'));
    p.rect(120, 48, 580, 312, shadeColor(wood, 0.6), 4);
    const spines = ['#8e2f2b', '#2f5a6f', '#3f6a45', '#b8863a', '#5a3f6a', '#7a5a3a', '#c9bfa4'];
    for (let r = 0; r < 4; r++) {
      const y = 116 + r * 78; p.rect(130, y - 62, 560, 62, shadeColor(wood, 0.42));
      for (let i = 0, x = 134; x < 676; i++) { const w = 11 + Math.floor(dab(r * 50 + i, 3) * 13); const h = 40 + 18 * dab(r * 50 + i, 4); const gap = (r === 2 && ((x > 250 && x < 344) || (x > 480 && x < 580))) || (r === 1 && x > 590); if (!gap) p.rect(x, y - h, w - 1.5, h, spines[Math.floor(dab(r * 50 + i, 5) * 7)]!, 1.5).rect(x + 2, y - h + 8, w - 5.5, 3, 'rgba(255,240,200,0.55)'); x += w; }
      shelf(p, 122, y, 576, wood);
    }
    row(p, 'history', 300, 272, 3, 30, 46); row(p, 'globe', 530, 272, 2, 48, 50); drawGood(p, 'globe', 640, 194, 50);
    windowOnStreet(p, e, 756, 60, 330, 170, wood, true);
    p.ell(1010, 104, 24, 24, '#f7f2d8').ell(1002, 98, 21, 21, 'rgba(26,36,64,0.15)');
    // Tonight, and the morning it is all for: the clock
    wallClock(p, e, 1190, 128, 48, shadeColor(wood, 1.2));
    // The science bench and the forbidden gas ring
    counter(p, 760, 460, 318, 406, shadeColor(wood, 1.1), '#3a3f42', 4);
    const f = station(e, 'flask'); const bub = f.level > 0 ? 1 : 0.35;
    p.line([[826, 314], [826, 214]], '#5a656c', 6).line([[826, 246], [866, 246]], '#5a656c', 5).rect(806, 310, 48, 7, '#5a656c', 3); drawGood(p, 'flask', 866, 312, 70, { full: 0.55 }); for (let i = 0; i < 4; i++) { const k = (e.t * 0.9 + i / 4) % 1; p.fade(bub * (1 - k), () => p.ell(866 + Math.sin(i * 3 + e.t * 3) * 8, 244 - k * 44, 4 + 6 * k, 4 + 6 * k, '#9fe0b0')); }
    for (const [i, c] of ['#c4453a', '#3f86c0', '#e0b43a'].entries()) p.rect(912 + i * 22, 270, 11, 42, 'rgba(224,240,244,0.8)', 5).rect(913 + i * 22, 288 - i * 5, 9, 23 + i * 5, c, 4); p.rect(904, 292, 74, 6, '#8a5a30');
    const c = cooking(station(e, 'cocoa')); const x = 1110;
    p.rect(x - 32, 304, 64, 12, '#4a5054', 3).line([[x - 24, 304], [x - 24, 290]], '#4a5054', 5).line([[x + 24, 304], [x + 24, 290]], '#4a5054', 5); if (c.on || c.ready) flames(p, e, x, 304, 36, 4, 9);
    if (c.ready) ready(p, e, x, 262);
    p.blob([[x - 36, 292], [x - 32, 244], [x + 32, 244], [x + 36, 292]], '#7f898d').rect(x + 28, 256, 52, 9, '#4a3222', 4).ell(x, 254, 28, 7, c.on || c.ready || c.ruined ? '#5a3018' : '#a9b2b5');
    if (c.on || c.ready) steam(p, e, x, 246, 0.4 + c.done * 0.4 + c.risk, '#ffffff', 1 + c.risk);
    if (c.risk > 0.3 || c.ruined) p.blob([[x - 38, 268], [x - 30, 236 - 10 * c.risk], [x + 30, 236 - 10 * c.risk], [x + 38, 268], [x + 20, c.ruined ? 306 : 262], [x - 24, c.ruined ? 310 : 260]], '#7a4526');
    row(p, 'cocoa', 1184, 312, 2, 34, 34); if (c.ready) drawGood(p, 'cocoa', x, 246 + hop(e, true), 46);
    // The meter, with its slot
    p.rect(1324, 176, 92, 132, '#23282b', 8).rect(1330, 182, 80, 120, e.sim.dark ? '#6b2a24' : '#4a5a52', 6).ell(1370, 218, 26, 26, '#f4eedc').line([[1370, 218], [1370 + Math.cos(-2.6 + e.t * 0.4) * 20, 218 + Math.sin(-2.6 + e.t * 0.4) * 20]], '#c5352c', 4).rect(1352, 262, 36, 10, INK, 3).ell(1400, 286, 6, 6, e.sim.dark ? (Math.sin(e.t * 9) > 0 ? '#ff5a3c' : '#7a2a20') : '#5bd08a').line([[1370, 176], [1370, e.y0]], '#23282b', 7);
    door(p, e, 1500, shadeColor(wood, 1.15), '#8fa0a4', 0);
  },
  things: (e) => LIBRARY_TABLES.flatMap(([x, y], i) => [
    { y: y - 10, draw: (p: Pen) => chair(p, x - 66, y - 10, '#8a5a30') },
    { y: y + 14, draw: (p: Pen) => {
      p.ell(x, y + 16, 66, 14, 'rgba(0,0,0,0.22)').line([[x - 50, y - 50], [x - 50, y + 12]], '#5e3b1d', 9).line([[x + 50, y - 50], [x + 50, y + 12]], '#5e3b1d', 9);
      p.poly([[x - 66, y - 82], [x + 66, y - 82], [x + 78, y - 50], [x - 78, y - 50]], '#a9743f').rect(x - 78, y - 51, 156, 13, '#7a4f28', 3);
      p.poly([[x - 52, y - 74], [x - 22, y - 77], [x - 22, y - 58], [x - 56, y - 56]], '#fbf6e6').poly([[x - 21, y - 77], [x + 10, y - 74], [x + 14, y - 56], [x - 21, y - 58]], '#efe7d0').line([[x - 48, y - 68], [x - 28, y - 70]], '#9a9384', 2).line([[x - 16, y - 70], [x + 6, y - 68]], '#9a9384', 2).line([[x - 50, y - 62], [x - 28, y - 64]], '#9a9384', 2);
      // A green lamp each
      p.rect(x + 34, y - 70, 24, 5, '#c9a24a', 2).line([[x + 46, y - 68], [x + 46, y - 102]], '#c9a24a', 4).blob([[x + 18, y - 96], [x + 24, y - 122], [x + 68, y - 122], [x + 74, y - 96]], e.sim.dark ? '#24443a' : '#3f9a6a');
      if (!e.sim.dark) p.fade(0.3, () => p.poly([[x + 24, y - 98], [x + 68, y - 98], [x + 84, y - 52], [x - 8, y - 52]], '#ffe9a8'));
      const crumpled = Math.min(4, i + 1); for (let k = 0; k < crumpled; k++) p.ell(x - 60 + k * 37 + (i * 13) % 20, y + 24 + (k % 2) * 8, 8, 6, '#efe7d0');
    } },
  ]),
  front(p, e) {
    if (!e.sim.dark) return;
    // Only what your torch can reach.
    const c = p.ctx; const you = e.sim.player; const gx = p.X(you.x); const gy = p.Y(you.y - 70);
    const g = c.createRadialGradient(gx, gy, 60 * p.s, gx, gy, 330 * p.s);
    g.addColorStop(0, 'rgba(6,8,20,0)'); g.addColorStop(0.55, 'rgba(6,8,20,0.62)'); g.addColorStop(1, 'rgba(6,8,20,0.86)');
    c.fillStyle = g; c.fillRect(p.X(e.x0), p.Y(e.y0), (e.x1 - e.x0) * p.s, (e.y1 - e.y0) * p.s);
    // The meter's red eye is the way home.
    p.fade(0.5 + 0.4 * Math.sin(e.t * 9), () => p.ell(1400, 286, 16, 16, '#ff5a3c'));
  },
};

const field: Room = {
  back(p, e) {
    const sky = p.ctx.createLinearGradient(0, p.Y(e.y0), 0, p.Y(260)); sky.addColorStop(0, '#7fb8d8'); sky.addColorStop(1, '#dbeef0'); p.ctx.fillStyle = sky; p.ctx.fillRect(p.X(e.x0), p.Y(e.y0), (e.x1 - e.x0) * p.s, (300 - e.y0) * p.s);
    for (let i = 0; i < 4; i++) { const x = e.x0 + ((i * 480 + e.t * 9) % (e.x1 - e.x0 + 300)) - 150; const y = 56 + (i % 2) * 44; p.ell(x, y, 70, 22, '#ffffff').ell(x - 34, y + 6, 40, 17, '#ffffff').ell(x + 30, y - 12, 38, 22, '#ffffff'); }
    p.blob([[e.x0 - 60, 300], [e.x0 + 200, 150], [700, 230], [1100, 150], [e.x1 + 60, 190], [e.x1 + 60, 330], [e.x0 - 60, 330]], '#8fb87a');
    // The school
    const brick = byCity(e.city, { london: '#a8634a', new_york: '#9c5a44', berlin: '#a8634a' });
    p.rect(980, 96, 420, 170, brick).rect(980, 86, 420, 14, '#e6dcc4').poly([[1130, 90], [1190, 40], [1250, 90]], shadeColor(brick, 0.8)).rect(1180, 14, 5, 30, '#f4eedc').poly([[1185, 16], [1185 + 34, 20 + 3 * Math.sin(e.t * 6)], [1185, 32]], '#c5352c');
    for (let r = 0; r < 2; r++) for (let i = 0; i < 9; i++) p.rect(998 + i * 44, 116 + r * 66, 28, 42, '#f4eedc').rect(1001 + i * 44, 119 + r * 66, 22, 36, '#8fb4c0').rect(998 + i * 44, 136 + r * 66, 28, 3, '#f4eedc');
    p.rect(e.x0, 256, e.x1 - e.x0, e.y1 - 256, '#79b356');
    for (let i = 0; i < 8; i++) if (i % 2) p.rect(e.x0, 256 + i * 62, e.x1 - e.x0, 62, '#84bd60');
    // Mums, dads and the headmaster on benches, all of them with opinions
    for (let i = 0; i < 15; i++) {
      const x = 60 + i * 106; const up = Math.abs(Math.sin(e.t * (e.sim.act === 3 ? 9 : 3.4) + i * 1.7)) * (e.sim.act === 3 ? 11 : 4); const tone = ['#f0cda8', '#8a5634', '#d4a373', '#5c3620', '#e8c19b'][(i * 3) % 5]!; const c = ['#b5476a', '#4a6a8a', '#d9a43c', '#5f7f4a', '#8a5a3a'][(i * 2) % 5]!;
      if (i % 5 === 0) p.rect(x - 40, 282, 500, 9, '#8a5a30', 3);
      p.rect(x - 17, 246 - up, 34, 40, c, 12).ell(x, 232 - up, 14, 15, tone);
      if (e.year < 1975 && i % 3 === 0) p.ell(x, 221 - up, 20, 5, INK).rect(x - 11, 206 - up, 22, 15, INK, 4); else p.ell(x, 224 - up, 15, 9, ['#2b1c12', '#6b4423', '#c9a35e', '#8a8a8a'][i % 4]!);
      if ((i + Math.floor(e.t * 2)) % 4 === 0) p.line([[x + 14, 256 - up], [x + 24, 228 - up]], tone, 6).line([[x - 14, 256 - up], [x - 24, 228 - up]], tone, 6);
    }
    // Bunting
    p.line([[e.x0, 190], [400, 214], [800, 190], [1200, 214], [e.x1, 190]], '#f4eedc', 3);
    for (let i = 0; i < 34; i++) { const x = e.x0 + ((i + 0.5) * (e.x1 - e.x0)) / 34; const y = 202 + 12 * Math.sin(((x - 0) / 400) * Math.PI - 1.57); p.poly([[x - 13, y], [x + 13, y], [x + 4 * Math.sin(e.t * 4 + i), y + 26]], ['#c5352c', '#f4eedc', '#2f6f9f', '#e8b73a'][i % 4]!); }
    // White lanes that run off to the tape
    for (let i = 0; i < 6; i++) p.line([[e.x0, 556 + i * 62], [e.x1, 556 + i * 62]], 'rgba(255,255,255,0.75)', 4);
    p.line([[200, 552], [170, 872]], 'rgba(255,255,255,0.85)', 7);
    for (const s of [0, 1]) p.line([[1500 + s * 60, 470 + s * 190], [1500 + s * 60, 560 + s * 300]], '#c5352c', 9); p.line([[1500, 500], [1560, 700]], '#fbf8ee', 5);
    counter(p, 190, 1050, 326, 408, '#fbf8ee', '#e9e2cc', 1);
    p.poly([[178, 336], [1252, 336], [1252, 374], ...Array.from({ length: 18 }, (_, i) => [1252 - (i + 0.5) * 59.6, i % 2 ? 374 : 390] as const), [178, 374]], '#3f7fc0');
    for (let i = 0; i < 9; i++) p.poly([[200 + i * 119, 336], [256 + i * 119, 336], [256 + i * 119, 376], [200 + i * 119, 376]], '#fbf8ee');
    p.rect(238, 292, 124, 34, '#8a5a30', 4); for (let i = 0; i < 5; i++) drawGood(p, 'baton', 258 + i * 21, 306, 42);
    row(p, 'sack', 560, 328, 3, 62, 66);
    const j = cooking(station(e, 'squash')); const x = 840;
    p.rect(x - 70, 224, 60, 96, '#c9ced2', 10).rect(x - 64, 232, 48, 60, '#f08a24', 6).rect(x - 14, 280, 22, 8, '#5a656c', 3).ell(x + 8, 282, 6, 8, '#c5352c');
    if (j.ready) ready(p, e, x + 18, 294);
    const level = j.on ? j.done : j.ready ? 1 + j.risk * 0.1 : j.ruined ? 1.1 : 0.04; drawGood(p, 'squash', x + 18, 322 + hop(e, j.ready && j.risk < 0.4), 58, { full: level });
    if (j.on || j.risk > 0.1) p.line([[x + 8, 288], [x + 10, 312]], '#f08a24', 5); if (j.risk > 0.2 || j.ruined) p.ell(x + 18, 322, 40 + 34 * (j.ruined ? 1 : j.risk), 9, '#f0a24a').line([[x + 40, 324], [x + 44, 324 + 60 * (j.ruined ? 1 : j.risk)]], '#f0a24a', 9);
    row(p, 'squash', x + 86, 320, 2, 34, 34);
    const b = station(e, 'ball'); const push = b.level > 0 ? Math.abs(Math.sin(e.t * 12)) * 20 : 0;
    p.rect(1084, 270 + 8, 22, 46, '#c5352c', 4).line([[1095, 278], [1095, 256 + push]], '#8f979b', 6).line([[1078, 254 + push], [1112, 254 + push]], INK, 8).bend([1106, 316], [1140, 330], [1150, 312], INK, 4); drawGood(p, 'ball', 1160, 326, 60, { full: b.level > 0 ? b.level : 0.25 }); row(p, 'ball', 1212, 326, 1, 0, 44);
    p.rect(66, 250, 12, 170, '#8a5a30').rect(30, 236, 86, 90, '#8a5a30', 4); wallClock(p, e, 73, 280, 36, '#c5352c');
  },
  things: () => [],
};

const backstage: Room = {
  back(p, e) {
    bricks(p, e, by(e, '#7a4a3a', '#6b4434', '#5a4650', '#4a4a52'));
    boards(p, e, '#3f3a3c');
    p.rect(e.x0, 60, e.x1 - e.x0, 14, '#8f979b', 4).rect(e.x0, 92, e.x1 - e.x0, 8, '#5a656c', 3);
    for (let i = 0; i < 6; i++) p.rect(120 + i * 210, 54, 20, 26, '#3a3f45', 3);
    // The stage itself, through the gap: light, noise and a great many people
    const c = p.ctx; const beat = e.sim.act === 3 ? 7 : 3.2;
    p.rect(1290, 0, e.x1 - 1290, 470, '#120c1c');
    for (let i = 0; i < 5; i++) { const a = Math.sin(e.t * 0.9 + i * 1.3) * 0.5; p.fade(0.2 + 0.1 * Math.sin(e.t * beat + i), () => p.poly([[1320 + i * 62, 0], [1336 + i * 62, 0], [1370 + i * 62 + a * 220, 420], [1270 + i * 62 + a * 220, 420]], ['#ff4fa3', '#3fd0d4', '#f5c542', '#7a4fff', '#ff7a4a'][i]!)); }
    for (let r = 0; r < 4; r++) for (let i = 0; i < 13; i++) { const x = 1296 + i * 27 + (r % 2) * 13; const y = 290 + r * 34 - Math.abs(Math.sin(e.t * beat + i * 0.9 + r)) * 9; p.ell(x, y, 11, 12, shadeColor('#3a2f52', 0.5 + r * 0.16)).rect(x - 13, y + 9, 26, 40, shadeColor('#3a2f52', 0.45 + r * 0.16), 8); if ((i * 3 + r) % 4 === 0) p.line([[x + 9, y + 12], [x + 13, y - 18]], shadeColor('#3a2f52', 0.6 + r * 0.16), 6).ell(x + 13, y - 24, 4, 6, e.year < 2005 ? '#ffd98a' : '#cfe8ff'); }
    p.rect(1290, 404, e.x1 - 1290, 66, '#1d1626').rect(1290, 400, e.x1 - 1290, 8, '#e8b13c');
    const g = c.createLinearGradient(p.X(1290), 0, p.X(1050), 0); g.addColorStop(0, 'rgba(255,120,190,0.28)'); g.addColorStop(1, 'rgba(255,120,190,0)'); c.fillStyle = g; c.fillRect(p.X(1050), p.Y(e.y0), 240 * p.s, (e.y1 - e.y0) * p.s);
    for (let i = 0; i < 5; i++) { const sway = Math.sin(e.t * 1.3 + i) * 4; p.blob([[1216 + i * 19 + sway, -40], [1240 + i * 19, -40], [1244 + i * 19 + sway, 420], [1212 + i * 19 + sway, 420]], i % 2 ? '#a3243a' : '#7f1a2c'); }
    // Stage door
    door(p, e, 90, '#4a5a48', '#2f3a34', doorway(e, 90, 440)); p.rect(48, 52, 84, 30, '#1f3a2a', 4).poly([[72, 60], [90, 60], [90, 54], [106, 67], [90, 80], [90, 74], [72, 74]], '#7fe0a0');
    wallClock(p, e, 200, 150, 38, '#8f979b');
    // Guitars on stands, the tuner, amps
    const s = station(e, 'guitar'); p.rect(262, 250, 150, 112, '#1c1c20', 8).rect(272, 278, 130, 76, '#3a3a40', 4); for (let i = 0; i < 6; i++) p.ell(284 + i * 21, 264, 6, 6, '#d9c98a'); for (let i = 0; i < 40; i++) p.ell(280 + (i % 10) * 13, 288 + Math.floor(i / 10) * 17, 2.4, 2.4, '#5a5a62');
    drawGood(p, 'guitar', 300, 258, 96, { full: s.level > 0 ? 1 : 0.9 }); drawGood(p, 'guitar', 372, 258, 96, { full: 0.2 });
    // Clothes rail and the press
    const j = cooking(station(e, 'jacket')); p.line([[456, 160], [456, 356]], '#8f979b', 6).line([[560, 160], [560, 356]], '#8f979b', 6).line([[448, 164], [568, 164]], '#c9ced2', 7);
    for (const [i, col] of ['#8f43ad', '#d9a43c', '#c5352c', '#3f86c0'].entries()) p.poly([[466 + i * 24, 176], [490 + i * 24, 176], [496 + i * 24, 290], [462 + i * 24, 290]], shadeColor(col, 0.7)).poly([[468 + i * 24, 178], [488 + i * 24, 178], [492 + i * 24, 286], [466 + i * 24, 286]], col).line([[478 + i * 24, 164], [478 + i * 24, 178]], '#c9ced2', 3);
    const x = 640; p.poly([[x - 64, 300], [x + 84, 300], [x + 104, 312], [x - 74, 312]], '#dfe4e4').line([[x - 40, 312], [x + 30, 372]], '#8f979b', 7).line([[x + 50, 312], [x - 20, 372]], '#8f979b', 7);
    if (j.ready) ready(p, e, x, 276);
    const slide = j.on ? Math.sin(e.t * 4) * 34 : 60; if (j.on || j.ready) { p.poly([[x - 50, 300], [x - 34, 284], [x + 34, 284], [x + 50, 300]], '#8f43ad'); if (j.ready) drawGood(p, 'jacket', x, 300 + hop(e, true), 84); }
    if (j.ruined) { p.poly([[x - 50, 300], [x - 34, 284], [x + 34, 284], [x + 50, 300]], '#4a2a52').poly([[x - 12, 298], [x, 284], [x + 12, 298]], '#15100e'); steam(p, e, x, 282, 1, '#3a3532', 2); }
    p.poly([[x + slide - 24, 296], [x + slide + 22, 296], [x + slide + 14, 278], [x + slide - 12, 276]], '#c9ced2').line([[x + slide - 10, 268], [x + slide + 16, 268]], INK, 9); steam(p, e, x + slide, 276, j.on ? 0.9 : 0.4 * j.risk, j.risk > 0.3 ? '#6b6560' : '#ffffff', 1 + j.risk);
    // Mirror with bulbs, towels, sticks
    p.rect(744, 128, 214, 160, '#3a2a20', 8).rect(764, 148, 174, 120, '#a9c4cc', 3).poly([[790, 148], [840, 148], [800, 268], [764, 268]], 'rgba(255,255,255,0.3)'); for (let i = 0; i < 8; i++) for (const y of [138, 278]) p.fade(0.35, () => p.ell(762 + i * 26, y, 13, 13, '#ffe9a8')).ell(762 + i * 26, y, 6, 6, '#fff6d8');
    p.rect(744, 324, 214, 38, '#5e3b1d', 4).rect(736, 314, 230, 14, '#8a5a30', 4); row(p, 'towel', 800, 316, 1, 0, 66); drawGood(p, 'towel', 800, 292, 62); drawGood(p, 'towel', 884, 316, 66); p.rect(930, 292, 13, 22, '#e35d9a', 3).rect(946, 298, 11, 16, '#f5c542', 3);
    p.ell(1080, 306, 58, 50, '#5a1f28').ell(1080, 302, 58, 50, '#c5352c').ell(1080, 302, 47, 40, '#f4eedc').ell(1080, 302, 15, 13, '#c5352c').ell(1010, 268, 32, 9, '#8a5a12').ell(1010, 265, 32, 9, '#e8c04a').line([[1010, 268], [1010, 356]], '#8f979b', 5).ell(1148, 280, 28, 16, '#5a1f28').ell(1148, 274, 28, 11, '#f4eedc'); drawGood(p, 'sticks', 1080, 262, 58); drawGood(p, 'sticks', 1038, 330, 48);
  },
  things: () => [
    { y: 480, draw: (p) => { p.rect(1190, 400, 100, 76, '#23262b', 5).rect(1190, 400, 100, 8, '#8f979b').rect(1190, 434, 100, 5, '#8f979b').ell(1206, 480, 7, 7, INK).ell(1274, 480, 7, 7, INK); } },
    { y: 884, draw: (p) => { p.rect(60, 780, 170, 100, '#23262b', 6).rect(60, 780, 170, 9, '#8f979b').rect(60, 824, 170, 6, '#8f979b').rect(126, 822, 38, 14, '#c9ced2', 3).ell(80, 884, 9, 9, INK).ell(208, 884, 9, 9, INK).bend([230, 860], [320, 890], [420, 872], INK, 7); } },
  ],
};

const studio: Room = {
  back(p, e) {
    p.rect(e.x0, e.y0, e.x1 - e.x0, HORIZON - e.y0, '#33363c'); for (let i = 0; i < 14; i++) p.rect(e.x0 + i * 130, e.y0, 124, HORIZON - e.y0, i % 2 ? '#383b42' : '#35383f');
    p.rect(e.x0, HORIZON, e.x1 - e.x0, e.y1 - HORIZON, '#5a5d63').rect(e.x0, HORIZON, e.x1 - e.x0, 12, 'rgba(0,0,0,0.3)');
    flat(p, e);
    // Lamps on the grid
    p.rect(e.x0, 44, e.x1 - e.x0, 10, '#17191d'); const live = e.sim.take.phase === 'rolling';
    for (let i = 0; i < 4; i++) { const x = 790 + i * 170; p.line([[x, 50], [x, 70]], '#17191d', 7).poly([[x - 24, 64], [x + 24, 64], [x + 32, 104], [x - 32, 104]], '#17191d').ell(x, 104, 30, 8, '#fff3c4'); p.fade(live ? 0.26 : 0.12, () => p.poly([[x - 28, 106], [x + 28, 106], [x + 130, 620], [x - 130, 620]], '#fff3c4')); }
    p.rect(690, 62, 64, 30, live ? '#d8332a' : '#4a2420', 6).ell(722, 77, 9, 9, live ? '#ffd9c8' : '#7a3a32');
    wallClock(p, e, 90, 150, 40, '#c9ced2');
    // Prop shelves
    p.rect(150, 96, 330, 266, '#4f3a26', 4).rect(160, 106, 310, 246, '#2f2318'); shelf(p, 154, 206, 322, '#a9743f'); shelf(p, 154, 330, 322, '#a9743f'); p.rect(310, 100, 10, 256, '#a9743f');
    row(p, 'phone', 232, 330, 2, 70, 66); row(p, 'bouquet', 398, 330, 2, 66, 76); p.ell(200, 186, 24, 17, '#d9b04a').rect(190, 150, 20, 26, '#d9b04a', 5).ell(268, 176, 26, 26, '#e8e2d2').ell(260, 174, 6, 8, INK).ell(277, 174, 6, 8, INK).rect(260, 192, 17, 6, INK); p.line([[340, 204], [380, 118]], '#c9ced2', 7).line([[334, 190], [354, 200]], '#d9b04a', 7).rect(400, 150, 50, 54, '#3f7f9c', 4).ell(425, 176, 15, 15, '#f4eedc');
    // The dressing room
    const out = !e.sim.people.some((q) => q.kind === 'star' && q.spot === 3); const inside = e.sim.act > 1 && !out;
    p.rect(516, 92, 150, 270, '#5a2a34', 4); if (out) p.rect(526, 102, 130, 258, '#8f3f50', 3).rect(540, 118, 102, 100, '#7a3242', 3).rect(540, 232, 102, 110, '#7a3242', 3).ell(640, 246, 6, 6, '#e2c25a'); else p.rect(526, 102, 130, 258, '#f0c9a0').rect(536, 112, 110, 84, '#cfe0e2', 4).rect(526, 330, 130, 30, '#a3243a');
    const shake = inside ? Math.sin(e.t * 20) * (Math.sin(e.t * 2) > 0.6 ? 2 : 0) : 0; p.poly(Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * 6.283 - 1.57; const r = i % 2 ? 13 : 30; return [591 + shake + Math.cos(a) * r, 70 + Math.sin(a) * r * 0.95] as const; }), '#f5c542');
  },
  things(e) {
    const w = cooking(station(e, 'wig')); const tea = station(e, 'tea');
    return [
      { y: 672, draw: (p) => {
        p.rect(56, 596, 128, 78, '#a9743f', 4).rect(48, 588, 144, 14, '#d8b27c', 4); if (w.ready) ready(p, e, 120, 536);
        // A wig block under a salon dryer
        p.rect(112, 566, 16, 24, '#e8dcc0').ell(120, 548, 24, 28, '#e8dcc0'); if (w.ruined) { for (let i = 0; i < 12; i++) p.line([[120, 540], [120 + Math.cos(i * 0.54) * 52, 540 - Math.sin(i * 0.54) * 58 + Math.sin(e.t * 9 + i) * 3]], '#4a2f12', 8); steam(p, e, 120, 490, 1, '#3a3532', 2); } else drawGood(p, 'wig', 120, 580 + hop(e, w.ready), 64 + (w.risk > 0.2 ? 26 * w.risk : 0));
        p.line([[176, 590], [176, 480], [140, 470]], '#8f979b', 7).blob([[78, 520], [84, 452], [156, 452], [162, 520]], w.on ? '#ff9a6a' : '#e58fb0').ell(120, 516, 40, 8, w.on || w.ready ? '#ffcf9a' : '#8a4a62'); if (w.on || w.ready) steam(p, e, 120, 458, 0.5 + w.risk, w.risk > 0.3 ? '#6b6560' : '#ffffff', 1 + w.risk);
      } },
      { y: 852, draw: (p) => { p.rect(104, 846, 166, 9, 'rgba(0,0,0,0.25)', 5).rect(110, 786, 154, 8, '#8f979b').line([[118, 776], [118, 848]], '#8f979b', 6).line([[256, 776], [256, 848]], '#8f979b', 6).rect(98, 764, 178, 13, '#c9ced2', 4).ell(118, 850, 7, 7, INK).ell(256, 850, 7, 7, INK);
        p.blob([[126, 768], [120, 690], [186, 690], [180, 768]], '#7f898d').blob([[130, 764], [125, 695], [181, 695], [176, 764]], '#cfd6d8').ell(153, 698, 18, 5, '#a9b2b5').rect(178, 734, 18, 8, '#c9a24a', 3); steam(p, e, 153, 688, 0.6); if (tea.level > 0) p.line([[194, 742], [194, 760]], '#a8622c', 5); for (let i = 0; i < 3; i++) p.rect(222 + i * 3, 748 - i * 12, 34, 13, '#f5f1e6', 5); } },
      // The camera, the director's chair and the boom
      { y: 866, draw: (p) => { const roll = e.sim.take.phase === 'rolling' ? 4 : 0; const pan = Math.sin(e.t * 0.7) * 5; p.ell(1075, 864, 92, 16, 'rgba(0,0,0,0.3)').poly([[1040, 860], [1110, 860], [1092, 770], [1058, 770]], '#23262b').rect(1006 + pan, 684 - roll, 140, 84, '#17191d', 8).rect(1012 + pan, 690 - roll, 128, 72, by(e, '#6b7a72', '#8a9096', '#3a3f45', '#23262b'), 6).ell(1036 + pan, 672 - roll, 26, 26, '#17191d').ell(1092 + pan, 672 - roll, 26, 26, '#17191d'); for (const x of [1036, 1092]) for (let i = 0; i < 3; i++) p.ell(x + pan + Math.cos(e.t * (roll ? 5 : 1) + i * 2.1) * 13, 672 - roll + Math.sin(e.t * (roll ? 5 : 1) + i * 2.1) * 13, 5, 5, '#5a656c'); p.ell(1076 + pan, 722 - roll, 24, 24, '#0c0e11').ell(1076 + pan, 722 - roll, 15, 15, '#2f4a6a').ell(1130 + pan, 698 - roll, 5, 5, roll ? '#ff4a3c' : '#5a2a24'); } },
      { y: 850, draw: (p) => { p.line([[574, 850], [650, 760]], '#5e3b1d', 8).line([[650, 850], [574, 760]], '#5e3b1d', 8).rect(566, 752, 94, 16, '#23262b', 4).line([[574, 756], [570, 672]], '#5e3b1d', 7).line([[652, 756], [656, 672]], '#5e3b1d', 7); } },
    ];
  },
};
/** Painted scenery: a new one for every take, still settling as it lands. */
function flat(p: Pen, e: Env): void {
  const take = e.sim.take; const set = setOf(take.n || 1); const fresh = take.phase === 'set' ? Math.max(0, 1 - take.t / 420) : take.phase === 'reset' && take.n > 0 ? take.t / 420 : 0; const dy = -fresh * fresh * 460; const x0 = 690; const x1 = 1540;
  const c = p.ctx; c.save(); c.beginPath(); c.rect(p.X(x0 - 12), p.Y(112), (x1 - x0 + 24) * p.s, 268 * p.s); c.clip();
  const q = p.at(0, dy); q.rect(x0 - 10, 110, x1 - x0 + 20, 262, '#8a6238');
  if (set === 'parlour') { q.rect(x0, 118, 850, 246, '#7a9a8a'); for (let i = 0; i < 18; i++) q.rect(x0 + 8 + i * 47, 118, 12, 246, '#8aa898'); q.rect(x0, 300, 850, 64, '#6b4a2b').rect(820, 150, 120, 110, '#f4eedc', 4).rect(828, 158, 104, 94, '#a9cfe0').rect(876, 158, 8, 94, '#f4eedc').rect(1230, 190, 170, 174, '#5a3a2a', 4).rect(1262, 246, 106, 118, '#1c1512', 14).rect(1220, 180, 190, 16, '#a9743f', 3); flames(q, e, 1315, 362, 70, 4, 24); q.ell(1085, 176, 44, 36, '#c9a24a').ell(1085, 176, 34, 27, '#5a6b5a').ell(1085, 176, 12, 15, '#e8c19b'); } else if (set === 'western') { q.rect(x0, 118, 850, 246, '#f0b060').ell(1300, 190, 46, 46, '#ffe9a8').blob([[x0, 330], [820, 210], [960, 210], [1060, 320]], '#b8623a').blob([[1040, 330], [1130, 190], [1240, 190], [1330, 330]], '#a3522f').rect(x0, 316, 850, 50, '#d9954a'); for (const [x, h] of [[790, 110], [1420, 130]] as const) q.line([[x, 350], [x, 350 - h]], '#4f7a45', 24).line([[x, 350 - h * 0.5], [x - 34, 350 - h * 0.5], [x - 34, 350 - h * 0.8]], '#4f7a45', 15).line([[x, 350 - h * 0.35], [x + 32, 350 - h * 0.35], [x + 32, 350 - h * 0.62]], '#4f7a45', 15); q.rect(1000, 232, 150, 132, '#8a5a30').poly([[986, 232], [1164, 232], [1150, 206], [1000, 206]], '#5e3b1d').rect(1050, 290, 24, 74, '#3a2412').rect(1076, 290, 24, 74, '#3a2412'); } else if (set === 'palace') { q.rect(x0, 118, 850, 246, '#5a2f5a'); for (let i = 0; i < 6; i++) q.rect(726 + i * 146, 118, 36, 246, '#e6dcc4').rect(716 + i * 146, 118, 56, 16, '#c9a24a').rect(716 + i * 146, 350, 56, 14, '#c9a24a'); for (let i = 0; i < 5; i++) q.poly([[774 + i * 146, 118], [862 + i * 146, 118], [818 + i * 146, 210]], '#a3243a').ell(818 + i * 146, 210, 7, 7, '#e8c04a'); q.rect(1046, 214, 90, 150, '#c9a24a', 8).rect(1056, 226, 70, 138, '#a3243a', 6); } else { q.rect(x0, 118, 850, 246, '#1c2440'); for (let i = 0; i < 60; i++) q.fade(0.5 + 0.5 * Math.sin(e.t * 3 + i), () => q.ell(x0 + dab(i, 1) * 850, 124 + dab(i, 2) * 180, 2.4, 2.4, '#fff6d8')); q.ell(1330, 190, 52, 52, '#d98a5a').ring(1330, 194, 84, 17, '#f0d6a8', 8).rect(x0, 306, 850, 60, '#7f8c98'); for (let i = 0; i < 26; i++) q.ell(712 + i * 32, 328, 7, 7, ['#e0483e', '#f0c23a', '#5bd08a', '#5fb2dd'][(i + Math.floor(e.t * 3)) % 4]!); q.rect(x0, 344, 850, 8, '#4a5560'); }
  c.restore();
  // Their marks, in tape
  for (const [x, y] of [[840, 524], [1080, 564], [1330, 524]] as const) p.line([[x - 24, y - 8], [x + 24, y + 8]], '#f5c542', 6).line([[x + 24, y - 8], [x - 24, y + 8]], '#f5c542', 6);
}

const creator: Room = {
  back(p, e) {
    wall(p, e, '#b9a9d9', '#a898cc', '#f4f0fa', 330);
    boards(p, e, '#c9a57a');
    const day = 1 - Math.min(1, e.sim.ms / e.sim.durationMs);
    for (let i = 0; i < 9; i++) for (let r = 0; r < 5; r++) p.ell(e.x0 + 60 + i * 190 + (r % 2) * 95, 40 + r * 62, 5, 5, '#cdbfe8');
    // The daylight going
    const c = p.ctx; const sky = c.createLinearGradient(0, p.Y(70), 0, p.Y(260)); sky.addColorStop(0, day > 0.5 ? '#8fcbe8' : day > 0.22 ? '#e89a6a' : '#3a3560'); sky.addColorStop(1, day > 0.5 ? '#dff0f2' : day > 0.22 ? '#ffd9a0' : '#a8607a');
    p.rect(664, 58, 306, 214, '#ffffff', 4); c.fillStyle = sky; c.fillRect(p.X(676), p.Y(70), 282 * p.s, 190 * p.s); p.ell(870, 110 + (1 - day) * 130, 24, 24, '#fff0b8');
    for (let i = 0; i < 5; i++) p.rect(676 + i * 58, 200 + 18 * dab(i, 2), 54, 60, '#6b5a7a').rect(690 + i * 58, 224 + 10 * dab(i, 3), 10, 12, day < 0.4 ? '#ffd98a' : '#8a7a9a').rect(712 + i * 58, 224 + 10 * dab(i, 3), 10, 12, '#8a7a9a'); p.rect(812, 70, 9, 190, '#ffffff');
    p.blob([[640, 40], [690, 40], [684, 280], [640, 290]], '#f0b8cc').blob([[944, 40], [994, 40], [994, 290], [950, 280]], '#f0b8cc').line([[626, 44], [1008, 44]], '#8a6238', 8);
    p.fade(0.32 * (0.3 + day), () => p.poly([[690, 380], [940, 380], [1130, 860], [600, 860]], day > 0.4 ? '#fff3c4' : '#ffb27a'));
    rug(p, 860, 590, 190, 56, '#e86a92', '#f7d0dc');
    // Bed, posters, guitar on the wall, the photos so far
    p.rect(64, 210, 24, 300, '#f4f0fa', 6).rect(74, 330, 366, 170, '#8fb8d8', 18).rect(74, 330, 366, 40, '#ffffff', 14).blob([[96, 356], [96, 296], [214, 296], [214, 356]], '#f7d0dc').ell(250, 336, 34, 24, '#f0c23a').ell(238, 330, 4, 4, INK).ell(260, 330, 4, 4, INK).rect(74, 470, 366, 44, '#f4f0fa', 6); for (let i = 0; i < 5; i++) for (let r = 0; r < 2; r++) p.poly(Array.from({ length: 10 }, (_, k) => { const a = (k / 10) * 6.283; const s = k % 2 ? 5 : 11; return [130 + i * 68 + Math.cos(a) * s, 400 + r * 40 + Math.sin(a) * s] as const; }), '#cfe4f2');
    poster(p, 130, 90, 96, 128, '#f0855a', (q) => q.ell(0, 0, 0.3, 0.3, '#ffe07a').poly([[-0.2, 0.5], [0.2, 0.5], [0, -0.3]], '#7a3f8a')); poster(p, 250, 110, 86, 110, '#3f86a8', (q) => q.ell(0, -0.1, 0.18, 0.2, '#e8c19b').rect(-0.26, 0.1, 0.52, 0.42, '#f0c23a', 0.1));
    p.rect(476, 118, 164, 6, '#8a6238'); drawGood(p, 'uke', 520, 262, 90); drawGood(p, 'uke', 594, 262, 90);
    p.line([[1010, 70], [1200, 78], [1420, 66]], '#8a6238', 3); const photos = e.sim.shot.photos.slice(-7);
    photos.forEach((k, i) => p.turned(1032 + i * 56, 78, Math.sin(e.t * 2 + i) * 0.06, (q) => { q.rect(-22, 0, 44, 54, '#ffffff', 2).rect(-17, 5, 34, 34, k === 'good' ? '#f7c0d4' : k === 'empty' ? '#cfd6da' : '#8a7a9a'); if (k === 'good') q.ell(0, 24, 9, 10, '#d9a27a').ring(0, 24, 5, 4, INK, 2, 0.3, 2.84); else if (k === 'ruined') q.ell(4, 24, 14, 13, '#d9a27a').ell(4, 14, 14, 6, '#e58fb0'); else q.line([[-8, 34], [-8, 18], [6, 18], [6, 34]], '#8a6238', 3); }));
    // Desk with the balloons, and the door Mum comes through
    p.rect(1120, 306, 250, 14, '#f4f0fa', 3).rect(1130, 318, 12, 60, '#e2dcee').rect(1348, 318, 12, 60, '#e2dcee').rect(1290, 236, 78, 62, '#23262b', 5).rect(1296, 242, 66, 48, '#6aa9ff', 2).rect(1322, 298, 14, 10, '#23262b');
    const b = station(e, 'balloon'); drawGood(p, 'balloon', 1230, 306, 66, { full: b.level > 0 ? b.level : 0.05 }); for (const [i, col] of ['#ec4b8c', '#f0c23a', '#3ec8a8'].entries()) p.ell(1168 + i * 16, 300, 12, 6, col); p.rect(1244, 270, 14, 36, '#c5352c', 4);
    door(p, e, 1500, '#f4f0fa', '#e8e0f4', doorway(e, 1500, 430));
    wallClock(p, e, 1410, 150, 34, '#ec4b8c');
  },
  things(e) {
    const corn = cooking(station(e, 'popcorn')); const shot = e.sim.shot;
    return [
      { y: 786, draw: (p) => { p.ell(190, 784, 84, 26, '#8a5a30').ell(190, 774, 78, 22, '#f0b8cc'); if (!e.sim.player.hands.some((h) => h?.good === 'dog') && !e.sim.people.some((q) => q.given.includes('dog'))) p.turned(190, 772, Math.sin(e.t * 6) * 0.03, (q) => drawGood(q, 'dog', 0, 0, 92)); } },
      { y: 672, draw: (p) => {
        p.rect(1438, 596, 126, 78, '#e2dcee', 5).rect(1430, 586, 142, 15, '#ffffff', 5); if (corn.ready) ready(p, e, 1500, 520);
        p.poly([[1454, 586], [1546, 586], [1546, 574], [1454, 574]], '#8f1f24').rect(1452, 440, 96, 18, '#c5352c', 5).poly([[1448, 440], [1552, 440], [1500, 414]], '#e8b13c').rect(1456, 458, 88, 116, 'rgba(210,236,242,0.55)').line([[1456, 458], [1456, 574]], '#c5352c', 6).line([[1544, 458], [1544, 574]], '#c5352c', 6);
        const heap = corn.on ? corn.done : corn.ready || corn.ruined ? 1 : 0.1; for (let i = 0; i < 22 * heap; i++) p.ell(1466 + (i % 6) * 14 + (Math.floor(i / 6) % 2) * 5, 568 - Math.floor(i / 6) * 13, 9, 8, i % 3 ? '#fff3cf' : '#f0d99a'); if (corn.on) for (let i = 0; i < 6; i++) { const k = (e.t * 2 + i / 6) % 1; p.ell(1476 + i * 10, 560 - Math.sin(k * 3.14) * 70, 7, 6, '#fff3cf'); }
        if (corn.risk > 0.2 || corn.ruined) for (let i = 0; i < 40 * (corn.ruined ? 1 : corn.risk); i++) p.ell(1400 + dab(i, 4) * 180, 600 + dab(i, 5) * 86, 8, 7, i % 3 ? '#fff3cf' : corn.ruined ? '#5a4a30' : '#f0d99a'); if (corn.ready) drawGood(p, 'popcorn', 1500, 562 + hop(e, true), 66); if (corn.ruined) steam(p, e, 1500, 440, 1, '#5a5350', 1.6);
      } },
      // The camera on its legs, with the ring of light round it, looking up at the rug
      { y: 852, draw: (p) => {
        const count = shot.phase === 'count'; const ask = shot.phase === 'ready'; if (ask) ready(p, e, 870, 730);
        p.ell(868, 850, 50, 11, 'rgba(0,0,0,0.25)').line([[868, 760], [836, 850]], '#23262b', 7).line([[868, 760], [900, 850]], '#23262b', 7).line([[868, 760], [868, 846]], '#23262b', 7);
        const glow = count ? 0.5 + 0.5 * Math.sin(shot.t * 0.02) : 0.4; p.fade(0.25 + 0.3 * glow, () => p.ell(868, 704, 78, 78, '#fff6e0')).ring(868, 704, 58, 58, '#fffaf0', 13).ring(868, 704, 66, 66, '#c9c2d8', 3);
        if (e.year >= 2008) p.rect(848, 672, 40, 66, '#17191d', 7).rect(852, 678, 32, 52, '#6aa9ff', 3).ell(868, 684, 3, 3, '#ffffff'); else p.rect(838, 682, 60, 44, '#23262b', 6).ell(868, 704, 17, 17, '#0c0e11').ell(868, 704, 10, 10, '#2f4a6a');
        if (count) p.ring(868, 704, 58, 58, '#ec4b8c', 13, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, 1 - shot.t / SHOT_MS));
      } },
    ];
  },
};

const corner: Room = {
  back(p, e) {
    const sky = p.ctx.createLinearGradient(0, p.Y(e.y0), 0, p.Y(200)); sky.addColorStop(0, '#2c3154'); sky.addColorStop(1, '#d98a6a'); p.ctx.fillStyle = sky; p.ctx.fillRect(p.X(e.x0), p.Y(e.y0), (e.x1 - e.x0) * p.s, (240 - e.y0) * p.s);
    const br = byCity(e.city, { london: '#8a5a48', new_york: '#7a4438', berlin: '#7d7f78' });
    for (let i = 0, x = e.x0 - 20; x < e.x1; i++) {
      const w = 190 + 50 * dab(i, 2); const h = byCity(e.city, { london: 270 + 40 * dab(i, 3), new_york: 330, berlin: 270 + 40 * dab(i, 3) }); const col = shadeColor(br, 0.78 + 0.3 * dab(i, 4)); p.rect(x, HORIZON - h, w - 5, h, col).rect(x, HORIZON - h - 8, w - 5, 12, shadeColor(col, 1.25));
      for (let r = 0; r < 2; r++) for (let k = 0; k < 3; k++) { const lit = dab(i * 9 + r * 3 + k, 5) < 0.5; p.rect(x + 20 + k * (w - 40) / 3, HORIZON - h + 28 + r * 72, 32, 46, shadeColor(col, 0.55), 2).rect(x + 23 + k * (w - 40) / 3, HORIZON - h + 31 + r * 72, 26, 40, lit ? '#ffcf7a' : '#3a4256'); if (lit && k === 1 && r === 1) p.ell(x + 36 + (k * (w - 40)) / 3 + Math.sin(e.t + i) * 5, HORIZON - h + 128, 7, 8, '#5a3a2a'); }
      if (byCity(e.city, { london: false, new_york: true, berlin: false })) for (let r = 0; r < 3; r++) p.line([[x + 10, HORIZON - h + 80 + r * 72], [x + 96, HORIZON - h + 80 + r * 72], [x + 40, HORIZON - h + 152 + r * 72]], '#2a2420', 4); else p.rect(x + 40, HORIZON - h - 34, 26, 30, shadeColor(col, 0.7)); x += w;
    }
    p.rect(e.x0, HORIZON - 12, e.x1 - e.x0, e.y1 - HORIZON + 12, '#6b6a72'); for (let r = 0; r < 6; r++) for (let i = 0; i < 16; i++) if (dab(r * 20 + i, 6) < 0.5) p.rect(e.x0 + i * 118 + (r % 2) * 59, HORIZON + r * 92, 114, 88, r % 2 ? '#717079' : '#65646c', 3); p.rect(e.x0, HORIZON - 14, e.x1 - e.x0, 14, '#8f8d92');
    for (const [x, y, r] of [[1180, 820, 90], [240, 560, 70]] as const) p.ell(x, y, r, r * 0.26, '#545a70').ell(x - 10, y - 2, r * 0.6, r * 0.12, 'rgba(255,200,120,0.25)');
    for (let i = 0; i < 4; i++) { const bx = 150 + i * 46 + (i % 2) * 20; const peck = Math.max(0, Math.sin(e.t * 5 + i * 1.9)); const w = Math.sin(e.t * 0.6 + i) * 22; const by2 = 830 + (i % 2) * 26; p.ell(bx + w, by2 + 11, 17, 4, 'rgba(0,0,0,0.25)').ell(bx + w, by2, 15, 10, '#8d93a3').poly([[bx + w - 12, by2 - 3], [bx + w - 28, by2 + 3], [bx + w - 12, by2 + 5]], '#6d7384').ell(bx + w + 13, by2 - 10 + peck * 15, 6, 6, '#5f7a80').poly([[bx + w + 18, by2 - 11 + peck * 15], [bx + w + 26, by2 - 8 + peck * 15], [bx + w + 18, by2 - 6 + peck * 15]], '#e0a04a'); }
    // Lamp post, and the clock over the pawnbroker's
    p.line([[1360, 400], [1360, 96]], '#1c2024', 13).rect(1340, 392, 40, 16, '#1c2024', 4).poly([[1334, 96], [1386, 96], [1376, 44], [1344, 44]], '#1c2024').poly([[1341, 90], [1379, 90], [1371, 50], [1349, 50]], '#ffe9a8'); p.fade(0.2, () => p.ell(1360, 72, 90, 80, '#ffd98a')).fade(0.11, () => p.poly([[1340, 96], [1380, 96], [1540, 560], [1180, 560]], '#ffd98a'));
    wallClock(p, e, 1230, 120, 38, '#2f6a4a');
    // The stall: a striped awning, a suitcase that shuts fast, and nothing with a receipt
    const cop = e.sim.trouble.actors.find((a) => a.kind === 'copper'); const shut = cop && (cop.mode === 'turn' || cop.mode === 'look') ? 1 : 0;
    p.rect(256, 160, 10, 240, '#5e3b1d').rect(914, 160, 10, 240, '#5e3b1d'); counter(p, 250, 680, 326, 410, '#4f6a4a', '#a9743f', 5);
    p.rect(296, 254, 132, 74, '#5e3b1d', 6).rect(302, 260, 120, 62, '#7a2f3a', 3); row(p, 'watch', 362, 318, 4, 28, 40);
    row(p, 'radio', 560, 326, 1, 0, 66); drawGood(p, 'radio', 630, 326, 58); drawGood(p, 'radio', 594, 280, 54);
    const f = station(e, 'perfume'); p.rect(770, 252, 48, 72, '#4f6a4a', 6).rect(778, 240, 18, 14, '#3a4f36', 3).line([[776, 262], [812, 314]], '#3a4f36', 5).line([[812, 262], [776, 314]], '#3a4f36', 5); if (f.level > 0) p.line([[818, 262], [840, 262], [840, 292]], '#d5a03c', 5); row(p, 'perfume', 872, 326, 2, 44, 44); drawGood(p, 'perfume', 838, 326, 40, { full: Math.max(0.1, f.level) });
    if (shut) p.poly([[288, 330], [902, 330], [890, 286], [300, 286]], '#7a6a52').poly([[296, 326], [894, 326], [884, 292], [306, 292]], '#a3906e').line([[430, 292], [424, 326]], '#7a6a52', 3).line([[640, 292], [644, 326]], '#7a6a52', 3);
    p.poly([[232, 170], [948, 170], [908, 96], [272, 96]], '#c5352c'); for (let i = 0; i < 9; i += 2) p.poly([[232 + i * 79.6, 170], [311.6 + i * 79.6, 170], [342.6 + i * 70.7, 96], [272 + i * 70.7, 96]], '#f4eedc'); for (let i = 0; i < 9; i++) p.ell(272 + i * 79.6, 170, 40, 14, i % 2 ? '#c5352c' : '#f4eedc');
    const c = cooking(station(e, 'chestnuts')); const x = 1090; if (c.ready) ready(p, e, x, 320);
    p.line([[x - 34, 370], [x - 44, 414]], '#1c2024', 7).line([[x + 34, 370], [x + 44, 414]], '#1c2024', 7).blob([[x - 56, 326], [x + 56, 326], [x + 44, 390], [x - 44, 390]], '#23282b'); for (let i = 0; i < 6; i++) p.ell(x - 34 + i * 14, 358, 5, 5, c.on || c.ready ? '#ff8a3c' : '#6b3a24'); flames(p, e, x, 332, 84, 5, c.on || c.ready ? 20 : 8); p.ell(x, 326, 58, 13, '#3a4044'); for (let i = 0; i < 9; i++) p.ell(x - 38 + (i % 5) * 19, 324 - Math.floor(i / 5) * 9, 10, 8, c.ruined ? '#0f0b0a' : c.done > 0.6 ? '#5e2c14' : c.on ? '#8a4a24' : '#4a3a30'); if (c.ready) drawGood(p, 'chestnuts', x, 316 + hop(e, true), 64); steam(p, e, x, 312, c.on || c.ready ? 0.5 + c.risk : c.ruined ? 1 : 0.15, c.risk > 0.3 || c.ruined ? '#3a3532' : '#ffffff', 1 + c.risk);
  },
  things: () => [{ y: 470, draw: (p) => { p.rect(150, 400, 74, 66, '#a9743f', 3).line([[150, 422], [224, 422]], '#7a4f28', 5).line([[150, 444], [224, 444]], '#7a4f28', 5).rect(168, 356, 60, 48, '#c39a68', 3).line([[168, 380], [228, 380]], '#e8dcc0', 5); } }],
};

export const ROOMS: Readonly<Record<VenueId, Room>> = { shop, cafe, pub, ward, library, field, backstage, studio, creator, corner };
