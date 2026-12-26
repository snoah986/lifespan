/**
 * City × sector economy (A-WS-11, contracts/economy.ts, docs/WORLD_SYSTEMS.md §8).
 *
 * Every city (London, New York, Berlin) carries all fifteen sectors with output, jobs, wages and confidence
 * (bp of the city's first-modelled-year level) plus unemployment. The initial state is seeded from the sourced
 * economics packs in content/economics: average weekly earnings, CPI, city rents and city house prices. Modelled
 * monthly activity and EconomyShocks pushed by actions (war, sanctions, policy, business, crime) move it from there.
 * The macro cycle stays as the weather over all of it. The monthly tick resolves through the shared action flow
 * under the `business` system; the neighbourhood economy reads city figures through neighbourhoodEconomyEffects().
 */
import { CityEconomySchema, ECONOMY_SECTORS, EconomyShockSchema, type CityEconomy, type EconomySector, type EconomyShock, type SectorState, type WorldEconomyState } from '../contracts/economy';
import type { ActionActor, ActionOrigin } from '../contracts/actions';
import type { BillArea, BillDirection, GameState } from '../engine/state';
import { registerActionHandler, resolveAction, type ActionResolution } from '../engine/actions';
import { dayFromIso, yearOfDay } from '../engine/calendar';
import { newId, type Sim } from '../engine/sim';
import { CITIES, type City, type Country } from '../world/historyTypes';
import { countryOfCity } from '../world/countries';
import { macroState } from '../world/cycles';
import { cityUnemploymentAt, sectorSeedAt } from '../world/worldPacks';

/** Days in an average month, used to spread a shock across its months. */
const DAYS_PER_MONTH = 365.25 / 12;
const DEFAULT_BASE_YEAR = 1945;

interface SectorModel {
  anchor: 'earnings' | 'cpi' | 'rent' | 'house' | 'mixed';
  /** Annual real trend relative to prices, small and deterministic (no RNG): mature sectors shrink, services grow. */
  growth: number;
  wageGrowth: number;
  confidenceOffset: number;
}

/** Modelled composition by sector. The anchor says which sourced series sets the level. */
const SECTOR_MODEL: Readonly<Record<EconomySector, SectorModel>> = {
  manufacturing: { anchor: 'cpi', growth: -0.004, wageGrowth: 0.001, confidenceOffset: 0 },
  retail: { anchor: 'cpi', growth: 0.001, wageGrowth: 0, confidenceOffset: 0 },
  hospitality: { anchor: 'cpi', growth: 0.003, wageGrowth: -0.001, confidenceOffset: -2 },
  finance: { anchor: 'mixed', growth: 0.012, wageGrowth: 0.006, confidenceOffset: 6 },
  property: { anchor: 'house', growth: 0.004, wageGrowth: 0.001, confidenceOffset: 4 },
  construction: { anchor: 'house', growth: 0.001, wageGrowth: 0.001, confidenceOffset: 0 },
  transport: { anchor: 'cpi', growth: 0.002, wageGrowth: 0, confidenceOffset: 0 },
  media: { anchor: 'earnings', growth: 0.008, wageGrowth: 0.003, confidenceOffset: 2 },
  tech: { anchor: 'earnings', growth: 0.02, wageGrowth: 0.005, confidenceOffset: 8 },
  health: { anchor: 'earnings', growth: 0.008, wageGrowth: 0.001, confidenceOffset: 3 },
  public: { anchor: 'earnings', growth: 0.006, wageGrowth: 0, confidenceOffset: 2 },
  defence: { anchor: 'earnings', growth: -0.002, wageGrowth: 0, confidenceOffset: 0 },
  energy: { anchor: 'cpi', growth: 0.001, wageGrowth: 0.001, confidenceOffset: 0 },
  agriculture: { anchor: 'cpi', growth: -0.003, wageGrowth: -0.001, confidenceOffset: -2 },
  informal: { anchor: 'cpi', growth: 0, wageGrowth: -0.004, confidenceOffset: -10 },
};

const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));

