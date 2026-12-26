/**
 * Phones and shops (contracts/fame.ts DevicesPack, ItemsPack, ShopsPack): what a person of this year could buy round
 * here, what it costs, what it does, and how it wears out, breaks or gets stolen. Furniture and homes belong to the
 * Home page and are never sold here.
 */
import { log } from '../engine/events';
import { yearOfDay, dayFromYmd } from '../engine/calendar';
import { addMoney, clamp, isAlive, newId, playerAge, type Sim } from '../engine/sim';
import { formatMoney, fromContent, multiply, neg, roundToCoin, type Money } from '../engine/money';
import { neighbourhoodsOf } from '../world/countries';
import { neighbourhoodProfile } from '../world/neighbourhoods';
import { areaNow } from '../world/areas';
import type { DevicesPack, InventoryItem, ItemsPack, ShopsPack } from '../contracts/fame';
import type { ActionOutcome } from '../contracts/actions';
import type { ShopState } from '../engine/state';
import type { MoneyAmount } from '../world/historyTypes';
import { publicLife, sideRng } from './fameLayer';
import { weeksPay } from './publicMoney';
import { outOf, RESALE_BP, shelf, shelfBp } from './market';
import { recordStolenPhone } from './phoneCases';

export type Device = DevicesPack['devices'][number];
export type Good = ItemsPack['items'][number];
export type Shop = ShopsPack['shops'][number];

const cash = (sim: Sim, m: Money) => formatMoney(m, { date: sim.state.day });
const inYear = (sim: Pick<Sim, 'state'>, x: { from: number; to?: number }) => x.from <= yearOfDay(sim.state.day) && (x.to ?? 9999) >= yearOfDay(sim.state.day);
export const shopState = (sim: Pick<Sim, 'state'>): ShopState => (sim.state.shop ??= { owned: [] });

export const allDevices = (sim: Pick<Sim, 'content'>): Device[] => sim.content.devices.flatMap((d) => d.devices);
export const allGoods = (sim: Pick<Sim, 'content'>): Good[] => sim.content.items.flatMap((i) => i.items);
export const devicesNow = (sim: Pick<Sim, 'state' | 'content'>): Device[] => allDevices(sim).filter((d) => inYear(sim, d));
export const goodsNow = (sim: Pick<Sim, 'state' | 'content'>): Good[] => allGoods(sim).filter((g) => inYear(sim, g) && g.kind !== 'furniture');
export const deviceById = (sim: Pick<Sim, 'content'>, id: string | undefined): Device | undefined => allDevices(sim).find((d) => d.id === id);
export const goodById = (sim: Pick<Sim, 'content'>, id: string): Good | undefined => allGoods(sim).find((g) => g.id === id);

/** A sourced price moved to today with the price index and into the player's own money, in coins that exist. */
export function priceNow(sim: Sim, amount: MoneyAmount, bp = 10_000): Money {
  const s = sim.state;
  const then = fromContent(amount);
  const moved = sim.economy.inflate(then, dayFromYmd(amount.year, 7, 1), s.day);
  return roundToCoin(multiply(sim.economy.convert(moved, s.player.money.currency, s.day), bp / 10_000), s.day);
}

/** What a shop is asking today, whatever is going on in the shops. */
export const asking = (sim: Sim, good: Good, shop?: Shop): Money => priceNow(sim, good.price, ((shop?.priceBp ?? 10_000) * shelfBp(sim.state, good.kind)) / 10_000);

// ---------------------------------------------------------------------------------------------------------------------
// Shops

