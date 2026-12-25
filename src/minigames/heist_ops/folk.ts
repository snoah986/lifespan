/**
 * The people, seen from above and a little in front: coats, hats, bare feet and faces. They turn away, creep, carry,
 * shine a torch, wave their arms and sit up in bed.
 */
import { byCity } from '../../world/countries';
import { SKIN_TONES, HAIR_COLOURS, clothesFor, shadeColor as sh, type OutfitName, type PersonLook, lookFor } from '../kit';
import { Pen, dab, pickBy, type Ctx } from './pen';
import type { WatcherKind } from './plan';

export type Hat = 'none' | 'peaked' | 'helmet' | 'flat' | 'beanie' | 'nightcap' | 'scarf' | 'curlers' | 'trilby' | 'bobble';
export interface Dress {
  readonly skin: string; readonly hair: string; readonly hairStyle: 'short' | 'long' | 'bun' | 'bald' | 'curly';
  readonly coat: string; readonly trousers: string; readonly shoes: string; readonly hat: Hat; readonly hatColor: string;
  /** Long over the legs: a gown, a skirt, a raincoat. */
  readonly long?: boolean; readonly apron?: string; readonly stripes?: string; readonly badge?: boolean; readonly tie?: string; readonly glasses?: boolean; readonly beard?: boolean; readonly bare?: boolean; readonly belt?: string; readonly collar?: string;
  readonly size?: number; readonly teddy?: boolean; readonly spots?: string;
}
export interface Stance {
  readonly dir: number; readonly stride?: number; readonly moving?: number; readonly creep?: boolean; readonly t: number;
  readonly arms?: 'swing' | 'reach' | 'up' | 'torch' | 'wave' | 'hips' | 'hold' | 'shush' | 'hands_up';
  readonly mood?: 'calm' | 'curious' | 'angry' | 'scared' | 'smug' | 'asleep'; readonly bag?: number; readonly bagKind?: 'sack' | 'shopping' | 'bundle'; readonly sit?: boolean; /** Down on the floor. */ readonly kneel?: boolean; readonly limp?: boolean; readonly mouth?: number; readonly mask?: boolean;
}

