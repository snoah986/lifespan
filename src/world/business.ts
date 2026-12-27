/** Persistent enterprise, treasury, and portfolio operations. */
import { pubTrade } from '../systems/statutes';
import { roomFor } from '../systems/week';
import { add, formatMoney, money, multiply, zero, type Currency, type Money } from '../engine/money';
import { yearOfDay } from '../engine/calendar';
import { applyEffects, log } from '../engine/events';
import { addCorrespondence, correspondenceKind } from '../engine/desk';
import { createNpc, type Sim } from '../engine/sim';
import type { BusinessCompany, BusinessDeal, BusinessLedger, MarketAsset, PortfolioPosition } from '../engine/state';
import { registerActionHandler, resolveAction, type QueuedRequest } from '../engine/actions';
import type { ActionInputs, ActionOutcome, ActionRefs } from '../contracts/actions';
import type { Effect } from '../engine/eventTypes';
import type { RandomStream } from '../engine/rng';
import { citySectorEconomy, currentMonthForEconomy, economySectorForBusiness, recordBusinessEconomyShock, tickCityEconomy } from './cityEconomy';
import { cityName, countryOfCity, currencyOfCity, currencyOfCountry, neighbourhoodsOf } from './countries';
import { neighbourhoodProfile } from './neighbourhoods';
import { areaNow } from './areas';
import { creditStop } from '../systems/ordinary/money';
import { TRADES } from './trade/trades';
import { handsFor, month as tradeForecast, type Place } from './trade/sums';
import { answerTrouble, firmOf, hire, interview, letGo, lookAtBooks, redesign, setTrade, startTrade, takeOver, tasteOf, tradeMonth, tradesOpen, tradeWorthWeeks, weeksOf, type MergeTerms } from './trade/firm';
import { monthOf } from './trade/when';
import type { TradeId } from './trade/types';
import { borrowingRoom, companyWorth, isOwnCompany, ownStake, SHARES, spareCash } from './companyWorth';

const ledger = (sim: Sim) => (sim.state.business ??= { companies: [], positions: [], marketAssets: [] });
const currentCurrency = (sim: Sim): Currency => currencyOfCountry(sim.state.country);
const zeroFor = (sim: Sim): Money => zero(currentCurrency(sim));
const safeTicker = (name: string): string => name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5).padEnd(3, 'X');

function recordMarketQuote(sim: Sim, asset: MarketAsset): void {
  const history = (asset.priceHistory ??= []);
  const last = history.at(-1);
  if (last?.day === sim.state.day) last.price = asset.price;
  else history.push({ day: sim.state.day, price: asset.price });
  if (history.length > 36) history.splice(0, history.length - 36);
}

/** Joke coins and token baskets are a thing from the mid-2010s. Nobody was selling one in 1995. */
const TOKENS_FROM = 2014;

const MARKET_SEEDS: readonly Omit<MarketAsset, 'price'>[] = [
  { id: 'uk_broad_market', ticker: 'LONX', name: 'London broad market fund', sector: 'index', city: 'london', currency: 'GBP', volatility: 0.08 },
  { id: 'uk_property', ticker: 'UKPR', name: 'UK property shares', sector: 'property', city: 'london', currency: 'GBP', volatility: 0.13 },
  { id: 'uk_consumer', ticker: 'UKCS', name: 'UK consumer and retail shares', sector: 'retail', city: 'london', currency: 'GBP', volatility: 0.11 },
  { id: 'us_broad_market', ticker: 'NYCX', name: 'New York broad market fund', sector: 'index', city: 'new_york', currency: 'USD', volatility: 0.09 },
  { id: 'us_technology', ticker: 'USTK', name: 'US technology shares', sector: 'tech', city: 'new_york', currency: 'USD', volatility: 0.18 },
  { id: 'us_property', ticker: 'USPR', name: 'US property shares', sector: 'property', city: 'new_york', currency: 'USD', volatility: 0.14 },
  { id: 'digital_token', ticker: 'DGT', name: 'Speculative digital token basket', sector: 'memecoin', city: 'new_york', currency: 'USD', volatility: 0.55 },
];

export const BUYOUT_BOARD = [
  { id: 'borough_cafe', name: 'Two-table neighbourhood café', sector: 'hospitality' as const, weeks: 34, units: 1, staff: 4, reputation: 72 },
  { id: 'parcel_route', name: 'Independent parcel route', sector: 'logistics' as const, weeks: 42, units: 2, staff: 9, reputation: 65 },
  { id: 'local_media', name: 'Local radio and production studio', sector: 'media' as const, weeks: 70, units: 1, staff: 13, reputation: 78 },
  { id: 'property_portfolio', name: 'Small residential property portfolio', sector: 'property' as const, weeks: 90, units: 3, staff: 2, reputation: 61 },
] as const;
export const VENTURE_BOARD = [
  { id: 'green_buildings', name: 'Low-carbon buildings venture', sector: 'property' as const, weeks: 120, city: 'london' as const },
  { id: 'creator_tools', name: 'Independent creator tools studio', sector: 'tech' as const, weeks: 150, city: 'new_york' as const },
  { id: 'community_logistics', name: 'Community logistics platform', sector: 'logistics' as const, weeks: 95, city: 'new_york' as const },
] as const;

function marketAssets(sim: Sim): MarketAsset[] {
  const book = ledger(sim);
  book.marketAssets ??= [];
  const early = yearOfDay(sim.state.day) < TOKENS_FROM;
  // Older saves were sold one too soon: it goes unless they own some.
  if (early) book.marketAssets = book.marketAssets.filter((a) => a.sector !== 'memecoin' || book.positions.some((p) => p.assetId === a.id) || book.optionContracts?.some((o) => o.assetId === a.id));
  for (const seed of MARKET_SEEDS) {
    if (early && seed.sector === 'memecoin') continue;
    if (book.marketAssets.some((x) => x.id === seed.id)) continue;
    const country = countryOfCity(seed.city);
    const weekly = sim.economy.averageWeeklyEarnings(country, sim.state.day);
    book.marketAssets.push({ ...seed, price: multiply(weekly, seed.sector === 'memecoin' ? 0.7 : seed.sector === 'index' ? 8 : 4) });
  }
  for (const asset of book.marketAssets) if (!asset.priceHistory?.length) recordMarketQuote(sim, asset);
  return book.marketAssets;
}

function convert(sim: Sim, value: Money, currency: Currency): Money {
  return value.currency === currency ? value : sim.economy.convert(value, currency, sim.state.day);
}

function tickerFor(sim: Sim, companyId: string, name: string): string {
  const stem = safeTicker(name);
  return `${stem.slice(0, 4)}${(parseInt(companyId.replace(/\D/g, '').slice(-1) || '0', 10) + 1) % 10}`;
}

/** Every company is a thousand shares, so what you paid for a slice says how many you hold, whatever the last price was. */
const sharesFor = (c: BusinessCompany, paid: Money): number => (c.valuation.units > 0n ? Math.min(SHARES, (Number(paid.units) / Number(c.valuation.units)) * SHARES) : 0);
const priceOf = (c: BusinessCompany): Money => money(c.valuation.currency, c.valuation.units / BigInt(SHARES) || 1n);

function makeCompany(sim: Sim, name: string, sector: BusinessCompany['sector'], capital: Money, city = sim.state.city, neighbourhood = sim.state.player.neighbourhood, businessType: BusinessCompany['businessType'] = sector === 'franchise' ? 'franchise' : sector === 'property' ? 'property' : 'local'): BusinessCompany {
  const inCompanyCurrency = convert(sim, capital, currencyOfCity(city));
  return {
    id: `co_${sim.state.nextId++}`, name: name.trim() || 'New venture', sector, businessType, city, neighbourhood, founded: sim.state.day,
    treasury: inCompanyCurrency, debt: zero(inCompanyCurrency.currency), units: 1, staff: 0, weeklyWage: zero(inCompanyCurrency.currency),
    valuation: multiply(inCompanyCurrency, 1.2), public: false, equityPct: 100, auditHeat: 0, clout: 0,
    marginBp: 2800, marketingBp: 500, staffMorale: 60, reputation: 60, status: 'operating', playerManaged: true, executives: [], supplierStrategy: 'local', staffAgreement: 'standard',
    quarterlyRevenue: zero(inCompanyCurrency.currency), quarterlyCosts: zero(inCompanyCurrency.currency),
    quarterToDateRevenue: zero(inCompanyCurrency.currency), quarterToDateCosts: zero(inCompanyCurrency.currency), operatingMonths: 0,
    sharePrice: money(inCompanyCurrency.currency, inCompanyCurrency.units > 0n ? (inCompanyCurrency.units / 1000n || 1n) : 1n),
    dividendYield: 0.02, publicFloatPct: 0, scaleTier: 'neighbourhood',
  };
}

export interface BusinessLocationOption {
  city: BusinessCompany['city']; neighbourhood: string; rent: 'lower' | 'typical' | 'higher'; customerFlow: 'quiet' | 'steady' | 'busy';
}

/** Current map locations that can host a new business, with simple rent and customer-flow hints. */
export function businessLocationOptions(sim: Sim, city: BusinessCompany['city'] = sim.state.city): BusinessLocationOption[] {
  const groups = neighbourhoodsOf(city, yearOfDay(sim.state.day));
  const names = [...new Set([...groups.working, ...groups.middle, ...groups.upper])];
  return names.map((neighbourhood) => {
    const p = neighbourhoodProfile(city, neighbourhood, yearOfDay(sim.state.day), sim.state.activeLaws ?? [], undefined, areaNow(sim, neighbourhood, city));
    const rentScore = p.rentBp + p.transitBp * 0.35;
    const flowScore = p.opportunityBp + p.transitBp - p.crimeExposureBp * 0.2;
    return { city, neighbourhood,
      rent: rentScore < -300 ? 'lower' : rentScore > 900 ? 'higher' : 'typical',
      customerFlow: flowScore > 1800 ? 'busy' : flowScore < 300 ? 'quiet' : 'steady' };
  });
}

function foundBusinessCore(sim: Sim, name: string, sector: BusinessCompany['sector'], capital: Money, neighbourhood = sim.state.player.neighbourhood, actionId?: string, quiet = false): BusinessCompany {
  const p = sim.state.player;
  if (capital.currency !== p.money.currency || p.money.units < capital.units) throw new Error('Insufficient personal capital.');
  // A second and third firm need hours too; past that you have managers.
  const firms = (sim.state.business?.companies ?? []).filter((x) => x.playerManaged && !x.managementNpcId && x.status === 'operating').length;
  const full = firms < 3 ? roomFor(sim, 'business', { id: 'business:new' }) : undefined;
  if (full) throw new Error(full);
  if (!businessLocationOptions(sim).some((location) => location.neighbourhood === neighbourhood)) throw new Error('Choose a neighbourhood on the current city map.');
  p.money = money(p.money.currency, p.money.units - capital.units);
  adjustOwnerStress(sim, 2);
  const c = makeCompany(sim, name, sector, capital, sim.state.city, neighbourhood);
  ledger(sim).companies.push(c);
  if (actionId) recordBusinessEconomyShock(sim, actionId, { city: c.city, sector: c.sector, outputBp: 4, jobsBp: 3, confidence: 1, months: 6 });
  if (!p.flags.includes('business_owner')) p.flags.push('business_owner');
  if (quiet) return c;
  log(sim, { kind: 'milestone', title: `${c.name} opens`, text: `A ${sector} business begins in ${cityName(c.city)}.`, significance: 3, eventId: 'business_founded' });
  notice(sim, 'Business register', `${c.name} is open`, `The ${sector} venture begins trading with ${formatMoney(c.treasury, { date: sim.state.day })} in its treasury.`);
  return c;
}

export function company(sim: Sim, id: string): BusinessCompany {
  const c = ledger(sim).companies.find((x) => x.id === id);
  if (!c) throw new Error('Company not found.');
  return c;
}

function injectCapitalCore(sim: Sim, companyId: string, amount: Money): void {
  const c = company(sim, companyId); const contribution = convert(sim, amount, c.treasury.currency);
  if (sim.state.player.money.units < amount.units) throw new Error('Insufficient personal capital.');
  sim.state.player.money = money(sim.state.player.money.currency, sim.state.player.money.units - amount.units);
  c.treasury = add(c.treasury, contribution); c.valuation = add(c.valuation, multiply(contribution, 0.8));
  adjustOwnerStress(sim, 1);
  notice(sim, 'Company accounts', `Capital added to ${c.name}`, `A personal capital injection of ${formatMoney(amount, { date: sim.state.day })} has been recorded.`);
}

/** Why no bank will lend this firm any more just now (undefined = it will). */
export function borrowingBlocker(sim: Sim, c: BusinessCompany): string | undefined {
  if (!isOwnCompany(c)) return 'You do not own this company.';
  const barred = creditStop(sim);
  if (barred) return barred;
  if (c.status === 'distressed') return 'The bank wants its money back before it lends any more.';
  if (borrowingRoom(c).units <= 0n) return 'The bank will not lend more than half of what the company is worth.';
  return undefined;
}

/** Why the company cannot pay its owner now (undefined = it can). */
export function dividendBlocker(c: BusinessCompany): string | undefined {
  if (c.treasury.units <= 0n) return 'The company has no cash.';
  if (spareCash(c).units <= 0n) return 'What is in the account is the bank’s money. Pay the debt down first.';
  return undefined;
}

function issueDebtCore(sim: Sim, companyId: string, amount: Money): void {
  const c = company(sim, companyId); const borrowing = convert(sim, amount, c.treasury.currency);
  const why = borrowingBlocker(sim, c);
  if (why) throw new Error(why);
  if (borrowing.units <= 0n) throw new Error('Choose how much to borrow.');
  const room = borrowingRoom(c);
  if (borrowing.units > room.units) throw new Error(`The bank will lend ${formatMoney(room, { date: sim.state.day })} more, and not a penny over.`);
  // Borrowed money is cash and a debt of the same size: it does not make the company worth more.
  c.treasury = add(c.treasury, borrowing); c.debt = add(c.debt, borrowing);
  adjustOwnerStress(sim, 2);
  log(sim, { kind: 'milestone', title: `${c.name} borrows working capital`, text: `The company raises ${formatMoney(borrowing, { date: sim.state.day })} in debt.`, significance: 2, eventId: 'business_debt' });
}

function tuneOperationsCore(sim: Sim, companyId: string, changes: { marginBp?: number; marketingBp?: number; staff?: number }): void {
  const c = company(sim, companyId);
  if (changes.marginBp !== undefined) c.marginBp = Math.max(500, Math.min(8000, changes.marginBp));
  if (changes.marketingBp !== undefined) c.marketingBp = Math.max(0, Math.min(3000, changes.marketingBp));
  if (changes.staff !== undefined) {
    const next = Math.max(0, Math.min(5000, Math.floor(changes.staff)));
    if (next > c.staff) adjustOwnerStress(sim, 2);
    else if (next < c.staff) adjustOwnerStress(sim, 3);
    c.staffMorale = Math.max(0, Math.min(100, c.staffMorale + (next > c.staff ? -2 : 2)));
    c.staff = next; c.weeklyWage = staffWage(sim, c);
  }
  log(sim, { kind: 'milestone', title: `${c.name} operating plan updated`, text: `Margin ${Math.round(c.marginBp / 100)}%, marketing ${Math.round(c.marketingBp / 100)}%, staffing ${c.staff}. Staff morale is ${Math.round(c.staffMorale)}.`, significance: 2, eventId: 'business_operating_plan' });
}