/** Shops a person living here could walk to (or order from) this year. */
export function shopsNow(sim: Pick<Sim, 'state' | 'content'>): Shop[] {
  const s = sim.state;
  const by = neighbourhoodsOf(s.city, yearOfDay(s.day));
  const kind = (['working', 'middle', 'upper'] as const).find((k) => by[k].includes(s.player.neighbourhood)) ?? 'middle';
  const kinds = new Set<string>([...goodsNow(sim).map((g) => g.kind), ...(devicesNow(sim).length ? ['phone'] : [])]);
  return sim.content.shops.flatMap((p) => p.shops).filter((x) => x.cities.includes(s.city) && inYear(sim, x) && (x.kind === 'online' || x.kind === 'catalogue' || x.neighbourhoods.includes(kind)) && x.itemKinds.some((k) => kinds.has(k)));
}
/** The telephone office deals in lines, not pocket telephones; everyone else the other way about. */
export const phonesIn = (sim: Sim, shop: Shop): Device[] => (shop.itemKinds.includes('phone') ? devicesNow(sim).filter((d) => (shop.id === 'telephone_office' ? d.kind === 'landline' || d.kind === 'pager' : d.kind !== 'landline')) : []);
export const goodsIn = (sim: Sim, shop: Shop): Good[] => goodsNow(sim).filter((g) => shop.itemKinds.includes(g.kind));

export const EFFECT_WORDS: Record<string, string> = {
  look: 'You will look better in it.', warmth: 'Warm.', happiness: 'Something to enjoy at home.', study: 'Helps you learn.', create: 'Something to make things with.', calm: 'An evening’s peace.', fitness: 'Gets you moving.', gift: 'For somebody you choose.', table: 'One good meal.',
};
const USED_UP = (g: Good) => g.kind === 'gift' || g.kind === 'food';

export const ownedNow = (sim: Pick<Sim, 'state'>, itemId: string): boolean => (sim.state.shop?.owned ?? []).includes(itemId);
export const belongings = (sim: Pick<Sim, 'state'>): InventoryItem[] => (sim.state.inventory ?? []).filter((i) => !i.lost);

export function buyReason(sim: Sim, good: Good, price: Money): string | undefined {
  if (!USED_UP(good) && ownedNow(sim, good.id)) return 'You already have one.';
  if (good.effects.includes('table') && sim.state.day - (publicLastOf(sim, `ate:${good.id}`) ?? -99) < 28) return 'You had one this month.';
  if (sim.state.player.money.units < price.units) return `You need ${cash(sim, price)}.`;
  return undefined;
}
const publicLastOf = (sim: Pick<Sim, 'state'>, key: string): number | undefined => sim.state.publicLife?.last[key];

export function giftReason(sim: Sim, npcId: string): string | undefined {
  const last = publicLastOf(sim, `gift:${npcId}`);
  return last !== undefined && sim.state.day - last < 60 ? 'You gave them something lately.' : undefined;
}

export function buyGood(sim: Sim, itemId: string, shopId?: string, forNpc?: string): ActionOutcome {
  const s = sim.state;
  const p = s.player;
  const good = goodsNow(sim).find((g) => g.id === itemId);
  const shop = shopId ? shopsNow(sim).find((x) => x.id === shopId && x.itemKinds.includes(good?.kind ?? 'other')) : undefined;
  if (!good || (shopId && !shop)) return { ok: false, outcome: 'unavailable', text: 'Nobody here is selling that.' };
  const price = asking(sim, good, shop);
  const none = outOf(sim.state, good.kind, shop?.kind);
  if (none) return { ok: false, outcome: 'sold_out', text: none };
  const reason = buyReason(sim, good, price);
  if (reason) return { ok: false, outcome: ownedNow(sim, good.id) && !USED_UP(good) ? 'owned' : 'short', text: reason };
  const life = publicLife(sim);
  const npc = forNpc ? s.npcs[forNpc] : undefined;
  if (good.effects.includes('gift')) {
    if (!npc || !isAlive(npc)) return { ok: false, outcome: 'nobody', text: 'Choose who it is for first.' };
    const wait = giftReason(sim, npc.id);
    if (wait) return { ok: false, outcome: 'too_soon', text: wait };
  }
  addMoney(sim, neg(price));
  // What a thing teaches or how it suits you only counts the first time.
  const first = life.last[`had:${good.id}`] === undefined;
  life.last[`had:${good.id}`] ??= s.day;
  let extra = '';
  for (const effect of good.effects) {
    if (effect === 'happiness') p.happiness = clamp(p.happiness + (good.price.amount > 200 ? 2 : 1), 0, 100);
    if (effect === 'calm') p.stress = clamp(p.stress - 2, 0, 100);
    if (effect === 'fitness') p.health = clamp(p.health + (first ? 2 : 0), 0, 100);
    if (effect === 'table') { p.happiness = clamp(p.happiness + 1, 0, 100); life.last[`ate:${good.id}`] = s.day; }
    if (effect === 'look' && first && good.kind === 'clothing') p.attributes.appearance = clamp(p.attributes.appearance + 1, 1, 20);
    if (effect === 'study' && first) p.attributes.intelligence = clamp(p.attributes.intelligence + 1, 1, 20);
    if (effect === 'create' && first) p.attributes.creativity = clamp(p.attributes.creativity + 1, 1, 20);
    if (effect === 'gift' && npc) {
      life.last[`gift:${npc.id}`] = s.day;
      npc.relationship = clamp(npc.relationship + (npc.relationship < -20 ? 1 : 4), -100, 100);
      extra = npc.relationship < -20 ? ` ${npc.firstName} says thank you to the wrapping paper.` : ` ${npc.firstName} says you shouldn’t have, and means the opposite.`;
    }
  }
  const text = USED_UP(good) ? `${good.name}, ${cash(sim, price)}${shop ? ` from ${shop.name}` : ''}.${extra}` : `${good.name} is yours for ${cash(sim, price)}${shop ? `, from ${shop.name}` : ''}. ${good.effects.map((e) => EFFECT_WORDS[e]).filter(Boolean).slice(0, 1).join('')}`.trim();
  if (!USED_UP(good)) {
    shopState(sim).owned.push(good.id);
    (s.inventory ??= []).push({ id: newId(sim, 'item'), itemId: good.id, boughtDay: s.day, paid: price, wear: 0, how: 'bought' });
    log(sim, { kind: 'milestone', title: `Bought ${good.name.replace(/^(A|An|The) /, (m) => m.toLowerCase())}`, text, significance: 1, eventId: `shop_${good.id}` });
  }
  return { ok: true, outcome: 'bought', text, inbox: { title: 'From the shops', text, tone: 'good', importance: 1 } };
}

