/**
 * Shared pieces for ordinary life: money in weeks of pay, people, cards, and the shape every chapter has. Rolls come
 * from a stream keyed by the save, the matter and the day, so nothing here can shift another system's roll.
 */
import { yearOfDay } from '../../engine/calendar';
import { byRegion } from '../../world/countries';
import { log, systemCard } from '../../engine/events';
import { divRound, formatMoney, majorUnitOn, multiply, neg, roundToCoin, toMajor, type Money } from '../../engine/money';
import { createRng, type RandomStream } from '../../engine/rng';
import { addMoney, ageOf, birthDayForAge, clamp, createNpc, fullName, isAlive, playerAge, type Sim } from '../../engine/sim';
import type { Card, CardChoice, GameState, LogEntry, Npc, Sex } from '../../engine/state';
import { freshOrdinary, type OrdinaryState } from './types';

export const ORDINARY_CARD = 'ord_';

export interface Deed { id: string; label: string; hint?: string; reason?: string; primary?: boolean }
export interface Topic {
  id: TopicId;
  /** Tells apart several matters of one kind on the same page. */
  key?: string;
  title: string;
  meta?: string;
  lines: string[];
  people?: string[];
  /** One line each: who somebody is, their page if they have one, and what is known. */
  rows?: { id?: string; who: string; name: string; text: string }[];
  deeds: Deed[];
}
export type TopicId = 'claims' | 'suits' | 'victim' | 'jury' | 'work' | 'hustle' | 'luck' | 'street' | 'relatives' | 'debt' | 'secrets' | 'parents' | 'driving' | 'adoption' | 'tattoos' | 'cult' | 'protection' | 'talk' | 'kin' | 'lives' | 'emergency' | 'stash' | 'inlaws';

export interface Told { text: string; cards?: Card[]; /** The next card cannot wait behind the others. */ now?: boolean }
/** One matter of ordinary life. Deeds and cards are named `<topic>:<what>`. */
export interface Chapter {
  id: TopicId;
  topic(sim: Sim): Topic | undefined;
  /** Something the player does from a page. */
  act?(sim: Sim, what: string, arg: string): string;
  /** What is already under way moves on. */
  month?(sim: Sim): Card | undefined;
  /** Something may happen out of nowhere. Only one chapter gets a turn at a time. */
  chance?(sim: Sim): Card | undefined;
  answer?(sim: Sim, what: string, choice: string, card: Card): Told;
}

/** Looks without writing, so opening a page never changes a save. */
export const ordView = (s: GameState): OrdinaryState => s.ordinary ?? freshOrdinary(s.day);
export const ordOf = (sim: Sim): OrdinaryState => (sim.state.ordinary ??= freshOrdinary(sim.state.day));
export const rngOf = (sim: Sim, key: string): RandomStream => createRng(`${sim.state.seed}:ordinary:${key}:${sim.state.day}:${sim.state.ordinary?.months ?? 0}`, 'events');
export const yearNow = (sim: Sim): number => yearOfDay(sim.state.day);
/** A yearly chance, taken once a month. */
export const yearly = (rng: RandomStream, chance: number): boolean => rng.chance(Math.min(1, chance / 12));

export function weeks(sim: Sim, n: number): Money {
  const s = sim.state;
  const pay = sim.economy.convert(sim.economy.averageWeeklyEarnings(s.country, s.day), s.player.money.currency, s.day);
  return tidy(sim, multiply(pay, n));
}
/** Nobody quotes a price to the penny: small sums to the coin, larger ones to a round number. */
export function tidy(sim: Sim, m: Money): Money {
  const s = sim.state;
  const major = majorUnitOn(m.currency, s.day);
  const size = Math.abs(toMajor(m, s.day));
  if (size < 20) return roundToCoin(m, s.day);
  const step = major * (size < 200 ? 1n : size < 2000 ? 5n : size < 20000 ? 50n : 500n);
  return { ...m, units: divRound(m.units, step) * step };
}
/** "about a month", "about 7 months", "about 2 years": how long until a day. */
export function until(sim: Sim, day: number): string {
  const months = Math.max(1, Math.round((day - sim.state.day) / 30));
  if (months >= 24) return `about ${Math.round(months / 12)} years`;
  return months === 1 ? 'about a month' : `about ${months} months`;
}
export const show = (sim: Sim, m: Money): string => formatMoney(m, { date: sim.state.day });
export const price = (sim: Sim, n: number): string => show(sim, weeks(sim, n));
export const canPay = (sim: Sim, n: number): boolean => sim.state.player.money.units >= weeks(sim, n).units;
export const short = (sim: Sim, n: number): string | undefined => (canPay(sim, n) ? undefined : `That takes ${price(sim, n)}, and you do not have it.`);
export const give = (sim: Sim, n: number): void => addMoney(sim, weeks(sim, n));
export const charge = (sim: Sim, n: number): void => addMoney(sim, neg(weeks(sim, n)));