function appointExecutiveCore(sim: Sim, companyId: string, title: string, rng: RandomStream): void {
  const c = company(sim, companyId);
  if (!c.playerManaged || (c.units < 3 && !c.public)) throw new Error('A formal board is only needed once the company has scaled.');
  if (c.executives.length >= 3) throw new Error('The board already has three executive seats.');
  const npc = createNpc(sim, rng, { birthDay: sim.state.day - 35 * 365, context: 'work', occupation: title, relationship: 0 });
  const expertise = Math.round((npc.attributes.networking + npc.attributes.mathAptitude + npc.attributes.assertiveness) / 3);
  c.executives.push({ npcId: npc.id, title, competence: expertise, loyalty: 55 + rng.int(0, 35), scandalRisk: rng.int(3, 32) });
  notice(sim, 'Company secretary', `${npc.firstName} ${npc.surname} appointed`, `${title} joins the board of ${c.name}.`);
  log(sim, { kind: 'milestone', title: `${npc.firstName} ${npc.surname} joins ${c.name}`, text: `The ${title.toLowerCase()} appointment brings competence ${expertise} and scandal exposure ${c.executives.at(-1)!.scandalRisk}.`, significance: 2, eventId: 'business_executive_appointed' });
}

function assignBusinessManagerCore(sim: Sim, companyId: string, npcId: string): void {
  const c = company(sim, companyId);
  const executive = c.executives.find((item) => item.npcId === npcId);
  if (!executive || !sim.state.npcs[npcId] || sim.state.npcs[npcId]?.deathDay !== undefined) throw new Error('Choose a living executive already on the company team.');
  c.managementNpcId = npcId;
  c.playerManaged = true;
  notice(sim, 'Company board', `${sim.state.npcs[npcId]!.firstName} now runs ${c.name}`, 'You still own the company. The manager handles its day-to-day work.');
  log(sim, { kind: 'milestone', title: `${c.name} appoints a day-to-day manager`, text: `${sim.state.npcs[npcId]!.firstName} takes charge of routine company work.`, significance: 2, eventId: 'business_manager_assigned', npcIds: [npcId] });
}

function addOutsideOwner(c: BusinessCompany, npcId: string, equityPct: number): void {
  c.outsideOwners ??= [];
  const existing = c.outsideOwners.find((owner) => owner.npcId === npcId);
  if (existing) existing.equityPct += equityPct;
  else c.outsideOwners.push({ npcId, equityPct });
  c.ownerNpcId = c.equityPct <= 0 ? npcId : c.ownerNpcId;
  if (c.equityPct <= 0) c.playerManaged = false;
}

/** Adults you know who could find the money for a share of this size: about three years' pay, or far more for the famous. */
export function businessBuyers(sim: Sim, companyId: string, equityPct: number): { npcId: string; name: string }[] {
  const c = company(sim, companyId);
  const s = sim.state;
  const price = multiply(companyWorth(c), equityPct / 100);
  const year = convert(sim, multiply(sim.economy.averageWeeklyEarnings(countryOfCity(c.city), s.day), 52), c.valuation.currency);
  return Object.values(s.npcs)
    .filter((npc) => npc.deathDay === undefined && s.day - npc.birthDay >= 18 * 365.25 && npc.occupation && npc.relationship > -20)
    .filter((npc) => price.units <= multiply(year, npc.socialStatus === 'celebrity' || npc.socialStatus === 'royalty' ? 60 : 3).units)
    .sort((a, b) => b.relationship - a.relationship || a.id.localeCompare(b.id))
    .map((npc) => ({ npcId: npc.id, name: `${npc.firstName} ${npc.surname}` }));
}

function transferOwnershipCore(sim: Sim, companyId: string, npcId: string, equityPct: number, reason: 'sale' | 'inheritance' | 'divorce'): Money {
  const c = company(sim, companyId);
  const npc = sim.state.npcs[npcId];
  // An estate passes on every last fraction of a share; people buy and settle in whole ones.
  const pct = reason === 'inheritance' ? equityPct : Math.floor(equityPct);
  if (!npc || npc.deathDay !== undefined || !(pct > 0) || pct > c.equityPct) throw new Error('Choose a living person and a share you still own.');
  if (reason === 'sale' && !businessBuyers(sim, companyId, pct).some((buyer) => buyer.npcId === npcId)) throw new Error(`${npc.firstName} could not find that much money.`);
  const price = reason === 'sale' ? multiply(companyWorth(c), pct / 100) : zero(c.valuation.currency);
  if (reason === 'sale') sim.state.player.money = add(sim.state.player.money, convert(sim, price, sim.state.player.money.currency));
  c.equityPct = Math.max(0, Math.round((c.equityPct - pct) * 1000) / 1000);
  addOutsideOwner(c, npcId, pct);
  const record = { id: `own_${sim.state.nextId++}`, companyId, npcId, equityPct: pct, price, day: sim.state.day, reason } as const;
  (ledger(sim).ownershipTransfers ??= []).push(record);
  log(sim, { kind: 'milestone', title: reason === 'sale' ? `${c.name} shares sold` : `${c.name} shares passed on`, text: reason === 'sale' ? `${npc.firstName} ${npc.surname} takes ${pct}% for ${formatMoney(price, { date: sim.state.day })}.` : `${npc.firstName} ${npc.surname} receives ${Math.round(pct * 10) / 10}% of ${c.name}.`, significance: 4, eventId: `business_${reason}`, npcIds: [npcId] });
  notice(sim, 'Business register', `${c.name} ownership updated`, `${npc.firstName} ${npc.surname} has taken ${Math.round(pct * 10) / 10}% of the company.`);
  return price;
}

function inheritOwnershipCore(sim: Sim, companyId: string, recipients: { npcId: string; equityPct: number }[]): void {
  const c = company(sim, companyId);
  const total = recipients.reduce((sum, item) => sum + item.equityPct, 0);
  if (Math.abs(total - c.equityPct) > 0.01 || recipients.some((item) => !sim.state.npcs[item.npcId] || sim.state.npcs[item.npcId]!.deathDay !== undefined)) throw new Error('The inheritance shares must cover the owner’s full stake and name living heirs.');
  for (const recipient of recipients) transferOwnershipCore(sim, companyId, recipient.npcId, recipient.equityPct, 'inheritance');
}

function divorceOwnershipCore(sim: Sim, companyId: string, npcId: string, shareOfStake: number): number {
  const c = company(sim, companyId);
  const pct = Math.min(c.equityPct, Math.floor(c.equityPct * clamp(shareOfStake, 0, 1)));
  if (pct > 0) transferOwnershipCore(sim, companyId, npcId, pct, 'divorce');
  return pct;
}

export interface BusinessDealCandidate { npcId: string; name: string; occupation: string; fit: number; risk: number; }
export type BusinessDealTerms = 'cash' | 'balanced' | 'reach';

export function businessDealCandidates(sim: Sim, companyId: string): BusinessDealCandidate[] {
  const c = company(sim, companyId);
  const tags: Record<BusinessCompany['sector'], string[]> = {
    hospitality: ['chef', 'creator', 'actor', 'football', 'athlete'], retail: ['creator', 'athlete', 'music', 'actor'],
    franchise: ['creator', 'athlete', 'music'], media: ['music', 'actor', 'creator', 'author', 'television'],
    tech: ['creator', 'actor', 'athlete', 'technology'], logistics: ['athlete', 'creator', 'business'],
    finance: ['business', 'politic', 'finance'], property: ['business', 'politic', 'actor'],
  };
  return Object.values(sim.state.npcs).filter((npc) => !npc.deathDay && Boolean(npc.occupation)).map((npc) => {
    const occupation = npc.occupation!.toLowerCase();
    const roleFit = tags[c.sector].some((tag) => occupation.includes(tag));
    const notable = npc.socialStatus === 'celebrity' || npc.socialStatus === 'royalty' || roleFit;
    const fit = clamp(25 + (roleFit ? 42 : 0) + (notable ? 15 : 0) + (npc.attributes.networking ?? 0) * 0.18 + npc.relationship * 0.08, 0, 100);
    const risk = clamp(c.auditHeat * 0.45 + (100 - c.reputation) * 0.2 + (100 - Math.max(0, npc.relationship)) * 0.15 + (npc.nemesis ? 18 : 0), 0, 100);
    return { npcId: npc.id, name: `${npc.firstName} ${npc.surname}`, occupation: npc.occupation!, fit, risk };
  }).filter((candidate) => candidate.fit >= 48).sort((a, b) => b.fit - a.fit || a.name.localeCompare(b.name));
}

/** Two faces at once is plenty, and nobody hears the same pitch twice in a year (undefined = go ahead). */
export function businessDealBlocker(sim: Sim, companyId: string, npcId?: string): string | undefined {
  const deals = (ledger(sim).deals ?? []).filter((deal) => deal.companyId === companyId);
  if (deals.filter((deal) => deal.status === 'active').length >= 2) return 'Two deals are already running. Let one finish first.';
  const last = npcId ? deals.filter((deal) => deal.notableNpcId === npcId).at(-1) : undefined;
  if (last?.status === 'active') return 'You already have a deal together.';
  if (last && sim.state.day - last.signedDay < 365) return 'You asked them within the last year.';
  return undefined;
}

export function businessDealCost(sim: Sim, companyId: string, terms: BusinessDealTerms): Money {
  const c = company(sim, companyId);
  const weeks = terms === 'cash' ? 18 : terms === 'balanced' ? 10 : 4;
  return convert(sim, multiply(sim.economy.averageWeeklyEarnings(countryOfCity(c.city), sim.state.day), weeks), c.treasury.currency);
}

function signBusinessDealCore(sim: Sim, companyId: string, npcId: string, product: string, durationMonths: number, terms: BusinessDealTerms, rng: RandomStream): BusinessDeal {
  const c = company(sim, companyId);
  const blocker = businessDealBlocker(sim, companyId, npcId);
  if (blocker) throw new Error(blocker);
  const candidate = businessDealCandidates(sim, companyId).find((item) => item.npcId === npcId);
  if (!candidate) throw new Error('That person is not a good fit for this business.');
  const duration = Math.max(3, Math.min(24, Math.floor(durationMonths)));
  const cost = businessDealCost(sim, companyId, terms);
  if (c.treasury.units < cost.units) throw new Error('The company cannot cover this deal yet.');
  c.treasury = money(c.treasury.currency, c.treasury.units - cost.units);
  const chance = clamp(0.2 + candidate.fit / 150 + Math.max(0, sim.state.npcs[npcId]!.relationship) / 350 - candidate.risk / 200, 0.12, 0.86);
  const hit = rng.chance(chance);
  const reach = clamp(Math.round(candidate.fit * 0.55 + (100 - candidate.risk) * 0.25 + (terms === 'reach' ? 12 : terms === 'cash' ? -5 : 4)), 0, 100);
  const deal: BusinessDeal = {
    id: `deal_${sim.state.nextId++}`, companyId, notableNpcId: npcId, product: product.trim() || 'the new product',
    durationMonths: duration, terms, cashCost: cost, reach, risk: candidate.risk, signedDay: sim.state.day,
    endsDay: sim.state.day + duration * 30, status: hit ? 'active' : 'dropped', outcome: hit ? 'signed' : 'the launch did not land',
  };
  (ledger(sim).deals ??= []).push(deal);
  if (hit) {
    c.clout = clamp(c.clout + Math.round(reach / 10), 0, 100);
    c.reputation = clamp(c.reputation + (candidate.risk > 65 ? 1 : 3), 0, 100);
    c.valuation = add(c.valuation, multiply(c.valuation, reach / 1000));
    const fame = sim.state.player.paths.fame;
    fame.clout = clamp((fame.clout ?? 0) + Math.round(reach / 15), 0, 100);
    fame.heat = clamp(fame.heat + Math.round(candidate.risk / 40), 0, 100);
  } else {
    c.reputation = clamp(c.reputation - 2, 0, 100);
    c.auditHeat = clamp(c.auditHeat + 2, 0, 100);
  }
  log(sim, { kind: 'milestone', title: hit ? `${c.name} signs a deal with ${candidate.name}` : `${c.name} deal misses`, text: hit ? `${deal.product} will run for ${duration} months. It costs ${formatMoney(cost, { date: sim.state.day })} up front.` : `The deal with ${candidate.name} cost ${formatMoney(cost, { date: sim.state.day })} but failed to reach the right crowd.`, significance: 3, eventId: 'business_notable_deal', npcIds: [npcId] });
  notice(sim, candidate.name, hit ? `${c.name} deal signed` : `${c.name} deal fell flat`, hit ? `${deal.product} runs for ${duration} months.` : 'The campaign did not land, and the business has paid for the attempt.');
  return deal;
}

function chooseSupplierStrategyCore(sim: Sim, companyId: string, strategy: BusinessCompany['supplierStrategy']): void {
  const c = company(sim, companyId); c.supplierStrategy = strategy;
  notice(sim, 'Procurement office', `${c.name} changes supplier terms`, `The company adopts a ${strategy} supply strategy for its next trading period.`);
  log(sim, { kind: 'milestone', title: `${c.name} supplier strategy changed`, text: `Supplier risk and input costs now follow the ${strategy} arrangement.`, significance: 2, eventId: 'business_supplier_strategy' });
}

function chooseStaffAgreementCore(sim: Sim, companyId: string, agreement: BusinessCompany['staffAgreement']): void {
  const c = company(sim, companyId); c.staffAgreement = agreement;
  c.staffMorale = clamp(c.staffMorale + (agreement === 'union' ? 12 : agreement === 'lean' ? -10 : 2), 0, 100);
  notice(sim, 'Staff representative', `${c.name} updates workforce terms`, `A ${agreement} workforce agreement has been recorded.`);
  log(sim, { kind: 'milestone', title: `${c.name} workforce terms changed`, text: `The ${agreement} agreement changes payroll pressure and staff morale.`, significance: 2, eventId: 'business_workforce_terms' });
}

function linkCrimeFrontCore(sim: Sim, companyId: string): void {
  const c = company(sim, companyId); const path = sim.state.player.paths.crime;
  if (!path.active) throw new Error('You need an active Crime path to link a cash business as a front.');
  if (!['hospitality', 'retail', 'franchise'].includes(c.sector)) throw new Error('Only a cash-heavy hospitality or retail business can act as a front.');
  if ((path.fronts?.length ?? 0) >= 3) throw new Error('Three fronts is as many as the operation can maintain.');
  const fee = multiply(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), 52);
  if (sim.state.player.money.units < fee.units) throw new Error('The compliance and cash-handling setup fee is beyond your available personal cash.');
  sim.state.player.money = money(sim.state.player.money.currency, sim.state.player.money.units - fee.units);
  (path.fronts ??= []).push({ kind: c.sector, bought: sim.state.day }); c.crimeFront = true; c.auditHeat = clamp(c.auditHeat + 12, 0, 100);
  if (!sim.state.player.flags.includes('business_crime_front')) sim.state.player.flags.push('business_crime_front');
  log(sim, { kind: 'milestone', title: `${c.name} linked to the crew`, text: 'The company now provides a cash-laundering route, with extra audit exposure.', significance: 4, eventId: 'business_crime_front' });
  notice(sim, 'Accountant', 'Cash handling arrangement opened', `${c.name} is linked to the operation. Keep the books separate and the audit exposure in view.`);
}

