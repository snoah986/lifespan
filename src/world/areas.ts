/**
 * The yearly economy of each district (docs/CRIME_REDESIGN.md §4): how poor it is, what rent does, what there is for
 * the young, how it is policed, and how safe it feels.
 *
 * Up to the last sourced year of the `crime_areas` packs the figures follow history, whatever the player does; the
 * player's own streets carry a separate, fading push on top. After that year each district is simulated from the city's
 * economy, its neighbours' rents and what policy and the player do (owner decision: hybrid divergence, §11.2).
 *
 * Pure and cheap: about thirty districts once a year. Its rolls come from a stream seeded by save, city and year, so
 * they never shift a roll anywhere else.
 */
import type { AreaFigures, AreaState, CrimeAreasPack } from '../contracts/crime';
import type { CityEconomy } from '../contracts/economy';
import type { GameState } from '../engine/state';
import type { LoadedContent } from '../content/parse';
import { createRng, type RandomStream } from '../engine/rng';
import { yearOfDay } from '../engine/calendar';
import type { City } from './historyTypes';
import { districtKey } from './streetState';

type Entry = CrimeAreasPack['areas'][number];
type ContentAreas = Pick<LoadedContent, 'crimeAreas'>;

const INDEX = new WeakMap<object, Map<string, Entry[]>>();

function entriesOf(content: ContentAreas, city: City, district: string): Entry[] {
  let index = INDEX.get(content.crimeAreas);
  if (!index) {
    index = new Map();
    for (const pack of content.crimeAreas) {
      for (const area of pack.areas) {
        const key = districtKey(pack.city, area.district);
        const list = index.get(key) ?? [];
        list.push(area);
        index.set(key, list);
      }
    }
    for (const list of index.values()) list.sort((a, b) => a.from - b.from);
    INDEX.set(content.crimeAreas, index);
  }
  return index.get(districtKey(city, district)) ?? [];
}

/** The last year the packs speak for; simulation starts the year after. */
export function lastSourcedYear(content: ContentAreas, city: City): number {
  let last = 0;
  for (const pack of content.crimeAreas) if (pack.city === city) for (const a of pack.areas) last = Math.max(last, a.to ?? a.from);
  return last;
}

export function districtsWithAreas(content: ContentAreas, city: City): string[] {
  return [...new Set(content.crimeAreas.filter((p) => p.city === city).flatMap((p) => p.areas.map((a) => a.district)))];
}

const mix = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);

/**
 * History's figures for a district in a year: each entry holds at its first year and moves in a straight line to the
 * next one. Undefined where the packs say nothing (East Berlin before 1990, an unknown name).
 */
export function historicalArea(content: ContentAreas, city: City, district: string, year: number): AreaFigures | undefined {
  const list = entriesOf(content, city, district);
  if (!list.length || year < list[0]!.from) return undefined;
  let i = list.length - 1;
  while (i > 0 && list[i]!.from > year) i--;
  const here = list[i]!;
  const next = list[i + 1];
  if (!next) return here.figures;
  const t = (year - here.from) / (next.from - here.from);
  const a = here.figures;
  const b = next.figures;
  return {
    deprivationBp: mix(a.deprivationBp, b.deprivationBp, t),
    rentBp: mix(a.rentBp, b.rentBp, t),
    youthServicesBp: mix(a.youthServicesBp, b.youthServicesBp, t),
    policingBp: mix(a.policingBp, b.policingBp, t),
    estateShareBp: mix(a.estateShareBp, b.estateShareBp, t),
    gentrificationBp: mix(a.gentrificationBp, b.gentrificationBp, t),
    violenceBp: mix(a.violenceBp, b.violenceBp, t),
    drugMarket: { product: a.drugMarket.product, demandBp: mix(a.drugMarket.demandBp, b.drugMarket.demandBp, t) },
  };
}

const bp = (v: number) => Math.max(0, Math.min(10_000, Math.round(v)));
const signed = (v: number) => Math.max(-10_000, Math.min(10_000, Math.round(v)));

export interface AreaDrivers {
  economy?: CityEconomy;
  /** National policy on welfare, bp (positive pays for youth work). */
  welfareBp: number;
  /** National policy on policing, bp. */
  policeBp: number;
  /** Average gentrification of the districts next door. */
  neighbourGentrificationBp: number;
  /** Share of the district's cells being fought over, 0–1. */
  contested: number;
  /** The last sourced figures for the district: what it drifts around. */
  anchor: AreaFigures;
  /** Decade-long luck of this district, −1…1: a works opens, a line closes. Slow, so places really do change. */
  fortune: number;
  /** City-wide mood this year, −1…1: the same roll for every district, so a bad year is a bad year. */
  mood: number;
}