export function drawFolk(ctx: Ctx, x: number, y: number, d: Dress, s: Stance, scale = 1): void {
  const k = scale * (d.size ?? 1); const g = new Pen(ctx, x, y, k); const cos = Math.cos(s.dir); const sin = Math.sin(s.dir);
  const front = sin > -0.45; const side = Math.abs(cos); const face = cos >= 0 ? 1 : -1; const move = s.moving ?? 0; const st = s.stride ?? 0; const swing = Math.sin(st) * move;
  const low = s.creep ? 7 : 0; const bob = Math.abs(Math.cos(st)) * move * 2.4 + (move < 0.1 ? Math.sin(s.t * 2.2 + x) * 0.5 : 0) + (s.limp ? Math.max(0, Math.sin(st)) * 3 : 0);
  const lean = (s.creep ? 5 : move > 0.7 ? 3 : 0) * cos; const hip = -25 + low * 0.7; const sho = -48 + low - bob * 0.6; const head = -60 + low * 1.15 - bob;
  g.ell(2, 0, 15, 5.5, 'rgba(0,0,0,0.33)');
  // Legs.
  if (!s.sit && !s.kneel) for (const i of [1, -1]) {
    const f = swing * i; const fx = i * 4.4 * (1 - side * 0.45) + f * 9 * cos; const lift = Math.max(0, f) * 4 * move; const fy = f * 4 * sin - lift * (0.4 + side * 0.6);
    g.line([[i * 3.6 * (1 - side * 0.3) + lean * 0.2, hip - 2], [fx + (s.creep ? face * 3 : 0), (hip + fy) / 2 + 1], [fx, -4 + fy]], d.long ? sh(d.trousers, 0.9) : d.trousers, d.bare ? 5 : 6.6).ell(fx + face * side * 2.6, -2 + fy, 5, 3.2, d.bare ? d.skin : d.shoes);
  }
  const back = !front;
  const armOf = (i: number): void => armed(g, d, s, i, { cos, sin, face, side, swing, sho, lean, low });
  const bag = s.bag ?? 0; const sack = (): void => { const kind = s.bagKind ?? 'sack'; if (bag <= 0) return; const r = 8 + Math.min(11, bag * 1.5);
    if (kind === 'sack') g.blob([[-cos * 9 - r, sho + 6], [-cos * 9, sho - 6 - r * 0.4], [-cos * 9 + r, sho + 6], [-cos * 9 + r * 0.9, sho + 12 + r], [-cos * 9 - r * 0.9, sho + 12 + r]], '#a88f62').line([[-cos * 9 - 3, sho - 2], [-cos * 9 + 4, sho - 1]], '#6a5636', 2.5).ell(-cos * 9 - r * 0.3, sho + 11, r * 0.3, r * 0.4, '#c2a97a');
    else if (kind === 'bundle') g.ell(-cos * 7, sho + 13, r + 2, r * 0.8, '#d8d4c4').line([[-cos * 7 - r, sho + 11], [-cos * 7 + r, sho + 14]], '#a8a493', 2);
    else g.poly([[face * 13 - 8, hip + 1], [face * 13 + 8, hip + 1], [face * 13 + 9 + bag * 0.4, hip + 15 + bag * 0.5], [face * 13 - 9 - bag * 0.4, hip + 15 + bag * 0.5]], '#e6dcc4').rect(face * 13 - 8, hip + 6, 16, 4, '#c23a34').ring(face * 13, hip, 5, 5, '#8a7a5a', 1.8, Math.PI, Math.PI * 2);
  };
  if (front) sack();
  armOf(back ? 1 : -face);
  if (s.kneel) for (const i of [-1, 1]) g.ell(i * 7, hip + 11, 8, 6, sh(d.long ? d.coat : d.trousers, 0.9)).ell(i * 13, hip + 15, 4, 2.6, d.shoes);
  // Body.
  const w = 11.5 - side * 2; const c = d.coat;
  if (d.long) g.poly([[lean - w, sho + 1], [lean + w, sho + 1], [w + 2.5 + swing * 1.5, s.sit ? -14 : -9], [-w - 2.5 + swing * 1.5, s.sit ? -14 : -9]], c).poly([[lean + w * 0.35, sho + 1], [lean + w, sho + 1], [w + 2.5 + swing * 1.5, s.sit ? -14 : -9], [w * 0.5 + swing, s.sit ? -14 : -9]], sh(c, 0.84));
  else { g.blob([[lean - w - 3, sho - 3], [lean, sho - 5], [lean + w + 3, sho - 3], [w + 1, hip + 1], [w - 1, hip + 5], [-w + 1, hip + 5], [-w - 1, hip + 1]], c); g.poly([[lean + w * 0.4, sho], [lean + w, sho + 1], [w, hip + 2], [w * 0.5, hip + 3]], sh(c, 0.82)); g.rect(-w + 0.5, hip - 1, w * 2 - 1, 4, d.belt ?? sh(d.trousers, 0.8), 1); }
  if (d.stripes) for (let i = 0; i < 4; i++) g.rect(lean * (1 - i / 5) - w + 1, sho + 4 + i * (d.long ? 8 : 5), w * 2 - 2, 2, d.stripes);
  if (d.spots) for (let i = 0; i < 6; i++) g.ell(-7 + (i % 3) * 7, sho + 6 + Math.floor(i / 3) * 9, 1.6, 1.6, d.spots);
  if (front) {
    if (d.collar) g.poly([[lean - 5, sho - 3], [lean + cos * 3, sho + 5], [lean + 5, sho - 3]], d.collar);
    if (d.tie) g.poly([[lean + cos * 3 - 1.8, sho + 1], [lean + cos * 3 + 1.8, sho + 1], [lean * 0.6 + cos * 3, hip - 5]], d.tie);
    if (d.badge) { g.ell(lean - 5 + cos * 3, sho + 7, 2.2, 2.2, '#f0d060'); for (let i = 0; i < 3; i++) g.ell(lean * 0.6 + cos * 4, sho + 6 + i * 5, 1, 1, '#e8dca0'); }
    if (d.apron) g.poly([[lean * 0.7 - 6 + cos * 3, sho + 6], [lean * 0.7 + 6 + cos * 3, sho + 6], [8 + cos * 3, d.long ? -13 : hip + 8], [-8 + cos * 3, d.long ? -13 : hip + 8]], d.apron);
  }
  if (!front) sack();
  // Head.
  const hx = lean * 1.5 + cos * 2.4; const skin = d.skin; const hair = d.hair;
  g.rect(hx - 3, head + 6, 6, 7, sh(skin, 0.8), 2);
  if (d.hairStyle === 'long') g.blob([[hx - 11, head - 6], [hx + 11, head - 6], [hx + 11, head + 12], [hx - 11, head + 12]], sh(hair, 0.85)); if (d.hairStyle === 'bun') g.ell(hx - cos * 9, head - 8, 5, 5, hair);
  g.ell(hx, head, 9.6, 10.4, skin); if (side > 0.4) g.ell(hx - face * 5.6, head + 1, 2.2, 3, sh(skin, 0.86));
  if (front) {
    const ex = cos * 4.4; const ey = head + 0.4 + (1 - Math.max(0, sin)) * -0.8; const mood = s.mood ?? 'calm'; const gap = 3.7 * (1 - side * 0.32); const wide = mood === 'scared' || mood === 'curious' ? 2.6 : 2;
    for (const i of [-1, 1]) { const px = hx + ex + i * gap; if (mood === 'asleep') { g.line([[px - 2, ey + 1], [px + 2, ey + 1]], '#3a2a20', 1.4); continue; } g.ell(px, ey, wide * 0.92, wide, '#fbf8f0').ell(px + cos * 0.8, ey + sin * 0.5, 1.15, 1.35, '#1d1712'); const br = mood === 'angry' ? i * -1.5 : mood === 'scared' ? i * 1.3 : 0; g.line([[px - 2.2, ey - 3.8 + (i < 0 ? -br : br) * 0.8 * (i < 0 ? 1 : -1)], [px + 2.2, ey - 3.8 + (i < 0 ? br : -br) * 0.8 * (i < 0 ? 1 : -1)]], sh(hair, 0.7), 1.5); }
    g.ell(hx + ex * 1.35, head + 3.2, 1.7, 1.5, sh(skin, 0.84));
    if (s.mask) g.poly([[hx - 9, head + 2], [hx + 9, head + 2], [hx + 6, head + 11], [hx - 6, head + 11]], '#7a2f34').line([[hx - 9, head + 3], [hx + 9, head + 3]], '#a84a4a', 1.5);
    else { const m = s.mouth ?? 0; if (m > 0.1) g.ell(hx + ex, head + 6.3, 2.4, 1 + m * 2.4, '#4a1c18'); else if (mood === 'smug') g.ring(hx + ex, head + 4.6, 3, 2, '#7a3a30', 1.3, 0.2, Math.PI - 0.2); else g.line([[hx + ex - 2, head + 6.4], [hx + ex + 2, head + 6.4 + (mood === 'angry' || mood === 'scared' ? 0.8 : 0)]], '#7a3a30', 1.4); if (d.beard) g.ell(hx + ex * 0.7, head + 8, 6, 3.6, hair).ell(hx + ex, head + 6.6, 2, 1, '#7a3a30'); }
    if (d.glasses) for (const i of [-1, 1]) g.ring(hx + ex + i * gap, ey, 3, 3, '#2a2420', 1.1);
  }
  hairAndHat(g, d, hx, head, front, cos, face);
  armOf(back ? -1 : face);
  if (d.teddy) g.ell(-13, hip + 8, 4, 5, '#a8713c').ell(-13, hip + 1, 3.6, 3.4, '#b98046').ell(-16, hip - 1.5, 1.5, 1.5, '#a8713c').ell(-10, hip - 1.5, 1.5, 1.5, '#a8713c');
}
function hairAndHat(g: Pen, d: Dress, hx: number, head: number, front: boolean, cos: number, face: number): void {
  const hair = d.hair; const covered = d.hat !== 'none' && d.hat !== 'curlers';
  if (d.hairStyle !== 'bald' && !covered) { if (front) g.blob([[hx - 11, head + 1], [hx - 10, head - 11], [hx, head - 14], [hx + 10, head - 11], [hx + 11, head + 1], [hx + 7 + cos * 2, head - 6], [hx + cos * 5, head - 7], [hx - 7 + cos * 2, head - 6]], hair); else g.ell(hx, head - 1.5, 10.6, 11, hair); if (d.hairStyle === 'curly') for (let i = 0; i < 7; i++) g.ell(hx - 10 + i * 3.3, head - 8 - Math.sin((i / 6) * Math.PI) * 5, 3.8, 3.6, hair); if (d.hairStyle === 'long' && front) g.rect(hx - 11, head - 5, 3.4, 16, hair, 2).rect(hx + 7.6, head - 5, 3.4, 16, hair, 2); }
  if (d.hairStyle === 'bald' && !covered) g.ell(hx - 9, head + 0.5, 2, 4, hair).ell(hx + 9, head + 0.5, 2, 4, hair).ell(hx - 3, head - 6, 3, 2, 'rgba(255,255,255,0.35)');
  const c = d.hatColor;
  switch (d.hat) {
    case 'peaked': g.rect(hx - 10, head - 9, 20, 5, sh(c, 0.7), 2).ell(hx, head - 11, 12.4, 5.6, c); if (front) g.ell(hx + cos * 5, head - 4.6, 8, 2.6, '#15161a').ell(hx + cos * 4, head - 8, 2, 2, '#f0d060'); break;
    case 'helmet': g.ell(hx, head - 8, 10.6, 12, c).ell(hx, head - 4.4, 12, 3.4, sh(c, 0.75)).ell(hx, head - 20, 2.4, 2.2, '#d8dce0'); if (front) g.ell(hx + cos * 5, head - 11, 3, 3.6, '#d8dce0'); break;
    case 'flat': g.ell(hx, head - 7.4, 11.4, 5.6, c).ell(hx + cos * 7, head - 5, front ? 7.6 : 4, 2.6, sh(c, 0.75)); break;
    case 'beanie': g.blob([[hx - 11, head - 2], [hx - 10, head - 13], [hx, head - 15], [hx + 10, head - 13], [hx + 11, head - 2]], c).rect(hx - 10.4, head - 6, 20.8, 4, sh(c, 1.35), 2); break;
    case 'bobble': g.blob([[hx - 11, head - 2], [hx - 10, head - 13], [hx, head - 15], [hx + 10, head - 13], [hx + 11, head - 2]], c).rect(hx - 10.4, head - 6, 20.8, 4, '#f4ecd8', 2).ell(hx, head - 15, 4, 4, '#f4ecd8'); break;
    case 'nightcap': g.poly([[hx - 10, head - 5], [hx + 10, head - 5], [hx - face * 15, head - 14]], c).rect(hx - 10.5, head - 7, 21, 4, '#f4f0e4', 2).ell(hx - face * 15, head - 13, 3, 3, '#f4f0e4'); break;
    case 'scarf': g.blob([[hx - 11.5, head + 6], [hx - 11, head - 11], [hx, head - 14], [hx + 11, head - 11], [hx + 11.5, head + 6], [hx + 7 + cos * 2, head - 5], [hx - 7 + cos * 2, head - 5]], c).ell(hx + cos * 2, head + 10, 3.4, 2.4, c); break;
    case 'curlers': for (let i = 0; i < 4; i++) g.rect(hx - 10 + i * 5.2, head - 14 + Math.abs(i - 1.5) * 1.6, 4.4, 6, i % 2 ? '#f0a0b8' : '#a0c8f0', 2); break;
    case 'trilby': g.ell(hx, head - 6, 13.5, 4, sh(c, 0.85)).blob([[hx - 9, head - 5], [hx - 8, head - 15], [hx, head - 13], [hx + 8, head - 15], [hx + 9, head - 5]], c).rect(hx - 8.6, head - 9, 17.2, 3, sh(c, 0.5)); break;
    default: break;
  }
}
interface Rig { cos: number; sin: number; face: number; side: number; swing: number; sho: number; lean: number; low: number }
function armed(g: Pen, d: Dress, s: Stance, i: number, r: Rig): void {
  const sx = r.lean + i * (10 - r.side * 4); const sy = r.sho + 3; const sleeve = sh(d.coat, i > 0 ? 0.9 : 1.05); const near = i === r.face || r.side < 0.4;
  let hx = sx + i * 2 - r.swing * i * 8 * r.cos; let hy = sy + 19 - Math.abs(r.swing) * 2; let ex = (sx + hx) / 2 + i * 2; let ey = (sy + hy) / 2 + 1;
  const aim = (reach: number, up: number): void => { hx = sx + r.cos * reach - i * 2; hy = sy + r.sin * reach * 0.55 + up; ex = (sx + hx) / 2 + i * 2; ey = (sy + hy) / 2 + 3; };
  switch (s.arms ?? 'swing') {
    case 'reach': aim(15, 6); break;
    case 'up': aim(13, -4 + Math.sin(s.t * 18 + i) * 4); break;
    case 'torch': if (near) aim(14, 7); break;
    case 'wave': if (i === 1) { hx = sx + 6 + Math.sin(s.t * 11) * 6; hy = sy - 22; ex = sx + 7; ey = sy - 8; } break;
    case 'hands_up': hx = sx + i * 5; hy = sy - 17 + Math.sin(s.t * 13 + i) * 1.3; ex = sx + i * 7; ey = sy - 3; break;
    case 'hips': hx = sx - i * 1; hy = sy + 14; ex = sx + i * 7; ey = sy + 8; break;
    case 'hold': hx = r.lean * 0.6 + r.cos * 8 + i * 4; hy = sy + 13; ex = sx + i * 3; ey = sy + 11; break;
    case 'shush': if (near) { hx = r.lean * 1.5 + r.cos * 9; hy = r.sho - 8; ex = sx + i * 6; ey = sy + 6; } break;
    default: if (s.creep) { hx = sx + r.cos * 9 + i; hy = sy + 11 + Math.sin((s.stride ?? 0) + i) * 2; ex = sx + i * 4; ey = sy + 9; } break;
  }
  g.line([[sx, sy], [ex, ey], [hx, hy]], sleeve, 5.8).ell(hx, hy + 0.5, 3.1, 3.1, d.skin);
  if (s.arms === 'torch' && near) g.line([[hx, hy], [hx + r.cos * 8, hy + r.sin * 4]], '#2a2c30', 4.4).ell(hx + r.cos * 9, hy + r.sin * 4.6, 3.2, 3.2, '#fff4c4');
}