/** What somebody would give you for a thing you own: less for wear, more when everybody wants one. */
export function worth(sim: Sim, item: InventoryItem): Money | undefined {
  const good = goodById(sim, item.itemId);
  return good && !USED_UP(good) ? priceNow(sim, good.price, ((RESALE_BP * shelfBp(sim.state, good.kind)) / 10_000) * (1 - item.wear / 125)) : undefined;
}
export function sellGood(sim: Sim, id: string): ActionOutcome {
  const s = sim.state;
  const item = belongings(sim).find((i) => i.id === id);
  const good = item && goodById(sim, item.itemId);
  const price = item && worth(sim, item);
  if (!item || !good || !price) return { ok: false, outcome: 'unavailable', text: 'You do not have that any more.' };
  s.inventory = (s.inventory ?? []).filter((i) => i !== item);
  const at = shopState(sim).owned.indexOf(good.id);
  if (at >= 0) shopState(sim).owned.splice(at, 1);
  addMoney(sim, price);
  const paid = item.paid.currency === price.currency ? item.paid : sim.economy.convert(item.paid, price.currency, s.day);
  const text = `${good.name}, gone for ${cash(sim, price)}. ${shelf(s, good.kind)?.kind === 'craze' && price.units > paid.units ? 'You paid less than that for it. You try not to look pleased until they have gone.' : 'They check it all over, and find the scratch.'}`;
  return { ok: true, outcome: 'sold', text };
}

// ---------------------------------------------------------------------------------------------------------------------
// Phones

const POCKET = new Set(['pager', 'mobile', 'smartphone']);
export const contractFrom = 1992;
export const monthlyLine = (sim: Sim, d: Device): Money => roundToCoin(weeksPay(sim, d.kind === 'landline' ? 0.06 : d.kind === 'pager' ? 0.03 : 0.05), sim.state.day);
export const contractMonthly = (sim: Sim, d: Device, price: Money): Money => { const line = monthlyLine(sim, d); return { currency: line.currency, units: line.units + price.units / 24n }; };

