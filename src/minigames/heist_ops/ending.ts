/** The last picture: who got away with what, and who has to come down to it in the morning. */
import { drawPerson, lookFor, shadeColor as sh, type PersonLook } from '../kit';
import { byCity } from '../../world/countries';
import { bustFor, dressThief } from './folk';
import { paintGood } from './goods';
import { trophyLine } from './lines';
import { Pen, dab, type Ctx } from './pen';
import type { GoodKind, Prop, WatcherKind } from './plan';
import { paintProp } from './props';
import type { VenueId } from './skins';

export type EndKind = 'away' | 'thin' | 'caught' | 'chased';
export interface EndPicture { readonly kind: EndKind; readonly venue: VenueId; readonly year: number; readonly city: string; readonly goods: readonly GoodKind[]; readonly trophy: string | null; readonly lost: number; readonly witness: WatcherKind; readonly seed: number }
const LOSER: Partial<Record<VenueId, WatcherKind | 'extra'>> = { shop: 'assistant', market: 'police', house: 'sleeper', jeweller: 'boss', vault: 'clerk', warehouse: 'docker', club: 'boss', prison: 'screw', laundry: 'screw', counting: 'clerk', insurance: 'clerk', arches: 'plain', garage: 'guard', docks: 'docker', sidings: 'guard', corner: 'granny', flat: 'sleeper', mugging: 'extra', robbery: 'clerk' };