export function economyBaseYear(sim: Sim, country: Country): number {
  const pack = sim.content.economics.find((entry) => entry.country === country && entry.metric === 'average_weekly_earnings' && entry.city === undefined);
  const years = pack?.points.map((point) => point.year) ?? [];
  return years.length > 0 ? Math.min(...years) : DEFAULT_BASE_YEAR;
}

function ratioBp(now: number | undefined, base: number | undefined, fallback: number): number {
  if (now === undefined || base === undefined || now <= 0 || base <= 0) return fallback;
  return Math.max(100, Math.round((10_000 * now) / base));
}

function moneyRatioBp(sim: Sim, country: Country, metric: 'weekly_rent' | 'average_house_price' | 'average_weekly_earnings', city: string | undefined, baseDate: number, nowDate: number, fallback: number): { bp: number; sourced: boolean } {
  const base = metric === 'average_weekly_earnings'
    ? sim.economy.averageWeeklyEarnings(country, baseDate)
    : metric === 'weekly_rent'
      ? sim.economy.weeklyRent(country, baseDate, city)
      : sim.economy.averageHousePrice(country, baseDate, city);
  const now = metric === 'average_weekly_earnings'
    ? sim.economy.averageWeeklyEarnings(country, nowDate)
    : metric === 'weekly_rent'
      ? sim.economy.weeklyRent(country, nowDate, city)
      : sim.economy.averageHousePrice(country, nowDate, city);
  if (!base || !now || base.units <= 0n || now.units <= 0n) return { bp: fallback, sourced: false };
  return { bp: ratioBp(Number(now.units), Number(base.units), fallback), sourced: true };
}

function seededPackIds(sim: Sim, city: City): string[] {
  const country = countryOfCity(city);
  const ids = sim.content.economics
    .filter((pack) => {
      if (pack.city === city) return pack.metric === 'weekly_rent' || pack.metric === 'average_house_price';
      return pack.city === undefined && pack.country === country && (pack.metric === 'average_weekly_earnings' || pack.metric === 'consumer_price_index' || pack.metric === 'unemployment_rate');
    })
    .map((pack) => pack.id);
  return [...new Set(ids)];
}

