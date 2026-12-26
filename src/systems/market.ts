/**
 * The shops as something that happens to you: shortages, warehouses with too much, and crazes. Somebody always says
 * so first, and is right about two times in three. A price is the shop's own, moved by what is going on that month.
 */
import { yearOfDay } from '../engine/calendar';
import { log } from '../engine/events';
import { pace, tooSoon } from '../engine/pace';
import { createRng } from '../engine/rng';
import { addMoney, clamp, playerAge, type Sim } from '../engine/sim';
import { neg } from '../engine/money';
import type { GameState } from '../engine/state';
import type { ActionOutcome } from '../contracts/actions';
import { TURNS, type ShelfKind, type Turn } from '../data/market';
import { trackCommunityImpact } from './city/causes';
import { show, weeks } from './ordinary/kit';

export interface MarketState {
  /** What is going on, and until when. */
  now: { id: string; until: number }[];
  /** What is being said. Whether it is so is never shown. */
  said: { id: string; so: boolean; due: number }[];
  had: Record<string, number>;
  /** A cupboard full of tins. */
  tins?: number;
}
const AGAIN = 6 * 365;
const AT_ONCE = 2;
/** Selling on: what a shop, or a stranger, gives you for a thing as good as new. */
export const RESALE_BP = 5_500;

const turn = (id: string): Turn | undefined => TURNS.find((t) => t.id === id);
const view = (s: GameState): MarketState => s.market ?? { now: [], said: [], had: {} };
const of = (sim: Sim): MarketState => (sim.state.market ??= { now: [], said: [], had: {} });
const live = (s: GameState): Turn[] => view(s).now.map((n) => turn(n.id)).filter((t): t is Turn => Boolean(t));

/** What is happening to one shelf, if anything is. */
export const shelf = (s: GameState, kind: ShelfKind): Turn | undefined => live(s).find((t) => t.shelf === kind);
export const shelfBp = (s: GameState, kind: ShelfKind): number => shelf(s, kind)?.bp ?? 10_000;
/** When a thing has run out, the proper shops have none. Somebody always has some. */
const BACK_DOOR = new Set(['market', 'corner_shop', 'second_hand', 'online']);
export function outOf(s: GameState, kind: ShelfKind, shopKind: string | undefined): string | undefined {
  return shelf(s, kind)?.kind === 'short' && shopKind && !BACK_DOOR.has(shopKind) ? 'Sold out. Try the market, or the shop on the corner.' : undefined;
}
export interface MarketNews { text: string; kind: Turn['kind'] | 'rumour' }
export function marketNews(s: GameState): MarketNews[] {
  return [...live(s).map((t) => ({ text: t.line, kind: t.kind })), ...view(s).said.map((r) => turn(r.id)).filter((t): t is Turn => Boolean(t)).map((t) => ({ text: t.rumour, kind: 'rumour' as const }))];
}

export function marketMonthly(sim: Sim): void {
  const s = sim.state;
  const m = of(sim);
  const rng = createRng(`${s.seed}:market:${s.day}`, 'world');
  const year = yearOfDay(s.day);
  const tell = (title: string, text: string): void => { if (playerAge(sim) >= 8) log(sim, { kind: 'system', title, text, significance: 1, eventId: 'market' }); };
  for (const n of m.now.filter((x) => x.until <= s.day)) { const t = turn(n.id); if (t) tell('Back to normal', t.over); }
  m.now = m.now.filter((x) => x.until > s.day);
  for (const r of m.said.filter((x) => x.due <= s.day)) {
    const t = turn(r.id);
    if (!t || !r.so || m.now.length >= AT_ONCE || shelf(s, t.shelf)) continue;
    m.now.push({ id: t.id, until: s.day + (t.kind === 'craze' ? rng.int(90, 200) : rng.int(45, 130)) });
    tell(t.kind === 'short' ? 'There is none to be had' : t.kind === 'glut' ? 'Going cheap' : 'Everybody wants one', t.line);
    if (t.shelf === 'food' && !m.tins) s.player.stress = clamp(s.player.stress + 3, 0, 100);
  }
  m.said = m.said.filter((x) => x.due > s.day);
  // Things run out more in a country that is not well.
  const uneasy = Math.max(0, s.policyModifiers.unrestBp) / 10_000;
  if (m.now.length + m.said.length >= AT_ONCE || !rng.chance(0.09 + Math.min(0.12, uneasy * 0.2))) return;
  const open = TURNS.filter((t) => (t.from ?? 0) <= year && (t.to ?? 9999) >= year && !shelf(s, t.shelf) && !m.said.some((r) => turn(r.id)?.shelf === t.shelf) && (m.had[t.id] === undefined || s.day - m.had[t.id]! > AGAIN) && (t.kind !== 'short' || rng.chance(0.6 + uneasy)));
  if (!open.length) return;
  const t = rng.pick(open);
  m.had[t.id] = s.day;
  m.said.push({ id: t.id, so: rng.chance(0.66), due: s.day + rng.int(25, 60) });
}

// ---------------------------------------------------------------------------------------------------------------------
// The cupboard

export interface CupboardDeed { id: 'fill' | 'share' | 'sell'; label: string; hint: string; reason?: string }
export function cupboard(sim: Sim): CupboardDeed[] {
  const s = sim.state;
  if (playerAge(sim) < 16) return [];
  const cash = (n: number): string => show(sim, weeks(sim, n));
  const tins = view(s).tins;
  if (!tins) return [{ id: 'fill', label: 'Fill the cupboard', hint: `Tins, flour and candles, ${cash(0.1)}. In case.`, reason: tooSoon(sim, 'tins', 60) ?? (s.player.money.units < weeks(sim, 0.1).units ? 'Not this week.' : undefined) }];
  if (shelf(s, 'food')?.kind !== 'short') return [];
  return [
    { id: 'share', label: 'Share out your tins', hint: 'Up and down the street. They will remember it.' },
    { id: 'sell', label: 'Sell your tins at the door', hint: `About ${cash(0.3)}. They will remember that too.` },
  ];
}
export function doCupboard(sim: Sim, id: string): ActionOutcome {
  const listed = cupboard(sim).find((d) => d.id === id);
  if (!listed || listed.reason) return { ok: false, outcome: 'blocked', text: listed?.reason ?? 'Not now.' };
  const m = of(sim);
  const p = sim.state.player;
  if (id === 'fill') {
    pace(sim, 'tins', 60);
    addMoney(sim, neg(weeks(sim, 0.1)));
    m.tins = sim.state.day;
    return { ok: true, outcome: 'filled', text: 'You put it all away with the labels facing out. You go and look at it twice before bed.' };
  }
  delete m.tins;
  if (id === 'share') {
    trackCommunityImpact(sim, 6);
    p.happiness = clamp(p.happiness + 5, 0, 100);
    return { ok: true, outcome: 'shared', text: 'You keep back one tin, and nobody will ever know what was in it, because the label has come off. The whole street says good morning to you now.' };
  }
  addMoney(sim, weeks(sim, 0.3));
  trackCommunityImpact(sim, -6);
  return { ok: true, outcome: 'sold', text: 'They pay. They count it out into your hand, and say thank you, and look at the number on your door.' };
}