// ---------------------------------------------------------------------------------------------------------------------
// Who wears what

const PYJAMAS = [['#7f9ac0', '#d8e2ee'], ['#a85a5a', '#efd6cc'], ['#6f9a7a', '#dcead8'], ['#c9a24a', '#f4e6bc']] as const;
export function dressFor(kind: WatcherKind | 'extra' | 'mate', seed: number, year: number, city: string, dress?: string): Dress {
  const cl = clothesFor(year); const tone = SKIN_TONES[Math.floor(dab(seed, 1) * (byCity(city as never, { london: year < 1960 ? 3 : 6, new_york: 6, berlin: year < 1970 ? 3 : 5 })))]!; const hair = pickBy(HAIR_COLOURS.slice(0, 6), seed, 2); const woman = dab(seed, 3) > 0.5;
  const base: Dress = { skin: tone.skin, hair, hairStyle: woman ? pickBy(['long', 'bun', 'curly'] as const, seed, 4) : pickBy(['short', 'short', 'curly', 'bald'] as const, seed, 4), coat: pickBy(cl.tops, seed, 5), trousers: pickBy(cl.bottoms, seed, 6), shoes: '#2a211a', hat: 'none', hatColor: '#3a3a3a', glasses: dab(seed, 8) > 0.82 };
  const coat = pickBy(['#6a5a48', '#4a5560', '#7a3f3a', '#4f5f48', '#8a7654', '#5a4a62'], seed, 7);
  if (dress === 'prisoner') return { ...base, hairStyle: 'short', glasses: false, ...garb(city) };
  switch (kind) {
    case 'police': return { ...base, hairStyle: 'short', trousers: '#1d2436', badge: true, belt: '#101216', ...byCity<Pick<Dress, 'coat' | 'hat' | 'hatColor' | 'collar'>>(city as never, { london: { coat: year > 2004 ? '#23262e' : '#1f2942', hat: 'helmet', hatColor: '#1a2136', collar: '#dfe4ea' }, new_york: { coat: year < 1975 ? '#24345c' : '#27406e', hat: 'peaked', hatColor: '#1d2a4a' }, berlin: { coat: year < 1976 ? '#3a4a5c' : year < 2008 ? '#4f6a48' : '#26365a', hat: 'peaked', hatColor: year < 1976 ? '#2c3a4a' : year < 2008 ? '#e6e2cc' : '#e8eaee', collar: '#d8c894' } }) };
    case 'guard': return { ...base, hairStyle: 'short', coat: '#5a6a78', trousers: '#2c3440', hat: 'peaked', hatColor: '#36424f', badge: true, belt: '#1d2026', beard: dab(seed, 9) > 0.55, collar: '#e6e2d4' };
    case 'screw': return { ...base, hairStyle: 'short', trousers: '#1d2230', hat: 'peaked', badge: true, belt: '#101216', ...byCity<Pick<Dress, 'coat' | 'hatColor' | 'collar'>>(city as never, { london: { coat: year > 1988 ? '#e6eaee' : '#26304a', hatColor: '#1c2438', collar: '#f2f2ee' }, new_york: { coat: '#6f8296', hatColor: '#24304a', collar: '#8a9cb0' }, berlin: { coat: '#6a7a5a', hatColor: '#4a583e', collar: '#e0dcc4' } }) };
    case 'sleeper': { const p = pickBy(PYJAMAS, seed, 10); return seed % 2 ? { ...base, hairStyle: 'short', coat: p[0], stripes: p[1], trousers: p[0], shoes: '#8a4a3a', hat: year < 1965 ? 'nightcap' : 'none', hatColor: p[1], belt: p[0] } : { ...base, hairStyle: 'curly', coat: '#d98aa4', long: true, belt: '#b0607c', trousers: tone.skin, shoes: '#e8b0c0', hat: 'curlers', collar: '#f6e0e6' }; }
    case 'granny': return { ...base, hair: '#d8d4cc', hairStyle: 'bun', coat: '#8f7ab0', long: true, trousers: tone.skin, shoes: '#6a5a8a', glasses: true, collar: '#efe6f4', size: 0.92 };
    case 'child': return { ...base, hairStyle: 'short', coat: '#6fb0d0', stripes: '#f4f0e4', trousers: '#6fb0d0', belt: '#6fb0d0', shoes: tone.skin, bare: true, size: 0.74, teddy: true, glasses: false };
    case 'assistant': return { ...base, hairStyle: pickBy(['bun', 'long', 'curly'] as const, seed, 4), coat: year < 1975 ? '#2c3850' : '#7a2f4a', long: year < 1990, trousers: year < 1990 ? tone.skin : '#2a2a34', collar: '#f6f2e8', badge: true };
    case 'doorman': return { ...base, hairStyle: 'short', coat: '#7a2430', trousers: '#2a2024', hat: 'peaked', hatColor: '#7a2430', badge: true, belt: '#d8b14a', collar: '#e8d8a0' };
    case 'cleaner': return { ...base, hairStyle: 'bun', coat: '#6f9fae', long: true, trousers: '#8a7a6a', hat: 'scarf', hatColor: '#c9584a', apron: '#e8e6da' };
    case 'clerk': return { ...base, hairStyle: 'bald', coat: '#e8e6da', trousers: '#4a4640', tie: '#7a2f34', glasses: true, collar: '#ffffff' };
    case 'boss': return { ...base, hairStyle: 'short', coat: '#3a3440', trousers: '#2c2832', collar: '#f2eee2', tie: '#c23a34', hat: year < 1968 ? 'trilby' : 'none', hatColor: '#4a4250', beard: year > 1970 };
    case 'plain': return { ...base, hairStyle: 'short', coat: '#b09a70', long: true, trousers: '#4a4438', hat: year < 1975 ? 'trilby' : 'none', hatColor: '#6a5a40', collar: '#f0ece0', tie: '#3a4a5a' };
    case 'docker': return { ...base, hairStyle: 'short', coat: '#4a5f78', trousers: '#3a3a36', hat: 'flat', hatColor: '#6a6250', beard: dab(seed, 9) > 0.4 };
    case 'mate': return { ...base, hairStyle: 'short', coat: '#6a3f34', trousers: '#33302c', hat: 'bobble', hatColor: '#b0402f' };
    default: return { ...base, coat, long: woman ? year < 1972 || dab(seed, 11) > 0.6 : dab(seed, 11) > 0.6, trousers: woman && year < 1972 ? tone.skin : base.trousers, hat: year < 1965 ? pickBy(woman ? (['scarf', 'none', 'scarf'] as const) : (['flat', 'trilby', 'none'] as const), seed, 12) : pickBy(['none', 'none', 'beanie', 'none'] as const, seed, 12), hatColor: pickBy(['#8a4a44', '#5a6a5a', '#4a5a7a', '#a88a4a'], seed, 13) };
  }
}
const garb = (city: string): Pick<Dress, 'coat' | 'trousers' | 'stripes' | 'belt' | 'collar'> => byCity(city as never, { london: { coat: '#6f8cb0', stripes: '#dfe6ee', trousers: '#5a6068', belt: '#5a6068' }, new_york: { coat: '#5f7a56', trousers: '#5f7a56', belt: '#4a6044', collar: '#e6e2d4' }, berlin: { coat: '#5a7f9c', trousers: '#4a6a84', belt: '#4a6a84', collar: '#c9d6de' } });