/** Build the initial city × sector economy for one city from sourced series plus the documented model. */
export function seedCityEconomy(sim: Sim, city: City, year = yearOfDay(sim.state.day)): CityEconomy {
  const country = countryOfCity(city);
  const baseYear = economyBaseYear(sim, country);
  const safeYear = Math.max(baseYear, Math.round(year));
  const baseDate = dayFromIso(`${baseYear}-07-01`);
  const nowDate = dayFromIso(`${safeYear}-07-01`);
  const years = Math.max(0, safeYear - baseYear);

  const earnings = moneyRatioBp(sim, country, 'average_weekly_earnings', undefined, baseDate, nowDate, 10_000);
  const cpiNow = sim.economy.priceIndex(country, nowDate);
  const cpiBase = sim.economy.priceIndex(country, baseDate);
  const cpi = { bp: ratioBp(cpiNow, cpiBase, 10_000), sourced: cpiNow !== undefined && cpiBase !== undefined };
  const rent = moneyRatioBp(sim, country, 'weekly_rent', city, baseDate, nowDate, cpi.bp);
  const house = moneyRatioBp(sim, country, 'average_house_price', city, baseDate, nowDate, rent.bp);

  const anchored: Record<SectorModel['anchor'], number> = {
    earnings: earnings.bp,
    cpi: cpi.bp,
    rent: rent.bp,
    house: house.bp,
    mixed: Math.round((earnings.bp + house.bp) / 2),
  };

  const sectors = {} as Record<EconomySector, SectorState>;
  const sectorPack = sim.content.sectorSeeds.some((pack) => pack.city === city);
  for (const sector of ECONOMY_SECTORS) {
    const model = SECTOR_MODEL[sector];
    const level = anchored[model.anchor];
    const seed = sectorSeedAt(sim.content.sectorSeeds, city, sector, safeYear);
    const baseSeed = sectorSeedAt(sim.content.sectorSeeds, city, sector, baseYear);
    const jobsFromShare = seed && baseSeed && baseSeed.jobsShareBp > 0
      ? Math.round(earnings.bp * seed.jobsShareBp / baseSeed.jobsShareBp)
      : undefined;
    sectors[sector] = {
      outputBp: Math.max(100, seed?.outputBp ?? Math.round(level * Math.pow(1 + model.growth, years))),
      jobsBp: Math.max(100, jobsFromShare ?? Math.round(earnings.bp * Math.pow(1 + model.growth * 0.7, years))),
      wageBp: Math.max(100, seed?.wageBp ?? Math.round(earnings.bp * Math.pow(1 + model.wageGrowth, years))),
      confidence: clamp(Math.round(seed?.confidence0to100 ?? model.confidenceOffset), -100, 100),
    };
  }

  const seededFrom: string[] = [];
  if (earnings.sourced && sim.content.economics.some((pack) => pack.country === country && pack.metric === 'average_weekly_earnings' && pack.city === undefined)) {
    const pack = sim.content.economics.find((entry) => entry.country === country && entry.metric === 'average_weekly_earnings' && entry.city === undefined);
    if (pack) seededFrom.push(pack.id);
  }
  if (cpi.sourced) {
    const pack = sim.content.economics.find((entry) => entry.country === country && entry.metric === 'consumer_price_index' && entry.city === undefined);
    if (pack) seededFrom.push(pack.id);
  }
  if (rent.sourced || house.sourced) {
    for (const metric of ['weekly_rent', 'average_house_price'] as const) {
      if (sim.content.economics.some((pack) => pack.city === city && pack.metric === metric)) {
        const pack = sim.content.economics.find((entry) => entry.city === city && entry.metric === metric);
        if (pack) seededFrom.push(pack.id);
      }
    }
  }

  const sourcedUnemployment = cityUnemploymentAt(sim.content.sectorSeeds, city, safeYear)
    ?? sim.economy.rateBp(country, 'unemployment_rate', nowDate);
  if (sectorPack) {
    const pack = sim.content.sectorSeeds.find((entry) => entry.city === city);
    if (pack) seededFrom.push(pack.id);
  }
  if (sourcedUnemployment !== undefined) {
    const pack = sim.content.economics.find((entry) => entry.country === country && entry.metric === 'unemployment_rate' && entry.city === undefined);
    if (pack) seededFrom.push(pack.id);
  }
  const modelledUnemployment = clamp(420 + ((safeYear - baseYear) % 10) * 35, 150, 2500);
  const unemploymentBp = sourcedUnemployment === undefined ? modelledUnemployment : clamp(Math.round(sourcedUnemployment), 0, 10_000);

  return CityEconomySchema.parse({
    city,
    year: safeYear,
    sectors,
    unemploymentBp,
    seededFrom: [...new Set(seededFrom.length > 0 ? seededFrom : seededPackIds(sim, city))],
  });
}

/** Seed all cities at `year`, keeping any shocks already recorded by earlier systems (e.g. War). */
export function seedWorldEconomy(sim: Sim, year = yearOfDay(sim.state.day)): WorldEconomyState {
  const s = sim.state;
  const existing = s.worldEconomy;
  const state: WorldEconomyState = {
    cities: CITIES.map((city) => seedCityEconomy(sim, city, year)),
    shocks: existing?.shocks ?? [],
  };
  s.worldEconomy = state;
  return state;
}

/** Ensure the city economies exist (older saves, or games where War wrote shocks before the cities were seeded). */
export function ensureWorldEconomy(sim: Sim): WorldEconomyState {
  const s = sim.state;
  const existing = s.worldEconomy;
  const complete = existing !== undefined && CITIES.every((city) => existing.cities.some((entry) => entry.city === city));
  if (complete) return existing;
  const present = new Map((existing?.cities ?? []).map((entry) => [entry.city, entry]));
  const year = yearOfDay(s.day);
  const state: WorldEconomyState = {
    cities: CITIES.map((city) => present.get(city) ?? seedCityEconomy(sim, city, year)),
    shocks: existing?.shocks ?? [],
  };
  s.worldEconomy = state;
  return state;
}

