/** A business you run yourself: opening it, changing it, hiring for it, and the month passing. Money goes through here; the sums are in sums.ts. */
import type { RandomStream } from '../../engine/rng';
import { ageOf, birthDayForAge, createNpc, type Sim } from '../../engine/sim';
import { add, money, multiply, type Money } from '../../engine/money';
import { yearOfDay } from '../../engine/calendar';
import type { BusinessCompany, Npc } from '../../engine/state';
import { monthOf } from './when';
import { countryOfCity, neighbourhoodsOf } from '../countries';
import { TRADES } from './trades';
import { drift, handsFor, month, optionsFor, planOf, riskOf, shareOf, type Firm, type Place } from './sums';
import type { Hired, Rival, Taste, TradeId, TradeState, Trouble } from './types';

const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));
export const TASTES: readonly Taste[] = ['plain', 'smart', 'bold'];

/** Weeks of ordinary pay where the firm is, in the firm's money. */
export function weeksOf(sim: Sim, c: Pick<BusinessCompany, 'city' | 'treasury'>, weeks: number): Money {
  const pay = sim.economy.averageWeeklyEarnings(countryOfCity(c.city), sim.state.day);
  const m = multiply(pay, weeks);
  return m.currency === c.treasury.currency ? m : sim.economy.convert(m, c.treasury.currency, sim.state.day);
}

export const firmOf = (c: BusinessCompany): Firm => ({ trade: c.trade!, units: c.units, staff: c.staff, morale: c.staffMorale, name: c.reputation, known: c.clout });

/** What people want one of these to be, here and now. Places change slowly. Things sold everywhere go in and out. */
export function tasteOf(id: TradeId, city: BusinessCompany['city'], neighbourhood: string, year: number): Taste {
  const turn = [...id].reduce((n, x) => n + x.charCodeAt(0), 0);
  if (!TRADES[id].local) return TASTES[(turn + Math.floor((year + (turn % 4)) / 4) * 2 + Math.floor(year / 13)) % 3]!;
  const at = neighbourhoodsOf(city, year);
  if (at.working.includes(neighbourhood)) return (turn + Math.floor(year / 11)) % 3 === 0 ? 'bold' : 'plain';
  return at.upper.includes(neighbourhood) ? 'smart' : (turn + Math.floor(year / 9)) % 3 === 0 ? 'bold' : 'smart';
}

/** Trades nobody had yet. */
export const tradesOpen = (year: number): TradeId[] => (Object.keys(TRADES) as TradeId[]).filter((id) => year >= (TRADES[id].from ?? 0));

export function startTrade(id: TradeId, year: number, rng: RandomStream): TradeState {
  const trade = TRADES[id];
  const design: Record<string, string> = {};
  // Somebody else's idea of it: all right, and nobody will cross the road for it.
  trade.slots.forEach((s, i) => { const all = [...optionsFor(trade, i, year)].sort((a, b) => b.good - b.cost * 0.7 - (a.good - a.cost * 0.7)); design[s.id] = all[Math.min(1, all.length - 1)]!.id; });
  return {
    id, design, price: trade.stock && !trade.local ? 115 : 100, ads: {}, supplier: 'near', plan: (trade.plans.find((p) => p.id === 'steady' || p.id === 'usual') ?? trade.plans[0]!).id,
    team: {}, lifts: [], stale: 0, months: 0, earns: 0,
    rivals: trade.rivals.slice(0, 3).map((name) => newRival(name, rng)),
  };
}
const newRival = (name: string, rng: RandomStream): Rival => ({ name, good: 46 + rng.int(0, 18), price: 90 + rng.int(0, 22), size: 0.8 + rng.int(0, 4) / 10, ...(rng.chance(0.3) ? { rot: true } : {}) });

export function setTrade(c: BusinessCompany, change: { price?: number; plan?: string; supplier?: string; ads?: Record<string, number> }): void {
  const t = c.trade!;
  if (change.price !== undefined) t.price = Math.round(clamp(change.price, 60, 160));
  if (change.plan !== undefined && TRADES[t.id].plans.some((p) => p.id === change.plan)) t.plan = change.plan;
  if (change.supplier !== undefined) t.supplier = change.supplier;
  if (change.ads) for (const [id, level] of Object.entries(change.ads)) t.ads[id] = Math.round(clamp(level, 0, 3));
}

