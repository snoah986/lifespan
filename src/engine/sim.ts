/**
 * The simulation context passed between engine modules: state + content + economy + live RNG streams, plus small
 * helpers for people, ages, data-path resolution and text rendering.
 */
import { payShare } from '../data/pay';
import { wageFloor } from '../systems/statutes';
import { ATTRIBUTES, type AttributeId } from './attributes';
import { addYears, ymdFromDay, yearOfDay, yearsBetween, type Day } from './calendar';
import { evalCondition, type ConditionScope } from './conditions';
import type { Condition } from './conditionTypes';
import { add, compare, money, multiply, scale, type Money } from './money';
import { createRng, RNG_STREAMS, type RngSet, type RngStreamName, type RandomStream } from './rng';
import type { GameState, Npc, Person, Player, Pronouns, Sex } from './state';
import { jobTitle, rungPay } from '../data/bigJobs';
import { careerById } from '../data/careers';
import { pathField } from '../paths/types';
import { worldField } from './worldView';
import { domainField } from './domainHooks';
import { givenName, surname as randomSurname } from '../data/names';
import type { LoadedContent } from '../content/loader';
import { RepetitionMemory, renderTemplate, type TextContext } from '../writing/render';
import type { Economy } from '../world/economy';
import { macroState } from '../world/cycles';
import { cityName, textVariantOf } from '../world/countries';

export interface Sim {
  state: GameState;
  content: LoadedContent;
  economy: Economy;
  rng: RngSet;
  textMemory: RepetitionMemory;
}

/** Restore live RNG streams from a state's saved positions. */
export function attachRng(state: GameState): RngSet {
  const set = {} as Record<RngStreamName, RandomStream>;
  for (const name of RNG_STREAMS) {
    const r = createRng(state.seed, name);
    const saved = state.rng[name];
    if (saved) r.setState(saved);
    set[name] = r;
  }
  return set;
}

/** Write RNG positions back into the state (call before saving). */
export function syncRng(sim: Sim): void {
  for (const name of RNG_STREAMS) sim.state.rng[name] = sim.rng[name].getState();
  sim.state.textMemory = sim.textMemory.toJSON();
}

export function newId(sim: Sim, prefix: string): string {
  return `${prefix}${(sim.state.nextId++).toString(36)}`;
}

export const ageOf = (p: Person, day: Day): number => yearsBetween(p.birthDay, p.deathDay ?? day);
export const playerAge = (sim: Sim): number => ageOf(sim.state.player, sim.state.day);
export const isAlive = (p: Person): boolean => p.deathDay === undefined;
export const fullName = (p: Person): string => `${p.firstName} ${p.surname}`;
export const pronounsFor = (sex: Sex): Pronouns => (sex === 'female' ? 'she' : 'he');

/** "a teacher", "an electrician". */
export const withArticle = (noun: string): string => `${/^[aeiou]/i.test(noun) && !/^(uni|use|eu)/i.test(noun) ? 'an' : 'a'} ${noun}`;

export function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/** Names a person in a side roll's seed. Internal ids shift with unrelated bookkeeping, so they must not be used. */
export const personSeed = (p: { firstName: string; surname: string; birthDay: Day }): string => `${p.firstName}:${p.surname}:${p.birthDay}`;

/** Normal-ish random value (sum of uniforms), clamped to the attribute range. */
function rollStat(rng: RandomStream, mean: number, spread: number, lo = 1, hi = 20): number {
  const n = (rng.next() + rng.next() + rng.next() - 1.5) / 1.5; // ~[-1,1], bell-shaped
  return clamp(Math.round(mean + n * spread), lo, hi);
}

export function rollAttributes(rng: RandomStream, parents?: readonly Person[], bias: Partial<Record<AttributeId, number>> = {}): Record<AttributeId, number> {
  const out = {} as Record<AttributeId, number>;
  for (const a of ATTRIBUTES) {
    const isRisk = a.group === 'hidden' && a.defaultValue === 0;
    let mean: number = a.defaultValue;
    if (parents && parents.length > 0) {
      const parentMean = parents.reduce((s, p) => s + p.attributes[a.id], 0) / parents.length;
      mean = parentMean * 0.6 + a.defaultValue * 0.4; // regression to the mean
    }
    mean += bias[a.id] ?? 0;
    out[a.id] = isRisk ? rollStat(rng, Math.max(mean, 3), 4, 0, 20) : rollStat(rng, mean, 5, a.visible ? 1 : 0);
  }
  return out;
}