/** The city economy for a city (defaults to the player's current city). */
export function cityEconomyOf(sim: Sim, city: City = sim.state.city): CityEconomy {
  const state = ensureWorldEconomy(sim);
  return state.cities.find((entry) => entry.city === city) ?? seedCityEconomy(sim, city, yearOfDay(sim.state.day));
}

export interface EconomyShockInput {
  /** A city id, or "national" for the whole country the player lives in. */
  scope?: string;
  sector: EconomySector;
  outputBp?: number;
  jobsBp?: number;
  wageBp?: number;
  confidence?: number;
  months?: number;
  label?: string;
}

export interface ShockMeta {
  /** The causing action id recorded on the shock. */
  actionId?: string;
  /** Announce the shock in the Inbox (standalone actions). Silent for shocks raised inside another action. */
  announce?: boolean;
}

/** Append one validated shock directly. Used by handlers already inside the action flow (e.g. a war turn). */
export function appendEconomyShock(sim: Sim, input: EconomyShockInput, meta: ShockMeta = {}): EconomyShock {
  const s = sim.state;
  const world = ensureWorldEconomy(sim);
  const shock = EconomyShockSchema.parse({
    id: newId(sim, 'shock'),
    actionId: meta.actionId ?? 'automatic',
    scope: input.scope ?? 'national',
    sector: input.sector,
    outputBp: Math.round(input.outputBp ?? 0),
    jobsBp: Math.round(input.jobsBp ?? 0),
    wageBp: Math.round(input.wageBp ?? 0),
    confidence: Math.round(input.confidence ?? 0),
    months: clamp(Math.round(input.months ?? 6), 1, 240),
    startDay: s.day,
  });
  world.shocks.push(shock);
  if (world.shocks.length > 200) world.shocks.splice(0, world.shocks.length - 200);
  return shock;
}

function shockText(shock: EconomyShock): string {
  const pieces: string[] = [];
  if (shock.outputBp !== 0) pieces.push(`output ${shock.outputBp > 0 ? 'up' : 'down'} ${Math.abs(shock.outputBp) / 100}%`);
  if (shock.jobsBp !== 0) pieces.push(`jobs ${shock.jobsBp > 0 ? 'up' : 'down'} ${Math.abs(shock.jobsBp) / 100}%`);
  if (shock.wageBp !== 0) pieces.push(`wages ${shock.wageBp > 0 ? 'up' : 'down'} ${Math.abs(shock.wageBp) / 100}%`);
  if (shock.confidence !== 0) pieces.push(`confidence ${shock.confidence > 0 ? '+' : ''}${shock.confidence}`);
  return `${shock.sector[0]!.toUpperCase()}${shock.sector.slice(1)} in ${shock.scope}: ${pieces.join(', ') || 'no measurable move'}, spread over ${shock.months} months.`;
}

function shockDelta(total: number, elapsed: number, months: number): number {
  return Math.round((total * (elapsed + 1)) / months) - Math.round((total * elapsed) / months);
}

