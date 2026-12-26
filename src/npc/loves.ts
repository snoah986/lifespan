/**
 * What makes each person happy. Everybody is born leaning towards some of it, life adds and takes away, and how well
 * it is fed sets the mood they settle at (docs/HAPPINESS_REDESIGN.md). The same rules for the player and everyone else.
 *
 * Kept on the person (`Person.loves`), worked out the first time it is needed from who they are, so older saves load
 * and nothing here moves another system's rolls.
 */
import type { Day } from '../engine/calendar';
import { createRng, type RandomStream } from '../engine/rng';
import { ageOf, clamp, personSeed } from '../engine/sim';
import type { GameState, Npc, Person } from '../engine/state';
import { LOVES, LOVE_IDS, type LoveId } from './lovesPool';

export interface Love {
  id: LoveId;
  since: Day;
  /** 0–100: how much of it they have been getting. Never shown as a number. */
  fed: number;
  /** The player has worked out that it matters. */
  known?: boolean;
  /** Since when it has had next to nothing. */
  dry?: Day;
}
/** People nothing moves are not all the same: some have not found it, some do not need it, some are cold. */
export type Empty = 'searching' | 'easy' | 'cold';
export interface Loves { held: Love[]; empty?: Empty }

export const MOST = 5;
const HOW_MANY: readonly { item: number; weight: number }[] = [
  { item: 0, weight: 6 }, { item: 1, weight: 17 }, { item: 2, weight: 29 }, { item: 3, weight: 26 }, { item: 4, weight: 15 }, { item: 5, weight: 7 },
];
export const WELL = 55;
export const THIN = 22;

/**
 * How dark somebody is, 0–20. Nearly everybody is near the bottom; about one in a hundred is a different kind of
 * person, and most of those never hurt anyone. It has nothing to do with illness (AGENTS.md invariant 6 and 7).
 */
export function darkness(p: Person): number {
  const roll = createRng(`cold:${personSeed(p)}`, 'health').next();
  return clamp(p.attributes.darkTriadPotential + (roll < 0.012 ? 12 : roll < 0.04 ? 6 : 0), 0, 20);
}

function weightFor(id: LoveId, p: Person, dark: number, from: readonly LoveId[]): number {
  const d = LOVES[id];
  if (id === 'cruelty') return dark >= 13 ? 3 : 0;
  if (id === 'control') return dark >= 9 ? (dark - 7) * 0.7 : 0;
  let pull = 0;
  for (const [a, k] of Object.entries(d.lean)) pull += k * ((p.attributes[a as keyof Person['attributes']] - 10) / 6);
  if (id === 'rules') pull += (p.attributes.criminalTendency - 3) / 4;
  if (id === 'gambling') pull += (p.attributes.addictionVulnerability - 3) / 5;
  if (dark >= 12 && ['family', 'helping', 'children', 'friends', 'animals'].includes(id)) pull -= 2;
  if (dark >= 9 && ['power', 'winning', 'risk', 'money', 'rules'].includes(id)) pull += 0.8;
  return d.common * Math.exp(clamp(pull, -3, 3)) * (from.includes(id) ? 2 : 1);
}

function choose(rng: RandomStream, p: Person, have: readonly LoveId[], from: readonly LoveId[] = []): LoveId | undefined {
  const dark = darkness(p);
  const list = LOVE_IDS.filter((id) => !have.includes(id)).map((item) => ({ item, weight: weightFor(item, p, dark, from) })).filter((x) => x.weight > 0);
  return list.length ? rng.weighted(list) : undefined;
}

/** What somebody would hold, from who they are and what their parents are like. */
export function rollLoves(root: string, p: Person, parents: readonly (Loves | undefined)[] = [], today: Day = p.birthDay): Loves {
  const rng = createRng(`${root}:loves:${personSeed(p)}`, 'health');
  const from = parents.flatMap((l) => l?.held.map((h) => h.id) ?? []);
  const n = rng.weighted(HOW_MANY);
  const held: Love[] = [];
  for (let i = 0; i < n; i++) {
    const id = choose(rng, p, held.map((h) => h.id), from);
    if (!id) break;
    held.push({ id, since: Math.min(today, p.birthDay + LOVES[id].from * 365), fed: 34 + rng.int(0, 16) });
  }
  if (held.length) return { held };
  return { held, empty: darkness(p) >= 9 ? 'cold' : rng.chance(0.55) ? 'searching' : 'easy' };
}

/** Looks without writing, so opening a page never changes a save. */
export function lovesView(s: GameState, p: Person): Loves {
  if (p.loves) return p.loves;
  const parents = (p.parentIds ?? []).map((id) => (id === s.player.id ? s.player : s.npcs[id])?.loves);
  return rollLoves(s.seed, p, parents, s.day);
}
export const lovesOf = (s: GameState, p: Person): Loves => (p.loves ??= lovesView(s, p));

/** The ones somebody is old enough for. */
export const alive = (l: Loves, age: number): Love[] => l.held.filter((h) => age >= LOVES[h.id].from);
export const holds = (s: GameState, p: Person, id: LoveId): Love | undefined => lovesView(s, p).held.find((h) => h.id === id);