/** What it costs to change what you sell: more, the more of it there is. */
export const redesignWeeks = (c: BusinessCompany): number => TRADES[c.trade!.id].redo * Math.sqrt(c.units);
export function redesign(sim: Sim, c: BusinessCompany, design: Record<string, string>): void {
  const t = c.trade!;
  const trade = TRADES[t.id];
  const year = yearOfDay(sim.state.day);
  trade.slots.forEach((s, i) => { if (!optionsFor(trade, i, year).some((o) => o.id === design[s.id])) throw new Error('That cannot be had this year.'); });
  spend(sim, c, redesignWeeks(c), 'change it');
  t.design = { ...design };
  t.stale = 0;
}

export function spend(sim: Sim, c: BusinessCompany, weeks: number, what: string): void {
  const cost = weeksOf(sim, c, weeks);
  if (c.treasury.units < cost.units) throw new Error(`The company does not have the cash to ${what}.`);
  c.treasury = money(c.treasury.currency, c.treasury.units - cost.units);
}

// ---------------------------------------------------------------------------------------------------------------------
// People

/** What matters in each kind of post, from the numbers anybody could see in an interview. */
const SUITS = { good: ['creativity', 'intelligence'], pace: ['assertiveness', 'coordination'], risk: ['analytical', 'stressTolerance'], known: ['charisma', 'networking'] } as const;
const skillIn = (npc: Npc, does: keyof typeof SUITS): number => clamp(Math.round(22 + SUITS[does].reduce((n, a) => n + npc.attributes[a], 0) / 2 * 3.6), 20, 95);
/** Three people for a post: two who answered, and somebody you know who could do with it. */
export function interview(sim: Sim, c: BusinessCompany, postId: string, rng: RandomStream): void {
  const t = c.trade!;
  const post = TRADES[t.id].posts.find((p) => p.id === postId);
  if (!post) throw new Error('There is no such job here.');
  spend(sim, c, 0.5, 'put the advertisement in');
  const answered = [0, 1].map(() => createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, 24 + rng.int(0, 28)), context: 'work', occupation: post.label, relationship: 0 }));
  const busy = new Set([c.managementNpcId, ...c.executives.map((x) => x.npcId), ...Object.values(t.team).map((h) => h.npcId)]);
  const friend = Object.values(sim.state.npcs)
    .filter((n) => n.deathDay === undefined && !n.isBoss && n.relationship >= 45 && !busy.has(n.id) && ageOf(n, sim.state.day) >= 18 && ageOf(n, sim.state.day) < 65)
    .sort((a, b) => skillIn(b, post.does) - skillIn(a, post.does) || a.id.localeCompare(b.id))[0];
  t.applicants = { post: postId, people: [...answered, ...(friend ? [friend] : [])].map((n) => {
    const skill = skillIn(n, post.does);
    return { npcId: n.id, name: `${n.firstName} ${n.surname}`, skill, pay: Math.round((0.75 + skill / 70 - (n === friend ? 0.15 : 0)) * 100) / 100, since: sim.state.day, ...(n === friend ? { friend: true } : {}) };
  }) };
}
export function hire(sim: Sim, c: BusinessCompany, npcId: string): Hired {
  const t = c.trade!;
  const who = t.applicants?.people.find((p) => p.npcId === npcId);
  if (!t.applicants || !who || sim.state.npcs[npcId]?.deathDay !== undefined) throw new Error('They have taken something else.');
  t.team[t.applicants.post] = { npcId, name: who.name, skill: who.skill, pay: who.pay, since: sim.state.day };
  delete t.applicants;
  return t.team[Object.keys(t.team).find((k) => t.team[k]!.npcId === npcId)!]!;
}
export function letGo(c: BusinessCompany, postId: string): Hired {
  const who = c.trade!.team[postId];
  if (!who) throw new Error('Nobody has that job.');
  delete c.trade!.team[postId];
  c.staffMorale = clamp(c.staffMorale - 4, 0, 100);
  return who;
}

// ---------------------------------------------------------------------------------------------------------------------
// Trouble

export const troubleOf = (t: TradeState): Trouble | undefined => (t.trouble ? TRADES[t.id].troubles.find((x) => x.id === t.trouble!.id) : undefined);
export function answerTrouble(sim: Sim, c: BusinessCompany, answerId: string): string {
  const t = c.trade!;
  const answer = troubleOf(t)?.answers.find((x) => x.id === answerId);
  if (!answer) throw new Error('That has been settled.');
  // Trouble costs what it costs: what the till cannot cover, the bank does.
  if (answer.costs) {
    const cost = weeksOf(sim, c, answer.costs * Math.sqrt(c.units));
    const short = cost.units > c.treasury.units ? cost.units - c.treasury.units : 0n;
    c.treasury = money(c.treasury.currency, short > 0n ? 0n : c.treasury.units - cost.units);
    c.debt = money(c.debt.currency, c.debt.units + short);
  }
  c.reputation = clamp(c.reputation + (answer.name ?? 0), 0, 100);
  c.staffMorale = clamp(c.staffMorale + (answer.morale ?? 0), 0, 100);
  if (answer.want) t.lifts.push({ why: troubleOf(t)!.title, per: answer.want[0], until: monthOf(sim.state.day) + 1 + answer.want[1] });
  delete t.trouble;
  return answer.text;
}