function runEconomyMonth(sim: Sim): { cities: number; shocks: number; year: number } {
  const s = sim.state;
  const world = ensureWorldEconomy(sim);
  const year = yearOfDay(s.day);
  const macro = macroState(s);
  const nationalCities = new Set(CITIES.filter((city) => countryOfCity(city) === s.country));
  const remaining: EconomyShock[] = [];

  for (const shock of world.shocks) {
    if (shock.startDay > s.day) {
      remaining.push(shock);
      continue;
    }
    const businessProgress = s.worldEconomyShockProgress?.[shock.id];
    if (businessProgress !== undefined) {
      // Owned by the business ticker (world/cityEconomy.ts): keep it until that ticker has applied all of it.
      if (businessProgress < shock.months) remaining.push(shock);
      continue;
    }
    const elapsed = Math.floor((s.day - shock.startDay) / DAYS_PER_MONTH);
    if (elapsed >= shock.months) continue;
    remaining.push(shock);
  }

  for (const city of world.cities) {
    city.year = year;
    let confidenceSum = 0;
    for (const sector of ECONOMY_SECTORS) {
      const entry = city.sectors[sector];
      const outDrift = Math.round(entry.confidence / 15 + macro.businessBp / 20 + 1);
      const jobsDrift = Math.round(entry.confidence / 40 + macro.businessBp / 60);
      const wageDrift = Math.max(0, Math.round(1 + macro.wageBp / 100));
      const targetConfidence = clamp(Math.round(macro.confidence - 50), -100, 100);
      const confidenceDrift = Math.round((targetConfidence - entry.confidence) * 0.05);
      entry.outputBp = Math.max(0, entry.outputBp + outDrift);
      entry.jobsBp = Math.max(0, entry.jobsBp + jobsDrift);
      entry.wageBp = Math.max(0, entry.wageBp + wageDrift);
      entry.confidence = clamp(entry.confidence + confidenceDrift, -100, 100);
    }

    for (const shock of world.shocks) {
      if (shock.startDay > s.day) continue;
      if (s.worldEconomyShockProgress?.[shock.id] !== undefined) continue;
      const applies = shock.scope === city.city || (shock.scope === 'national' && nationalCities.has(city.city as City));
      if (!applies) continue;
      const elapsed = Math.floor((s.day - shock.startDay) / DAYS_PER_MONTH);
      if (elapsed < 0 || elapsed >= shock.months) continue;
      const target = city.sectors[shock.sector];
      if (!target) continue;
      target.outputBp = Math.max(0, target.outputBp + shockDelta(shock.outputBp, elapsed, shock.months));
      target.jobsBp = Math.max(0, target.jobsBp + shockDelta(shock.jobsBp, elapsed, shock.months));
      target.wageBp = Math.max(0, target.wageBp + shockDelta(shock.wageBp, elapsed, shock.months));
      target.confidence = clamp(target.confidence + shockDelta(shock.confidence, elapsed, shock.months), -100, 100);
    }

    for (const sector of ECONOMY_SECTORS) confidenceSum += city.sectors[sector].confidence;
    const averageConfidence = confidenceSum / ECONOMY_SECTORS.length;
    const targetUnemployment = clamp(Math.round(450 - averageConfidence * 3), 150, 2500);
    city.unemploymentBp = clamp(Math.round(city.unemploymentBp + (targetUnemployment - city.unemploymentBp) * 0.08), 0, 10_000);
  }

  world.shocks = remaining;
  return { cities: world.cities.length, shocks: remaining.length, year };
}

registerActionHandler('business', 'economy_tick', (sim) => {
  const result = runEconomyMonth(sim);
  return {
    ok: true,
    outcome: 'economy_ticked',
    text: `City economies ticked for ${result.year}: ${result.cities} cities, ${result.shocks} active shocks.`,
    tags: ['economy', 'tick'],
    data: { cities: result.cities, shocks: result.shocks, year: result.year },
  };
});

registerActionHandler('business', 'apply_shock', (sim, request) => {
  const inputs = request.inputs;
  const sector = typeof inputs.sector === 'string' ? inputs.sector : '';
  if (!(ECONOMY_SECTORS as readonly string[]).includes(sector)) {
    return {
      ok: false,
      outcome: 'bad_sector',
      text: `No such economic sector: ${sector}.`,
      inbox: { title: 'Economic shock refused', text: `No such economic sector: ${sector}.`, tone: 'warning', importance: 2 },
      tags: ['economy', 'refused'],
    };
  }
  const num = (value: unknown, fallback: number): number => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
  const scope = typeof inputs.scope === 'string' && inputs.scope.length > 0 ? inputs.scope : 'national';
  const months = clamp(Math.round(num(inputs.months, 6)), 1, 240);
  const announce = inputs.announce !== false;
  const shock = appendEconomyShock(
    sim,
    {
      scope,
      sector: sector as EconomySector,
      outputBp: num(inputs.outputBp, 0),
      jobsBp: num(inputs.jobsBp, 0),
      wageBp: num(inputs.wageBp, 0),
      confidence: num(inputs.confidence, 0),
      months,
    },
    { actionId: request.causedBy ?? request.id, announce },
  );
  const label = typeof inputs.label === 'string' && inputs.label.length > 0 ? inputs.label : null;
  const text = `${label ? `${label}: ` : ''}${shockText(shock)}`;
  const negative = shock.outputBp < 0 || shock.jobsBp < 0 || shock.wageBp < 0 || shock.confidence < 0;
  return {
    ok: true,
    outcome: 'shock_applied',
    text,
    ...(announce
      ? {
          inbox: {
            title: `Economic shock: ${shock.sector}`,
            text,
            tone: negative ? ('warning' as const) : ('good' as const),
            importance: 3,
          },
        }
      : {}),
    tags: ['economy', 'shock', shock.sector],
    data: { shockId: shock.id, scope: shock.scope, sector: shock.sector, months: shock.months },
  };
});