export const unitCost = (sim: Sim, c: BusinessCompany, units = 1): Money => c.trade ? weeksOf(sim, c, TRADES[c.trade.id].open * 0.85 * units) :
  convert(sim, multiply(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), units * 52), c.treasury.currency);

function scaleBusinessCore(sim: Sim, companyId: string, units: number, actionId?: string): void {
  const c = company(sim, companyId); const addUnits = Math.max(1, Math.floor(units));
  const cost = unitCost(sim, c, addUnits);
  if (c.treasury.units < cost.units) throw new Error('The company treasury cannot fund that expansion.');
  c.treasury = money(cost.currency, c.treasury.units - cost.units); c.units += addUnits;
  if (c.trade) c.staff += handsFor(c.trade.id, addUnits);
  c.valuation = add(c.valuation, multiply(cost, 1.15));
  if (c.businessType === 'local' && c.units >= 5) c.businessType = 'large_company';
  if (actionId) recordBusinessEconomyShock(sim, actionId, { city: c.city, sector: c.sector, outputBp: 4 * addUnits, jobsBp: 2 * addUnits, confidence: 1, months: 9 });
  log(sim, { kind: 'milestone', title: `${c.name} expands`, text: `${addUnits === 1 ? 'A new site opens' : `${addUnits} new sites open`}, for ${formatMoney(cost, { date: sim.state.day })} of company money.`, significance: 3, eventId: 'business_expansion' });
}

/** The same decision can only be taken once a quarter (undefined = go ahead). */
export function quarterlyBlocker(sim: Sim, c: BusinessCompany, action: 'research' | 'marketing' | 'cost_cuts' | 'layoffs'): string | undefined {
  const last = c.decided?.[action];
  return last !== undefined && sim.state.day - last < 91 ? 'You did this within the last three months. Give it time to show.' : undefined;
}

export interface BusinessScaleReadiness { current: NonNullable<BusinessCompany['scaleTier']>; next?: NonNullable<BusinessCompany['scaleTier']>; ready: boolean; reasons: string[]; cost: Money; }
const SCALE_ORDER: NonNullable<BusinessCompany['scaleTier']>[] = ['neighbourhood', 'city', 'national', 'global'];

/** Scale-ups are staged: a local success is not automatically a national brand. */
export function businessScaleReadiness(sim: Sim, companyId: string): BusinessScaleReadiness {
  const c = company(sim, companyId);
  const current = c.scaleTier ?? (c.units >= 15 ? 'national' : c.units >= 3 ? 'city' : 'neighbourhood');
  const index = SCALE_ORDER.indexOf(current);
  const next = SCALE_ORDER[index + 1];
  const costWeeks = next === 'city' ? 12 : next === 'national' ? 52 : next === 'global' ? 260 : 0;
  const cost = convert(sim, multiply(sim.economy.averageWeeklyEarnings(countryOfCity(c.city), sim.state.day), costWeeks), c.treasury.currency);
  if (!next) return { current, ready: false, reasons: ['Already at the top scale.'], cost };
  const projection = operatingFlow(sim, c, false);
  const reasons: string[] = [];
  if (projection.profit.units <= 0n) reasons.push('The business needs to make money first.');
  if (next === 'city' && c.units < 2) reasons.push('Open at least two sites or operating units.');
  if (next === 'national') {
    if (c.units < 5) reasons.push('Build to five sites or operating units.');
    if (c.staff < 12) reasons.push('Build a team of at least 12.');
    if (c.reputation < 70) reasons.push('Raise the company’s reputation to 70.');
    if (c.clout < 25) reasons.push('Build a name people recognise (25 out of 100).');
  }
  if (next === 'global') {
    if (c.units < 15) reasons.push('Build at least 15 sites or operating units.');
    if (c.staff < 100) reasons.push('Build a team of at least 100.');
    if (c.reputation < 80) reasons.push('Raise the company’s reputation to 80.');
    if (c.clout < 75) reasons.push('Build worldwide reach (75 out of 100).');
    if (c.auditHeat >= 50) reasons.push('Clear major audit trouble first.');
  }
  if (c.debt.units >= c.valuation.units) reasons.push('Bring company debt below its value.');
  if (c.treasury.units < cost.units) reasons.push(`Save ${formatMoney(cost, { date: sim.state.day })} in company cash for the next step.`);
  return { current, next, ready: reasons.length === 0, reasons, cost };
}

function advanceBusinessScaleCore(sim: Sim, companyId: string, actionId?: string): void {
  const c = company(sim, companyId); const gate = businessScaleReadiness(sim, companyId);
  if (!gate.next || !gate.ready) throw new Error(gate.reasons.join(' '));
  c.treasury = money(c.treasury.currency, c.treasury.units - gate.cost.units);
  c.scaleTier = gate.next;
  c.clout = clamp(c.clout + (gate.next === 'global' ? 12 : 5), 0, 100);
  c.reputation = clamp(c.reputation + 2, 0, 100);
  if (actionId) recordBusinessEconomyShock(sim, actionId, { city: c.city, sector: c.sector, outputBp: gate.next === 'global' ? 25 : gate.next === 'national' ? 12 : 5, jobsBp: gate.next === 'global' ? 20 : 4, confidence: gate.next === 'global' ? 5 : 2, months: 18 });
  log(sim, { kind: 'milestone', title: `${c.name} reaches ${gate.next} scale`, text: `The business paid ${formatMoney(gate.cost, { date: sim.state.day })} and proved it can grow beyond its last market.`, significance: 4, eventId: 'business_scale_milestone' });
  notice(sim, 'Business growth', `${c.name} reaches ${gate.next} scale`, 'A new market is open. The next step will need stronger results and a much larger team.');
}

const QUARTER_WORDS = {
  research: { title: 'money for research', text: 'New ideas are paid for out of company cash.' },
  marketing: { title: 'a brand campaign', text: 'More people will hear the name. The company pays for it.' },
  cost_cuts: { title: 'costs cut', text: 'Prices go up a little and spending comes down. The staff notice.' },
  layoffs: { title: 'jobs go', text: 'Some of the staff are let go. The ones who stay are quieter.' },
} as const;

/** What a plan would leave each month, by the same sums the accounts use. */
export function projectedProfit(sim: Sim, c: BusinessCompany, changes: Partial<BusinessCompany> = {}): Money {
  return operatingFlow(sim, { ...c, ...changes }, false).profit;
}

export interface CompanyPlan { profit: Money; changes: Partial<BusinessCompany>; staffCut: number; staffAdded: number; blocker?: string }

/**
 * Prices up, spending down, and no more jobs lost than it takes to be in profit. A firm that would lose money whatever
 * is cut says so in `profit`, and one with nothing left to gain is blocked.
 */
export function maxProfitPlan(sim: Sim, companyId: string): CompanyPlan {
  const c = company(sim, companyId);
  const changes = (staff: number): Partial<BusinessCompany> => ({
    marginBp: Math.min(8000, c.marginBp + 200), staffMorale: Math.max(0, c.staffMorale - (staff < c.staff ? 16 : 8)), staff,
  });
  const profit = (staff: number) => projectedProfit(sim, c, changes(staff));
  let keep = c.staff;
  if (profit(keep).units <= 0n && c.staff > 0) {
    let low = 0;
    let high = c.staff - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (profit(mid).units > 0n) low = mid; else high = mid - 1;
    }
    keep = low;
  }
  const result = profit(keep);
  const blocker = quarterlyBlocker(sim, c, 'cost_cuts') ?? (result.units <= projectedProfit(sim, c).units ? 'There is nothing left to squeeze out of it.' : undefined);
  return { profit: result, changes: changes(keep), staffCut: c.staff - keep, staffAdded: 0, blocker };
}

/** Advertising, and up to two more staff if the takings can carry their wages. The owner pays for it. */
export function growthPlan(sim: Sim, companyId: string): CompanyPlan {
  const c = company(sim, companyId);
  const weeklyWage = staffWage(sim, c);
  const plan = (extra: number): Partial<BusinessCompany> => ({
    marketingBp: Math.max(c.marketingBp, 1500), staff: c.staff + extra,
    ...(extra ? { weeklyWage, staffMorale: Math.max(0, c.staffMorale - 2) } : {}),
  });
  const extra = [2, 1].find((n) => projectedProfit(sim, c, plan(n)).units > 0n) ?? 0;
  return { profit: projectedProfit(sim, c, plan(extra)), changes: plan(extra), staffCut: 0, staffAdded: extra };
}

const staffWage = (sim: Sim, c: BusinessCompany): Money => multiply(sim.economy.averageWeeklyEarnings(countryOfCity(c.city), sim.state.day), 0.65);

function maxProfitCore(sim: Sim, companyId: string): void {
  const c = company(sim, companyId);
  const plan = maxProfitPlan(sim, companyId);
  if (plan.blocker) throw new Error(plan.blocker);
  quarterlyActionCore(sim, companyId, 'cost_cuts');
  Object.assign(c, plan.changes);
  if (plan.staffCut > 0) {
    adjustOwnerStress(sim, 3);
    log(sim, { kind: 'milestone', title: `${c.name} lets people go`, text: `${plan.staffCut === 1 ? 'One job goes' : `${plan.staffCut} jobs go`} so that the rest can stay.`, significance: 3, eventId: 'business_layoffs' });
  }
}

function quarterlyActionCore(sim: Sim, companyId: string, action: 'research' | 'marketing' | 'cost_cuts' | 'layoffs', actionId?: string): void {
  const c = company(sim, companyId);
  const why = quarterlyBlocker(sim, c, action);
  if (why) throw new Error(why);
  c.decided = { ...c.decided, [action]: sim.state.day };
  const staffBefore = c.staff;
  adjustOwnerStress(sim, action === 'layoffs' ? 4 : action === 'cost_cuts' ? 2 : 1);
  if (action === 'research') { spendCompany(c, multiply(c.treasury, 0.08)); c.valuation = multiply(c.valuation, 1.06); c.clout = Math.min(100, c.clout + 3); }
  if (action === 'marketing') { spendCompany(c, multiply(c.treasury, 0.06)); c.marketingBp = Math.min(3000, c.marketingBp + 250); c.clout = Math.min(100, c.clout + 5); }
  if (action === 'cost_cuts') { c.marginBp = Math.min(8000, c.marginBp + 200); c.staffMorale = Math.max(0, c.staffMorale - 8); }
  if (action === 'layoffs') { c.staff = Math.max(0, Math.floor(c.staff * 0.85)); c.staffMorale = Math.max(0, c.staffMorale - 16); c.marginBp = Math.min(8000, c.marginBp + 100); }
  if (actionId && (action === 'research' || action === 'marketing' || c.staff !== staffBefore)) recordBusinessEconomyShock(sim, actionId, {
    city: c.city, sector: c.sector,
    outputBp: action === 'research' || action === 'marketing' ? 2 : 0,
    jobsBp: c.staff - staffBefore,
    confidence: action === 'research' || action === 'marketing' ? 1 : -1,
    months: 6,
  });
  log(sim, { kind: 'milestone', title: `${c.name}: ${QUARTER_WORDS[action].title}`, text: QUARTER_WORDS[action].text, significance: 2, eventId: `business_${action}` });
  notice(sim, c.name, `This quarter: ${QUARTER_WORDS[action].title}`, QUARTER_WORDS[action].text);
}

function spendCompany(c: BusinessCompany, amount: Money): void {
  const spend = amount.units > c.treasury.units ? c.treasury : amount;
  c.treasury = money(c.treasury.currency, c.treasury.units - spend.units);
}

function scaleBusinessToFranchiseCore(sim: Sim, concept: 'coffee' | 'convenience' | 'gym' | 'parcel', actionId?: string): BusinessCompany {
  const specs = {
    coffee: { name: 'High Street Coffee Franchise', sector: 'franchise' as const, weeks: 30, royalty: 0.06 },
    convenience: { name: 'Neighbourhood Convenience Franchise', sector: 'franchise' as const, weeks: 38, royalty: 0.05 },
    gym: { name: 'Local Fitness Franchise', sector: 'franchise' as const, weeks: 48, royalty: 0.08 },
    parcel: { name: 'Parcel Hub Franchise', sector: 'franchise' as const, weeks: 34, royalty: 0.04 },
  }[concept];
  const cost = multiply(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), specs.weeks);
  if (sim.state.player.money.units < cost.units) throw new Error('You do not have enough personal capital for the franchise fee.');
  const c = foundBusinessCore(sim, specs.name, specs.sector, cost, sim.state.player.neighbourhood, actionId); c.royaltyBp = Math.round(specs.royalty * 10_000); c.units = 1;
  notice(sim, 'Franchise office', 'Agreement signed', `The franchise royalty is ${Math.round(specs.royalty * 100)}% of operating revenue.`);
  return c;
}

function acquireBusinessCore(sim: Sim, companyId: string): BusinessCompany {
  const c = company(sim, companyId); const asking = c.valuation;
  const personalCost = convert(sim, asking, sim.state.player.money.currency);
  if (sim.state.player.money.units < personalCost.units) throw new Error('The asking price is beyond your available capital.');
  sim.state.player.money = money(sim.state.player.money.currency, sim.state.player.money.units - personalCost.units);
  c.equityPct = 100; c.public = false; c.publicFloatPct = 0;
  log(sim, { kind: 'milestone', title: `${c.name} acquired`, text: `You bought the business for ${formatMoney(personalCost, { date: sim.state.day })}.`, significance: 4, eventId: 'business_acquisition' });
  notice(sim, 'Solicitors', `${c.name} acquisition complete`, 'The transfer has closed and the company register has been updated.');
  return c;
}