export function feel(sim: Sim, d: { happiness?: number; stress?: number; health?: number }): void {
  const p = sim.state.player;
  if (d.happiness) p.happiness = clamp(p.happiness + d.happiness, 0, 100);
  if (d.stress) p.stress = clamp(p.stress + d.stress, 0, 100);
  if (d.health) p.health = clamp(p.health + d.health, 1, 100);
}
export function bond(sim: Sim, id: string | undefined, d: { liking?: number; grudge?: number; favour?: number }): void {
  const n = id ? sim.state.npcs[id] : undefined;
  if (!n || !isAlive(n)) return;
  if (d.liking) n.relationship = clamp(n.relationship + d.liking, -100, 100);
  if (d.grudge) n.grudge = clamp(n.grudge + d.grudge, 0, 100);
  if (d.favour) n.favour = clamp(n.favour + d.favour, 0, 100);
}

export const note = (sim: Sim, title: string, text: string, opts: { weight?: number; people?: string[]; kind?: LogEntry['kind']; threads?: string[] } = {}): void =>
  log(sim, { kind: opts.kind ?? 'milestone', title, text, significance: opts.weight ?? 3, npcIds: opts.people ?? [], eventId: 'ordinary', ...(opts.threads ? { threads: opts.threads } : {}) });

export function deal(sim: Sim, id: `${TopicId}:${string}`, title: string, body: string, choices: CardChoice[], people: Record<string, string> = {}): Card {
  return systemCard(sim, `${ORDINARY_CARD}${id}`, { title, body, choices, category: 'life', interrupt: 'people', significance: 3, roles: people });
}
export const pick = (id: string, label: string, hint?: string, extra: Partial<CardChoice> = {}): CardChoice => ({ id, label, ...(hint ? { hint } : {}), ...extra });
/** A choice that costs money, closed when there is not enough. */
export function paid(sim: Sim, id: string, label: string, n: number, hint = ''): CardChoice {
  const why = short(sim, n);
  return pick(id, label, why ?? `${hint}${hint ? ' ' : ''}${price(sim, n)}.`, why ? { disabled: true } : {});
}

export function person(sim: Sim, rng: RandomStream, o: { from: number; to: number; sex?: Sex; job?: string; context?: Npc['context']; liking?: number; surname?: string }): Npc {
  const n = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(o.from, o.to)), context: o.context ?? 'other', relationship: o.liking ?? 0, ...(o.sex ? { sex: o.sex } : {}), ...(o.job ? { occupation: o.job } : {}), ...(o.surname ? { surname: o.surname } : {}) });
  n.tier = 'background';
  return n;
}

export const he = (n: { sex: Sex }): string => (n.sex === 'female' ? 'she' : 'he');
export const him = (n: { sex: Sex }): string => (n.sex === 'female' ? 'her' : 'him');
export const his = (n: { sex: Sex }): string => (n.sex === 'female' ? 'her' : 'his');
export const cap = (t: string): string => t.replace(/^./, (c) => c.toUpperCase());
export const nameOf = (sim: Sim, id: string | undefined): string | undefined => (id && sim.state.npcs[id] ? fullName(sim.state.npcs[id]!) : undefined);
export const living = (sim: Sim): Npc[] => Object.values(sim.state.npcs).filter(isAlive);
export const family = (sim: Sim, ...relations: Npc['relation'][]): Npc[] => living(sim).filter((n) => n.relation && relations.includes(n.relation));
export const adultFamily = (sim: Sim): Npc[] => family(sim, 'mother', 'father', 'sibling', 'child').filter((n) => ageOf(n, sim.state.day) >= 18);
export const adult = (sim: Sim): boolean => playerAge(sim) >= 18;
/** One of your visible abilities, as −1…1 around an ordinary person. */
export const knack = (sim: Sim, id: keyof GameState['player']['attributes']): number => clamp((sim.state.player.attributes[id] - 10) / 10, -1, 1);
export const settle = <T>(list: T[], item: T): void => { const i = list.indexOf(item); if (i >= 0) list.splice(i, 1); };
export function shuffled<T>(rng: RandomStream, items: readonly T[]): T[] {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) { const j = rng.int(0, i); [list[i], list[j]] = [list[j]!, list[i]!]; }
  return list;
}
export const partner = (sim: Sim): Npc | undefined => living(sim).find((n) => n.bond === 'spouse' || n.bond === 'partner');
export const parents = (sim: Sim): Npc[] => family(sim, 'mother', 'father');
export const ageNow = (sim: Sim, n: Npc): number => ageOf(n, sim.state.day);
export const percent = (m: Money, p: bigint): Money => ({ currency: m.currency, units: (m.units * p) / 100n });
export const lastOf = <T>(list: readonly T[], test: (t: T) => unknown): T | undefined => list.filter(test).at(-1);

/** Where the two systems differ in kind, not only in words. */
export const layJudges = (sim: Sim): boolean => byRegion(sim.state.region, { uk: false, us: false, de: true });
export const juriesSetDamages = (sim: Sim): boolean => byRegion(sim.state.region, { uk: false, us: true, de: false });
export const bigDamages = (sim: Sim): boolean => byRegion(sim.state.region, { uk: false, us: true, de: false });
/** England has taken ten out of twelve since 1967. */
export const tenWillDo = (sim: Sim): boolean => byRegion(sim.state.region, { uk: yearNow(sim) >= 1967, us: false, de: false });