export interface ApplyShockOptions {
  origin?: ActionOrigin;
  actor?: ActionActor;
  causedBy?: string;
  announce?: boolean;
  label?: string;
}

/** Apply an economic shock from a player or world action through the shared action flow. */
export function applyEconomyShock(sim: Sim, input: EconomyShockInput, opts: ApplyShockOptions = {}): ActionResolution {
  const announce = opts.announce ?? opts.origin !== 'monthly_tick';
  const resolve = resolveAction(sim, {
    system: 'business',
    kind: 'apply_shock',
    actor: opts.actor ?? { type: 'player' },
    origin: opts.origin ?? 'player_choice',
    inputs: {
      scope: input.scope ?? 'national',
      sector: input.sector,
      outputBp: Math.round(input.outputBp ?? 0),
      jobsBp: Math.round(input.jobsBp ?? 0),
      wageBp: Math.round(input.wageBp ?? 0),
      confidence: Math.round(input.confidence ?? 0),
      months: clamp(Math.round(input.months ?? 6), 1, 240),
      announce,
      ...(input.label ?? opts.label ? { label: input.label ?? opts.label ?? '' } : {}),
    },
    stream: 'macro',
    ...(opts.causedBy ? { causedBy: opts.causedBy } : {}),
  });
  return resolve;
}

interface SectorShockSpec {
  sector: EconomySector;
  scope?: string;
  outputBp?: number;
  jobsBp?: number;
  wageBp?: number;
  confidence?: number;
  months?: number;
}

function scaleSpec(spec: SectorShockSpec, weight: number): SectorShockSpec {
  const scaled = (value: number | undefined): number | undefined => (value === undefined ? undefined : Math.round(value * weight));
  return {
    sector: spec.sector,
    ...(spec.scope ? { scope: spec.scope } : {}),
    outputBp: scaled(spec.outputBp),
    jobsBp: scaled(spec.jobsBp),
    wageBp: scaled(spec.wageBp),
    confidence: scaled(spec.confidence),
    months: spec.months,
  };
}

/** Apply a set of sector shocks, each through the shared action flow, silent by default for action side effects. */
function applySectorShocks(sim: Sim, specs: readonly SectorShockSpec[], opts: ApplyShockOptions & { label?: string } = {}): void {
  const actor: ActionActor = opts.actor ?? { type: 'system', name: 'city economy' };
  const origin: ActionOrigin = opts.origin ?? 'npc_decision';
  for (const spec of specs) {
    if (!spec.outputBp && !spec.jobsBp && !spec.wageBp && !spec.confidence) continue;
    applyEconomyShock(
      sim,
      {
        scope: spec.scope ?? 'national',
        sector: spec.sector,
        ...(spec.outputBp ? { outputBp: spec.outputBp } : {}),
        ...(spec.jobsBp ? { jobsBp: spec.jobsBp } : {}),
        ...(spec.wageBp ? { wageBp: spec.wageBp } : {}),
        ...(spec.confidence ? { confidence: spec.confidence } : {}),
        months: spec.months ?? 12,
        ...(opts.label ? { label: opts.label } : {}),
      },
      { actor, origin, announce: opts.announce ?? false, ...(opts.causedBy ? { causedBy: opts.causedBy } : {}) },
    );
  }
}

