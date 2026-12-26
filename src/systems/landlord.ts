/**
 * The landlord's side of buying: several homes in one go, an offer under the asking price, and a monthly auction with
 * tired homes, a whole terrace, and other people in the room who want them too.
 *
 * Everything rolls on its own named stream per home and month, so looking at a page never moves another dice.
 */
import { yearOfDay } from '../engine/calendar';
import { add, compare, formatMoney, min, multiply, sub, zero, type Money } from '../engine/money';
import { createRng } from '../engine/rng';
import type { Sim } from '../engine/sim';
import { neighbourhoodsOf } from '../world/countries';
import { askingPrice, dealDwelling, dwellingPrice, dwellingRent, keepMarket, listings, monthOf } from './homeMarket';
import { completeLet, letQuote, signingBlock, type Finance, type Outcome } from './homeMoves';
import { homeOf } from './homeState';
import type { AuctionLot, AuctionState, Dwelling, DwellingKind, HomeListing } from './homeTypes';

const show = (sim: Sim, m: Money): string => formatMoney(m, { date: sim.state.day }).replace(/(\d{3,})\.\d\d$/, '$1');
const saleBy = (sim: Sim, id: string): HomeListing | undefined => listings(sim).find((l) => l.id === id && l.tenure === 'sale');

// ---------------------------------------------------------------------------------------------------------------------
// Several at once

export interface BasketQuote { count: number; price: Money; cashNeeded: Money; borrowed: Money; rentLeft: Money; blocker?: string }

/** What a handful of homes would take together, bought the same way. */
export function basketQuote(sim: Sim, ids: readonly string[], finance: Finance): BasketQuote {
  const none = zero(sim.state.player.money.currency);
  const out: BasketQuote = { count: 0, price: none, cashNeeded: none, borrowed: none, rentLeft: none };
  for (const id of ids) {
    const l = saleBy(sim, id);
    if (!l) continue;
    const q = letQuote(sim, l, finance);
    out.count += 1;
    out.price = add(out.price, q.price);
    out.cashNeeded = add(out.cashNeeded, add(q.deposit, q.fees));
    out.borrowed = add(out.borrowed, q.loan);
    if (q.monthlyLeft) out.rentLeft = add(out.rentLeft, q.monthlyLeft);
    out.blocker ??= q.blockers[0];
  }
  const short = sub(out.cashNeeded, sim.state.player.money);
  if (!out.blocker && short.units > 0n) out.blocker = `Together they need ${show(sim, out.cashNeeded)}. You are ${show(sim, short)} short.`;
  return out;
}

/** Buy every one of them, or none. */
export function buySeveral(sim: Sim, ids: readonly string[], finance: Finance): Outcome {
  const all = ids.map((id) => saleBy(sim, id)).filter((l): l is HomeListing => Boolean(l));
  if (!all.length) return { ok: false, message: 'They have gone.' };
  // A loan on your own income is one loan: each home after the first leaves less of it.
  if (finance === 'mortgage' && all.length > 1) return { ok: false, message: 'One income carries one of these loans at a time. Borrow against the rent, or pay outright.' };
  const quote = basketQuote(sim, ids, finance);
  if (quote.blocker) return { ok: false, message: quote.blocker };
  homeOf(sim);
  for (const l of all) {
    keepMarket(sim, l.id);
    completeLet(sim, l.dwelling, finance, letQuote(sim, l, finance));
  }
  return { ok: true, message: `${all.length === 1 ? `${all[0]!.dwelling.address} is yours` : `${all.length} homes in one afternoon, ${show(sim, quote.price)} the lot`}. Now somebody has to live in ${all.length === 1 ? 'it' : 'them'}.` };
}

// ---------------------------------------------------------------------------------------------------------------------
// An offer under the asking price

export const OFFERS = [5, 10, 20] as const;
export type OfferCut = (typeof OFFERS)[number];

/** Why they are selling, which is the only clue to what they would take. */
const SELLERS = [
  { why: 'They have already bought somewhere else and are paying for both.', gives: 14 },
  { why: 'It was their mother’s, and three children have to agree.', gives: 11 },
  { why: 'They are splitting up and want it over with.', gives: 17 },
  { why: 'They are in no hurry, and said so twice.', gives: 4 },
  { why: 'They think it is worth more than this.', gives: 2 },
  { why: 'A job elsewhere starts at the end of the month.', gives: 12 },
  { why: 'The last buyer dropped out on Friday.', gives: 9 },
] as const;

function sellerOf(sim: Sim, l: HomeListing): { why: string; gives: number } {
  const rng = createRng(sim.state.seed, `home:seller:${l.id}`);
  const s = rng.pick(SELLERS);
  return { why: s.why, gives: s.gives + rng.int(-2, 2) };
}
export const sellerWhy = (sim: Sim, l: HomeListing): string => sellerOf(sim, l).why;