export function drawEnding(ctx: Ctx, e: EndPicture, t: number, sec: number, v: { x0: number; x1: number; y0: number; y1: number }): void {
  const g = new Pen(ctx); const day = e.venue === 'shop' || e.venue === 'market' || e.venue === 'laundry' || e.venue === 'robbery'; const W = v.x1 - v.x0; const jail = e.venue === 'prison'; const floor = 742;
  // Dawn over the street, or broad daylight.
  const sky = day ? ['#8fb8cc', '#cfdcd4'] : ['#232c50', '#d98a5e']; for (let i = 0; i < 14; i++) g.rect(v.x0, v.y0 + (i * (floor - v.y0)) / 14, W, (floor - v.y0) / 14 + 1, mix(sky[0]!, sky[1]!, i / 13));
  if (!day) for (let i = 0; i < 26; i++) g.ell(v.x0 + dab(e.seed, i) * W, v.y0 + dab(e.seed, i + 40) * 240, 1.8, 1.8, 'rgba(255,250,230,0.7)');
  for (let i = 0; i < 16; i++) { const x = v.x0 + i * 118 - 20; const h = 170 + dab(e.seed, i + 80) * 190; g.rect(x, floor - h, 122, h, day ? '#8f9a9c' : '#2b2f48'); for (let k = 0; k < 8; k++) if (dab(e.seed, i * 9 + k) > 0.6) g.rect(x + 14 + (k % 3) * 34, floor - h + 24 + Math.floor(k / 3) * 46, 16, 22, day ? '#c2cccb' : '#e8b868'); if (i % 3 === 0) g.rect(x + 80, floor - h - 26, 14, 28, day ? '#8f9a9c' : '#2b2f48'); }
  // The building it happened to, with somebody at the window.
  const brick = byCity(e.city as never, { london: '#8a5a44', new_york: '#7a3f34', berlin: '#a89878' }); const bx = 890; g.rect(bx, 150, v.x1 - bx, floor - 150, brick); for (let r = 0; r < 37; r++) for (let i = 0; i < (v.x1 - bx) / 44; i++) g.rect(bx + i * 44 + (r % 2 ? 22 : 0), 152 + r * 16, 41, 13, sh(brick, 0.86 + dab(r * 40 + i) * 0.24)); g.rect(bx - 12, 138, v.x1 - bx + 12, 18, sh(brick, 0.6));
  const wx = 1070; const wy = 230; const ww = 390; const wh = 330; g.rect(wx - 18, wy - 18, ww + 36, wh + 36, '#e6dcc4', 3).rect(wx, wy, ww, wh, '#f6d890'); for (let i = 0; i < 9; i++) g.rect(wx + i * 44, wy, 20, wh, '#ecc978'); g.rect(wx, wy + wh - 70, ww, 70, '#9a6a40').rect(wx, wy + wh - 70, ww, 6, '#c99a64');
  const empty: Prop = { kind: e.venue === 'house' || e.venue === 'flat' || e.venue === 'corner' || e.venue === 'mugging' ? 'dresser' : e.venue === 'shop' || e.venue === 'jeweller' ? 'case' : 'safe', x: wx + 258, y: wy + wh - 58, w: 96, h: 32, tall: 62, seed: 3, tone: '#74482a' }; ctx.save(); ctx.beginPath(); ctx.rect(wx, wy, ww, wh); ctx.clip();
  paintProp(ctx, empty, { year: e.year, city: e.city, lit: true }); const loser = LOSER[e.venue] ?? 'clerk'; const face = bustFor(loser, e.seed % 100, e.year, e.city); const look = e.venue === 'mugging' ? { ...face, top: '#b8584a' } : face; const cheer = e.kind === 'caught'; drawPerson(ctx, { x: wx + 150, y: wy + wh - 6, scale: 236, look, pose: cheer ? 'talk' : e.kind === 'thin' ? 'idle' : 'guard', time: t, facing: 1 }); if (e.venue === 'house') drawPerson(ctx, { x: wx + 52, y: wy + wh - 4, scale: 158, look: { ...lookFor(e.year, 13, { age: 0 }), top: '#6fb0d0', bottom: '#6fb0d0' }, pose: 'idle', time: t + 1, facing: 1 });
  if (!cheer && e.kind !== 'thin') for (let i = 0; i < 4; i++) g.bend([wx + 250 + i * 30, wy + 126], [wx + 260 + i * 30, wy + 110], [wx + 270 + i * 30, wy + 126], 'rgba(110,70,40,0.5)', 3); // the clean patches in the dust
  ctx.restore(); g.rect(wx + ww / 2 - 5, wy, 10, wh, '#e6dcc4').rect(wx, wy + 120, ww, 8, '#e6dcc4').rect(wx - 28, wy + wh + 16, ww + 56, 14, '#cfc3a6');
  g.rect(v.x0, floor, W, v.y1 - floor, day ? '#9a978c' : '#4a4a58').rect(v.x0, floor, W, 10, day ? '#c2bfb2' : '#6a6a78'); for (let i = 0; i < 24; i++) g.line([[v.x0 + i * 82, floor + 10], [v.x0 + i * 82 - 34, v.y1]], day ? '#87847a' : '#3e3e4c', 2.4);
  if (jail) { g.rect(690, 190, 130, floor - 190, '#6d675c'); for (let r = 0; r < 34; r++) for (let i = 0; i < 4; i++) g.rect(692 + i * 34 + (r % 2 ? 14 : 0), 192 + r * 16, 30, 13, sh('#6d675c', 0.86 + dab(r * 9 + i) * 0.24)); if (e.kind !== 'caught') for (let i = 0; i < 9; i++) g.line([[684 + (i % 2) * 7, 180 + i * 40], [691 - (i % 2) * 7, 220 + i * 40]], '#e0c890', 9); }

  const d = dressThief(e.venue === 'prison' || e.venue === 'laundry' ? 'inside' : day ? 'day' : 'night', 0, e.lost, e.year, e.city); const you: PersonLook = { ...lookFor(e.year, 7, { age: 0.35, outfit: 'casual', hairStyle: 'short' }), skin: d.skin, hairColor: e.lost > 1 || jail || day ? d.hair : d.hatColor, top: d.coat, bottom: d.trousers, glasses: false, facialHair: false };
  const step = Math.min(1, sec / 1.5);
  if (e.kind === 'caught') {
    const law = bustFor(e.venue === 'prison' || e.venue === 'laundry' ? 'screw' : 'police', 41, e.year, e.city);
    g.rect(120, 470, 330, 190, byCity(e.city as never, { london: '#dfe4ea', new_york: '#2f4a7a', berlin: '#5a7a54' }), 20).poly([[170, 474], [214, 400], [372, 400], [410, 474]], '#26323a').rect(120, 560, 330, 26, byCity(e.city as never, { london: '#2f5aa0', new_york: '#f0f0ea', berlin: '#e8e6da' })).ell(290, 392, 22, 14, Math.sin(t * 12) > 0 ? '#4a8aff' : '#1d3a7a'); for (const x of [190, 384]) g.ell(x, 664, 38, 38, '#17181a').ell(x, 664, 17, 17, '#b9bfc0'); const f = Math.sin(t * 12) > 0; g.ell(290, 392, 150, 110, f ? 'rgba(80,140,255,0.2)' : 'rgba(80,140,255,0.05)');
    drawPerson(ctx, { x: 540, y: floor + 62, scale: 300, look: you, pose: 'cheer', time: t * 0.4, facing: -1 }); drawPerson(ctx, { x: 660, y: floor + 58, scale: 312, look: law, pose: 'talk', time: t, facing: -1 }); drawPerson(ctx, { x: 420, y: floor + 60, scale: 312, look: bustFor(e.venue === 'prison' ? 'screw' : 'police', 42, e.year, e.city), pose: 'idle', time: t, facing: 1 });
  } else {
    if (!day && !jail) paintProp(ctx, { kind: 'van', x: 40, y: 590, w: 300, h: 110, tall: 150, tone: '#5c7a84', seed: 6 }, { year: e.year, city: e.city, lit: true });
    const run = e.kind === 'chased'; const x = 610 - step * (run ? 150 : 70); drawPerson(ctx, { x, y: floor + 62, scale: 306, look: you, pose: run ? 'run' : e.kind === 'thin' ? 'walk' : 'carry', phase: (t * (run ? 1.8 : 0.8)) % 1, time: t, facing: -1, carryColor: '#a88f62' });
    if (run) drawPerson(ctx, { x: x + 236, y: floor + 58, scale: 306, look: bustFor(e.witness, 44, e.year, e.city), pose: 'run', phase: (t * 1.7 + 0.4) % 1, time: t, facing: -1 });
    if (e.kind === 'thin') { g.line([[x - 60, floor - 60], [x - 46, floor - 34]], '#d8d4c4', 3); g.ell(x + 90, floor + 70, 10, 4, '#d8d4c4'); }
    const show = e.goods.slice(-7); show.forEach((k, i) => paintGood(new Pen(ctx, x - 118 + (i % 4) * 34, floor - 112 - Math.floor(i / 4) * 36 + Math.sin(t * 9 + i) * 1.5, 1.7), k, undefined, e.year));
  }
  if (e.trophy) { const tx = 760; const ty = floor + 74; g.ell(tx, ty, 62, 13, 'rgba(0,0,0,0.3)').ring(tx, ty - 50, 78 + Math.sin(t * 4) * 3, 74, 'rgba(255,236,170,0.55)', 5); paintGood(new Pen(ctx, tx, ty, 3), 'silver', e.trophy); ctx.save(); ctx.font = 'italic 600 26px Georgia, "Times New Roman", serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff3d6'; ctx.fillText(trophyLine(e.trophy), tx, ty + 34); ctx.restore(); }
  if (e.venue === 'mugging' && e.kind !== 'caught') { // what was in the purse
    const px = 760; const py = 330; g.turned(px, py, -0.07, (p) => { p.rect(-92, -110, 184, 220, '#faf6ea', 3).rect(-78, -96, 156, 156, '#8fb0b8'); }); ctx.save(); ctx.beginPath(); ctx.rect(px - 78, py - 98, 156, 150); ctx.clip(); drawPerson(ctx, { x: px, y: py + 118, scale: 200, look: { ...lookFor(e.year, 5, { age: 0 }), top: '#c9584a' }, pose: 'idle', time: 0, facing: 1, shadow: false }); ctx.restore();
  }
}
const mix = (a: string, b: string, t: number): string => { const f = (h: string, i: number): number => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16); return `rgb(${[0, 1, 2].map((i) => Math.round(f(a, i) + (f(b, i) - f(a, i)) * t)).join(',')})`; };
