/**
 * Money that comes from being known, by era: a shop opening, a page in the paper, a television advert, paid posts.
 * Offers arrive because somebody real was seen; a brand that wants a clean face leaves when a scandal lands.
 * The lanes (music, acting, sport, writing) keep their own contracts in paths/fame.ts.
 */
import { log } from '../engine/events';
import { yearOfDay } from '../engine/calendar';
import { addMoney, clamp, playerAge, type Sim } from '../engine/sim';
import { add, formatMoney, multiply, zero, type Money } from '../engine/money';
import type { ActionOutcome } from '../contracts/actions';
import type { Country } from '../world/historyTypes';
import { fameLayer, feedFame, isKnown, publicLife, sideRng } from './fameLayer';
import type { DealKind, PublicDeal } from './fameTypes';

/** So many weeks of the country's average pay, in the player's own money. */
export const weeksPay = (sim: Sim, weeks: number): Money =>
  sim.economy.convert(multiply(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), weeks), sim.state.player.money.currency, sim.state.day);
export const cashText = (sim: Pick<Sim, 'state'>, m: Money): string => formatMoney(m, { date: sim.state.day });

const BRANDS: readonly { name: string; from: number; to?: number; clean: boolean; online?: boolean }[] = [
  { name: 'Brightwater Soap', from: 1945, to: 1989, clean: true },
  { name: 'Pilgrim Biscuits', from: 1945, clean: true },
  { name: 'Corrigan’s Motors', from: 1950, clean: false },
  { name: 'Halcyon Razors', from: 1955, clean: true },
  { name: 'Fizzgig Cola', from: 1958, clean: true },
  { name: 'Marlow & Finch', from: 1948, clean: true },
  { name: 'Strut Trainers', from: 1974, clean: false },
  { name: 'Volt Up', from: 1992, clean: false },
  { name: 'Lumen Skincare', from: 2009, clean: true, online: true },
  { name: 'BoxedSupper', from: 2013, clean: true, online: true },
  { name: 'Bettabet', from: 2006, clean: false, online: true },
  { name: 'Snugglo Mattresses', from: 2014, clean: true, online: true },
];

const TV_ADS_FROM: Record<Country, number> = { UK: 1955, US: 1946, DE: 1956 };
const RADIO_ADS_FROM: Record<Country, number> = { UK: 1973, US: 1945, DE: 1985 };

export const DEAL_LABEL: Record<DealKind, string> = {
  shop_opening: 'Open a shop', print_advert: 'A page in the paper', radio_spot: 'A radio advert', tv_advert: 'A television advert', sponsored_posts: 'Paid posts', ambassador: 'The face of the brand',
};
const DEAL: Record<DealKind, { weeks: number; months: number; national: number; city: number }> = {
  shop_opening: { weeks: 0.8, months: 1, national: 0, city: 15 },
  print_advert: { weeks: 3, months: 2, national: 14, city: 0 },
  radio_spot: { weeks: 3, months: 2, national: 14, city: 0 },
  sponsored_posts: { weeks: 2.5, months: 2, national: 0, city: 0 },
  tv_advert: { weeks: 9, months: 3, national: 28, city: 0 },
  ambassador: { weeks: 26, months: 12, national: 45, city: 0 },
};

const BRANDED = ['friend_circle', 'viewtube', 'chirper', 'loop', 'ditto', 'murmur'];

export function dealsClosedReason(sim: Sim): string | undefined {
  if (playerAge(sim) < 18) return 'No brand signs anyone under 18 here.';
  if (!isKnown(sim)) return 'Brands pay for a face people know.';
  return undefined;
}

/** What could be offered this month, best-paid last. */
export function dealKindsNow(sim: Sim): DealKind[] {
  const s = sim.state;
  const year = yearOfDay(s.day);
  const r = fameLayer(sim).reach;
  const online = (s.social?.accounts ?? []).some((a) => a.status === 'active' && a.followers >= 5000 && BRANDED.includes(a.platformId));
  return (Object.keys(DEAL) as DealKind[]).filter((k) => {
    const d = DEAL[k];
    if (r.national < d.national || r.city < d.city) return false;
    if (k === 'tv_advert') return year >= TV_ADS_FROM[s.country];
    if (k === 'radio_spot') return year >= RADIO_ADS_FROM[s.country];
    if (k === 'sponsored_posts') return year >= 2010 && online;
    return true;
  });
}

