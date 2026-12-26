/**
 * What one month does to a business you run. Pure: a firm and a place go in, a report comes out.
 *
 * Money is counted in weeks of ordinary pay, so one set of numbers does for 1955 and 2025. Sales are the smaller of how many
 * want it and how many the people there can make or serve. Who wants it depends on how good it is, what it costs, what it is
 * called by now, and what the rivals are offering.
 */
import { ADS, SUPPLIERS, TRADES, type Supplier } from './trades';
import type { Option, Plan, Rival, Taste, Trade, TradeReport, TradeState } from './types';

export interface Firm { trade: TradeState; units: number; staff: number; /** Out of a hundred. */ morale: number; name: number; known: number }
export interface Place { year: number; month: number; /** How busy the place and the times are; 1 is ordinary. */ busy: number; rent: number; /** What people here want one to be. */ taste: Taste; /** On top of wages: agreements, taxes on jobs. */ wages: number }
/** What luck did this month. Left out, the sums are a forecast. */
export interface Luck { crowd: number }

const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));
const WEEKS = 4.33;
/** Everybody who might buy one, against four equal firms sharing them. */
const CROWD = 4;
/** Tax on what is sold, light, heat, insurance, and the person who does the books. */
const BILLS = 0.2;

export const optionsFor = (trade: Trade, slot: number, year: number): Option[] => trade.slots[slot]!.options.filter((o) => year >= (o.from ?? 0) && year <= (o.to ?? 9999));
export const chosen = (t: TradeState): Option[] => TRADES[t.id].slots.map((s) => s.options.find((o) => o.id === t.design[s.id]) ?? s.options[0]!);
export const planOf = (t: TradeState): Plan => TRADES[t.id].plans.find((p) => p.id === t.plan) ?? TRADES[t.id].plans[0]!;
export const supplierOf = (t: TradeState): Supplier => SUPPLIERS.find((s) => s.id === t.supplier) ?? SUPPLIERS[0]!;
export const adsFor = (trade: Trade, year: number, units: number) => ADS.filter((ad) => year >= ('from' in ad ? ad.from : 0) && (ad.id === 'posters' || ad.local || !trade.local || units >= 5));
const skillOf = (t: TradeState, does: 'good' | 'pace' | 'risk' | 'known'): number => TRADES[t.id].posts.filter((p) => p.does === does).reduce((n, p) => n + (t.team[p.id] ? t.team[p.id]!.skill - 40 : 0), 0);

/** How many people are needed to look after an ordinary month. */
export const handsFor = (id: TradeState['id'], units: number): number => TRADES[id].hands * units;

/** How good the thing is, out of a hundred. */
export function goodness(t: TradeState, taste: Taste): number {
  const parts = chosen(t);
  const fits = parts.filter((o) => o.taste === taste).length;
  const tired = Math.min(26, t.stale * TRADES[t.id].tires);
  return clamp(38 + parts.reduce((n, o) => n + o.good, 0) + fits * 3 + supplierOf(t).good + skillOf(t, 'good') / 4 - tired, 3, 97);
}

/** How much one firm pulls people in; four ordinary firms pull at 1 each. */
const pull = (good: number, price: number, name: number): number => Math.exp((good - 55) / 22) * Math.exp(-2.2 * (price / 100 - 1)) * (0.5 + name / 120);

/** Per cent of people who want one that come to you, with the rivals as they are. */
export function shareOf(f: Pick<Firm, 'trade' | 'name'>, taste: Taste): number {
  const you = pull(goodness(f.trade, taste), f.trade.price, f.name);
  const them = f.trade.rivals.reduce((n, r) => n + pull(r.good, r.price, 60) * r.size, 0);
  // Somebody always stays at home, or goes somewhere nobody has heard of.
  return you / (you + them + 0.6);
}

/** How likely something is to go wrong this month, in per cent. */
export function riskOf(t: TradeState): number {
  return clamp(4 + chosen(t).reduce((n, o) => n + o.risk, 0) * 0.7 + supplierOf(t).risk * 0.7 + (planOf(t).risk ?? 0) * 0.8 - Math.max(0, skillOf(t, 'risk')) / 9, 1, 28);
}

/** How many an ordinary site could make or serve, as a part of an ordinary month there. */
export function capacityOf(f: Firm): number {
  const t = f.trade;
  const pace = 1 + (chosen(t).reduce((n, o) => n + o.pace, 0) + (planOf(t).pace ?? 0) + skillOf(t, 'pace') / 3) / 100;
  const hands = f.staff / TRADES[t.id].hands;
  return Math.min(hands * 1.3 * pace * (0.75 + f.morale / 240), f.units * 1.7);
}