export interface NewPersonOptions {
  sex?: Sex;
  birthDay: Day;
  surname?: string;
  parents?: readonly Person[];
}

export function createPerson(sim: Pick<Sim, 'state'>, rng: RandomStream, opts: NewPersonOptions): Person {
  const sex = opts.sex ?? (rng.chance(0.5) ? 'female' : 'male');
  const surname = opts.surname ?? randomSurname(sim.state.region, rng);
  return {
    id: `p${(sim.state.nextId++).toString(36)}`,
    firstName: givenName(sim.state.region, sex, yearOfDay(opts.birthDay), rng, surname),
    surname,
    sex,
    pronouns: pronounsFor(sex),
    birthDay: opts.birthDay,
    attributes: rollAttributes(rng, opts.parents),
    health: rollStat(rng, 85, 10, 40, 100),
    happiness: rollStat(rng, 60, 15, 10, 100),
    stress: rollStat(rng, 25, 10, 0, 100),
    ...(opts.parents?.length ? { parentIds: opts.parents.map((p) => p.id) } : {}),
  };
}

export function createNpc(
  sim: Sim,
  rng: RandomStream,
  opts: NewPersonOptions & Partial<Pick<Npc, 'relation' | 'bond' | 'context' | 'occupation' | 'isBoss' | 'relationship'>>,
): Npc {
  const npc: Npc = {
    ...createPerson(sim, rng, opts),
    relation: opts.relation,
    bond: opts.bond ?? 'acquaintance',
    context: opts.context ?? 'other',
    metDay: sim.state.day,
    relationship: opts.relationship ?? 0,
    favour: 0,
    grudge: 0,
    nemesis: false,
    occupation: opts.occupation,
    isBoss: opts.isBoss,
    tier: 'active',
  };
  sim.state.npcs[npc.id] = npc;
  return npc;
}

/** Birth day for someone of a given age today (random day within that year of age). */
export function birthDayForAge(sim: Sim, rng: RandomStream, age: number): Day {
  return addYears(sim.state.day, -age) - rng.int(0, 364);
}

// ---------------------------------------------------------------------------------------------------------------------
// Money helpers

export function addMoney(sim: Sim, delta: Money): void {
  const p = sim.state.player;
  p.money = add(p.money, delta);
  const worth = netWorth(p);
  if (compare(worth, p.peakMoney) > 0) p.peakMoney = worth;
}

export function netWorth(player: Player): Money {
  const assets = player.assets;
  if (!assets) return player.money;
  const home = { currency: player.money.currency, units: assets.housing.homeValue.units - assets.housing.mortgageBalance.units };
  const car = assets.vehicle ? { currency: player.money.currency, units: assets.vehicle.value.units - assets.vehicle.loanBalance.units } : { currency: player.money.currency, units: 0n };
  return add(add(add(add(player.money, assets.savings), assets.indexFund), add(assets.pensionPot, home)), car);
}

export const gbp = (units: bigint): Money => money('GBP', units);

/**
 * Pay for a young worker as a share of the adult rate. ASSUMED until content/economics carries sourced youth
 * rates: under-18s earn 60% of the adult rate, 18-20 year-olds 80%. Older workers get the full rate.
 */
export function youthWageMultiplier(age: number): number {
  if (age < 16) return 0;
  if (age < 18) return 0.6;
  if (age < 21) return 0.8;
  return 1;
}

/** The player's weekly wage (0 if not working). */
export function weeklyWage(sim: Sim): Money {
  const job = sim.state.player.job;
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  if (!job) return money(awe.currency, 0n);
  const pay = payFor(sim, job.careerId, job.level, job.raise);
  const rung = rungPay(sim.state);
  return rung === 1 ? pay : multiply(pay, rung);
}