/** New sanctions on the player's country: finance and manufacturing take a national hit over a year. */
export function applySanctionShock(sim: Sim, by: string, opts: ApplyShockOptions = {}): void {
  applySectorShocks(
    sim,
    [
      { sector: 'finance', outputBp: -240, jobsBp: -70, confidence: -8, months: 12 },
      { sector: 'manufacturing', outputBp: -180, jobsBp: -60, confidence: -5, months: 12 },
    ],
    { actor: { type: 'system', name: 'sanctions' }, ...opts, label: opts.label ?? `Sanctions by ${by}` },
  );
}

/** Sector pushes for each kind of passed bill. */
const BILL_SHOCKS: Readonly<Record<string, readonly SectorShockSpec[]>> = {
  'housing:tenants': [
    { sector: 'property', outputBp: -150, confidence: -6 },
    { sector: 'construction', outputBp: -80, jobsBp: -40, confidence: -5 },
  ],
  'housing:landlords': [
    { sector: 'property', outputBp: 150, confidence: 6 },
    { sector: 'construction', outputBp: 90, jobsBp: 40, confidence: 5 },
  ],
  'policing:tough': [
    { sector: 'informal', outputBp: -150, confidence: -8 },
    { sector: 'hospitality', confidence: -3 },
  ],
  'policing:reform': [
    { sector: 'informal', outputBp: 80, confidence: 5 },
    { sector: 'retail', confidence: 3 },
  ],
  'economy:redistribute': [
    { sector: 'finance', outputBp: -100, confidence: -7 },
    { sector: 'retail', wageBp: 100, confidence: 4 },
  ],
  'economy:growth': [
    { sector: 'finance', outputBp: 180, confidence: 8 },
    { sector: 'construction', outputBp: 80, confidence: 4 },
  ],
  'health:invest': [
    { sector: 'health', outputBp: 150, jobsBp: 120, confidence: 6 },
    { sector: 'public', jobsBp: 60, confidence: 3 },
  ],
  'health:austerity': [
    { sector: 'health', outputBp: -150, jobsBp: -100, confidence: -8 },
    { sector: 'public', jobsBp: -60, confidence: -4 },
  ],
};

/** A passed bill pushes its effects into the city economy, scaled by how strongly it passed. */
export function applyBillShock(sim: Sim, area: BillArea, direction: BillDirection, weight = 1, opts: ApplyShockOptions = {}): void {
  const specs = BILL_SHOCKS[`${area}:${direction}`] ?? [];
  applySectorShocks(
    sim,
    specs.map((spec) => scaleSpec(spec, clamp(weight, 0.35, 1.9))),
    { actor: { type: 'system', name: 'policy' }, ...opts, label: opts.label ?? `Policy change: ${area} (${direction})` },
  );
}