/** One simulated year for one district. Every term is a small pull, so nothing leaps. */
export function simulateArea(prev: AreaState, drivers: AreaDrivers, rng: RandomStream): AreaState {
  const { economy } = drivers;
  const jobless = economy ? (economy.unemploymentBp - 500) / 100 : 0; // points above 5%
  const property = economy ? (economy.sectors.property?.confidence ?? 0) / 100 : 0;
  const jitter = () => (rng.next() - 0.5) * 2;

  // Money moves next door first, and only into places with something left to buy.
  const room = 1 - prev.gentrificationBp / 9_000;
  const pull = Math.max(0, drivers.neighbourGentrificationBp - prev.gentrificationBp) * 0.018;
  const gentrificationBp = bp(prev.gentrificationBp + Math.max(0, pull + 60 * property + 30 * jitter()) * room - (property < -0.3 ? 80 : 0));
  const rise = gentrificationBp - prev.gentrificationBp;

  const { anchor } = drivers;
  const drift = (gentrificationBp - anchor.gentrificationBp) * 0.35;
  const deprivationAim = anchor.deprivationBp - drift + jobless * 260 - (drivers.welfareBp / 100) * 18 - drivers.fortune * 1_100;
  const deprivationBp = bp(prev.deprivationBp + (deprivationAim - prev.deprivationBp) * 0.1 + 50 * jitter());
  const youthServicesBp = bp(prev.youthServicesBp + (anchor.youthServicesBp + (drivers.welfareBp / 100) * 45 - prev.youthServicesBp) * 0.08 + 120 * drivers.mood);
  const estateShareBp = bp(prev.estateShareBp - rise * 0.25);
  // Trouble follows hardship and the lack of anything to do, with a lag; police follow trouble, with a longer one.
  const wanted = anchor.violenceBp + (deprivationBp - anchor.deprivationBp) * 0.8 - (youthServicesBp - anchor.youthServicesBp) * 0.2 + drivers.contested * 700 - 500 * drivers.mood;
  const violenceBp = bp(prev.violenceBp + (wanted - prev.violenceBp) * 0.15 + 120 * jitter());
  const policingBp = bp(prev.policingBp + (anchor.policingBp + (violenceBp - anchor.violenceBp) * 0.4 + drivers.policeBp * 0.5 - prev.policingBp) * 0.1);
  const demandBp = bp(prev.drugMarket.demandBp + (anchor.drugMarket.demandBp + (deprivationBp - anchor.deprivationBp) * 0.4 - prev.drugMarket.demandBp) * 0.08 + 80 * jitter());
  return {
    ...prev, year: prev.year + 1, simulated: true, deprivationBp, youthServicesBp, estateShareBp, gentrificationBp, violenceBp, policingBp,
    rentBp: signed(prev.rentBp + rise * 0.7),
    drugMarket: { product: prev.drugMarket.product, demandBp },
  };
}

/** A district's fortunes: one roll per decade, moving in a straight line between them. */
function fortuneOf(seed: string, city: City, district: string, year: number): number {
  const node = (decade: number) => (createRng(`${seed}:fortune:${city}:${district}:${decade}`, 'world').next() - 0.5) * 2;
  const decade = Math.floor(year / 10);
  // Nothing has happened yet in the first simulated decade: start level and grow into it.
  const from = decade <= 202 ? 0 : node(decade);
  return from + (node(decade + 1) - from) * ((year % 10) / 10);
}

export interface AdvanceContext {
  content: ContentAreas;
  seed: string;
  city: City;
  economy?: CityEconomy;
  welfareBp: number;
  policeBp: number;
  /** Districts next door, by name. */
  neighbours: (district: string) => string[];
  contested: (district: string) => number;
}

/** Bring a city's districts to `year`: read from history while it lasts, simulated one year at a time after it. */
export function areasFor(ctx: AdvanceContext, year: number, prev: readonly AreaState[] = []): AreaState[] {
  const last = lastSourcedYear(ctx.content, ctx.city);
  const read = (y: number): AreaState[] => {
    const out: AreaState[] = [];
    for (const district of districtsWithAreas(ctx.content, ctx.city)) {
      const f = historicalArea(ctx.content, ctx.city, district, y);
      if (f) out.push({ city: ctx.city, district, year: y, simulated: false, ...f, drugMarket: { ...f.drugMarket } });
    }
    return out;
  };
  if (year <= last) return read(year);
  let now = prev.length && prev[0]!.city === ctx.city && prev[0]!.year >= last && prev[0]!.year <= year ? [...prev] : read(last);
  while (now[0] && now[0].year < year) {
    const y = now[0].year + 1;
    const rng = createRng(`${ctx.seed}:areas:${ctx.city}:${y}`, 'world');
    const mood = (rng.next() - 0.5) * 2;
    const byName = new Map(now.map((a) => [a.district, a]));
    now = now.map((a) => {
      const near = ctx.neighbours(a.district).map((d) => byName.get(d)?.gentrificationBp ?? 0);
      return simulateArea(a, {
        anchor: historicalArea(ctx.content, ctx.city, a.district, last) ?? a, fortune: fortuneOf(ctx.seed, ctx.city, a.district, y),
        economy: ctx.economy, welfareBp: ctx.welfareBp, policeBp: ctx.policeBp, mood,
        neighbourGentrificationBp: near.length ? near.reduce((x, v) => x + v, 0) / near.length : a.gentrificationBp,
        contested: ctx.contested(a.district),
      }, rng);
    });
  }
  return now;
}

/**
 * A district as it stands today in this life: the saved year if the street layer is running, otherwise history's
 * figures, with the player's own mark on the place added on top.
 */
export function areaNow(sim: { state: GameState; content: ContentAreas }, district: string, city: City = sim.state.city): AreaFigures | undefined {
  const s = sim.state;
  const year = yearOfDay(s.day);
  const saved = s.crimeWorld?.areas.find((a) => a.city === city && a.district === district);
  const base = saved && Math.abs(saved.year - year) <= 1
    ? saved
    : historicalArea(sim.content, city, district, Math.min(year, lastSourcedYear(sim.content, city)));
  if (!base) return undefined;
  const push = s.streets?.push[districtKey(city, district)];
  if (!push) return base;
  return { ...base, violenceBp: bp(base.violenceBp + push.violence), youthServicesBp: bp(base.youthServicesBp + push.youth) };
}
