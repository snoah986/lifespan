/**
 * Homes the player lets. A tenant is a person: a named NPC with a job, a habit and a way of paying that shows only in the
 * record. They ask for repairs, put up with things or do not, fall behind, and leave. A loan on a let is either paid down
 * by the month (borrowed on income) or interest alone (borrowed against the rent). All rolls come from a stream named
 * after the home and the month, so lettings never move another part of the life.
 */
import { addMonths, formatDate, yearOfDay } from '../engine/calendar';
import { log, systemCard } from '../engine/events';
import { add, formatMoney, multiply, neg, scale, sub, zero, type Money } from '../engine/money';
import { addMoney, clamp, createNpc, isAlive, type Sim } from '../engine/sim';
import { createRng, type RandomStream } from '../engine/rng';
import type { Card, OwnedProperty } from '../engine/state';
import { givenName, surname } from '../data/names';
import { parentOccupation, type SocialClass } from '../data/london';
import { berlinParentOccupation } from '../data/berlin';
import { countryOfCity, neighbourhoodsOf, regionOfCity } from '../world/countries';
import type { City, Country } from '../world/historyTypes';
import { macroState, policyRateBp } from '../world/cycles';
import { monthlyPayment } from './finance';
import { dwellingPrice, dwellingRent, inPurse, monthOf, rentText } from './homeMarket';
import { LET_COSTS, bedroomsOf, ensureLet } from './homeState';
import { LET_SPREAD_BP } from './homeMoves';
import type { Dwelling, LetRecord, PayHabit, RepairKind, Tenant, TenantApplicant } from './homeTypes';

export const MANAGER_FEE = 0.08;
const show = (sim: Sim, m: Money): string => formatMoney(m, { date: sim.state.day });
const MONTH = 52 / 12;

export const HABITS = [
  'keeps a bicycle in the hall', 'grows tomatoes on every sill', 'cooks with a great deal of garlic', 'paints the doors without asking', 'leaves notes rather than knocking',
  'keeps a cat the lease does not mention', 'hums the news', 'owns eleven clocks', 'is never seen, only heard on the stairs', 'takes in everybody’s parcels', 'polishes the letterbox',
  'has strong views on the bins', 'bakes at two in the morning', 'feeds the pigeons and denies it',
] as const;

const REFERENCES: Record<PayHabit, readonly string[]> = {
  steady: ['Paid on the first of the month, every month.', 'We were sorry to lose them.', 'No trouble. Left the place cleaner than we let it.', 'Reliable to the point of dullness.'],
  late: ['Always paid in the end.', 'Reliable, in their own time.', 'Never missed a month, though we did sometimes meet it coming the other way.'],
  patchy: ['Delightful company.', 'We wish them every success elsewhere.', 'A very interesting person.', 'You will certainly remember them.'],
};
const PAY_CHANCE: Record<PayHabit, number> = { steady: 0.995, late: 0.93, patchy: 0.8 };

const WORK: Record<City, (cls: SocialClass, sex: 'female' | 'male', year: number, rng: RandomStream) => string> = {
  london: parentOccupation,
  berlin: berlinParentOccupation,
  new_york: (_cls, _sex, _year, rng) => rng.pick(['nurse', 'teacher', 'shop worker', 'machinist', 'office clerk', 'transit worker', 'postal worker', 'line cook', 'bookkeeper', 'elevator mechanic']),
};

/** Ordinary work for somebody of a class, in a city and year. Shared by tenants, lodgers and neighbours. */
export function workOf(rng: RandomStream, city: City, cls: SocialClass, sex: 'female' | 'male', year: number): string {
  for (let i = 0; i < 6; i++) {
    const job = WORK[city](cls, sex, year, rng);
    if (!/housewife|parent/.test(job)) return job;
  }
  return 'clerk';
}
export function classOf(city: City, area: string): SocialClass {
  const lists = neighbourhoodsOf(city);
  return lists.upper.includes(area) ? 'upper' : lists.middle.includes(area) ? 'middle' : 'working';
}