export function makeOffer(sim: Sim, key: string, only?: DealKind): PublicDeal | undefined {
  if (dealsClosedReason(sim)) return undefined;
  const s = sim.state;
  const life = publicLife(sim);
  const layer = fameLayer(sim);
  const rng = sideRng(sim, `offer:${key}:${s.day}`);
  const kinds = dealKindsNow(sim).filter((k) => !only || k === only);
  if (!kinds.length) return undefined;
  const kind = rng.pick(kinds);
  const year = yearOfDay(s.day);
  const scandal = (s.press?.scandals ?? []).some((x) => ['story', 'pile_on', 'fallout'].includes(x.stage));
  const taken = new Set(life.deals.filter((d) => d.status === 'running' || s.day - d.offeredDay < 730).map((d) => d.brand));
  const brands = BRANDS.filter((b) => b.from <= year && (b.to ?? 9999) >= year && !taken.has(b.name) && (kind === 'sponsored_posts' || !b.online) && !(b.clean && (scandal || layer.love < -20)));
  if (!brands.length) return undefined;
  const brand = rng.pick(brands);
  const account = kind === 'sponsored_posts' ? [...(s.social?.accounts ?? [])].filter((a) => a.status === 'active' && BRANDED.includes(a.platformId)).sort((a, b) => b.followers - a.followers)[0] : undefined;
  const pull = account ? 0.4 + Math.min(6, account.followers / 120_000) : 0.5 + layer.reach.national / 40;
  const deal: PublicDeal = {
    id: `deal_${s.day}_${life.deals.length + 1}`, kind, brand: brand.name, clean: brand.clean,
    pay: weeksPay(sim, DEAL[kind].weeks * pull * (0.85 + rng.next() * 0.3)), months: DEAL[kind].months, paidMonths: 0,
    offeredDay: s.day, answerBy: s.day + 60, status: 'offered',
    ...(account ? { platformId: account.platformId, postsOwed: 2 } : {}),
  };
  life.deals.push(deal);
  // Old, closed offers are not worth carrying for ever; anything that paid is.
  life.deals = life.deals.filter((d) => d.paidMonths > 0 || d.status === 'offered' || d.status === 'running' || s.day - d.offeredDay < 1100);
  return deal;
}

export function answerDeal(sim: Sim, id: string, accept: boolean): ActionOutcome {
  const s = sim.state;
  const deal = publicLife(sim).deals.find((d) => d.id === id);
  if (!deal || deal.status !== 'offered') return { ok: false, outcome: 'gone', text: 'That offer is no longer on the table.' };
  const closed = dealsClosedReason(sim);
  if (closed) return { ok: false, outcome: 'closed', text: closed };
  if (!accept) {
    deal.status = 'declined';
    return { ok: true, outcome: 'declined', text: `You tell ${deal.brand} no. They say they understand, in the voice people use when they don’t.` };
  }
  deal.status = 'running';
  const how = deal.kind === 'sponsored_posts' ? ' They expect two posts, marked as adverts.' : '';
  const text = `Signed with ${deal.brand}: ${cashText(sim, deal.pay)} in all.${how}${deal.clean ? ' They can walk if you end up in the papers for the wrong reasons.' : ''}`;
  log(sim, { kind: 'milestone', title: `Signed with ${deal.brand}`, text, significance: 2, eventId: 'fame_deal_signed' });
  feedFame(sim, { tag: 'selling_out', title: `The face of ${deal.brand}`, about: `deal:${deal.id}`, slots: { brand: deal.brand } });
  // A club has its own sponsors and its own opinion about yours.
  const f = s.player.football;
  if (f && f.tier === 4 && !f.stopped && !deal.clean) {
    f.trust = clamp((f.trust ?? 50) - 4, 0, 100);
    return { ok: true, outcome: 'signed', text: `${text} The club finds out from the poster, and the manager says nothing in a way you notice.` };
  }
  return { ok: true, outcome: 'signed', text };
}

function earn(sim: Sim, m: Money): void {
  const life = publicLife(sim);
  addMoney(sim, m);
  life.earned = add(life.earned && life.earned.currency === m.currency ? life.earned : zero(m.currency), m);
}
export { earn as earnFromFame };

/** Clean brands leave. Returns their names. */
export function dropCleanDeals(sim: Sim, reason: string): string[] {
  const out: string[] = [];
  for (const d of publicLife(sim).deals) {
    if (d.status === 'running' && d.clean) { d.status = 'dropped'; d.dropReason = reason; out.push(d.brand); }
    if (d.status === 'offered' && d.clean) { d.status = 'lapsed'; d.dropReason = reason; }
  }
  return out;
}

export function moneyMonthly(sim: Sim): void {
  const s = sim.state;
  const life = s.publicLife;
  if (!life) return;
  for (const d of life.deals) {
    if (d.status === 'offered' && s.day > d.answerBy) d.status = 'lapsed';
    if (d.status !== 'running') continue;
    const last = d.paidMonths === d.months - 1;
    if (last && (d.postsOwed ?? 0) > 0) {
      d.status = 'dropped';
      d.dropReason = 'The posts never appeared, so the last payment did not either.';
      log(sim, { kind: 'event', title: `${d.brand} ends the deal`, text: d.dropReason, significance: 2, eventId: 'fame_deal_dropped' });
      continue;
    }
    const pay = d.pay.currency === s.player.money.currency ? d.pay : sim.economy.convert(d.pay, s.player.money.currency, s.day);
    earn(sim, multiply(pay, 1 / d.months));
    d.paidMonths++;
    if (d.paidMonths >= d.months) d.status = 'done';
  }
  if (!dealsClosedReason(sim) && life.deals.filter((d) => d.status === 'offered').length < 2 && s.day - (life.last.offer ?? 0) >= 90) {
    const layer = fameLayer(sim);
    if (sideRng(sim, `offerchance:${s.day}`).chance(0.08 + layer.reach.national / 400)) {
      life.last.offer = s.day;
      makeOffer(sim, 'month');
    }
  }
}