/** You. The more often you have been grabbed, the less of you is dressed. */
export function dressThief(mode: 'night' | 'day' | 'inside', who: number, lost: number, year: number, city: string): Dress {
  const skin = who ? '#d4a373' : '#e8c19b'; const hair = who ? '#17120f' : '#4a2f1b';
  const full: Dress = mode === 'inside' ? { skin, hair, hairStyle: 'short', shoes: '#2a211a', hat: 'none', hatColor: '#333', ...garb(city) }
    : mode === 'day' ? { skin, hair, hairStyle: 'short', coat: who ? '#7a5f4a' : '#c0a878', long: true, trousers: '#3f4248', shoes: '#3a2a1e', hat: year < 1970 ? 'flat' : 'none', hatColor: '#7a6a50', collar: '#5f7f9a' }
      : { skin, hair, hairStyle: 'short', coat: who ? '#4d3a58' : '#31435c', trousers: '#23262e', shoes: '#15161a', hat: 'beanie', hatColor: who ? '#6a4a30' : '#24303f', belt: '#5a4a34' };
  if (lost <= 0) return full;
  if (lost === 1) return { ...full, coat: '#e6dcc4', long: false, stripes: undefined as never, collar: '#cfc4a8', belt: '#8a3a34' };
  if (lost === 2) return { ...full, coat: '#f4f2ea', long: false, stripes: undefined as never, hat: 'none', trousers: full.trousers, belt: '#8a3a34' };
  return { ...full, coat: '#f4f2ea', long: false, stripes: undefined as never, hat: 'none', trousers: '#f0a8b4', spots: '#d9483a', bare: true, belt: '#d9483a' };
}
const covered = (d: Dress): boolean => d.hat !== 'none' && d.hat !== 'curlers' && d.hat !== 'scarf';
/** The hat, on a face drawn close to: the middle of the head, and how big it is. */
export function hatOn(ctx: Ctx, d: Dress, x: number, y: number, r: number): void { if (d.hat !== 'none') hairAndHat(new Pen(ctx, x, y, r / 10), { ...d, hairStyle: 'bald' }, 0, 0, true, 0, 1); }
/** The same person, close to, for the portrait and the last picture. */
export function bustFor(kind: WatcherKind | 'extra', seed: number, year: number, city: string): PersonLook {
  const d = dressFor(kind, seed, year, city); const outfit: OutfitName = kind === 'police' || kind === 'guard' || kind === 'screw' || kind === 'doorman' ? 'uniform' : kind === 'clerk' || kind === 'boss' ? 'suit' : kind === 'plain' ? 'coat' : kind === 'docker' ? 'overalls' : kind === 'cleaner' || kind === 'assistant' ? 'apron' : 'casual';
  const look = lookFor(year, seed, { outfit, age: kind === 'granny' ? 0.95 : kind === 'child' ? 0 : 0.5, hairStyle: covered(d) ? 'short' : d.hairStyle });
  return { ...look, skin: d.skin, skinShade: sh(d.skin, 0.8), hairColor: covered(d) ? d.hatColor : d.hair, top: d.coat, facialHair: d.beard === true, glasses: d.glasses === true };
}