export const streamFor = (sim: Sim, key: string): RandomStream => createRng(sim.state.seed, `home:${key}`);

/** The people who answered the advertisement. */
export function dealApplicants(sim: Sim, propertyId: string, record: LetRecord): TenantApplicant[] {
  const d = record.dwelling;
  const rng = streamFor(sim, `applicants:${propertyId}:${record.tenants}:${record.emptySince ?? 0}`);
  const year = yearOfDay(sim.state.day);
  const region = regionOfCity(d.city);
  const beds = bedroomsOf(d);
  const homes = d.kind === 'shop_flat' ? ['Runs a small shop and would live upstairs'] : d.kind === 'shared_house' ? ['Would take the lease and answer for the other rooms']
    : beds === 1 ? ['One person', 'One person', 'A couple'] : beds === 2 ? ['A couple', 'A couple with a baby', 'Two friends'] : ['A family of four', 'A couple with three children', 'Three friends and a rota'];
  const out: TenantApplicant[] = [];
  for (let i = 0; i < 3; i++) {
    const sex = rng.chance(0.5) ? 'female' : 'male';
    const age = rng.int(22, 58);
    const last = surname(region, rng);
    const pays = rng.weighted<PayHabit>([{ item: 'steady', weight: 6 }, { item: 'late', weight: 3 }, { item: 'patchy', weight: 2 }]);
    let first = givenName(region, sex, year - age, rng, last);
    for (let k = 0; k < 6 && out.some((a) => a.firstName === first); k++) first = givenName(region, sex, year - age, rng, last);
    out.push({
      firstName: first, surname: last, sex, age,
      occupation: workOf(rng, d.city, classOf(d.city, d.area), sex, year), household: rng.pick(homes), habit: rng.pick(HABITS), reference: rng.pick(REFERENCES[pays]), pays,
    });
  }
  return out;
}

function note(sim: Sim, record: LetRecord, text: string): void {
  record.notes.push({ day: sim.state.day, text });
  if (record.notes.length > 10) record.notes.shift();
}

const where = (d: Dwelling): string => `${d.address}, ${d.area}`;
export const letById = (sim: Sim, id: string): { property: OwnedProperty; record: LetRecord } | undefined => {
  const property = sim.state.property?.owned.find((p) => p.id === id);
  return property && { property, record: ensureLet(sim, property) };
};

function moveTenantIn(sim: Sim, property: OwnedProperty, record: LetRecord, who: TenantApplicant): void {
  const rng = streamFor(sim, `tenant:${property.id}:${record.tenants}`);
  const npc = createNpc(sim, rng, { sex: who.sex, birthDay: sim.state.day - Math.round(who.age * 365.25) - rng.int(0, 300), surname: who.surname, bond: 'acquaintance', context: 'other', occupation: who.occupation });
  npc.firstName = who.firstName;
  record.tenants += 1;
  record.tenant = { npcId: npc.id, since: sim.state.day, household: who.household, habit: who.habit, pays: who.pays, content: 60, monthsPaid: 0, monthsMissed: 0, owed: zero(property.rentWeekly.currency) };
  delete record.applicants;
  delete record.emptySince;
  record.lastRise = sim.state.day;
  property.rentWeekly = dwellingRent(sim, record.dwelling);
  property.costsWeekly = multiply(property.rentWeekly, LET_COSTS);
  note(sim, record, `${who.firstName} ${who.surname}, ${who.occupation}, moves in at ${rentText(property.rentWeekly, record.dwelling.city, sim.state.day)}.`);
}

function moveTenantOut(sim: Sim, property: OwnedProperty, record: LetRecord, how: string): void {
  const tenant = record.tenant!;
  if (tenant.owed.units > 0n) note(sim, record, `${how} ${show(sim, tenant.owed)} of rent goes with them.`);
  else note(sim, record, how);
  delete record.tenant;
  record.emptySince = sim.state.day;
  property.rentWeekly = dwellingRent(sim, record.dwelling);
  property.costsWeekly = multiply(property.rentWeekly, LET_COSTS);
  record.applicants = dealApplicants(sim, property.id, record);
}