export function phoneReason(sim: Sim, d: Device, price: Money, onContract: boolean): string | undefined {
  const s = sim.state;
  const age = playerAge(sim);
  const life = s.publicLife;
  if (s.phone?.deviceId === d.id && s.phone.condition >= 50) return 'You already have this one.';
  if (d.kind === 'landline' && age < 18) return 'The line is in a grown-up’s name.';
  if (age < 11) return 'You are too young for your own phone.';
  if (life?.contract && life.contract.until > s.day) return `You are tied to a contract until ${yearOfDay(life.contract.until)}.`;
  if (onContract) {
    if (yearOfDay(s.day) < contractFrom || !['mobile', 'smartphone'].includes(d.kind)) return 'Not sold on contract.';
    if (age < 18) return 'Contracts are for over-18s.';
    if (s.player.money.units < contractMonthly(sim, d, price).units * 2n) return 'They want to see two months’ money.';
    return undefined;
  }
  if (s.player.money.units < price.units) return `You need ${cash(sim, price)}.`;
  return undefined;
}

export function buyPhone(sim: Sim, deviceId: string, onContract = false, shopId?: string): ActionOutcome {
  const s = sim.state;
  const d = devicesNow(sim).find((x) => x.id === deviceId);
  if (!d) return { ok: false, outcome: 'unavailable', text: 'That phone is not around this year.' };
  const shop = shopId ? shopsNow(sim).find((x) => x.id === shopId) : undefined;
  const price = priceNow(sim, d.price, shop?.priceBp);
  const reason = phoneReason(sim, d, price, onContract);
  if (reason) return { ok: false, outcome: 'short', text: reason };
  const life = publicLife(sim);
  let text: string;
  if (onContract) {
    const monthly = contractMonthly(sim, d, price);
    life.contract = { deviceId: d.id, monthly, until: s.day + 730, missed: 0 };
    text = `${d.name}: nothing today, ${cash(sim, monthly)} a month for two years.`;
  } else {
    addMoney(sim, neg(price));
    delete life.contract;
    // A line in the hall is rented for as long as you keep it.
    if (d.kind === 'landline' || d.kind === 'pager') life.contract = { deviceId: d.id, monthly: monthlyLine(sim, d), until: s.day, missed: 0 };
    text = `${d.name} is yours for ${cash(sim, price)}.${life.contract ? ` The line is ${cash(sim, life.contract.monthly)} a month.` : ''}`;
  }
  s.phone = { deviceId: d.id, boughtDay: s.day, condition: 100, notifications: [] };
  log(sim, { kind: 'milestone', title: `A new phone: ${d.name}`, text, significance: 2, eventId: `phone_${d.id}` });
  return { ok: true, outcome: 'bought', text, inbox: { title: 'New phone', text, tone: 'good', importance: 2 } };
}

export const phoneWord = (condition: number): string => (condition <= 0 ? 'Dead' : condition < 25 ? 'Holding on: the battery goes by lunchtime' : condition < 55 ? 'Scuffed, and slower than it was' : condition < 85 ? 'Fine' : 'Like new');
export const repairCost = (sim: Sim): Money | undefined => { const d = deviceById(sim, sim.state.phone?.deviceId); return d && priceNow(sim, d.price, 1_800); };

export function repairReason(sim: Sim): string | undefined {
  const phone = sim.state.phone;
  const cost = repairCost(sim);
  if (!phone || !cost) return 'There is nothing to mend.';
  if (phone.condition >= 70) return 'It works. Leave it alone.';
  if (sim.state.player.money.units < cost.units) return `The man wants ${cash(sim, cost)}.`;
  return undefined;
}
export function repairPhone(sim: Sim): ActionOutcome {
  const reason = repairReason(sim);
  if (reason) return { ok: false, outcome: 'blocked', text: reason };
  const cost = repairCost(sim)!;
  addMoney(sim, neg(cost));
  sim.state.phone!.condition = 80;
  return { ok: true, outcome: 'mended', text: `${cash(sim, cost)}, and it comes back in a paper bag, working.` };
}

/** From the year a cheap phone with apps is on sale, a grown-up has one, the way they have a kettle. */
export function everydayPhone(sim: Sim): Device | undefined {
  if (playerAge(sim) < 18 || sim.state.player.paths.crime.busy === 'prison') return undefined;
  return devicesNow(sim).find((d) => d.id === 'budget_smartphone');
}