export function month(f: Firm, at: Place, luck?: Luck): { profit: number; takings: number; costs: number; report: TradeReport; good: number; share: number; full: number } {
  const t = f.trade;
  const trade = TRADES[t.id];
  const plan = planOf(t);
  const supplier = supplierOf(t);
  const parts = chosen(t);
  const good = goodness(t, at.taste);
  const share = shareOf(f, at.taste);
  const ads = adsFor(trade, at.year, f.units).map((ad) => ({ ad, level: clamp(t.ads[ad.id] ?? 0, 0, 3) })).filter((x) => x.level > 0);
  const heard = 1 + (ads.reduce((n, x) => n + x.ad.per * Math.sqrt(x.level), 0) + Math.max(0, skillOf(t, 'known')) / 4) / 100;
  const lifts = t.lifts.filter((l) => l.until > at.month);
  const lifted = Math.max(0.3, 1 + ((plan.want ?? 0) + lifts.reduce((n, l) => n + l.per, 0)) / 100);
  // A place has the people who live round it. A thing sold everywhere reaches as far as its name does.
  const reach = trade.local ? f.units * (1 + f.known / 400) : 1 + Math.pow(f.known / 9, 1.75);
  const season = 1 + SEASON[at.month % 12]! * (t.id === 'gym' ? -1 : 1) * 0.5;
  const expected = reach * CROWD * share * heard * lifted * at.busy * season;
  const wanted = expected * (luck?.crowd ?? 1);
  const room = capacityOf(f);
  const made = trade.stock ? Math.min(room, expected * (plan.run ?? 1)) : Math.min(room, wanted);
  const sold = Math.min(made, wanted);
  const each = clamp(trade.stuff + parts.reduce((n, o) => n + o.cost, 0) + supplier.cost + (plan.cost ?? 0), 4, 95) / 100;

  const takings = trade.takes * sold * (t.price / 100);
  const stuff = trade.takes * made * each;
  // What is left over is let go for a third of what it cost.
  const back = trade.takes * (made - sold) * each * 0.33;
  const wages = f.staff * trade.pay * WEEKS * at.wages;
  const team = Object.values(t.team).reduce((n, h) => n + h.pay * WEEKS, 0);
  const rent = trade.rent * f.units * at.rent;
  const bills = takings * BILLS + trade.rent * f.units * 0.35;
  const adCost = ads.reduce((n, x) => n + x.ad.each * x.level, 0) * (trade.takes / 30) * Math.pow(Math.max(1, trade.local ? f.units : reach), 0.8);
  const clash = t.merging && t.merging.until > at.month ? takings * 0.07 : 0;
  const costs = stuff - back + wages + team + rent + bills + adCost + clash;

  const n = (x: number): number => Math.round(x * trade.sells);
  const away = Math.max(0, wanted - made);
  const left = Math.max(0, made - sold);
  const line = (label: string, weeks: number, why?: string) => ({ label, weeks: Math.round(weeks * 100) / 100, ...(why ? { why } : {}) });
  const report: TradeReport = {
    month: at.month, wanted: n(wanted), sold: n(sold), away: n(away), left: n(left), news: [],
    lines: [
      line('Taken', takings, `${n(sold).toLocaleString('en-GB')} ${trade.unit[1]}`),
      line('What went into them', -(stuff - back), left > made * 0.08 ? `${n(left).toLocaleString('en-GB')} were left over` : undefined),
      line('Wages', -wages, `${f.staff} ${f.staff === 1 ? 'person' : 'people'}`),
      ...(team > 0 ? [line('The people you picked', -team)] : []),
      line('Rent', -rent),
      line('Tax, light and insurance', -bills),
      ...(adCost > 0 ? [line('Being heard of', -adCost)] : []),
      ...(clash > 0 ? [line(`Joining up with ${t.merging!.name}`, -clash, 'two of everything, for now')] : []),
    ],
  };
  return { profit: takings - costs, takings, costs, report, good, share, full: room > 0 ? wanted / room : 9 };
}

/** December is busy and January is not. Gyms are the other way round. */
const SEASON = [-0.16, -0.12, -0.03, 0, 0.04, 0.05, 0.04, 0.02, 0, 0.02, 0.05, 0.16] as const;

/** The one thing most worth looking at, in plain words. */
export function advice(f: Firm, at: Place): string {
  const now = month(f, at);
  const trade = TRADES[f.trade.id];
  if (now.full > 1.12 && now.profit < 0) return 'Plenty of people want one, and you lose money on it at this price. Put the price up.';
  if (now.full > 1.12) return f.staff / (trade.hands * f.units) >= 1.3 ? 'The place is as full as it can get. Another site, or a higher price.' : 'More people want one than you can serve. Take somebody on, or put the price up.';
  if (now.full < 0.72 && f.staff > 1) return 'People are standing about. You are paying for hands you do not need.';
  if (now.good < 48) return 'It is not very good, and people can tell. Look at what you sell.';
  if (f.trade.stale * trade.tires > 14) return 'People have seen it before. Bring out something new.';
  const best = [...f.trade.rivals].sort((a, b) => b.size * b.good - a.size * a.good)[0];
  if (best && now.share < 0.17) return `${best.name} is taking your customers. Be better than they are, or cheaper.`;
  if (f.morale < 42) return 'The people who work here are unhappy. That slows everything down.';
  return now.profit > 0 ? 'It is working. Leave it alone, or grow it.' : 'It is close. A price or a pair of hands will decide it.';
}

/** A new firm's rivals, and what each month does to them. */
export function drift(r: Rival, share: number, roll: () => number): Rival {
  const chase = share > 0.34 ? 1.1 : 0;
  return { ...r, good: clamp(r.good + (roll() - 0.5) * 5 + (54 - r.good) * 0.05 + chase, 25, 88), price: clamp(r.price + (roll() - 0.5) * 6 + (100 - r.price) * 0.06 - chase, 70, 140) };
}