// ---------------------------------------------------------------------------------------------------------------------
// What the owner can do

export interface Outcome { ok: boolean; message: string }
const no = (message: string): Outcome => ({ ok: false, message });

export function applicantsFor(sim: Sim, id: string): TenantApplicant[] {
  const home = letById(sim, id);
  if (!home || home.record.tenant) return [];
  return home.record.applicants ?? dealApplicants(sim, id, home.record);
}

export function chooseTenant(sim: Sim, id: string, index: number): Outcome {
  const home = letById(sim, id);
  if (!home) return no('You do not own that.');
  if (home.record.tenant) return no('Somebody lives there already.');
  const who = applicantsFor(sim, id)[index];
  if (!who) return no('They have found somewhere else.');
  delete home.record.wanted;
  moveTenantIn(sim, home.property, home.record, who);
  return { ok: true, message: `${who.firstName} ${who.surname} signs, takes two sets of keys and ${who.habit}.` };
}

export const REPAIR_WORDS: Record<RepairKind, { ask: string; done: string; weeks: number }> = {
  boiler: { ask: 'says there is no hot water', done: 'The boiler is mended', weeks: 1.4 },
  damp: { ask: 'has sent a photograph of the back wall, and it is moving', done: 'The wall is dried out and replastered', weeks: 2 },
  roof: { ask: 'has a bucket under the roof', done: 'The roof is patched', weeks: 2.6 },
  lock: { ask: 'cannot lock the front door', done: 'There is a new lock on the door', weeks: 0.2 },
  cooker: { ask: 'says the cooker has given up', done: 'A cooker is delivered', weeks: 0.6 },
  window: { ask: 'has cardboard where a window should be', done: 'The window is glazed', weeks: 0.4 },
};

export function repairNow(sim: Sim, id: string): Outcome {
  const home = letById(sim, id);
  const tenant = home?.record.tenant;
  if (!home || !tenant?.repair) return no('Nothing is waiting to be mended.');
  const cost = inPurse(sim, tenant.repair.cost);
  if (sim.state.player.money.units < cost.units) return no(`The repair is ${show(sim, cost)}. You do not have it.`);
  const { done } = REPAIR_WORDS[tenant.repair.kind];
  mend(sim, home.record, tenant, cost);
  return { ok: true, message: `${done}. It costs ${show(sim, cost)}.` };
}
function mend(sim: Sim, record: LetRecord, tenant: Tenant, cost: Money): void {
  addMoney(sim, neg(cost));
  tenant.content = clamp(tenant.content + (tenant.repair!.months === 0 ? 12 : 6), 0, 100);
  record.dwelling.condition = Math.min(100, record.dwelling.condition + 2);
  note(sim, record, `${REPAIR_WORDS[tenant.repair!.kind].done}, for ${show(sim, cost)}.`);
  delete tenant.repair;
}

/** Notice and rent rises for a sitting tenant, by country and year. Modelled on each country's rules, not quoted from them. */
const TENANT_LAW: Record<Country, { notice: (year: number, years: number) => { months: number; why: string }; riseCap: (year: number) => number }> = {
  UK: {
    notice: (year) => (year < 1989 ? { months: 9, why: 'The Rent Acts are on their side: nine months, by way of the county court.' } : { months: 2, why: 'The law gives them two months.' }),
    riseCap: (year) => (year < 1989 ? 0.1 : 0.25),
  },
  US: { notice: () => ({ months: 2, why: 'They have two months from the first of the month.' }), riseCap: () => 0.1 },
  DE: {
    notice: (_year, years) => (years >= 5 ? { months: 6, why: 'You must need it for yourself, and after five years they have six months.' } : { months: 3, why: 'You must need it for yourself, and they have three months.' }),
    riseCap: () => 0.2,
  },
};