function buyoutListingCore(sim: Sim, listingId: (typeof BUYOUT_BOARD)[number]['id'], offerMultiplier = 1, actionId?: string): BusinessCompany {
  const listing = BUYOUT_BOARD.find((x) => x.id === listingId); if (!listing) throw new Error('Buyout listing not found.');
  const asking = multiply(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), listing.weeks);
  const agreed = multiply(asking, Math.max(0.9, Math.min(1, offerMultiplier)));
  if (sim.state.player.money.units < agreed.units) throw new Error('The offer is beyond your available personal capital.');
  sim.state.player.money = money(sim.state.player.money.currency, sim.state.player.money.units - agreed.units);
  adjustOwnerStress(sim, 2);
  const workingCapital = multiply(agreed, 0.18); const c = makeCompany(sim, listing.name, listing.sector, workingCapital);
  c.valuation = asking; c.sharePrice = priceOf(c); c.units = listing.units; c.staff = listing.staff; c.reputation = listing.reputation;
  c.weeklyWage = multiply(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), 0.55);
  ledger(sim).companies.push(c);
  if (actionId) recordBusinessEconomyShock(sim, actionId, { city: c.city, sector: c.sector, outputBp: 3 * c.units, jobsBp: 2 * c.staff, confidence: 1, months: 9 });
  if (!sim.state.player.flags.includes('business_owner')) sim.state.player.flags.push('business_owner');
  log(sim, { kind: 'milestone', title: `${c.name} acquired`, text: `You completed a local buyout for ${formatMoney(agreed, { date: sim.state.day })}.`, significance: 4, eventId: 'business_buyout' });
  notice(sim, 'Business transfer agent', `${c.name} acquisition closed`, `The sale brings you ${c.units === 1 ? 'one site' : `${c.units} sites`} and ${c.staff} staff.`);
  return c;
}

function investPrivateVentureCore(sim: Sim, listingId: (typeof VENTURE_BOARD)[number]['id'], stakePct: number): PortfolioPosition {
  const listing = VENTURE_BOARD.find((x) => x.id === listingId); if (!listing) throw new Error('Venture listing not found.');
  const companyId = `venture_${listing.id}`; let c = ledger(sim).companies.find((x) => x.id === companyId);
  if (!c) {
    const weekly = sim.economy.averageWeeklyEarnings(countryOfCity(listing.city), sim.state.day);
    const valuation = multiply(weekly, listing.weeks); c = makeCompany(sim, listing.name, listing.sector, zero(valuation.currency), listing.city);
    c.id = companyId; c.valuation = valuation; c.sharePrice = priceOf(c); c.equityPct = 100; c.playerManaged = false; c.reputation = 65;
    ledger(sim).companies.push(c);
  }
  const pct = Math.max(1, Math.min(20, stakePct));
  if (c.equityPct < pct) throw new Error('No further founder shares are available in this round.');
  const cost = convert(sim, multiply(c.valuation, pct / 100), sim.state.player.money.currency);
  if (sim.state.player.money.units < cost.units) throw new Error('You do not have enough cash for that venture stake.');
  sim.state.player.money = money(sim.state.player.money.currency, sim.state.player.money.units - cost.units);
  c.equityPct -= pct;
  const inCompanyCurrency = convert(sim, cost, c.valuation.currency);
  const position: PortfolioPosition = { id: `pos_${sim.state.nextId++}`, companyId: c.id, assetId: c.id, kind: 'private_equity', equityPct: pct, invested: cost, shares: sharesFor(c, inCompanyCurrency), currentValue: inCompanyCurrency };
  if (!sim.state.player.flags.includes('business_owner')) sim.state.player.flags.push('business_owner');
  ledger(sim).positions.push(position);
  log(sim, { kind: 'milestone', title: `Invested in ${c.name}`, text: `You acquired a ${pct}% private stake.`, significance: 3, eventId: 'private_venture_investment' });
  notice(sim, 'Venture counsel', `Investment recorded in ${c.name}`, `Your ${pct}% stake is in the portfolio ledger and can be sold from the Markets view.`);
  return position;
}

function businessExitCore(sim: Sim, companyId: string, actionId?: string): Money {
  const c = company(sim, companyId); if (c.equityPct <= 0) throw new Error('You have no remaining founder stake to sell.');
  if (!isOwnCompany(c)) throw new Error('This company is not yours to sell.');
  // Whoever buys it takes on its lenders, and pays that much less.
  const proceeds = convert(sim, ownStake(c), sim.state.player.money.currency);
  sim.state.player.money = add(sim.state.player.money, proceeds);
  if (c.public) c.publicFloatPct = Math.min(100, c.publicFloatPct + c.equityPct);
  c.equityPct = 0; c.status = 'exited'; c.playerManaged = false;
  if (actionId) recordBusinessEconomyShock(sim, actionId, { city: c.city, sector: c.sector, outputBp: -Math.max(2, 4 * c.units), jobsBp: -Math.max(1, 2 * c.staff), confidence: -2, months: 12 });
  adjustOwnerStress(sim, -4);
  log(sim, { kind: 'milestone', title: `Exited ${c.name}`, text: `The sale returned ${formatMoney(proceeds, { date: sim.state.day })} to personal cash.`, significance: 5, eventId: 'business_exit' });
  notice(sim, 'Corporate finance adviser', `${c.name} exit complete`, 'Your remaining founder stake has been sold.');
  return proceeds;
}

function sweepDividendCore(sim: Sim, companyId: string, amount: Money): void {
  const c = company(sim, companyId); const payout = convert(sim, amount, c.treasury.currency);
  if (payout.units <= 0n) throw new Error('Choose how much to take out.');
  if (c.treasury.units < payout.units) throw new Error('Insufficient company cash.');
  if (spareCash(c).units < payout.units) throw new Error(dividendBlocker(c) ?? `Only ${formatMoney(spareCash(c), { date: sim.state.day })} of that is the company’s own. The rest is the bank’s.`);
  const personalCompanyCurrency = multiply(payout, c.equityPct / 100);
  c.treasury = money(c.treasury.currency, c.treasury.units - payout.units);
  sim.state.player.money = add(sim.state.player.money, convert(sim, personalCompanyCurrency, sim.state.player.money.currency));
  log(sim, { kind: 'milestone', title: `${c.name} pays a dividend`, text: `Your ownership share returned ${formatMoney(convert(sim, personalCompanyCurrency, sim.state.player.money.currency), { date: sim.state.day })} to personal cash.`, significance: 2, eventId: 'business_dividend' });
}

/** Why the exchange would turn the company away today (undefined = it can list). */
export function listingBlocker(sim: Sim, c: BusinessCompany): string | undefined {
  if (c.public) return 'This company is already public.';
  const minimumReserve = convert(sim, multiply(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), 13), c.treasury.currency);
  if (c.status !== 'operating' || c.valuation.units <= 0n) return 'Nobody buys shares in a company that is in trouble.';
  if (c.treasury.units < minimumReserve.units) return `The company needs ${formatMoney(minimumReserve, { date: sim.state.day })} in cash before it can list.`;
  if (c.reputation < 35) return 'The company’s name is not good enough to list.';
  if (c.auditHeat >= 90) return 'The auditors have to be satisfied before it can list.';
  if (c.equityPct < 5) return 'At least 5% founder ownership is needed to list.';
  return undefined;
}

function ipoCore(sim: Sim, companyId: string, soldPct = 20): void {
  const c = company(sim, companyId);
  const why = listingBlocker(sim, c);
  if (why) throw new Error(why);
  const pct = Math.min(c.equityPct, Math.max(5, Math.min(100, soldPct)));
  const raise = multiply(companyWorth(c), pct / 100); c.public = true; c.equityPct -= pct; c.publicFloatPct += pct;
  adjustOwnerStress(sim, 3);
  if (!sim.state.player.flags.includes('business_public_company')) sim.state.player.flags.push('business_public_company');
  c.ticker = tickerFor(sim, c.id, c.name); c.sharePrice = priceOf(c);
  c.treasury = add(c.treasury, raise);
  log(sim, { kind: 'milestone', title: `${c.name} lists as ${c.ticker}`, text: `The IPO sold ${pct}% of the company and raised ${formatMoney(raise, { date: sim.state.day })} for expansion.`, significance: 5, eventId: 'business_ipo' });
  notice(sim, 'Exchange listing desk', `${c.name} lists as ${c.ticker}`, `A ${pct}% public float is now available at an indicative price of ${formatMoney(c.sharePrice, { date: sim.state.day })} per share.`);
}

function buyPositionCore(sim: Sim, companyId: string, kind: PortfolioPosition['kind'], amount: Money, equityPct = 0): PortfolioPosition {
  const c = company(sim, companyId);
  if (kind === 'public_stock' && !c.public) throw new Error('A company must be public before its stock can be traded.');
  if (kind === 'private_equity' && c.public) throw new Error('Use public stock for a listed company.');
  const stake = kind === 'private_equity' ? Math.min(c.equityPct, Math.max(0.1, equityPct)) : 0;
  if (kind === 'private_equity' && stake <= 0) throw new Error('No private founder equity is available to purchase.');
  let personalCost = amount;
  let cost = convert(sim, amount, c.valuation.currency);
  if (sim.state.player.money.units < personalCost.units) throw new Error('Insufficient personal capital.');
  if (stake > 0 && cost.units < multiply(c.valuation, stake / 100).units) throw new Error('The offered investment is below the requested ownership value.');
  if (kind === 'public_stock' && c.publicFloatPct <= 0) throw new Error('No public float is currently available.');
  let acquiredPublicPct = 0;
  if (kind === 'public_stock') {
    const affordablePct = Number(cost.units) / Math.max(1, Number(c.valuation.units)) * 100;
    acquiredPublicPct = Math.min(c.publicFloatPct, equityPct > 0 ? Math.max(equityPct, affordablePct) : affordablePct);
    if (acquiredPublicPct <= 0) throw new Error('The available public float is too small to trade.');
    cost = multiply(c.valuation, acquiredPublicPct / 100);
    personalCost = convert(sim, cost, sim.state.player.money.currency);
  }
  if (sim.state.player.money.units < personalCost.units) throw new Error('Insufficient personal capital.');
  sim.state.player.money = money(sim.state.player.money.currency, sim.state.player.money.units - personalCost.units);
  if (stake > 0) c.equityPct -= stake;
  if (kind === 'public_stock') { c.publicFloatPct -= acquiredPublicPct; c.equityPct += acquiredPublicPct; }
  if (kind === 'public_stock') {
    c.auditHeat = clamp(c.auditHeat + (c.clout > 60 ? 6 : 3), 0, 100);
    if (c.auditHeat >= 75) notice(sim, 'Exchange compliance office', 'Trading review opened', `Unusual timing around ${c.ticker ?? c.name} has triggered an insider-dealing review.`);
  }
  const pos: PortfolioPosition = { id: `pos_${sim.state.nextId++}`, companyId, assetId: companyId, kind, equityPct: stake || acquiredPublicPct, invested: personalCost, shares: sharesFor(c, cost), currentValue: cost };
  ledger(sim).positions.push(pos); return pos;
}

function buyMarketAssetCore(sim: Sim, assetId: string, amount: Money): PortfolioPosition {
  const asset = marketAssets(sim).find((x) => x.id === assetId); if (!asset) throw new Error('Market asset not found.');
  if (sim.state.player.money.units < amount.units) throw new Error('Insufficient personal capital.');
  const investment = convert(sim, amount, asset.currency);
  if (asset.price.units <= 0n) throw new Error('This quote is unavailable.');
  const shares = Number(investment.units) / Number(asset.price.units);
  sim.state.player.money = money(sim.state.player.money.currency, sim.state.player.money.units - amount.units);
  const pos: PortfolioPosition = { id: `pos_${sim.state.nextId++}`, companyId: asset.id, assetId: asset.id, kind: asset.sector === 'index' ? 'index_fund' : asset.sector === 'memecoin' ? 'memecoin' : 'sector_stock', equityPct: 0, invested: investment, shares, currentValue: investment };
  ledger(sim).positions.push(pos);
  log(sim, { kind: 'milestone', title: `${asset.ticker} position opened`, text: `Bought ${shares.toFixed(3)} units for ${formatMoney(amount, { date: sim.state.day })}.`, significance: 2, eventId: 'portfolio_position_opened' });
  return pos;
}

function intrinsicOptionValue(option: { side: 'call' | 'put'; strike: Money; contracts: number }, price: Money): Money {
  const perUnit = option.side === 'call'
    ? (price.units > option.strike.units ? price.units - option.strike.units : 0n)
    : (option.strike.units > price.units ? option.strike.units - price.units : 0n);
  return money(price.currency, perUnit * BigInt(option.contracts));
}

export function optionPayoutAtPrice(side: 'call' | 'put', strike: Money, contracts: number, price: Money): Money {
  return intrinsicOptionValue({ side, strike, contracts: Math.max(0, Math.floor(contracts)) }, price);
}

export function estimateOptionPremium(asset: MarketAsset, contracts: number, termMonths: number): Money {
  const count = Math.max(0, Math.floor(contracts));
  const months = Math.max(1, Math.min(24, Math.floor(termMonths)));
  const premiumRate = Math.max(0.025, asset.volatility * Math.sqrt(months / 12) * 0.35);
  return multiply(asset.price, premiumRate * count);
}

function liveOptionValue(option: { side: 'call' | 'put'; strike: Money; contracts: number; expiryDay: number }, asset: MarketAsset, today: number): Money {
  const intrinsic = intrinsicOptionValue(option, asset.price);
  const daysLeft = Math.max(0, option.expiryDay - today);
  const timeValue = multiply(asset.price, asset.volatility * Math.sqrt(daysLeft / 365) * 0.25 * option.contracts);
  return add(intrinsic, timeValue);
}

/** Buy a capped-risk call or put. Premium is paid up front; no margin calls or borrowed balance are possible. */
function openOptionCore(sim: Sim, assetId: string, side: 'call' | 'put', contracts: number, strikeMultiple = 1, termMonths = 6): NonNullable<BusinessLedger['optionContracts']>[number] {
  const asset = marketAssets(sim).find((quote) => quote.id === assetId);
  if (!asset) throw new Error('Market asset not found.');
  const count = Math.floor(contracts);
  if (count < 1 || count > 1000) throw new Error('Choose between 1 and 1,000 contracts.');
  if (strikeMultiple < 0.8 || strikeMultiple > 1.2) throw new Error('Strike must be between 80% and 120% of the current quote.');
  const months = Math.floor(termMonths);
  if (months < 1 || months > 24) throw new Error('Choose an expiry from 1 to 24 months.');
  const strike = multiply(asset.price, strikeMultiple);
  const premiumPaid = estimateOptionPremium(asset, count, months);
  const personalPremium = convert(sim, premiumPaid, sim.state.player.money.currency);
  if (sim.state.player.money.units < personalPremium.units) throw new Error('Insufficient personal cash for the full option premium.');
  sim.state.player.money = money(sim.state.player.money.currency, sim.state.player.money.units - personalPremium.units);
  const option = {
    id: `opt_${sim.state.nextId++}`, assetId, side, strike, premiumPaid, currentValue: premiumPaid, contracts: count,
    openedDay: sim.state.day, expiryDay: sim.state.day + months * 30, status: 'open' as const,
  };
  ledger(sim).optionContracts ??= [];
  ledger(sim).optionContracts!.push(option);
  log(sim, { kind: 'milestone', title: `${count} ${side} option${count === 1 ? '' : 's'} opened on ${asset.ticker}`, text: `Premium paid: ${formatMoney(convert(sim, premiumPaid, sim.state.player.money.currency), { date: sim.state.day })}. Maximum loss is capped at the premium; expiry is in ${months} months.`, significance: 2, eventId: 'market_option_opened' });
  notice(sim, 'Broker contract note', `${asset.ticker} ${side.toUpperCase()} option opened`, `${count} contract${count === 1 ? '' : 's'} · strike ${formatMoney(strike, { date: sim.state.day })} · premium ${formatMoney(convert(sim, premiumPaid, sim.state.player.money.currency), { date: sim.state.day })} · expires ${yearOfDay(option.expiryDay)}.`);
  return option;
}