// ---------------------------------------------------------------------------------------------------------------------
// Rivals, and joining up with one

/** How many sites or works a rival has, against yours. */
export const rivalSites = (c: BusinessCompany, r: Rival): number => Math.max(1, Math.round(c.units * r.size * 0.6));
export const rivalWeeks = (c: BusinessCompany, r: Rival): number => TRADES[c.trade!.id].open * rivalSites(c, r) * (0.55 + r.good / 110) * (r.looked && r.rot ? 0.6 : 1);
export function mergeBlocker(c: BusinessCompany, r: Rival): string | undefined {
  const t = c.trade!;
  if (t.merging) return `You are still joining up with ${t.merging.name}.`;
  if (t.months < 12) return 'Run your own for a year first.';
  if (t.rivals.length <= 1) return `The competition people will not have it. After ${r.name} there would be nobody else.`;
  return undefined;
}
export function lookAtBooks(sim: Sim, c: BusinessCompany, name: string): Rival {
  const r = rival(c, name);
  spend(sim, c, 1 + TRADES[c.trade!.id].open * 0.01, 'pay the accountants');
  r.looked = true;
  return r;
}
const rival = (c: BusinessCompany, name: string): Rival => {
  const r = c.trade!.rivals.find((x) => x.name === name);
  if (!r) throw new Error('They are not there any more.');
  return r;
};
export interface MergeTerms { name: string; pay: 'cash' | 'shares' | 'debt'; called: 'yours' | 'theirs' | 'both'; people: 'all' | 'half' }
/** Take a rival over. `room` is what the bank would still lend. */
export function takeOver(sim: Sim, c: BusinessCompany, terms: MergeTerms, room: Money): string {
  const t = c.trade!;
  const r = rival(c, terms.name);
  const no = mergeBlocker(c, r);
  if (no) throw new Error(no);
  const weeks = rivalWeeks(c, r);
  const price = weeksOf(sim, c, weeks);
  if (terms.pay === 'cash') spend(sim, c, weeks, `buy ${r.name}`);
  else if (terms.pay === 'debt') {
    if (room.units < price.units) throw new Error('The bank will not lend that much against the company.');
    c.debt = add(c.debt, price);
  } else {
    const whole = Number(c.valuation.units) + Number(price.units);
    c.equityPct = Math.max(1, c.equityPct * (whole > 0 ? Number(c.valuation.units) / whole : 0.5));
  }
  const sites = rivalSites(c, r);
  const hands = handsFor(t.id, sites);
  const before = c.name;
  c.units += sites;
  c.staff += terms.people === 'all' ? hands : Math.round(hands / 2);
  c.staffMorale = clamp(c.staffMorale - (terms.people === 'all' ? 4 : 16) - (terms.called === 'theirs' ? 5 : 0), 0, 100);
  c.valuation = add(c.valuation, multiply(price, 0.8));
  c.clout = clamp(c.clout + 5 * r.size, 0, 100);
  if (terms.called === 'theirs') { c.name = r.name; c.reputation = clamp((c.reputation + r.good + 8) / 2, 0, 100); }
  else if (terms.called === 'both') { c.name = `${before} ${r.name}`.slice(0, 48); c.staffMorale = clamp(c.staffMorale - 3, 0, 100); }
  t.rivals = t.rivals.filter((x) => x !== r);
  t.merging = { until: monthOf(sim.state.day) + (terms.people === 'all' ? 9 : 14), name: r.name };
  if (r.rot && !r.looked) {
    const hole = weeksOf(sim, c, weeks * 0.4);
    c.debt = add(c.debt, hole);
    return `${r.name} is yours. So is a drawer full of bills nobody mentioned. You did not look, and now you are looking.`;
  }
  return r.rot ? `${r.name} is yours, holes and all. You knew about the holes, and paid for a company with holes in it.` : `${r.name} is yours. For a while there are two of everything.`;
}

// ---------------------------------------------------------------------------------------------------------------------
// The month