/** What a job pays the player a week, today, here. The advert and the pay packet are both this. */
export function payFor(sim: Sim, careerId: string, level: 0 | 1 | 2, raise = 0): Money {
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  const mult = payShare(careerId, level, { country: sim.state.country, city: sim.state.city, year: yearOfDay(sim.state.day) });
  const base = money(awe.currency, BigInt(Math.round(Number(awe.units) * mult * (1 + raise))));
  // A lowest wage the player made law lifts the bottom rungs to it.
  const least = multiply(awe, wageFloor(sim.state));
  const paid = scale(least.units > base.units ? least : base, BigInt(10_000 + sim.state.policyModifiers.wageBp + macroState(sim.state).wageBp), 10_000n);
  return multiply(paid, youthWageMultiplier(playerAge(sim)));
}

// ---------------------------------------------------------------------------------------------------------------------
// Data-path resolution (for conditions and text)

function npcField(sim: Sim, npc: Npc, field: string | undefined): unknown {
  const day = sim.state.day;
  switch (field) {
    case undefined:
      return { pronouns: npc.pronouns, displayName: fullName(npc), fullName: fullName(npc), firstName: npc.firstName };
    case 'firstName':
    case 'surname':
    case 'sex':
    case 'relationship':
    case 'favour':
    case 'grudge':
    case 'nemesis':
    case 'bond':
    case 'occupation':
    case 'relation':
    case 'context':
      return npc[field];
    case 'fullName':
      return fullName(npc);
    case 'age':
      return ageOf(npc, day);
    case 'alive':
      return isAlive(npc);
    case 'yearsKnown':
      return yearsBetween(npc.metDay, day);
    case 'memories':
      return sim.state.memory.filter((m) => m.npcId === npc.id).length;
    default:
      return undefined;
  }
}

function playerField(sim: Sim, parts: string[]): unknown {
  const p = sim.state.player;
  const [field, sub] = parts;
  switch (field) {
    case undefined:
      return { pronouns: p.pronouns, displayName: fullName(p), fullName: fullName(p), firstName: p.firstName };
    case 'firstName':
    case 'surname':
    case 'sex':
    case 'health':
    case 'happiness':
    case 'stress':
    case 'money':
    case 'neighbourhood':
    case 'socialClass':
    case 'retired':
      return p[field];
    case 'fullName':
      return fullName(p);
    case 'age':
      return playerAge(sim);
    case 'attributes':
      return sub ? p.attributes[sub as AttributeId] : undefined;
    case 'employed':
      return p.job !== undefined;
    case 'job':
      return p.job?.careerId ?? 'none';
    case 'jobTitle': {
      const c = p.job && careerById(p.job.careerId);
      return c && p.job ? jobTitle(sim.state) : 'unemployed';
    }
    case 'jobLevel':
      return p.job?.level ?? -1;
    case 'educationLevel':
      return p.education.level;
    case 'educationStage':
      return p.education.stage;
    case 'school':
      return p.education.school ?? 'none';
    case 'wage':
      return weeklyWage(sim);
    case 'married':
      return Object.values(sim.state.npcs).some((n) => n.bond === 'spouse' && isAlive(n));
    case 'hasPartner':
      return Object.values(sim.state.npcs).some((n) => (n.bond === 'spouse' || n.bond === 'partner') && isAlive(n));
    case 'childrenCount':
      return Object.values(sim.state.npcs).filter((n) => n.relation === 'child').length;
    case 'football':
      // Club football: tier, form, fitness, buzz… (engine/domainHooks.ts). A stopped career reads as inactive.
      return domainField(sim.state, 'football', sub);
    case 'office': {
      const o = p.office;
      if (!o) return undefined;
      return sub === 'office' ? o.office : sub === 'party' ? o.party : sub === 'from' ? o.from : undefined;
    }
    case 'phone': {
      // The phone in the player's pocket: none, one that calls, or one with a touchscreen and apps.
      const own = sim.state.phone;
      const device = own && own.condition > 0 ? sim.content.devices.flatMap((d) => d.devices).find((d) => d.id === own.deviceId) : undefined;
      if (sub === 'owned') return device !== undefined && device.kind !== 'landline';
      if (sub === 'smart') return device?.capabilities.includes('apps') ?? false;
      return undefined;
    }
    case 'paths':
      return pathField(p.paths, sub, parts[2]);
    default:
      // player.syndicate.*, player.fraud.*, player.politics.*, player.football.* … (engine/domainHooks.ts)
      return field ? domainField(sim.state, field, sub) : undefined;
  }
}