/** Close an open option at its current modelled quote and return proceeds to the personal cash ledger. */
function closeOptionCore(sim: Sim, optionId: string): Money {
  const option = ledger(sim).optionContracts?.find((contract) => contract.id === optionId);
  if (!option || option.status !== 'open') throw new Error('Open option contract not found.');
  const proceeds = option.currentValue;
  option.status = 'closed'; option.closedPayout = proceeds;
  sim.state.player.money = add(sim.state.player.money, convert(sim, proceeds, sim.state.player.money.currency));
  log(sim, { kind: 'milestone', title: 'Option position closed', text: `${option.side.toUpperCase()} proceeds of ${formatMoney(convert(sim, proceeds, sim.state.player.money.currency), { date: sim.state.day })} returned to personal cash.`, significance: 2, eventId: 'market_option_closed' });
  return proceeds;
}

function repayDebtCore(sim: Sim, companyId: string, amount: Money): void {
  const c = company(sim, companyId);
  const payment = convert(sim, amount, c.treasury.currency);
  if (payment.units <= 0n) throw new Error('Enter a repayment greater than zero.');
  if (payment.units > c.treasury.units) throw new Error('The company treasury cannot cover that repayment.');
  if (payment.units > c.debt.units) throw new Error('Repayment exceeds the remaining company debt.');
  c.treasury = money(c.treasury.currency, c.treasury.units - payment.units);
  c.debt = money(c.debt.currency, c.debt.units - payment.units);
  adjustOwnerStress(sim, -2);
  log(sim, { kind: 'milestone', title: `${c.name} repays debt`, text: `${formatMoney(payment, { date: sim.state.day })} was paid from the company treasury.`, significance: 2, eventId: 'business_debt_repaid' });
  notice(sim, 'Lender statement', `${c.name} repays borrowing`, `The company reduced debt by ${formatMoney(payment, { date: sim.state.day })}; reserves fell by the same amount.`);
}

function sellPositionCore(sim: Sim, positionId: string, fraction = 1): Money {
  const positions = ledger(sim).positions; const index = positions.findIndex((x) => x.id === positionId); if (index < 0) throw new Error('Holding not found.');
  const p = positions[index]!; const part = Math.max(0.01, Math.min(1, fraction)); const proceeds = multiply(p.currentValue, part); const soldShares = p.shares * part;
  p.currentValue = money(p.currentValue.currency, p.currentValue.units - proceeds.units); p.invested = money(p.invested.currency, p.invested.units - multiply(p.invested, part).units); p.shares = Math.max(0, p.shares - soldShares);
  const c = ledger(sim).companies.find((x) => x.id === p.companyId);
  if (c && p.kind === 'public_stock') { c.publicFloatPct += p.equityPct * part; c.equityPct = Math.max(0, c.equityPct - p.equityPct * part); }
  p.equityPct *= 1 - part; // What was sold is no longer theirs to sell again.
  if (p.currentValue.units <= 0n || p.shares <= 1e-9) positions.splice(index, 1);
  sim.state.player.money = add(sim.state.player.money, convert(sim, proceeds, sim.state.player.money.currency));
  log(sim, { kind: 'milestone', title: 'Portfolio holding sold', text: `Sale proceeds of ${formatMoney(convert(sim, proceeds, sim.state.player.money.currency), { date: sim.state.day })} returned to personal cash.`, significance: 2, eventId: 'portfolio_sale' });
  return proceeds;
}

function marketResultCore(sim: Sim, companyId: string, result: { score: number; metrics: Record<string, number> }): void {
  const c = company(sim, companyId); const netReturn = clamp((result.metrics.returnPct ?? 0) / 100, -0.5, 0.5);
  const exposure = multiply(c.treasury, Math.min(0.2, 0.03 + (result.metrics.positionCount ?? 0) * 0.01));
  const pnl = multiply(exposure, netReturn - Math.max(0, result.metrics.fees ?? 0) / Math.max(1, result.metrics.netWorth ?? 1) * 0.15);
  c.treasury = money(c.treasury.currency, c.treasury.units + pnl.units < 0n ? 0n : c.treasury.units + pnl.units);
  c.valuation = multiply(c.valuation, Math.max(0.5, 1 + netReturn * 0.55));
  c.sharePrice = money(c.sharePrice.currency, c.sharePrice.units + multiply(c.sharePrice, netReturn * 0.55).units < 1n ? 1n : c.sharePrice.units + multiply(c.sharePrice, netReturn * 0.55).units);
  c.auditHeat = clamp(c.auditHeat + 2 + (result.metrics.controlStake ? 5 : 0), 0, 100);
  c.clout = clamp(c.clout + (result.score - 0.5) * 20, 0, 100);
  c.reputation = clamp(c.reputation + (result.score - 0.5) * 10, 0, 100);
  if ((result.metrics.rugPulls ?? 0) > 0) { c.valuation = multiply(c.valuation, 0.85); c.reputation = Math.max(0, c.reputation - 10); notice(sim, c.name, 'Speculative loss', 'A volatile token position was caught in a liquidity pull.'); }
  if ((result.metrics.controlStake ?? 0) > 0 && c.public && c.publicFloatPct >= 5) { const acquired = Math.min(5, c.publicFloatPct); c.publicFloatPct -= acquired; c.equityPct += acquired; }
  if (c.treasury.units === 0n || c.debt.units > c.valuation.units) c.status = 'distressed';
  else if (c.status !== 'exited') c.status = 'operating';
  for (const p of ledger(sim).positions) if (p.companyId === c.id && ['public_stock', 'private_equity'].includes(p.kind)) p.currentValue = multiply(c.sharePrice, p.shares);
  log(sim, { kind: 'milestone', title: `${c.name} market session closes`, text: `Treasury P&L ${formatMoney(pnl, { date: sim.state.day })}; company value and share price were repriced.`, significance: 3, eventId: 'business_market_session' });
}

function marketPortfolioResultCore(sim: Sim, assetId: string, result: { score: number; metrics: Record<string, number> }): Money {
  const asset = marketAssets(sim).find((x) => x.id === assetId); if (!asset) throw new Error('Market asset not found.');
  const returnPct = clamp((result.metrics.returnPct ?? 0) / 100, -0.6, 0.6);
  asset.price = multiply(asset.price, Math.max((result.metrics.rugPulls ?? 0) > 0 ? 0.05 : 0.2, 1 + returnPct * ((result.metrics.rugPulls ?? 0) > 0 ? 0.8 : 0.2)));
  recordMarketQuote(sim, asset);
  const exposure = multiply(convert(sim, sim.state.player.money, asset.currency), Math.min(0.12, 0.02 + (result.metrics.positionCount ?? 0) * 0.02));
  const pnl = multiply(exposure, returnPct);
  if (pnl.units < 0n && sim.state.player.money.units < convert(sim, { currency: pnl.currency, units: -pnl.units }, sim.state.player.money.currency).units) {
    throw new Error('The market loss exceeded available cash; the trade was not applied.');
  }
  sim.state.player.money = add(sim.state.player.money, convert(sim, pnl, sim.state.player.money.currency));
  for (const p of ledger(sim).positions) if (p.assetId === assetId) p.currentValue = multiply(p.currentValue, Math.max((result.metrics.rugPulls ?? 0) > 0 ? 0.05 : 0.05, 1 + returnPct * ((result.metrics.rugPulls ?? 0) > 0 ? 0.8 : 0.2)));
  log(sim, { kind: 'milestone', title: `${asset.ticker} market session closes`, text: `The session returned ${formatMoney(convert(sim, pnl, sim.state.player.money.currency), { date: sim.state.day })} to personal cash.`, significance: 2, eventId: 'portfolio_market_session' });
  return pnl;
}

export function publicAssets(sim: Sim): MarketAsset[] { return marketAssets(sim); }
export function businessHoldings(sim: Sim): PortfolioPosition[] { return ledger(sim).positions; }
export function quoteBusiness(sim: Sim, companyId: string): BusinessCompany { return company(sim, companyId); }

export interface BusinessMonthlyProjection {
  revenue: Money; costs: Money; profit: Money; rent: Money;
  city: BusinessCompany['city']; neighbourhood: string;
  customerFlow: BusinessLocationOption['customerFlow']; rentLevel: BusinessLocationOption['rent'];
}

/** Read-only and RNG-free projection using the same operating formula as the monthly tick. */
export function businessMonthlyProjection(sim: Sim, companyId: string): BusinessMonthlyProjection {
  const c = company(sim, companyId);
  const option = businessLocationOptions(sim, c.city).find((x) => x.neighbourhood === c.neighbourhood);
  const flow = operatingFlow(sim, c, false);
  return { ...flow, city: c.city, neighbourhood: c.neighbourhood,
    customerFlow: option?.customerFlow ?? 'steady', rentLevel: option?.rent ?? 'typical' };
}

/** What a firm like this would leave each month if the player opened or bought it today. Nothing is created. */
export function previewMonthlyProfit(sim: Sim, spec: { sector: BusinessCompany['sector']; units?: number; staff?: number; royaltyBp?: number; reputation?: number }): Money {
  const s = sim.state;
  const none = zeroFor(sim);
  return operatingFlow(sim, {
    id: '', name: '', sector: spec.sector, businessType: 'local', city: s.city, neighbourhood: s.player.neighbourhood, founded: s.day,
    treasury: none, debt: none, units: spec.units ?? 1, staff: spec.staff ?? 0,
    weeklyWage: multiply(sim.economy.averageWeeklyEarnings(s.country, s.day), spec.staff ? 0.55 : 0), valuation: none, public: false, equityPct: 100,
    auditHeat: 0, clout: 0, marginBp: 2800, marketingBp: 500, staffMorale: 60, reputation: spec.reputation ?? 60, status: 'operating', playerManaged: true,
    executives: [], supplierStrategy: 'local', staffAgreement: 'standard', quarterlyRevenue: none, quarterlyCosts: none, quarterToDateRevenue: none,
    quarterToDateCosts: none, operatingMonths: 0, sharePrice: none, dividendYield: 0, publicFloatPct: 0, royaltyBp: spec.royaltyBp,
  }, false).profit;
}

/** How long the bank waits once a firm owes more than it is worth. */
const MONTHS_TO_FOLD = 6;

/** The end of a firm that could not pay: limited liability, so the owner loses the firm and what they put in, no more. */
function foldCompany(sim: Sim, c: BusinessCompany): void {
  c.folded = true;
  for (const deal of ledger(sim).deals ?? []) if (deal.companyId === c.id && deal.status === 'active') { deal.status = 'dropped'; deal.outcome = 'the company closed'; }
  c.status = 'exited';
  c.playerManaged = false;
  c.equityPct = 0;
  c.monthsUnder = undefined;
  c.treasury = zero(c.treasury.currency);
  c.debt = zero(c.debt.currency);
  c.valuation = zero(c.valuation.currency);
  c.sharePrice = money(c.valuation.currency, 1n);
  for (const p of ledger(sim).positions) if (p.companyId === c.id) p.currentValue = zero(p.currentValue.currency);
  adjustOwnerStress(sim, 12);
  log(sim, { kind: 'milestone', title: `${c.name} goes under`, text: `The bank would not wait any longer. ${c.staff > 0 ? 'You told the staff yourself.' : 'You handed back the keys yourself.'}`, significance: 4, eventId: 'business_folded' });
  notice(sim, 'The receiver', `${c.name} has closed`, 'The remaining assets have gone to the creditors. Your own savings are not touched.');
}