/** How long the law gives a tenant once the owner wants the place back, in months. Modelled on each country's rules. */
export function noticeMonths(sim: Sim, record: LetRecord): { months: number; why: string } {
  const country = countryOfCity(record.dwelling.city);
  const tenant = record.tenant;
  const behind = Boolean(tenant && tenant.owed.units > 0n && tenant.monthsMissed >= 2);
  const years = tenant ? (sim.state.day - tenant.since) / 365 : 0;
  if (behind) return { months: 2, why: 'They are behind with the rent, so a court gives them two months.' };
  return TENANT_LAW[country].notice(yearOfDay(sim.state.day), years);
}

export function giveNotice(sim: Sim, id: string, wanted: boolean): Outcome {
  const home = letById(sim, id);
  const tenant = home?.record.tenant;
  if (!home || !tenant) return no('Nobody lives there.');
  const npc = sim.state.npcs[tenant.npcId];
  if (tenant.leaving) {
    if (wanted) home.record.wanted = true;
    return no(`They go on ${formatDate(tenant.leaving.day, sim.state.region)}.`);
  }
  const { months, why } = noticeMonths(sim, home.record);
  tenant.leaving = { day: addMonths(sim.state.day, months), by: 'you' };
  if (wanted) home.record.wanted = true;
  if (npc) {
    npc.relationship = clamp(npc.relationship - 20, -100, 100);
    if (tenant.owed.units === 0n) npc.grudge = clamp(npc.grudge + 3, 0, 20);
  }
  note(sim, home.record, `You gave ${npc?.firstName ?? 'the tenant'} notice.`);
  return { ok: true, message: `${why} ${npc?.firstName ?? 'The tenant'} goes on ${formatDate(tenant.leaving.day, sim.state.region)}.` };
}

/** The most a sitting tenant's rent can go up in one review, by country and era. Modelled. */
export function riseCap(sim: Sim, record: LetRecord): number {
  return TENANT_LAW[countryOfCity(record.dwelling.city)].riseCap(yearOfDay(sim.state.day));
}

export function rentReview(sim: Sim, id: string): { to: Money; blocker?: string } | undefined {
  const home = letById(sim, id);
  if (!home?.record.tenant) return undefined;
  const { property, record } = home;
  const market = dwellingRent(sim, record.dwelling);
  const cap = multiply(property.rentWeekly, 1 + riseCap(sim, record));
  const to = market.units < cap.units ? market : cap;
  if (record.tenant!.leaving) return { to, blocker: 'They are already packing.' };
  if (sim.state.day - (record.lastRise ?? 0) < 360) return { to, blocker: 'Once a year is the limit.' };
  if (to.units <= property.rentWeekly.units) return { to, blocker: 'It is at the market rent already.' };
  return { to };
}

export function raiseRent(sim: Sim, id: string): Outcome {
  const home = letById(sim, id);
  const review = rentReview(sim, id);
  if (!home || !review) return no('Nobody lives there.');
  if (review.blocker) return no(review.blocker);
  const { property, record } = home;
  const rise = Number(review.to.units - property.rentWeekly.units) / Math.max(1, Number(property.rentWeekly.units));
  property.rentWeekly = review.to;
  property.costsWeekly = multiply(review.to, LET_COSTS);
  record.lastRise = sim.state.day;
  record.tenant!.content = clamp(record.tenant!.content - Math.round(rise * 120), 0, 100);
  const text = `The rent goes up to ${rentText(review.to, record.dwelling.city, sim.state.day)}.`;
  note(sim, record, text);
  return { ok: true, message: `${text} It is received in silence.` };
}

// ---------------------------------------------------------------------------------------------------------------------
// The month

/** The rate on a let's loan: the fix taken at purchase, or the bank rate and a landlord's margin. */
export function letRateBp(sim: Sim, property: OwnedProperty, record?: LetRecord): number {
  if (property.rateType === 'fixed') return property.fixedRateBp ?? 600;
  return policyRateBp(sim) + (record?.finance === 'btl' ? LET_SPREAD_BP : 100);
}