const REPLACE_AFTER = 60;
function carryEverydayPhone(sim: Sim): void {
  const s = sim.state;
  const now = deviceById(sim, s.phone?.deviceId);
  if (now && now.kind !== 'landline' && now.kind !== 'pager') return;
  const d = everydayPhone(sim);
  if (!d || (s.publicLife?.phoneGone !== undefined && s.day - s.publicLife.phoneGone < REPLACE_AFTER)) return;
  const first = !s.phone && s.publicLife?.phoneGone === undefined;
  s.phone = { deviceId: d.id, boughtDay: s.day, condition: 100, notifications: [], everyday: true };
  if (s.publicLife) delete s.publicLife.phoneGone;
  if (first) log(sim, { kind: 'system', title: 'A phone, like everybody else', text: `${d.name}: nothing special, and it does everything. You had meant to hold out longer.`, significance: 1, eventId: 'phone_everyday' });
}

/** Monthly: bills, wear, and the small chance that somebody walks off with it. */
export function goodsMonthly(sim: Sim): void {
  const s = sim.state;
  const life = s.publicLife;
  for (const item of s.inventory ?? []) {
    if (item.lost) continue;
    const g = goodById(sim, item.itemId);
    if (!g?.wearMonths) continue;
    item.wear = Math.min(100, item.wear + 100 / g.wearMonths);
    if (item.wear < 100) continue;
    item.lost = true;
    if (s.shop) s.shop.owned = s.shop.owned.filter((id) => id !== item.itemId);
    if (g.price.amount > 500) log(sim, { kind: 'system', title: `Worn out: ${g.name.replace(/^(A|An) /, '')}`, text: `${g.name}, bought in ${yearOfDay(item.boughtDay)}, has had its day.`, significance: 1, eventId: 'shop_worn_out' });
  }
  if (life?.contract) {
    const c = life.contract;
    const bill = c.monthly.currency === s.player.money.currency ? c.monthly : sim.economy.convert(c.monthly, s.player.money.currency, s.day);
    const gone = !s.phone || s.phone.deviceId !== c.deviceId;
    if (gone && c.until <= s.day) delete life.contract;
    else if (s.player.money.units >= bill.units) { addMoney(sim, neg(bill)); c.missed = 0; }
    else if (++c.missed >= 3) {
      delete life.contract;
      if (s.phone?.deviceId === c.deviceId) { delete s.phone; life.phoneGone = s.day; }
      log(sim, { kind: 'event', title: 'Cut off', text: 'Three bills unpaid. The line goes to a recorded voice, and the voice is very polite about it.', significance: 2, eventId: 'phone_cut_off' });
    }
  }
  carryEverydayPhone(sim);
  const phone = s.phone;
  const d = deviceById(sim, phone?.deviceId);
  if (!phone || !d) return;
  phone.condition = Math.max(0, phone.condition - 100 / (d.ageingYears * 14));
  if (phone.condition <= 0) {
    if (phone.everyday && everydayPhone(sim)) { phone.condition = 100; phone.boughtDay = s.day; return; }
    delete s.phone;
    publicLife(sim).phoneGone = s.day;
    log(sim, { kind: 'event', title: 'The phone dies', text: `${d.name} will not turn on, whatever you hold down.`, significance: 1, eventId: 'phone_dead' });
    return;
  }
  if (!POCKET.has(d.kind)) return;
  const exposure = neighbourhoodProfile(s.city, s.player.neighbourhood, yearOfDay(s.day), s.activeLaws, undefined, areaNow(sim, s.player.neighbourhood)).crimeExposureBp;
  if (sideRng(sim, `theft:${s.day}`).chance(clamp(0.0025 + exposure / 500_000, 0.001, 0.01))) {
    recordStolenPhone(sim, d.id, Boolean(phone.passcodeProtected));
    delete s.phone;
    publicLife(sim).phoneGone = s.day;
    s.player.stress = clamp(s.player.stress + 3, 0, 100);
    log(sim, { kind: 'event', title: 'Phone stolen', text: `${d.name}, out of your hand, on the way home through ${s.player.neighbourhood}.${life?.contract && life.contract.until > s.day ? ' The contract, it turns out, was not stolen.' : ''}`, significance: 2, eventId: 'phone_stolen' });
  }
}