/** Offer less than they ask. One try: a fair offer is taken or met half way, a rude one ends it. */
export function makeOffer(sim: Sim, id: string, cut: OfferCut): Outcome {
  const before = saleBy(sim, id);
  if (!before) return { ok: false, message: 'It has gone.' };
  if (before.offered) return { ok: false, message: 'They have given you their answer.' };
  homeOf(sim);
  keepMarket(sim);
  const l = sim.state.home!.market!.items.find((x) => x.id === id)!;
  const { gives } = sellerOf(sim, l);
  const down = (pct: number) => { l.price = askingPrice(multiply(l.price, 1 - pct / 100), sim.state.day); };
  if (cut <= gives) {
    down(cut);
    l.offered = 'taken';
    return { ok: true, message: `They say yes. It is yours for ${show(sim, l.price)} if you want it.` };
  }
  if (cut - gives <= 6) {
    const half = Math.max(1, Math.round(gives * 0.7));
    down(half);
    l.offered = 'met';
    return { ok: true, message: `Not that, but they come down to ${show(sim, l.price)}. That is the end of it.` };
  }
  l.offered = 'refused';
  return { ok: false, message: 'They are offended, and the agent enjoys telling you so. The price stays where it was.' };
}

// ---------------------------------------------------------------------------------------------------------------------
// The auction

const ROOM = [
  { name: 'A builder in a good coat', tell: 'counts on their fingers' },
  { name: 'A couple with a pushchair', tell: 'whisper to each other' },
  { name: 'A dealer who knows everybody', tell: 'checks a watch' },
  { name: 'A woman with a notebook', tell: 'underlines something' },
  { name: 'A man on the telephone', tell: 'covers the mouthpiece' },
  { name: 'Two brothers from the market', tell: 'look at the floor' },
] as const;

const LOTS: readonly { kind: DwellingKind; homes: [number, number]; where: 'working' | 'middle' }[] = [
  { kind: 'one_bed', homes: [1, 1], where: 'working' },
  { kind: 'house', homes: [1, 1], where: 'middle' },
  { kind: 'house', homes: [3, 5], where: 'working' },
];

const total = (list: Money[]): Money => list.reduce((a, b) => add(a, b));

function dealLots(sim: Sim): AuctionLot[] {
  const s = sim.state;
  const month = monthOf(s.day);
  const year = yearOfDay(s.day);
  const areas = neighbourhoodsOf(s.city, year);
  return LOTS.map((def, slot) => {
    const key = `auction:${s.city}:${month}:${slot}`;
    const rng = createRng(s.seed, `home:${key}`);
    const area = rng.pick(areas[def.where].length ? areas[def.where] : areas.working);
    const count = rng.int(...def.homes);
    const first = dealDwelling(s.seed, key, { city: s.city, area, kind: def.kind, year, tenure: 'sale' });
    const from = Number(/\d+/.exec(first.address)?.[0] ?? 1);
    const homes: Dwelling[] = Array.from({ length: count }, (_, i) => ({
      ...first, id: `${first.id}_${i}`, condition: rng.int(20, 42),
      // Next doors: 14, 16, 18.
      address: i === 0 ? first.address : first.address.replace(/\d+/, String(from + i * 2)),
    }));
    // Sold together, for a little less than one by one.
    const worth = multiply(total(homes.map((d) => dwellingPrice(sim, d))), count > 1 ? 0.92 : 1);
    return { id: `lot_${month}_${slot}`, homes, worth, guide: askingPrice(multiply(worth, 0.68), s.day) };
  });
}

/** This month's auction. Reading it changes nothing. */
export function auctionNow(sim: Sim): AuctionState {
  const kept = sim.state.home?.auction;
  const month = monthOf(sim.state.day);
  return kept?.month === month && kept.city === sim.state.city ? kept : { city: sim.state.city, month, lots: dealLots(sim), sold: [] };
}

const lotListing = (sim: Sim, lot: AuctionLot, price: Money, d: Dwelling) => ({ dwelling: d, price: multiply(price, 1 / lot.homes.length), rentWeekly: dwellingRent(sim, d) });

/** The cash a winning bid would take. */
export function lotNeeds(sim: Sim, lot: AuctionLot, price: Money, finance: Finance): { cash: Money; blocker?: string } {
  const quotes = lot.homes.map((d) => letQuote(sim, lotListing(sim, lot, price, d), finance));
  const cash = total(quotes.map((q) => add(q.deposit, q.fees)));
  const money = sim.state.player.money;
  const other = quotes.flatMap((q) => q.blockers).find((b) => !b.startsWith('You need'));
  return { cash, ...(other ? { blocker: other } : cash.units > money.units ? { blocker: `That would take ${show(sim, cash)} on the day. You have ${show(sim, money)}.` } : {}) };
}

/** One step of the bidding: about a twentieth of the guide. */
export const bidStep = (sim: Sim, lot: AuctionLot): Money => askingPrice(multiply(lot.guide, 0.05), sim.state.day);