/** A month's loan payment, and how much of it is capital. */
export function letLoanMonth(property: OwnedProperty, record: LetRecord | undefined, rateBp: number): { payment: Money; capital: Money } {
  const none = zero(property.mortgage.currency);
  if (property.mortgage.units <= 0n) return { payment: none, capital: none };
  const interest = scale(property.mortgage, BigInt(Math.max(0, rateBp)), 120_000n);
  if (record?.finance === 'btl') return { payment: interest, capital: none };
  const payment = monthlyPayment(property.mortgage, rateBp, Math.max(1, record?.monthsLeft ?? 300));
  const capital = sub(payment, interest);
  return { payment, capital: capital.units > 0n ? capital : none };
}

function tenantMonth(sim: Sim, property: OwnedProperty, record: LetRecord, rng: RandomStream, managed: boolean, cards: Card[]): Money {
  const none = zero(property.rentWeekly.currency);
  const tenant = record.tenant!;
  const npc = sim.state.npcs[tenant.npcId];
  const name = npc?.firstName ?? 'The tenant';
  const rolls = { pay: rng.next(), clear: rng.next(), fault: rng.next(), kind: rng.next(), go: rng.next() };
  if (npc && !isAlive(npc)) {
    tenant.owed = none;
    moveTenantOut(sim, property, record, `${npc.firstName} ${npc.surname} died. The neighbours came to clear the rooms.`);
    return none;
  }
  if (tenant.leaving && tenant.leaving.day <= sim.state.day) {
    moveTenantOut(sim, property, record, `${name} hands back the keys.`);
    if (record.wanted) {
      cards.push(systemCard(sim, 'home_keys_back', { title: 'The keys are back', body: `${where(record.dwelling)} is empty, and it is yours. You can move in whenever you like.`, category: 'money', significance: 3 }));
    }
    return none;
  }
  // Rent
  const due = multiply(property.rentWeekly, MONTH);
  const hard = macroState(sim.state).cycle === 'recession' || macroState(sim.state).cycle === 'crash' ? 0.93 : 1;
  const striking = (tenant.repair?.months ?? 0) >= 3;
  let paid = none;
  if (!striking && rolls.pay < PAY_CHANCE[tenant.pays] * hard) {
    paid = due;
    tenant.monthsPaid += 1;
    if (tenant.owed.units > 0n && rolls.clear < 0.5) {
      const back = tenant.owed.units > due.units ? due : tenant.owed;
      paid = add(paid, back);
      tenant.owed = sub(tenant.owed, back);
      note(sim, record, `${name} pays ${show(sim, back)} of what was owed.`);
    }
  } else {
    tenant.monthsMissed += 1;
    tenant.owed = add(tenant.owed, due);
    note(sim, record, striking ? `${name} is not paying until the repair is done.` : `${name} does not pay this month.`);
    if (tenant.owed.units > due.units * 3n && rolls.go < 0.25) {
      moveTenantOut(sim, property, record, `${name} leaves in the night.`);
      return none;
    }
  }
  // Repairs
  if (tenant.repair) {
    tenant.repair.months += 1;
    tenant.content = clamp(tenant.content - 9, 0, 100);
  } else if (rolls.fault < 0.03 + Math.max(0, 60 - record.dwelling.condition) / 1200) {
    const kinds = Object.keys(REPAIR_WORDS) as RepairKind[];
    const kind = kinds[Math.floor(rolls.kind * kinds.length)]!;
    const awe = sim.economy.averageWeeklyEarnings(countryOfCity(record.dwelling.city), sim.state.day);
    tenant.repair = { kind, cost: multiply(awe, REPAIR_WORDS[kind].weeks), since: sim.state.day, months: 0 };
    if (managed) mend(sim, record, tenant, inPurse(sim, tenant.repair.cost));
    else note(sim, record, `${name} ${REPAIR_WORDS[kind].ask}.`);
  } else tenant.content = clamp(tenant.content + 1, 0, 80);
  if (npc) npc.relationship = clamp(Math.round(npc.relationship * 0.8 + (tenant.content - 50) * 0.2), -100, 100);
  // Going
  if (!tenant.leaving && sim.state.day - tenant.since > 300 && rolls.go > 1 - (0.012 + (tenant.content < 30 ? 0.12 : 0))) {
    tenant.leaving = { day: addMonths(sim.state.day, 1), by: 'them' };
    note(sim, record, tenant.content < 30 ? `${name} has had enough, and goes next month.` : `${name} is moving on, and goes next month.`);
  }
  return paid;
}

