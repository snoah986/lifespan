/** Where things are in the 1600 by 900 room, for the painter and for the mouse. */
import { hasJury } from './skins';
import { papersOf, type Sim, type Target } from './sim';

export interface Spot2 { readonly x: number; readonly y: number; readonly r: number }
export const TABLE_Y = 748;
/** The Crown sits by the jury, so for them the room is the other way round. */
export const flipped = (sim: Sim): boolean => sim.config.mode === 'prosecution';
export const across = (sim: Sim, x: number): number => (flipped(sim) ? 1600 - x : x);

export const witnessAt = (sim: Sim): Spot2 => ({ x: across(sim, 232), y: 372, r: 70 });
export const counselAt = (sim: Sim): Spot2 => (sim.config.mode === 'tribunal' ? { x: 1440, y: 392, r: 47 } : sim.play.kind === 'order' ? { x: 610, y: 610, r: 44 } : { x: across(sim, 1006), y: 402, r: 38 });
export const judgeAt = (sim: Sim): Spot2 => (sim.config.mode === 'tribunal' ? deciderAt(sim, 1) : { x: 800, y: 158, r: 47 });
/** Whoever decides: twelve in a box, five along the bench, or three behind a table. */
export function deciderAt(sim: Sim, i: number): Spot2 {
  if (sim.config.mode === 'hearing') { const high = sim.config.skin.room === 'appeal'; return { x: 420 + i * 380, y: high ? 214 : 246, r: high ? 58 : 60 }; }
  if (sim.config.mode === 'tribunal') return { x: 660 + i * 205, y: 178, r: 42 };
  if (!hasJury(sim.config.city)) return { x: 520 + i * 140, y: i === 2 ? 150 : 166, r: i === 2 ? 45 : 37 };
  const row = i < 6 ? 0 : 1; return { x: across(sim, 1118 + (i % 6) * 80 + row * 14), y: 372 + row * 104, r: 28 };
}
export const tableSlot = (i: number, n: number): Spot2 => ({ x: 800 + (i - (n - 1) / 2) * Math.min(158, 700 / n), y: 822, r: 118 });
export const HELD: Spot2 = { x: 800, y: 606, r: 206 };
export const RAISED: Spot2 = { x: 800, y: 508, r: 300 };
export const PAGE: Spot2 = { x: 890, y: 622, r: 438 };
export const boardSlot = (i: number, n: number): Spot2 => ({ x: 868 + (i - (n - 1) / 2) * (n > 4 ? 122 : 140), y: 470, r: n > 4 ? 108 : 124 });
export const thoughtAt = (i: number): Spot2 => ({ x: 700 + (i - 1) * 270 + 130, y: 690, r: 172 });
export const cardAt = (i: number, n: number): Spot2 => ({ x: 800 + (i - (n - 1) / 2) * 260, y: 752, r: 170 });
export const NOTE: Spot2 = { x: 1190, y: 800, r: 120 };
export const JUROR: Spot2 = { x: 800, y: 372, r: 92 };

const near = (s: Spot2, x: number, y: number, w = s.r * 0.62, h = w): boolean => Math.abs(x - s.x) <= w && Math.abs(y - s.y) <= h;

/** Where on the page the pointer is. */
export const onPage = (x: number, y: number): { x: number; y: number } => ({ x: (x - PAGE.x) / PAGE.r, y: (y - PAGE.y) / PAGE.r });

export function hit(sim: Sim, x: number, y: number): Target | null {
  const p = sim.play;
  if (sim.offer.state === 'open' && near(NOTE, x, y, 92, 62)) return { kind: 'note' };
  if (p.kind === 'closing') { for (let i = 0; i < p.cards.length; i++) if (near(cardAt(i, p.cards.length), x, y, 120, 110)) return { kind: 'card', i }; return y < 620 ? { kind: 'juror' } : null; }
  if (p.kind === 'ask') {
    for (let i = 0; i < 3; i++) if (near(thoughtAt(i), x, y, 118, 112)) return { kind: 'thought', i };
    for (let i = 0; i < 3; i++) { const s = deciderAt(sim, i); if (near(s, x, y, 170, 200)) return { kind: 'member', i }; }
    return y > 560 ? { kind: 'self' } : null;
  }
  const n = p.kind === 'cross' || p.kind === 'order' ? sim.table.length : 0;
  if (p.kind === 'cross' && p.paper && p.mode !== 'exchange') { const at = onPage(x, y); if (Math.abs(at.x) < 0.7 && Math.abs(at.y) < 0.5 && papersOf(sim.theCase).length) return { kind: 'witness' }; }
  for (let i = 0; i < n; i++) if (near(tableSlot(i, n), x, y, 72, 70)) return { kind: 'exhibit', i };
  const w = witnessAt(sim);
  if (p.kind === 'cross' && p.mode === 'talk' && near(bubbleAt(sim), x, y, 175, 62)) return { kind: 'bubble' };
  if (near(w, x, y + 60, 160, 260)) return p.kind === 'cross' && p.mode === 'exchange' ? { kind: 'counsel' } : { kind: 'witness' };
  if (near(HELD, x, y, 130, 130)) return { kind: 'witness' };
  const c = counselAt(sim); if (near(c, x, y + 40, 190, 190)) return { kind: 'counsel' };
  return null;
}
export const bubbleAt = (sim: Sim): Spot2 => (sim.config.mode === 'tribunal' ? { x: 444, y: 436, r: 78 } : { x: across(sim, 500), y: 432, r: 100 });