/** Monthly cash flow with sector exposure, wages, quarterly accounts, and share repricing. */
function tickBusinessesCore(sim: Sim, rng: RandomStream, _actionId: string, atMonth: number): string[] {
  tickCityEconomy(sim, atMonth);
  const notable: string[] = [];
  for (const deal of ledger(sim).deals ?? []) if (deal.status === 'active' && sim.state.day >= deal.endsDay) {
    deal.status = 'completed'; deal.outcome = 'completed';
    notable.push(`${company(sim, deal.companyId).name}: the ${deal.product} deal has run its course.`);
  }
  const year = yearOfDay(sim.state.day);
  const baseMacro = year >= 2020 ? 0.97 : year >= 2008 && year <= 2010 ? 0.82 : year >= 1973 && year <= 1982 ? 0.91 : 1.015;
  const macro = baseMacro * (1 + (sim.state.world?.economy?.businessBp ?? 0) / 10_000);
  for (const c of ledger(sim).companies) {
    if (c.folded) continue;
    const custody = sim.state.player.paths.crime.busy === 'prison' && c.playerManaged && c.status !== 'exited';
    let custodyFactor = 1;
    if (custody) {
      if (c.custodyOversight === 'remote') custodyFactor = 0.86;
      else if (c.custodyOversight === 'manager') {
        const manager = c.executives.find((executive) => executive.npcId === c.custodyManagerId);
        custodyFactor = manager ? 0.72 + manager.competence / 100 * 0.2 + manager.loyalty / 100 * 0.08 : 0.62;
        if (manager) resolveAction(sim, { system: 'business', kind: 'executive_monthly', actor: { type: 'npc', npcId: manager.npcId }, origin: 'npc_decision', inputs: { payload: JSON.stringify({ companyId: c.id, npcId: manager.npcId }) }, stream: 'world', refs: { npcIds: [manager.npcId], businessIds: [c.id] } });
      } else {
        custodyFactor = 0.62;
        c.reputation = Math.max(0, c.reputation - 1.5);
        c.marginBp = Math.max(500, c.marginBp - 20);
        c.auditHeat = clamp(c.auditHeat + 1.5, 0, 100);
      }
    }
    const manager = c.executives.find((executive) => executive.npcId === c.managementNpcId);
    if (!custody && manager) {
      custodyFactor = 0.85 + manager.competence / 600;
      if (rng.chance(clamp((100 - manager.loyalty + manager.scandalRisk) / 1000, 0.01, 0.12))) {
        const skim = multiply(c.treasury, 0.01);
        c.treasury = money(c.treasury.currency, c.treasury.units > skim.units ? c.treasury.units - skim.units : 0n);
        c.auditHeat = clamp(c.auditHeat + 2, 0, 100);
        notable.push(`${c.name}: the manager’s accounts do not quite add up.`);
      }
    }
    if (c.crimeFront) c.auditHeat = clamp(c.auditHeat + 0.4 + sim.state.player.paths.crime.heat / 140, 0, 100);
    const disruption = !c.trade && c.supplierStrategy === 'discount' && rng.chance(0.02);
    let flowResult: { revenue: Money; costs: Money };
    if (c.trade) {
      const m = tradeMonth(sim, c, tradePlace(sim, c, custodyFactor, macro), rng);
      flowResult = { revenue: weeksOf(sim, c, m.takings), costs: add(weeksOf(sim, c, m.costs), multiply(c.debt, 0.005)) };
      notable.push(...m.notes);
    } else flowResult = operatingFlow(sim, c, disruption, custodyFactor, macro);
    const { revenue, costs } = flowResult;
    if (disruption) { c.reputation = Math.max(0, c.reputation - 2); notable.push(`A late delivery cut into this month’s takings at ${c.name}.`); }
    const flow = revenue.units - costs.units;
    // A loss is paid by somebody: company cash first, then the bank. When the debt outgrows the firm, the bank stops.
    const after = c.treasury.units + flow;
    c.treasury = money(c.treasury.currency, after < 0n ? 0n : after);
    const yours = isOwnCompany(c);
    if (yours && after < 0n) c.debt = money(c.debt.currency, c.debt.units - after);
    c.quarterToDateRevenue = add(c.quarterToDateRevenue, revenue); c.quarterToDateCosts = add(c.quarterToDateCosts, costs); c.operatingMonths++;
    if (c.operatingMonths >= 3) {
      c.quarterlyRevenue = c.quarterToDateRevenue; c.quarterlyCosts = c.quarterToDateCosts;
      c.quarterToDateRevenue = zero(c.treasury.currency); c.quarterToDateCosts = zero(c.treasury.currency); c.operatingMonths = 0;
      c.dividendYield = clamp(c.quarterlyRevenue.units > 0n ? Number(c.quarterlyRevenue.units - c.quarterlyCosts.units) / Number(c.valuation.units || 1n) * 4 : 0, 0, 0.12);
      const dividend = multiply(c.valuation, c.dividendYield / 4);
      if (yours && (!c.trade || c.public) && dividend.units > 0n && spareCash(c).units > dividend.units) sweepDividendCore(sim, c.id, dividend);
      if (yours) notable.push(`${c.name} took ${formatMoney(c.quarterlyRevenue, { date: sim.state.day })} this quarter and cost ${formatMoney(c.quarterlyCosts, { date: sim.state.day })} to run.`);
    }
    c.auditHeat = clamp(c.auditHeat + (c.sector === 'finance' && c.debt.units > c.valuation.units ? 2 : -0.5), 0, 100);
    const was = c.valuation;
    const growth = c.sector === 'tech' || c.sector === 'media' ? 1.025 : 1.012;
    // A firm that loses money is worth a little less every month, whatever it turns over.
    // One that has grown dearer than its profit supports drifts back the same way, until the two agree.
    const profitCap = multiply(money(revenue.currency, flow > 0n ? flow : 0n), c.sector === 'tech' || c.sector === 'media' ? 110 : 60);
    const grown = add(multiply(c.valuation, growth), multiply(revenue, c.sector === 'tech' || c.sector === 'media' ? 1.1 : 0.45));
    const slipped = multiply(c.valuation, 0.96);
    c.valuation = c.valuation.units > profitCap.units
      ? (slipped.units > profitCap.units ? slipped : profitCap)
      : grown.units > profitCap.units ? profitCap : grown;
    // Anchor the valuation to what the business actually earns. Without a cap the monthly "valuation + share of
    // revenue" step compounds for a one-unit corner shop until it reads like a listed giant; growth sectors are
    // allowed a wider multiple than shops and cafés, but still a multiple of current earnings.
    const earningsCap = multiply(revenue, c.sector === 'tech' || c.sector === 'media' ? 90 : 48);
    if (revenue.units > 0n && c.valuation.units > earningsCap.units) c.valuation = earningsCap;
    if (c.trade) {
      // Worth what it earns, or what the fittings would fetch, and its cash. It takes the best part of a year to be believed.
      const target = add(weeksOf(sim, c, tradeWorthWeeks(c)), c.treasury);
      c.valuation = add(multiply(was, 0.86), multiply(target, 0.14));
    }
    if (c.auditHeat > 70) c.valuation = multiply(c.valuation, 0.98);
    if (yours) {
      const under = c.debt.units > c.valuation.units;
      c.monthsUnder = under ? (c.monthsUnder ?? 0) + 1 : undefined;
      c.status = under ? 'distressed' : 'operating';
      if (c.monthsUnder === 1) notice(sim, 'The bank', `${c.name}: your borrowing`, `${c.name} now owes more than it is worth. Put money in, cut costs or sell. We can wait ${MONTHS_TO_FOLD} months.`);
      if ((c.monthsUnder ?? 0) > MONTHS_TO_FOLD) {
        foldCompany(sim, c);
        notable.push(`${c.name} closed. The bank took what was left.`);
        continue;
      }
    }
    c.sharePrice = priceOf(c);
    for (const p of ledger(sim).positions) if (p.companyId === c.id && ['public_stock', 'private_equity'].includes(p.kind)) {
      p.currentValue = multiply(c.sharePrice, p.shares);
    }
  }
  for (const asset of marketAssets(sim)) {
    const policyDrift = (sim.state.policyModifiers.marketBp + (sim.state.world?.economy?.marketBp ?? 0)) / 100_000;
    const macroDrift = (asset.sector === 'memecoin' ? (rng.next() - 0.53) * asset.volatility : (rng.next() - 0.48) * asset.volatility * 0.25 + 0.004) + policyDrift;
    asset.price = multiply(asset.price, Math.max(0.35, 1 + macroDrift));
    recordMarketQuote(sim, asset);
    for (const p of ledger(sim).positions) if (p.assetId === asset.id) p.currentValue = multiply(p.currentValue, Math.max(0.05, 1 + macroDrift));
    recordMarketQuote(sim, asset);
  }
  const options = ledger(sim).optionContracts ??= [];
  for (const option of options) {
    if (option.status !== 'open') continue;
    const asset = marketAssets(sim).find((quote) => quote.id === option.assetId);
    if (!asset) continue;
    option.currentValue = liveOptionValue(option, asset, sim.state.day);
    if (sim.state.day >= option.expiryDay) {
      const payout = intrinsicOptionValue(option, asset.price);
      option.currentValue = payout;
      option.closedPayout = payout;
      option.status = 'expired';
      sim.state.player.money = add(sim.state.player.money, convert(sim, payout, sim.state.player.money.currency));
      log(sim, { kind: 'milestone', title: `The ${asset.ticker} bet runs out`, text: `Your bet that it would go ${option.side === 'call' ? 'up' : 'down'} settled for ${formatMoney(convert(sim, payout, sim.state.player.money.currency), { date: sim.state.day })}.`, significance: 2, eventId: 'market_option_expired' });
      notable.push(payout.units > 0n ? `Your bet on ${asset.ticker} ran out and paid ${formatMoney(convert(sim, payout, sim.state.player.money.currency), { date: sim.state.day })}.` : `Your bet on ${asset.ticker} ran out worth nothing.`);
    }
  }
  return notable;
}

/** Where a firm you run yourself is standing this month: the street, the times, and what people there want. */
export function tradePlace(sim: Sim, c: BusinessCompany, factor = 1, macroNow?: number): Place {
  const year = yearOfDay(sim.state.day);
  const profile = neighbourhoodProfile(c.city, c.neighbourhood, year, sim.state.activeLaws ?? [], undefined, areaNow(sim, c.neighbourhood, c.city));
  const market = citySectorEconomy(sim, c.city, economySectorForBusiness(c.sector));
  const times = market ? clamp(market.outputBp / 10_000, 0.7, 1.35) * clamp(1 + market.confidence / 500, 0.75, 1.2) : 1;
  const street = TRADES[c.trade!.id].local ? (profile.opportunityBp + profile.transitBp - profile.crimeExposureBp * 0.2) / 50_000 : 0;
  const macro = macroNow ?? 1 + (sim.state.world?.economy?.businessBp ?? 0) / 10_000;
  const dealReach = (ledger(sim).deals ?? []).filter((d) => d.companyId === c.id && d.status === 'active' && d.endsDay >= sim.state.day).reduce((n, d) => n + d.reach, 0);
  return {
    year, month: monthOf(sim.state.day),
    busy: clamp((1 + street) * times, 0.55, 1.5) * macro * factor * (1 + Math.min(0.25, dealReach / 1000)) * (c.trade!.id === 'pub' ? pubTrade(sim.state) : 1),
    rent: TRADES[c.trade!.id].local ? clamp(1 + profile.rentBp / 10_000, 0.5, 1.8) : 1,
    taste: tasteOf(c.trade!.id, c.city, c.neighbourhood, year),
    wages: (c.staffAgreement === 'union' ? 1.1 : c.staffAgreement === 'lean' ? 0.92 : 1) * (1 + (sim.state.policyModifiers.businessCostBp ?? 0) / 10_000),
  };
}

function operatingFlow(sim: Sim, c: BusinessCompany, disruption: boolean, custodyFactor = 1, macroOverride?: number): Pick<BusinessMonthlyProjection, 'revenue' | 'costs' | 'profit' | 'rent'> {
  const country = countryOfCity(c.city);
  const weekly = sim.economy.averageWeeklyEarnings(country, sim.state.day);
  const year = yearOfDay(sim.state.day);
  const profile = neighbourhoodProfile(c.city, c.neighbourhood, year, sim.state.activeLaws ?? [], undefined, areaNow(sim, c.neighbourhood, c.city));
  const market = citySectorEconomy(sim, c.city, economySectorForBusiness(c.sector));
  const cityDemand = market ? clamp(market.outputBp / 10_000, 0.7, 1.35) * clamp(1 + market.confidence / 500, 0.75, 1.2) : 1;
  const demand = clamp((1 + (profile.opportunityBp + profile.transitBp - profile.crimeExposureBp * 0.2) / 50_000) * cityDemand, 0.55, 1.5);
  const rentFactor = clamp(1 + profile.rentBp / 10_000, 0.5, 1.8);
  const sectorYield: Record<BusinessCompany['sector'], number> = { hospitality: 0.85, retail: 0.75, franchise: 0.9, media: 0.5, tech: 0.55, logistics: 0.8, finance: 0.65, property: 0.7 };
  const baseMacro = year >= 2020 ? 0.97 : year >= 2008 && year <= 2010 ? 0.82 : year >= 1973 && year <= 1982 ? 0.91 : 1.015;
  const macro = macroOverride ?? baseMacro * (1 + (sim.state.world?.economy?.businessBp ?? 0) / 10_000);
  if (c.trade) {
    const m = tradeForecast(firmOf(c), tradePlace(sim, c, custodyFactor * (disruption ? 0.82 : 1), macro));
    const all = (weeks: number): Money => weeksOf(sim, c, weeks);
    const costs = add(all(m.costs), multiply(c.debt, 0.005));
    const revenue = all(m.takings);
    return { revenue, costs, profit: money(revenue.currency, revenue.units - costs.units), rent: all(TRADES[c.trade.id].rent * c.units * rentFactor) };
  }
  const cloutFactor = c.sector === 'media' || c.sector === 'tech' ? 1 + c.clout / 300 : 1;
  const sportsBrandFactor = sim.state.player.football?.tier === 4 && ['retail', 'media', 'hospitality'].includes(c.sector) ? 1.04 : 1;
  const policy = c.sector === 'logistics' || c.sector === 'finance' ? 1 - sim.state.policyModifiers.incomeTaxBp / 50000 : 1;
  const dealReach = (ledger(sim).deals ?? []).filter((deal) => deal.companyId === c.id && deal.status === 'active' && deal.endsDay >= sim.state.day).reduce((sum, deal) => sum + deal.reach, 0);
  const dealFactor = 1 + Math.min(0.25, dealReach / 1000);
  const revenue = convert(sim, multiply(weekly, 4 * c.units * sectorYield[c.sector] * (c.marginBp / 2800) * (1 + c.marketingBp / 25000) * (0.85 + c.staffMorale / 400) * cloutFactor * dealFactor * sportsBrandFactor * Math.max(0.4, policy) * (c.sector === 'hospitality' ? pubTrade(sim.state) : 1) * macro * demand * (disruption ? 0.82 : 1) * custodyFactor), c.treasury.currency);
  const rent = c.sector === 'property' ? zero(c.treasury.currency) : convert(sim, multiply(weekly, 4 * c.units * 0.1 * rentFactor), c.treasury.currency);
  const wageMultiplier = (c.staffAgreement === 'union' ? 1.1 : c.staffAgreement === 'lean' ? 0.92 : 1) * (1 + (sim.state.policyModifiers.businessCostBp ?? 0) / 10_000);
  const wageCost = convert(sim, multiply(c.weeklyWage, c.staff * 4 * wageMultiplier), c.treasury.currency);
  const supplierCost = multiply(revenue, c.supplierStrategy === 'resilient' ? 0.05 : c.supplierStrategy === 'discount' ? 0.01 : 0.03);
  const interest = multiply(c.debt, 0.005);
  const royalty = multiply(revenue, (c.royaltyBp ?? 0) / 10_000);
  const costs = add(add(add(add(wageCost, interest), supplierCost), rent), royalty);
  return { revenue, costs, profit: money(revenue.currency, revenue.units - costs.units), rent };
}

function notice(sim: Sim, sender: string, subject: string, body: string): void {
  addCorrespondence(sim, { kind: correspondenceKind(sim, 'letter'), sender, subject, body });
}
function adjustOwnerStress(sim: Sim, delta: number): void { sim.state.player.stress = clamp(sim.state.player.stress + delta, 0, 100); }
function clamp(n: number, min: number, max: number): number { return Math.max(min, Math.min(max, Number.isFinite(n) ? n : min)); }

type ActionPayload = Record<string, unknown>;
type ActionData = ActionInputs;

const ACTION_KINDS = [
  'found', 'inject_capital', 'issue_debt', 'tune_operations', 'appoint_executive', 'supplier_strategy', 'staff_agreement',
  'crime_front', 'scale', 'scale_tier', 'quarterly', 'max_profit', 'franchise', 'acquire', 'buyout', 'private_venture', 'notable_deal', 'manager', 'sell_ownership', 'inherit_ownership', 'divorce_ownership', 'exit', 'dividend', 'ipo',
  'buy_position', 'buy_market_asset', 'open_option', 'close_option', 'repay_debt', 'sell_position', 'market_result',
  'market_portfolio_result', 'monthly_tick', 'executive_monthly', 'story_choice', 'trade',
] as const;

const packMoney = (value: Money) => ({ currency: value.currency, units: value.units.toString() });
function readMoney(value: unknown): Money {
  const item = value as { currency?: Currency; units?: string | number };
  if (!item || !['GBP', 'USD', 'DEM'].includes(String(item.currency)) || item.units === undefined) throw new Error('Money details were missing from the business action.');
  return money(item.currency as Currency, BigInt(item.units));
}
function actionPayload(request: QueuedRequest): ActionPayload {
  const raw = request.inputs.payload;
  if (typeof raw !== 'string') throw new Error('Business action details were missing.');
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Business action details were invalid.');
  return parsed as ActionPayload;
}
function stringField(payload: ActionPayload, key: string): string {
  const value = payload[key];
  if (typeof value !== 'string' || !value) throw new Error(`Business action is missing ${key}.`);
  return value;
}
function businessResult(outcome: string, title: string, text: string, data: ActionData = {}, refs?: Partial<ActionRefs>, tone: 'good' | 'bad' | 'neutral' | 'warning' = 'neutral', importance = 2): ActionOutcome {
  return { ok: true, outcome, text, data, refs, inbox: { title, text, tone, importance } };
}