/** One month of it. Changes the firm, and says what is worth saying. */
export function tradeMonth(sim: Sim, c: BusinessCompany, at: Place, rng: RandomStream): { profit: number; takings: number; costs: number; notes: string[] } {
  const t = c.trade!;
  const trade = TRADES[t.id];
  const notes: string[] = [];
  // Nobody answered. It was answered for you.
  if (t.trouble && t.trouble.month < at.month) {
    const all = troubleOf(t);
    if (all) notes.push(`${c.name}: ${answerTrouble(sim, c, all.answers.at(-1)!.id)}`); else delete t.trouble;
  }
  // People you picked can leave, or die, like anybody else.
  for (const [post, h] of Object.entries(t.team)) if (sim.state.npcs[h.npcId]?.deathDay !== undefined) { delete t.team[post]; notes.push(`${c.name} has lost ${h.name}.`); }
  const crowd = 0.9 + rng.next() * 0.2;
  const m = month(firmOf(c), at, { crowd });
  const news = m.report.news;

  const lean = c.staffAgreement === 'union' ? 7 : c.staffAgreement === 'lean' ? -9 : 0;
  c.staffMorale = clamp(c.staffMorale + (60 + lean - c.staffMorale) * 0.08 + (planOf(t).morale ?? 0) - (m.full > 1.25 ? 1.5 : 0), 0, 100);
  const away = m.report.wanted > 0 ? m.report.away / m.report.wanted : 0;
  const said = clamp(m.good * 1.12 + (100 - t.price) * 0.18 - away * 25, 5, 97);
  c.reputation = clamp(c.reputation + (said - c.reputation) * 0.07 + (planOf(t).name ?? 0), 0, 100);
  const loud = Object.values(t.ads).reduce((n, x) => n + x, 0);
  c.clout = clamp(c.clout + clamp((c.reputation - 48) / 45, -0.4, 0.9) * (0.7 + loud * 0.12) * (1 - c.clout / 160), 0, 100);
  t.stale += 1; t.months += 1;
  t.earns = t.months === 1 ? m.profit : t.earns * 0.72 + m.profit * 0.28;
  t.lifts = t.lifts.filter((l) => l.until > at.month);
  if (t.merging && t.merging.until <= at.month) { news.push(`You and ${t.merging.name} are one company now. Nobody says “their lot” any more.`); delete t.merging; }

  const share = shareOf(firmOf(c), at.taste);
  t.rivals = t.rivals.map((r) => drift(r, share, () => rng.next()));
  const r = t.rivals[rng.int(0, t.rivals.length - 1)];
  if (r && rng.chance(0.11)) {
    const poached = Object.entries(t.team).find(([, h]) => h.skill > 58 && c.staffMorale < 48);
    const what = rng.int(0, 3);
    if (poached && what < 2) { delete t.team[poached[0]]; news.push(`${r.name} has taken ${poached[1].name} from you. They did not have to offer much.`); }
    else if (what === 0) { r.good = clamp(r.good + 9, 20, 90); news.push(`${r.name} has brought out something better.`); }
    else if (what === 1) { r.price = clamp(r.price - 14, 65, 140); news.push(`${r.name} has cut its prices.`); }
    else if (what === 2) { r.good = clamp(r.good - 11, 20, 90); news.push(`${r.name} is in the papers, and not on purpose.`); }
    else { r.size = clamp(r.size + 0.15, 0.5, 1.8); news.push(`${r.name} is opening more of them.`); }
  }
  if (t.rivals.length < 3 && rng.chance(0.06)) {
    const name = trade.rivals.find((x) => !t.rivals.some((y) => y.name === x) && !c.name.includes(x));
    if (name) { t.rivals.push({ ...newRival(name, rng), size: 0.6 }); news.push(`Somebody new: ${name}.`); }
  }
  if (!t.trouble && t.months > 2 && rng.chance(riskOf(t) / 100)) {
    const fresh = trade.troubles.filter((x) => x.id !== t.lastTrouble);
    const pick = fresh[rng.int(0, fresh.length - 1)] ?? trade.troubles[0]!;
    t.trouble = { id: pick.id, month: at.month };
    t.lastTrouble = pick.id;
    notes.push(`${c.name}: ${pick.title.charAt(0).toLowerCase()}${pick.title.slice(1)}. You have until next month to say what happens.`);
  }
  t.report = m.report;
  if (t.months > 2 && t.earns < 0 && m.profit < 0 && t.months % 3 === 0) notes.push(`${c.name} is losing money. The board shows where it goes.`);
  return { profit: m.profit, takings: m.takings, costs: m.costs, notes };
}

/** What a firm like this is worth, before its cash: what it earns, or what the fittings would fetch. */
export function tradeWorthWeeks(c: BusinessCompany): number {
  const t = c.trade!;
  return Math.max(TRADES[t.id].open * c.units * 0.3, t.earns * (c.public ? 60 : 30) * (0.7 + c.reputation / 200));
}