/** One month for one let. Returns what it put in (or took from) the player's purse, in its own currency. */
export function letMonth(sim: Sim, property: OwnedProperty, month: number, managed: boolean, newsRentBp: number, newsRateBp: number, cards: Card[]): Money {
  const record = ensureLet(sim, property);
  const rng = streamFor(sim, `let:${property.id}:${month}`);
  record.dwelling.condition = Math.max(8, record.dwelling.condition - (record.tenant ? 0.14 : 0.08));
  property.value = dwellingPrice(sim, record.dwelling);
  if (!record.tenant && !record.wanted) {
    record.applicants ??= dealApplicants(sim, property.id, record);
    const empty = monthOf(sim.state.day) - monthOf(record.emptySince ?? sim.state.day);
    const steady = record.applicants.find((a) => a.pays === 'steady');
    if (managed) moveTenantIn(sim, property, record, steady ?? record.applicants[0]!);
    // Left alone long enough, the first person to ring gets it.
    else if (empty >= 2) moveTenantIn(sim, property, record, record.applicants[0]!);
  }
  let income = zero(property.value.currency);
  let fee = income;
  if (record.tenant) {
    income = multiply(tenantMonth(sim, property, record, rng, managed, cards), 1 + newsRentBp / 10_000);
    if (managed) {
      fee = multiply(income, MANAGER_FEE);
      const review = record.tenant && rentReview(sim, property.id);
      if (review && !review.blocker) raiseRent(sim, property.id);
    }
  } else property.rentWeekly = dwellingRent(sim, record.dwelling);
  const loan = letLoanMonth(property, record, letRateBp(sim, property, record) + newsRateBp);
  if (property.mortgage.units > 0n && record.finance !== 'btl') {
    property.mortgage = sub(property.mortgage, loan.capital.units > property.mortgage.units ? property.mortgage : loan.capital);
    record.monthsLeft = Math.max(0, (record.monthsLeft ?? 300) - 1);
    if (record.monthsLeft === 0 || property.mortgage.units <= 0n) {
      property.mortgage = zero(property.mortgage.currency);
      record.finance = 'cash';
      delete record.monthsLeft;
      log(sim, { kind: 'milestone', title: 'A loan paid off', text: `Nothing is owed on ${where(record.dwelling)} any more.`, significance: 3, eventId: 'let_paid_off' });
    }
  }
  return sub(income, add(loan.payment, add(multiply(property.costsWeekly, MONTH), fee)));
}

/** The payment record in words: "Paid every month for 2 years", "Two months behind". */
export function payRecord(sim: Sim, property: OwnedProperty, tenant: Tenant): { text: string; good: boolean } {
  const due = multiply(property.rentWeekly, MONTH);
  if (tenant.owed.units > 0n) {
    const months = Math.max(1, Math.round(Number(tenant.owed.units) / Math.max(1, Number(due.units))));
    return { text: `${months === 1 ? 'A month' : `${months} months`} behind: ${show(sim, tenant.owed)} owed`, good: false };
  }
  if (tenant.monthsPaid === 0) return { text: 'First rent not due yet', good: true };
  return { text: tenant.monthsMissed === 0 ? (tenant.monthsPaid === 1 ? 'Has paid the first month' : `Has paid all ${tenant.monthsPaid} months`) : `Paid up now, after missing ${tenant.monthsMissed} in ${tenant.monthsPaid + tenant.monthsMissed}`, good: true };
}

export const contentWord = (n: number): string => (n < 25 ? 'Ready to go' : n < 45 ? 'Unhappy' : n < 65 ? 'Settled' : 'Happy there');
export const letWhere = where;