/** One handler owns all business mutations; the public functions below remain the stable API for existing callers. */
function resolveBusinessHandler(sim: Sim, request: QueuedRequest, rng: RandomStream): ActionOutcome {
  try {
    const payload = actionPayload(request);
    const companyId = typeof payload.companyId === 'string' ? payload.companyId : undefined;
    const refs: Partial<ActionRefs> | undefined = companyId ? { businessIds: [companyId] } : undefined;
    switch (request.kind) {
      case 'trade': {
        const did = tradeCore(sim, payload, rng, request.id);
        // Turning a price up is not news.
        if (!did.importance && ['set', 'staff', 'interview'].includes(String(payload.do))) return { ok: true, outcome: `trade_${String(payload.do)}`, text: did.text, data: { companyId: did.company.id }, refs: { businessIds: [did.company.id] } };
        return businessResult(`trade_${stringField(payload, 'do')}`, did.title, did.text, { companyId: did.company.id }, { businessIds: [did.company.id] }, 'neutral', did.importance ?? 1);
      }
      case 'found': {
        const c = foundBusinessCore(sim, stringField(payload, 'name'), stringField(payload, 'sector') as BusinessCompany['sector'], readMoney(payload.capital), stringField(payload, 'neighbourhood'), request.id);
        return businessResult('founded', `${c.name} opened`, `The business opened in ${c.neighbourhood}. Its first trading update will arrive through Business.`, { companyId: c.id }, { businessIds: [c.id], places: [c.city, c.neighbourhood] }, 'good', 3);
      }
      case 'inject_capital': injectCapitalCore(sim, stringField(payload, 'companyId'), readMoney(payload.amount)); return businessResult('capital_added', 'Company cash updated', 'Your personal cash has gone into the company.', {}, refs, 'neutral', 2);
      case 'issue_debt': issueDebtCore(sim, stringField(payload, 'companyId'), readMoney(payload.amount)); return businessResult('debt_issued', 'Company borrowed money', 'The company has new cash and a larger debt to repay.', {}, refs, 'warning', 2);
      case 'tune_operations': tuneOperationsCore(sim, stringField(payload, 'companyId'), payload.changes as { marginBp?: number; marketingBp?: number; staff?: number }); return businessResult('operations_changed', 'Company plan updated', 'Prices, promotion or staffing have changed.', {}, refs);
      case 'appoint_executive': appointExecutiveCore(sim, stringField(payload, 'companyId'), stringField(payload, 'title'), rng); return businessResult('executive_hired', 'A new manager joined', 'A named manager has joined the company leadership team.', {}, refs, 'good');
      case 'supplier_strategy': chooseSupplierStrategyCore(sim, stringField(payload, 'companyId'), stringField(payload, 'strategy') as BusinessCompany['supplierStrategy']); return businessResult('supplier_changed', 'Supplier plan updated', 'The company has changed how it buys supplies.', {}, refs);
      case 'staff_agreement': chooseStaffAgreementCore(sim, stringField(payload, 'companyId'), stringField(payload, 'agreement') as BusinessCompany['staffAgreement']); return businessResult('staff_terms_changed', 'Staff terms updated', 'The new staff agreement changes costs and morale.', {}, refs);
      case 'crime_front': linkCrimeFrontCore(sim, stringField(payload, 'companyId')); return businessResult('front_linked', 'Business linked to Crime', 'The cash business is now linked to the operation, with more audit risk.', {}, refs, 'warning', 3);
      case 'scale': scaleBusinessCore(sim, stringField(payload, 'companyId'), Number(payload.units), request.id); return businessResult('expanded', 'Business expanded', 'The company has opened more operating capacity.', {}, refs, 'good', 3);
      case 'scale_tier': advanceBusinessScaleCore(sim, stringField(payload, 'companyId'), request.id); return businessResult('scale_reached', 'A bigger market opened', 'The business has reached its next growth stage.', {}, refs, 'good', 4);
      case 'quarterly': quarterlyActionCore(sim, stringField(payload, 'companyId'), stringField(payload, 'action') as 'research' | 'marketing' | 'cost_cuts' | 'layoffs', request.id); return businessResult('quarterly_plan_set', 'Company plan changed', 'The chosen work plan is in place for the next quarter.', {}, refs);
      case 'max_profit': maxProfitCore(sim, stringField(payload, 'companyId')); return businessResult('quarterly_plan_set', 'Company plan changed', 'Prices are up and spending is down.', {}, refs);
      case 'franchise': { const c = scaleBusinessToFranchiseCore(sim, stringField(payload, 'concept') as 'coffee' | 'convenience' | 'gym' | 'parcel', request.id); return businessResult('franchise_started', `${c.name} opened`, 'The franchise agreement is active and the first site is trading.', { companyId: c.id }, { businessIds: [c.id], places: [c.city, c.neighbourhood] }, 'good', 3); }
      case 'acquire': { const c = acquireBusinessCore(sim, stringField(payload, 'companyId')); return businessResult('acquired', `${c.name} is yours`, 'The ownership transfer is complete.', { companyId: c.id }, refs, 'good', 3); }
      case 'buyout': { const c = buyoutListingCore(sim, stringField(payload, 'listingId') as (typeof BUYOUT_BOARD)[number]['id'], Number(payload.offerMultiplier ?? 1), request.id); return businessResult('bought_out', `${c.name} bought`, 'The company and its staff have transferred to you.', { companyId: c.id }, { businessIds: [c.id], places: [c.city, c.neighbourhood] }, 'good', 3); }
      case 'private_venture': { const p = investPrivateVentureCore(sim, stringField(payload, 'listingId') as (typeof VENTURE_BOARD)[number]['id'], Number(payload.stakePct)); return businessResult('venture_bought', 'Investment recorded', 'Your private company stake is in the portfolio.', { positionId: p.id }, { businessIds: [p.companyId] }, 'good', 2); }
      case 'notable_deal': {
        const deal = signBusinessDealCore(sim, stringField(payload, 'companyId'), stringField(payload, 'npcId'), stringField(payload, 'product'), Number(payload.durationMonths), stringField(payload, 'terms') as BusinessDealTerms, rng);
        const person = sim.state.npcs[deal.notableNpcId]!;
        return { ...businessResult(deal.status === 'active' ? 'notable_deal_signed' : 'notable_deal_missed', `${company(sim, deal.companyId).name}: ${person.firstName} ${person.surname}`, deal.outcome ?? 'The deal is recorded.', { dealId: deal.id }, { businessIds: [deal.companyId], npcIds: [deal.notableNpcId] }, deal.status === 'active' ? 'good' : 'warning', 3), refs: { businessIds: [deal.companyId], npcIds: [deal.notableNpcId] } };
      }
      case 'manager': assignBusinessManagerCore(sim, stringField(payload, 'companyId'), stringField(payload, 'npcId')); return businessResult('manager_assigned', 'Manager appointed', 'Your named manager now runs day-to-day company work.', {}, refs, 'good');
      case 'sell_ownership': {
        const price = transferOwnershipCore(sim, stringField(payload, 'companyId'), stringField(payload, 'npcId'), Number(payload.equityPct), 'sale');
        return businessResult('ownership_sold', 'Company share sold', 'The sale money has reached your personal cash.', { resultUnits: price.units.toString(), resultCurrency: price.currency }, refs, 'neutral', 4);
      }
      case 'inherit_ownership': {
        const recipients = payload.recipients as { npcId: string; equityPct: number }[];
        if (!Array.isArray(recipients) || !recipients.length) throw new Error('No living heirs were named for the company.');
        inheritOwnershipCore(sim, stringField(payload, 'companyId'), recipients);
        return businessResult('ownership_inherited', 'Company passed to family', 'The named heirs now own the company stake.', {}, refs, 'neutral', 4);
      }
      case 'divorce_ownership': {
        const pct = divorceOwnershipCore(sim, stringField(payload, 'companyId'), stringField(payload, 'npcId'), Number(payload.shareOfStake));
        return businessResult('ownership_split', 'Company stake split', `Your former partner receives ${pct}% of this company.`, {}, refs, 'warning', 3);
      }
      case 'exit': { const amount = businessExitCore(sim, stringField(payload, 'companyId'), request.id); return businessResult('exited', 'Business sold', 'Your remaining ownership has been sold and the money returned to you.', { resultUnits: amount.units.toString(), resultCurrency: amount.currency }, refs, 'neutral', 4); }
      case 'dividend': sweepDividendCore(sim, stringField(payload, 'companyId'), readMoney(payload.amount)); return businessResult('dividend_paid', 'Cash paid to you', 'Your share of the company payout has reached your personal cash.', {}, refs, 'good');
      case 'ipo': ipoCore(sim, stringField(payload, 'companyId'), Number(payload.soldPct ?? 20)); return businessResult('listed', 'Company listed', 'The company has gone public and can now sell shares.', {}, refs, 'good', 4);
      case 'buy_position': { const p = buyPositionCore(sim, stringField(payload, 'companyId'), stringField(payload, 'positionKind') as PortfolioPosition['kind'], readMoney(payload.amount), Number(payload.equityPct ?? 0)); return businessResult('shares_bought', 'Shares bought', 'The new holding is in your portfolio.', { positionId: p.id }, { businessIds: [p.companyId] }, 'good'); }
      case 'buy_market_asset': { const p = buyMarketAssetCore(sim, stringField(payload, 'assetId'), readMoney(payload.amount)); return businessResult('holding_bought', 'Holding bought', 'The new holding is in your portfolio.', { positionId: p.id }, { businessIds: [p.companyId] }, 'good'); }
      case 'open_option': { const option = openOptionCore(sim, stringField(payload, 'assetId'), stringField(payload, 'side') as 'call' | 'put', Number(payload.contracts), Number(payload.strikeMultiple), Number(payload.termMonths)); return businessResult('option_opened', 'Bet placed', 'Your maximum loss is the amount you paid up front.', { optionId: option.id }, undefined, 'warning'); }
      case 'close_option': { const amount = closeOptionCore(sim, stringField(payload, 'optionId')); return businessResult('option_closed', 'Bet closed', 'The current payout has returned to your cash.', { resultUnits: amount.units.toString(), resultCurrency: amount.currency }, undefined, 'neutral'); }
      case 'repay_debt': repayDebtCore(sim, stringField(payload, 'companyId'), readMoney(payload.amount)); return businessResult('debt_repaid', 'Company debt reduced', 'The company has paid down some of its borrowing.', {}, refs, 'good');
      case 'sell_position': { const amount = sellPositionCore(sim, stringField(payload, 'positionId'), Number(payload.fraction ?? 1)); return businessResult('holding_sold', 'Holding sold', 'The sale money has returned to your personal cash.', { resultUnits: amount.units.toString(), resultCurrency: amount.currency }, undefined, 'neutral'); }
      case 'market_result': marketResultCore(sim, stringField(payload, 'companyId'), payload.result as { score: number; metrics: Record<string, number> }); return businessResult('market_session_closed', 'Company market update', 'The company value and share price have been updated.', {}, refs, 'neutral', 3);
      case 'market_portfolio_result': { const amount = marketPortfolioResultCore(sim, stringField(payload, 'assetId'), payload.result as { score: number; metrics: Record<string, number> }); return businessResult('market_session_closed', 'Market update', 'Your market result has been added to cash and holdings.', { resultUnits: amount.units.toString(), resultCurrency: amount.currency }, undefined, 'neutral', 3); }
      case 'monthly_tick': {
        const notes = tickBusinessesCore(sim, rng, request.id, Number(payload.month ?? currentMonthForEconomy(sim.state.day)));
        const important = notes;
        return { ok: true, outcome: 'monthly_tick', text: 'The scheduled company and market update ran.', data: { companiesUpdated: notes.length }, inbox: important.length ? { title: 'Business update', text: important.join(' · '), tone: 'neutral', importance: 2 } : undefined,
          refs: { businessIds: sim.state.business?.companies.filter((c) => c.status !== 'exited').map((c) => c.id) ?? [] } };
      }
      case 'executive_monthly': {
        const c = company(sim, stringField(payload, 'companyId'));
        const npcId = stringField(payload, 'npcId');
        const manager = c.executives.find((executive) => executive.npcId === npcId);
        if (!manager || c.custodyOversight !== 'manager' || c.custodyManagerId !== npcId || sim.state.player.paths.crime.busy !== 'prison') return { ok: true, outcome: 'no_decision_due', text: 'No manager decision was due.', data: {}, refs };
        const skimChance = clamp((100 - manager.loyalty + manager.scandalRisk) / 1000, 0.01, 0.14);
        if (!rng.chance(skimChance)) return { ok: true, outcome: 'accounts_kept', text: 'The manager left the company accounts alone.', data: {}, refs };
        const skim = multiply(c.treasury, 0.02);
        c.treasury = money(c.treasury.currency, c.treasury.units > skim.units ? c.treasury.units - skim.units : 0n);
        manager.loyalty = Math.max(0, manager.loyalty - 3);
        c.auditHeat = clamp(c.auditHeat + 3, 0, 100);
        notice(sim, manager.title, `${c.name} accounts need attention`, 'A bank transfer needs a second approval. The timing does not feel accidental.');
        return { ok: true, outcome: 'skimmed', text: 'The manager took money from the company while you were inside.', data: {}, refs,
          inbox: { title: `${c.name} accounts need attention`, text: 'A manager took money from the company while you were in custody. Audit risk has gone up.', tone: 'warning', importance: 3 } };
      }
      case 'story_choice': {
        const candidates = payload.candidates as { text: string; effects: Effect[]; weight: number }[] | undefined;
        if (!Array.isArray(candidates) || !candidates.length) throw new Error('No business story outcome was available.');
        const chosen = rng.weighted(candidates.map((item) => ({ item, weight: item.weight })));
        applyEffects(sim, chosen.effects, (payload.roles ?? {}) as Record<string, string>, String(payload.eventId ?? 'business_story'));
        return { ok: true, outcome: 'story_choice_resolved', text: 'A business-related story choice was resolved.',
          data: { selectedText: chosen.text, selectedEffects: JSON.stringify(chosen.effects) }, inbox: { title: String(payload.title ?? 'Business decision'), text: 'Your choice has been recorded in Business.', tone: 'neutral', importance: 2 } };
      }
      default: throw new Error(`Unknown business action: ${request.kind}.`);
    }
  } catch (error) {
    const text = error instanceof Error ? error.message : 'The business action could not be completed.';
    return { ok: false, outcome: 'refused', text, data: {}, refs: companyIdForRefs(request), inbox: { title: 'Business action not completed', text, tone: 'warning', importance: 2 } };
  }
}

function companyIdForRefs(request: QueuedRequest): Partial<ActionRefs> | undefined {
  try { const id = actionPayload(request).companyId; return typeof id === 'string' ? { businessIds: [id] } : undefined; } catch { return undefined; }
}

for (const kind of ACTION_KINDS) registerActionHandler('business', kind, resolveBusinessHandler);