/** How well a person's loves are fed, 0–100: the average, pulled towards the best one, since one good thing carries a life. */
export function fedness(held: readonly Love[]): number {
  if (!held.length) return 40;
  const all = held.map((h) => h.fed);
  return (all.reduce((a, b) => a + b, 0) / all.length) * 0.65 + Math.max(...all) * 0.35;
}

/** The mood somebody drifts back to. 58 was everybody's, once; now it is the middle. */
export function moodBase(p: Person, age: number): number {
  if (!p.loves || age < 5) return 58;
  const held = alive(p.loves, age);
  if (!held.length) return p.loves.empty === 'easy' ? 61 : p.loves.empty === 'cold' ? 49 : p.loves.empty === 'searching' ? 51 : 57;
  return clamp(39 + fedness(held) * 0.42, 38, 82);
}

export function gain(l: Loves, id: LoveId, day: Day, fed = 50): Love | undefined {
  if (l.held.length >= MOST || l.held.some((h) => h.id === id)) return undefined;
  const love: Love = { id, since: day, fed };
  l.held.push(love);
  delete l.empty;
  return love;
}
export function lose(l: Loves, id: LoveId): void {
  l.held = l.held.filter((h) => h.id !== id);
  if (!l.held.length) l.empty = 'searching';
}
export const feed = (l: Loves, id: LoveId, by: number): void => {
  const h = l.held.find((x) => x.id === id);
  if (h) h.fed = clamp(h.fed + by, 0, 100);
};

/** What the life around somebody gives them of one thing, 0–100. */
function theirDose(n: Npc, id: LoveId, age: number, luck: number): number {
  const job = n.occupation ?? '';
  const taken = n.bond === 'spouse' || n.bond === 'partner';
  let dose = 24 + luck;
  if (job && LOVES[id].jobs?.test(job)) dose += id === 'work' ? 25 : 45;
  if (id === 'romance' && taken) dose += n.relationship * 0.6;
  if (id === 'family' && n.relation) dose += clamp(n.relationship * 0.4, -20, 35);
  if (id === 'friends' && n.bond === 'friend') dose += clamp(n.relationship * 0.4, -10, 35);
  if (['sport', 'fighting', 'dancing', 'risk'].includes(id) && (age > 55 || n.health < 45)) dose -= 25;
  if (id === 'solitude' && !taken) dose += 20;
  return clamp(dose, 0, 95);
}

/**
 * A year of somebody else's life. Their loves move towards what the year gave them; now and then one arrives or goes.
 * Returns whether they are going without, which is what makes them drink, stray, or stop ringing.
 */
export function lovesYear(s: GameState, n: Npc, age: number): boolean {
  const l = lovesOf(s, n);
  if (age < 5) return false;
  const rng = createRng(`${s.seed}:lovesyear:${personSeed(n)}:${age}`, 'health');
  for (const h of l.held) h.fed = clamp(Math.round(h.fed + (theirDose(n, h.id, age, rng.int(-14, 34)) - h.fed) * 0.55), 0, 100);
  if (l.empty !== 'cold' && rng.chance((age < 30 ? 0.03 : 0.01) * (l.empty === 'easy' ? 0.4 : 1))) { const id = choose(rng, n, l.held.map((h) => h.id)); if (id) gain(l, id, s.day); }
  if (l.held.length > 1 && rng.chance(0.012)) lose(l, l.held.reduce((a, b) => (b.fed < a.fed ? b : a)).id);
  const now = alive(l, age);
  return now.length > 0 && fedness(now) < THIN;
}

/** What the player could say about somebody they know well. The dark ones only ever show as a manner. */
export function lovesInWords(s: GameState, n: Npc): string[] {
  if (n.relationship < 15 && !n.relation && n.bond !== 'spouse' && n.bond !== 'partner') return [];
  const age = ageOf(n, s.day);
  const l = lovesView(s, n);
  const seen = alive(l, age).filter((h) => !LOVES[h.id].dark);
  if (!seen.length) return l.empty === 'easy' ? [`${n.firstName} does not seem to need much.`] : [];
  const lines = seen.slice(0, n.relationship >= 45 || n.relation ? 4 : 2).map((h) => `${n.firstName} ${LOVES[h.id].theirs}${h.fed < THIN ? ', and has had none of it lately' : ''}.`);
  return lines;
}

/** After death everybody is told everything. */
export function lovesTold(s: GameState, p: Person): { id: LoveId; label: string; fed: string; dark: boolean }[] {
  const l = p.loves;
  if (!l) return [];
  return l.held.filter((h) => (p.deathDay ?? s.day) - p.birthDay >= LOVES[h.id].from * 365).map((h) => ({
    id: h.id, label: LOVES[h.id].label, dark: Boolean(LOVES[h.id].dark),
    fed: h.fed >= WELL ? 'Had plenty of it' : h.fed >= THIN ? 'Had some of it' : 'Went without',
  }));
}