export function resolvePath(sim: Sim, roles: Record<string, string>, path: string): unknown {
  const parts = path.split('.');
  const root = parts[0];
  const s = sim.state;
  switch (root) {
    case 'player':
      return playerField(sim, parts.slice(1));
    case 'npc': {
      const first = Object.values(roles)[0];
      const npc = first ? s.npcs[first] : undefined;
      return npc ? npcField(sim, npc, parts[1]) : undefined;
    }
    case 'role': {
      const id = parts[1] ? roles[parts[1]] : undefined;
      const npc = id ? s.npcs[id] : undefined;
      return npc ? npcField(sim, npc, parts[2]) : undefined;
    }
    case 'family':
      return parts[1] === 'surname' ? s.player.surname : undefined;
    case 'heirloom': {
      const items = s.heirlooms ?? [];
      const item = items.find((entry) => entry.ownerId === s.player.id) ?? items.at(-1);
      if (!item) return undefined;
      switch (parts[1]) {
        case undefined: return item;
        case 'name': return item.name;
        case 'kind': return item.kind;
        case 'owner': return item.ownerName;
        case 'owners': return item.provenance.length;
        case 'value': return item.value;
        default: return undefined;
      }
    }
    case 'ancestor': {
      const last = s.ancestors?.at(-1);
      if (!last) return undefined;
      switch (parts[1]) {
        case undefined: return last;
        case 'name': return last.name;
        case 'relation': return last.relation;
        case 'generation': return last.generation;
        case 'events': return last.events.length;
        default: return undefined;
      }
    }
    case 'neighbourhood':
      return parts[1] === 'name' ? s.player.neighbourhood : undefined;
    case 'city':
      return parts[1] === 'name' ? (cityName(s.city)) : undefined;
    case 'country':
      return parts[1] === 'name' ? 'Britain' : undefined;
    case 'politics': {
      // Office, campaign and standing: the gates modern statecraft events need.
      const pol = s.politics;
      if (!pol) return undefined;
      const [area, field] = parts.slice(1);
      if (area === 'office') return field === 'officeId' ? pol.office?.officeId : field === 'party' ? pol.office?.party : field === 'from' ? pol.office?.from : undefined;
      if (area === 'campaign') return field === 'support' ? pol.campaign?.support : field === 'office' ? pol.campaign?.office : field === 'party' ? pol.campaign?.party : undefined;
      if (area === 'standing') return field ? (pol.standing as unknown as Record<string, unknown> | undefined)?.[field] : pol.standing;
      return undefined;
    }
    case 'year':
      return yearOfDay(s.day);
    case 'age':
      return playerAge(sim);
    case 'date': {
      if (parts.length === 1) return s.day;
      const ymd = ymdFromDay(s.day);
      if (parts[1] === 'month') return ymd.month;
      if (parts[1] === 'day') return ymd.day;
      if (parts[1] === 'year') return ymd.year;
      return undefined;
    }
    case 'world':
      return parts[1] === 'averageWage' ? sim.economy.averageWeeklyEarnings(s.country, s.day) : worldField(s, parts.slice(1));
    default:
      return undefined;
  }
}

export function scopeFor(sim: Sim, roles: Record<string, string> = {}): ConditionScope {
  return {
    resolve: (path) => resolvePath(sim, roles, path),
    hasFlag: (flag) => sim.state.player.flags.includes(flag),
  };
}

export function check(sim: Sim, cond: Condition | undefined, roles: Record<string, string> = {}): boolean {
  return evalCondition(cond, scopeFor(sim, roles));
}

export function textContext(sim: Sim, roles: Record<string, string> = {}): TextContext {
  const scope = scopeFor(sim, roles);
  return {
    region: textVariantOf(sim.state.region),
    date: sim.state.day,
    rng: sim.rng.text,
    rules: sim.content.grammarRules,
    memory: sim.textMemory,
    ...scope,
  };
}

/** Render a template in the current scene; counts unresolved data for the observer's quality report. */
export function write(sim: Sim, template: string, roles: Record<string, string> = {}): string {
  const r = renderTemplate(template, textContext(sim, roles));
  if (r.missing.length > 0) sim.state.stats.missingText += r.missing.length;
  return r.text;
}