function runBusinessText(sim: Sim, payload: ActionPayload): string {
  const result = resolveAction(sim, { system: 'business', kind: 'trade', actor: { type: 'player' }, origin: 'player_choice', inputs: { payload: JSON.stringify(payload) }, stream: 'venture', refs: { businessIds: [String(payload.companyId)] } });
  if (!result.outcome?.ok) throw new Error(result.outcome?.text ?? 'That did not go through.');
  return result.outcome.text;
}

function runBusinessAction(sim: Sim, kind: (typeof ACTION_KINDS)[number], payload: ActionPayload, refs?: Partial<ActionRefs>, origin: 'player_choice' | 'story_card' | 'npc_decision' | 'monthly_tick' = 'player_choice', actor: { type: 'player' } | { type: 'system'; name: string } = { type: 'player' }): ActionInputs {
  const companyId = typeof payload.companyId === 'string' ? [payload.companyId] : [];
  const requestRefs = refs ?? (companyId.length ? { businessIds: companyId } : undefined);
  const stream = kind === 'monthly_tick' || kind === 'executive_monthly' ? 'world' : kind === 'appoint_executive' ? 'npc' : 'venture';
  const result = resolveAction(sim, { system: 'business', kind, actor, origin, inputs: { payload: JSON.stringify(payload) }, stream, refs: requestRefs });
  if (!result.outcome) throw new Error('The business action did not finish.');
  if (!result.outcome.ok) throw new Error(result.outcome.text);
  return result.outcome.data;
}

/** What it takes to open one: the place, the fittings, and something in the till. */
export const tradeOpenCost = (sim: Sim, id: TradeId): Money => {
  const cost = weeksOf(sim, { city: sim.state.city, treasury: zero(currencyOfCity(sim.state.city)) }, TRADES[id].open * 1.3);
  return convert(sim, cost, sim.state.player.money.currency);
};
export function tradeOpenBlocker(sim: Sim, id: TradeId, borrow: boolean): string | undefined {
  if (!tradesOpen(yearOfDay(sim.state.day)).includes(id)) return 'Nobody does that yet.';
  if (borrow) { const barred = creditStop(sim); if (barred) return barred; }
  const need = multiply(tradeOpenCost(sim, id), borrow ? 0.5 : 1);
  return sim.state.player.money.units < need.units ? `You need ${formatMoney(need, { date: sim.state.day })} of your own.` : undefined;
}

/** Everything a person can do to a firm they run themselves. */
function tradeCore(sim: Sim, payload: ActionPayload, rng: RandomStream, actionId: string): { company: BusinessCompany; title: string; text: string; importance?: number } {
  const what = stringField(payload, 'do');
  if (what === 'open') {
    const id = stringField(payload, 'trade') as TradeId;
    if (!TRADES[id]) throw new Error('There is no such trade.');
    const borrow = payload.borrow === true;
    const why = tradeOpenBlocker(sim, id, borrow);
    if (why) throw new Error(why);
    const trade = TRADES[id];
    const whole = tradeOpenCost(sim, id);
    const c = foundBusinessCore(sim, stringField(payload, 'name'), trade.sector, multiply(whole, borrow ? 0.5 : 1), stringField(payload, 'neighbourhood'), actionId, true);
    c.trade = startTrade(id, yearOfDay(sim.state.day), rng);
    if (borrow) c.debt = add(c.debt, convert(sim, multiply(whole, 0.5), c.treasury.currency));
    c.treasury = weeksOf(sim, c, trade.open * 0.3);
    c.valuation = weeksOf(sim, c, trade.open);
    c.staff = trade.hands; c.weeklyWage = weeksOf(sim, c, trade.pay); c.reputation = 45; c.clout = 2;
    log(sim, { kind: 'milestone', title: `${c.name} opens`, text: `${trade.label}, in ${trade.local ? c.neighbourhood : cityName(c.city)}. ${trade.line}`, significance: 3, eventId: 'business_founded' });
    return { company: c, title: `${c.name} is open`, text: `${trade.line} It is all on the board: what you sell, what it costs, and who is up against you.`, importance: 3 };
  }
  const c = company(sim, stringField(payload, 'companyId'));
  if (!isOwnCompany(c)) throw new Error('You do not own this company.');
  if (!c.trade) throw new Error('This firm is run the old way.');
  switch (what) {
    case 'set': setTrade(c, payload.change as Parameters<typeof setTrade>[1]); return { company: c, title: c.name, text: 'Done. It takes effect this month.' };
    case 'staff': {
      const next = Math.round(clamp(Number(payload.staff), 0, handsFor(c.trade.id, c.units) * 2));
      if (next < c.staff) c.staffMorale = clamp(c.staffMorale - 3, 0, 100);
      c.staff = next; c.weeklyWage = weeksOf(sim, c, TRADES[c.trade.id].pay);
      return { company: c, title: c.name, text: `${next} ${next === 1 ? 'person works' : 'people work'} there now.` };
    }
    case 'redesign': redesign(sim, c, payload.design as Record<string, string>); return { company: c, title: `${c.name}: something new`, text: 'It is out. Now you find out.' };
    case 'interview': interview(sim, c, stringField(payload, 'post'), rng); return { company: c, title: c.name, text: 'They are in the corridor, not looking at each other.' };
    case 'hire': { const h = hire(sim, c, stringField(payload, 'npcId')); return { company: c, title: `${h.name} joins ${c.name}`, text: `${h.name} starts on Monday.` }; }
    case 'let_go': { const h = letGo(c, stringField(payload, 'post')); return { company: c, title: `${h.name} has gone`, text: `You let ${h.name} go. It took four minutes and felt longer.` }; }
    case 'answer': return { company: c, title: c.name, text: answerTrouble(sim, c, stringField(payload, 'answer')), importance: 2 };
    case 'look': { const r = lookAtBooks(sim, c, stringField(payload, 'name')); return { company: c, title: `${r.name}: the books`, text: r.rot ? 'There is a hole in them. It has been written round very neatly. They will take a good deal less.' : 'They add up. The accountant seems almost disappointed.' }; }
    case 'merge': {
      const terms = payload.terms as MergeTerms;
      const text = takeOver(sim, c, terms, borrowingRoom(c));
      log(sim, { kind: 'milestone', title: `${terms.name} is bought`, text, significance: 4, eventId: 'business_takeover' });
      return { company: c, title: `${terms.name} is yours`, text, importance: 3 };
    }
    default: throw new Error('That cannot be done.');
  }
}

/** Open a business you run yourself. */
export function openTrade(sim: Sim, trade: TradeId, name: string, neighbourhood = sim.state.player.neighbourhood, borrow = false): BusinessCompany {
  return company(sim, String(runBusinessAction(sim, 'trade', { do: 'open', trade, name: name.trim() || TRADES[trade].label, neighbourhood, borrow }).companyId));
}
/** Change something at one of them. Returns what happened, in words. */
export function workTrade(sim: Sim, companyId: string, what: 'set' | 'staff' | 'redesign' | 'interview' | 'hire' | 'let_go' | 'answer' | 'look' | 'merge', more: Record<string, unknown>): string {
  return runBusinessText(sim, { do: what, companyId, ...more });
}

const resultMoney = (data: ActionInputs): Money => money(String(data.resultCurrency) as Currency, BigInt(String(data.resultUnits ?? '0')));

export function foundBusiness(sim: Sim, name: string, sector: BusinessCompany['sector'], capital: Money, neighbourhood = sim.state.player.neighbourhood): BusinessCompany {
  const data = runBusinessAction(sim, 'found', { name, sector, capital: packMoney(capital), neighbourhood });
  return company(sim, String(data.companyId));
}
export function injectCapital(sim: Sim, companyId: string, amount: Money): void { runBusinessAction(sim, 'inject_capital', { companyId, amount: packMoney(amount) }); }
export function issueDebt(sim: Sim, companyId: string, amount: Money): void { runBusinessAction(sim, 'issue_debt', { companyId, amount: packMoney(amount) }); }
export function tuneOperations(sim: Sim, companyId: string, changes: { marginBp?: number; marketingBp?: number; staff?: number }): void { runBusinessAction(sim, 'tune_operations', { companyId, changes }); }
export function appointExecutive(sim: Sim, companyId: string, title: string): void { runBusinessAction(sim, 'appoint_executive', { companyId, title }); }
export function chooseSupplierStrategy(sim: Sim, companyId: string, strategy: BusinessCompany['supplierStrategy']): void { runBusinessAction(sim, 'supplier_strategy', { companyId, strategy }); }
export function chooseStaffAgreement(sim: Sim, companyId: string, agreement: BusinessCompany['staffAgreement']): void { runBusinessAction(sim, 'staff_agreement', { companyId, agreement }); }
export function linkCrimeFront(sim: Sim, companyId: string): void { runBusinessAction(sim, 'crime_front', { companyId }); }
export function scaleBusiness(sim: Sim, companyId: string, units: number): void { runBusinessAction(sim, 'scale', { companyId, units }); }
export function advanceBusinessScale(sim: Sim, companyId: string): void { runBusinessAction(sim, 'scale_tier', { companyId }); }
export function quarterlyAction(sim: Sim, companyId: string, action: 'research' | 'marketing' | 'cost_cuts' | 'layoffs'): void { runBusinessAction(sim, 'quarterly', { companyId, action }); }
export function pushMaxProfit(sim: Sim, companyId: string): void { runBusinessAction(sim, 'max_profit', { companyId }); }
export function scaleBusinessToFranchise(sim: Sim, concept: 'coffee' | 'convenience' | 'gym' | 'parcel'): BusinessCompany { const data = runBusinessAction(sim, 'franchise', { concept }); return company(sim, String(data.companyId)); }
export function acquireBusiness(sim: Sim, companyId: string): BusinessCompany { runBusinessAction(sim, 'acquire', { companyId }); return company(sim, companyId); }
export function buyoutListing(sim: Sim, listingId: (typeof BUYOUT_BOARD)[number]['id'], offerMultiplier = 1): BusinessCompany { const data = runBusinessAction(sim, 'buyout', { listingId, offerMultiplier }); return company(sim, String(data.companyId)); }
export function investPrivateVenture(sim: Sim, listingId: (typeof VENTURE_BOARD)[number]['id'], stakePct: number): PortfolioPosition { const data = runBusinessAction(sim, 'private_venture', { listingId, stakePct }); return businessHoldings(sim).find((position) => position.id === String(data.positionId))!; }
export function signBusinessDeal(sim: Sim, companyId: string, npcId: string, product: string, durationMonths: number, terms: BusinessDealTerms): BusinessDeal { const data = runBusinessAction(sim, 'notable_deal', { companyId, npcId, product, durationMonths, terms }); return (ledger(sim).deals ??= []).find((deal) => deal.id === String(data.dealId))!; }
export function assignBusinessManager(sim: Sim, companyId: string, npcId: string): void { runBusinessAction(sim, 'manager', { companyId, npcId }); }
export function sellBusinessOwnership(sim: Sim, companyId: string, npcId: string, equityPct: number): Money { return resultMoney(runBusinessAction(sim, 'sell_ownership', { companyId, npcId, equityPct })); }
export function inheritBusinessOwnership(sim: Sim, companyId: string, recipients: { npcId: string; equityPct: number }[]): void { runBusinessAction(sim, 'inherit_ownership', { companyId, recipients }); }
export function settleBusinessDivorce(sim: Sim, npcId: string, shareOfStake: number): void {
  for (const c of [...(sim.state.business?.companies ?? [])]) if (isOwnCompany(c)) runBusinessAction(sim, 'divorce_ownership', { companyId: c.id, npcId, shareOfStake });
}
export function businessExit(sim: Sim, companyId: string): Money { return resultMoney(runBusinessAction(sim, 'exit', { companyId })); }
export function sweepDividend(sim: Sim, companyId: string, amount: Money): void { runBusinessAction(sim, 'dividend', { companyId, amount: packMoney(amount) }); }
export function ipo(sim: Sim, companyId: string, soldPct = 20): void { runBusinessAction(sim, 'ipo', { companyId, soldPct }); }
export function buyPosition(sim: Sim, companyId: string, kind: PortfolioPosition['kind'], amount: Money, equityPct = 0): PortfolioPosition { const data = runBusinessAction(sim, 'buy_position', { companyId, positionKind: kind, amount: packMoney(amount), equityPct }); return businessHoldings(sim).find((position) => position.id === String(data.positionId))!; }
export function buyMarketAsset(sim: Sim, assetId: string, amount: Money): PortfolioPosition { const data = runBusinessAction(sim, 'buy_market_asset', { assetId, amount: packMoney(amount) }); return businessHoldings(sim).find((position) => position.id === String(data.positionId))!; }
export function openOption(sim: Sim, assetId: string, side: 'call' | 'put', contracts: number, strikeMultiple = 1, termMonths = 6): NonNullable<BusinessLedger['optionContracts']>[number] { const data = runBusinessAction(sim, 'open_option', { assetId, side, contracts, strikeMultiple, termMonths }); return ledger(sim).optionContracts!.find((option) => option.id === String(data.optionId))!; }
export function closeOption(sim: Sim, optionId: string): Money { return resultMoney(runBusinessAction(sim, 'close_option', { optionId })); }
export function repayDebt(sim: Sim, companyId: string, amount: Money): void { runBusinessAction(sim, 'repay_debt', { companyId, amount: packMoney(amount) }); }
export function sellPosition(sim: Sim, positionId: string, fraction = 1): Money { return resultMoney(runBusinessAction(sim, 'sell_position', { positionId, fraction })); }
export function marketResult(sim: Sim, companyId: string, result: { score: number; metrics: Record<string, number> }): void { runBusinessAction(sim, 'market_result', { companyId, result }); }
export function marketPortfolioResult(sim: Sim, assetId: string, result: { score: number; metrics: Record<string, number> }): Money { return resultMoney(runBusinessAction(sim, 'market_portfolio_result', { assetId, result })); }
export function tickBusinesses(sim: Sim, atMonth = currentMonthForEconomy(sim.state.day)): void { runBusinessAction(sim, 'monthly_tick', { month: atMonth }, undefined, 'monthly_tick', { type: 'system', name: 'business_cycle' }); }

/** Resolve only business-affecting content outcomes through the common action flow. */
export function businessStoryChoice(sim: Sim, eventId: string, title: string, candidates: { text: string; effects: Effect[]; weight: number }[], roles: Record<string, string>): { text: string; effects: Effect[]; inbox?: { text: string } } {
  const result = resolveAction(sim, { system: 'business', kind: 'story_choice', actor: { type: 'player' }, origin: 'story_card', inputs: { payload: JSON.stringify({ eventId, title, candidates, roles }) }, stream: 'events' });
  if (!result.outcome?.ok) throw new Error(result.outcome?.text ?? 'The business story choice did not finish.');
  const effects = typeof result.outcome.data.selectedEffects === 'string' ? JSON.parse(result.outcome.data.selectedEffects) as Effect[] : result.outcome.effects;
  return { text: String(result.outcome.data.selectedText ?? ''), effects, inbox: result.inbox };
}