function keepAuction(sim: Sim): AuctionState {
  const now = auctionNow(sim);
  homeOf(sim).auction = now;
  return now;
}

/** Put your hand up for a lot. The room opens at the guide. */
export function openLot(sim: Sim, lotId: string, finance: Finance): Outcome {
  if (finance === 'mortgage') return { ok: false, message: 'The auctioneer wants cash or a lender who already knows the rent.' };
  const sign = signingBlock(sim);
  if (sign) return { ok: false, message: sign };
  const a = keepAuction(sim);
  const lot = a.lots.find((l) => l.id === lotId);
  if (!lot || a.sold.some((x) => x.id === lotId)) return { ok: false, message: 'That lot has gone.' };
  if (a.live) return { ok: false, message: 'Finish the lot in front of you.' };
  const needs = lotNeeds(sim, lot, lot.guide, finance);
  if (needs.blocker) return { ok: false, message: needs.blocker };
  const rng = createRng(sim.state.seed, `home:room:${lotId}`);
  const at = rng.int(0, ROOM.length - 1);
  const people = [0, 2, 4].map((n) => ROOM[(at + n) % ROOM.length]!);
  a.live = {
    lotId, finance, bid: lot.guide, mine: false, leader: people[0]!.name, said: 'The auctioneer opens at the guide price. A hand goes up before yours.', turn: 0,
    room: people.map((p) => ({ ...p, limit: multiply(lot.worth, rng.int(72, 101) / 100), out: false })),
  };
  return { ok: true, message: '' };
}

/** Bid one step up, or leap three to frighten the room. */
export function bid(sim: Sim, leap = false): Outcome {
  const a = sim.state.home?.auction;
  const live = a?.live;
  const lot = a?.lots.find((l) => l.id === live?.lotId);
  if (!a || !live || !lot) return { ok: false, message: 'Nothing is being sold.' };
  const step = bidStep(sim, lot);
  const mine = add(live.bid, multiply(step, leap ? 3 : 1));
  const needs = lotNeeds(sim, lot, mine, live.finance);
  if (needs.blocker) return { ok: false, message: needs.blocker };
  live.bid = mine;
  live.mine = true;
  live.leader = 'You';
  live.turn += 1;
  const rng = createRng(sim.state.seed, `home:bid:${lot.id}:${live.turn}`);
  const next = add(mine, step);
  for (const r of live.room) {
    if (r.out) continue;
    // A leap makes the nervous ones doubt their own sums.
    if (compare(next, multiply(r.limit, leap ? 0.95 : 1)) > 0) r.out = true;
  }
  const left = live.room.filter((r) => !r.out);
  if (!left.length) return knockDown(sim, a, lot);
  const r = rng.pick(left);
  live.bid = next;
  live.mine = false;
  live.leader = r.name;
  const near = compare(add(next, multiply(step, 2)), r.limit) > 0;
  live.said = `${r.name} goes to ${show(sim, next)}${near ? `, and ${r.tell}` : ' without looking up'}.${left.length === 1 ? ' The others have sat down.' : ''}`;
  return { ok: true, message: '' };
}

/** The hammer falls on you. */
function knockDown(sim: Sim, a: AuctionState, lot: AuctionLot): Outcome {
  const live = a.live!;
  for (const d of lot.homes) {
    const l = lotListing(sim, lot, live.bid, d);
    completeLet(sim, d, live.finance, letQuote(sim, l, live.finance));
  }
  a.sold.push({ id: lot.id, to: 'you', price: live.bid });
  delete a.live;
  const under = compare(live.bid, lot.worth) < 0;
  return { ok: true, message: `Nobody else moves. The hammer falls: ${lot.homes.length === 1 ? lot.homes[0]!.address : `${lot.homes.length} houses`}, yours for ${show(sim, live.bid)}. ${under ? `That is ${show(sim, sub(lot.worth, live.bid))} less than it is worth.` : 'You paid what it was worth and a little for the feeling.'}` };
}

/** Sit on your hands. Whoever is left fights it out. */
export function stopBidding(sim: Sim): Outcome {
  const a = sim.state.home?.auction;
  const live = a?.live;
  const lot = a?.lots.find((l) => l.id === live?.lotId);
  if (!a || !live || !lot) return { ok: false, message: 'Nothing is being sold.' };
  const limits = live.room.filter((r) => !r.out).map((r) => r.limit).sort(compare);
  const second = limits.at(-2) ?? live.bid;
  const price = askingPrice(compare(second, live.bid) > 0 ? min(second, limits.at(-1)!) : live.bid, sim.state.day);
  a.sold.push({ id: lot.id, to: live.leader, price });
  const who = live.leader;
  delete a.live;
  return { ok: true, message: `${who} gets it for ${show(sim, price)}. You keep your money and your doubts.` };
}