/** Policy modifier changes (ripples, decrees, story events) push matching sector shocks. */
export function applyPolicyModifierShock(
  sim: Sim,
  modifiers: Partial<GameState['policyModifiers']>,
  label = 'Policy change',
  opts: ApplyShockOptions = {},
): void {
  const value = (key: keyof GameState['policyModifiers']): number => modifiers[key] ?? 0;
  const specs: SectorShockSpec[] = [];

  const finance = value('marketBp') - value('businessCostBp') * 0.6 - value('incomeTaxBp') * 0.25;
  if (finance !== 0) {
    specs.push({
      sector: 'finance',
      outputBp: clamp(Math.round(finance * 0.5), -300, 300),
      jobsBp: clamp(Math.round(finance * 0.12), -80, 80),
      confidence: clamp(Math.round(finance / 40), -10, 10),
    });
  }

  const retailOutput = clamp(Math.round(-value('unrestBp') * 0.4 + value('employmentAccessBp') * 0.15), -250, 250);
  const retailWage = clamp(Math.round(value('wageBp') * 0.5), -200, 200);
  const retailConfidence = clamp(Math.round(-value('unrestBp') / 40 + value('employmentAccessBp') / 80 + value('wageBp') / 80), -10, 10);
  if (retailOutput !== 0 || retailWage !== 0 || retailConfidence !== 0) {
    specs.push({ sector: 'retail', outputBp: retailOutput, wageBp: retailWage, confidence: retailConfidence });
  }

  const housing = value('housingCostBp');
  if (housing !== 0) {
    specs.push({
      sector: 'property',
      outputBp: clamp(Math.round(housing * 0.4), -250, 250),
      confidence: clamp(Math.round(housing / 60), -10, 10),
    });
  }

  const access = value('housingAccessBp');
  if (access !== 0) {
    specs.push({
      sector: 'construction',
      outputBp: clamp(Math.round(access * 0.2), -250, 250),
      jobsBp: clamp(Math.round(access * 0.15), -150, 150),
      confidence: clamp(Math.round(access / 80), -10, 10),
    });
  }

  const health = value('healthBp');
  if (health !== 0) {
    specs.push({
      sector: 'health',
      outputBp: clamp(Math.round(health * 0.25), -250, 250),
      jobsBp: clamp(Math.round(health * 0.2), -150, 150),
      confidence: clamp(Math.round(health / 100), -10, 10),
    });
  }

  const welfare = value('welfareBp');
  if (welfare !== 0) {
    specs.push({
      sector: 'public',
      outputBp: clamp(Math.round(welfare * 0.15), -200, 200),
      jobsBp: clamp(Math.round(welfare * 0.12), -120, 120),
      confidence: clamp(Math.round(welfare / 120), -8, 8),
    });
  }

  const policing = value('policeHeatBp') + value('sentencingBp');
  if (policing !== 0) {
    specs.push({
      sector: 'informal',
      outputBp: clamp(Math.round(-policing * 0.12), -200, 200),
      confidence: clamp(Math.round(-policing / 180), -8, 8),
    });
  }

  applySectorShocks(sim, specs, { actor: { type: 'system', name: 'policy' }, ...opts, label: opts.label ?? label });
}

export type CrimeShockKind = 'fraud' | 'robbery' | 'heist' | 'big_score' | 'protection' | 'smuggling' | 'syndicate';

/** Local sector pushes for each kind of serious crime. */
const CRIME_SHOCKS: Readonly<Record<CrimeShockKind, SectorShockSpec>> = {
  fraud: { sector: 'finance', outputBp: -90, jobsBp: -30, confidence: -5, months: 6 },
  robbery: { sector: 'retail', outputBp: -100, jobsBp: -50, confidence: -6, months: 6 },
  heist: { sector: 'retail', outputBp: -120, jobsBp: -60, confidence: -7, months: 6 },
  big_score: { sector: 'retail', outputBp: -140, jobsBp: -70, confidence: -8, months: 6 },
  protection: { sector: 'retail', outputBp: -150, jobsBp: -70, confidence: -8, months: 12 },
  smuggling: { sector: 'informal', outputBp: 120, jobsBp: 60, confidence: 4, months: 6 },
  syndicate: { sector: 'informal', outputBp: 180, jobsBp: 90, confidence: 5, months: 12 },
};

/** A serious crime in the player's city pushes a local shock on the city × sector economy. */
export function applyCrimeShock(sim: Sim, kind: CrimeShockKind, opts: ApplyShockOptions = {}): void {
  applySectorShocks(
    sim,
    [{ ...CRIME_SHOCKS[kind], scope: sim.state.city }],
    {
      actor: { type: 'system', name: 'street economy' },
      origin: 'npc_decision',
      ...opts,
      label: opts.label ?? `Crime: ${kind.replace(/_/g, ' ')}`,
    },
  );
}

/** One month of city × sector activity and shock spread, resolved through the shared action flow. */
export function economyTick(sim: Sim): ActionResolution {
  ensureWorldEconomy(sim);
  return resolveAction(sim, {
    system: 'business',
    kind: 'economy_tick',
    actor: { type: 'system', name: 'city economies' },
    origin: 'monthly_tick',
    inputs: {},
    stream: 'macro',
  });
}
