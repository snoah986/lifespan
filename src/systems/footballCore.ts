/**
 * The footballer underneath the season: skills, the contract, and the named club they belong to.
 *
 * - Skills (1–20) grow and fade along the sport pack's age curve towards a hidden ceiling. The ceiling is set once,
 *   when the player joins, from visible athletic attributes and a keyed roll. It never leaves the engine.
 * - `ensureFootball` gives any football life (an old save, a hand-made test state) a real club, season and career.
 *
 * Pure.
 */
import { addYears, yearOfDay, type Day } from '../engine/calendar';
import { fromMajor, multiply, toMajor, type Money } from '../engine/money';
import { clamp, playerAge, type Sim } from '../engine/sim';
import type { FootballLife } from '../engine/state';
import type { SportEvent, SportPack } from '../contracts/sport';
import type { Country } from '../world/historyTypes';
import { FOOTBALL_RULES } from './footballCountries';
import {
  adoptClub, bell, clubById, clubByName, clubsWhere, competitionOf, competitionsOf, ensureWorld, footballPack, isHome, keyed, ladderAt, ladderFrom, ladderOf,
  levelStandard, type Competition,
} from './footballClubs';
import { ageBracket, academyName, closedLadder, tierPay } from './footballWords';
import { starCap, wageShare } from './footballPay';
import { contractEnd, leagueSeason, seasonYearAt, youthSeason } from './footballSeason';
import type { FootballCareer, FootballClub, Season } from './footballTypes';

const FALLBACK_SKILLS = ['finishing', 'passing', 'first_touch', 'positioning', 'pace', 'stamina', 'tackling', 'composure'];

export const skillIds = (sim: Pick<Sim, 'content'>): string[] => footballPack(sim)?.skills.map((s) => s.id) ?? FALLBACK_SKILLS;
export const positionOf = (sim: Pick<Sim, 'content'>, id: string) => footballPack(sim)?.positions.find((p) => p.id === id);

// ---------------------------------------------------------------------------------------------------------------------
// Growing up and getting old

const curves = new WeakMap<object, number[]>();

/** Share of the ceiling a player has reached at an age, from the pack's yearly changes (peak = 1). */
export function growth(sim: Pick<Sim, 'content'>, age: number): number {
  const curve: SportPack['ageCurve'] = footballPack(sim)?.ageCurve ?? [{ age: 5, yearlyChangeBp: 1500 }, { age: 25, yearlyChangeBp: 0 }, { age: 40, yearlyChangeBp: -900 }];
  let table = curves.get(curve);
  if (!table) {
    table = [];
    let v = 1;
    for (let a = 0; a <= 100; a++) {
      const next = curve.findIndex((c) => c.age > a);
      const change = next < 0 ? curve.at(-1)!.yearlyChangeBp : next === 0 ? curve[0]!.yearlyChangeBp : curve[next - 1]!.yearlyChangeBp + ((curve[next]!.yearlyChangeBp - curve[next - 1]!.yearlyChangeBp) * (a - curve[next - 1]!.age)) / (curve[next]!.age - curve[next - 1]!.age);
      table.push(v);
      v *= 1 + change / 10_000;
    }
    const peak = Math.max(...table);
    table = table.map((x) => x / peak);
    curves.set(curve, table);
  }
  const lo = clamp(Math.floor(age), 0, 99);
  return table[lo]! + (table[lo + 1]! - table[lo]!) * clamp(age - lo, 0, 1);
}

const exactAge = (sim: Sim): number => (sim.state.day - sim.state.player.birthDay) / 365.25;

const ATHLETIC = ['fitness', 'coordination', 'stamina', 'stressTolerance'] as const;

export function newCareer(sim: Sim): FootballCareer {
  const a = sim.state.player.attributes;
  const pack = footballPack(sim);
  const rng = keyed(sim, `talent:${sim.state.player.id}`);
  const base = ATHLETIC.reduce((n, k) => n + a[k], 0) / ATHLETIC.length;
  const bent: Record<string, number> = {};
  for (const id of skillIds(sim)) {
    const feeds = Object.entries(pack?.skills.find((s) => s.id === id)?.feeds ?? {}) as [keyof typeof a, number][];
    const fed = feeds.length ? feeds.reduce((n, [k, bp]) => n + a[k] * bp, 0) / feeds.reduce((n, [, bp]) => n + bp, 0) : base;
    bent[id] = Math.round(clamp((fed - base) * 0.2 + bell(rng) * 0.9, -2.5, 2.5) * 100) / 100;
  }
  const potential = Math.round(clamp(10 + (base - 10) * 0.42 + bell(rng) * 2, 4, 19.5) * 10) / 10;
  const best = [...(pack?.positions ?? [])].sort((x, y) => keyMean(bent, y.keySkills) - keyMean(bent, x.keySkills))[0];
  const me: FootballCareer = {
    sportId: 'football', positionId: best?.id ?? 'forward', attitude: 'normal', skills: {}, potentialHidden: potential, bent, drilled: {},
    isMainCareer: false, events: [], seasons: [], transfers: [],
  };
  const g = growth(sim, exactAge(sim));
  for (const id of skillIds(sim)) me.skills[id] = round2(clamp((potential + bent[id]!) * g, 1, 20));
  return me;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const keyMean = (of: Record<string, number>, ids: readonly string[]) => ids.reduce((n, k) => n + (of[k] ?? 0), 0) / Math.max(1, ids.length);

/** How good the player is right now, on the clubs' scale. */
export function ability(sim: Sim, me: FootballCareer): number {
  const ids = Object.keys(me.skills);
  const key = positionOf(sim, me.positionId)?.keySkills ?? ids;
  return keyMean(me.skills, key) * 0.75 + keyMean(me.skills, ids) * 0.25;
}

/** What a scout thinks a young player will become: today's level read against their age. */
export const promise = (sim: Sim, me: FootballCareer): number => ability(sim, me) / growth(sim, Math.min(exactAge(sim), 25));

const DRILLS: Record<FootballLife['focus'], Record<string, number>> = {
  finishing: { finishing: 1, composure: 0.3 },
  passing: { passing: 1, first_touch: 0.6, positioning: 0.4 },
  pace: { pace: 1, stamina: 0.2 },
  composure: { composure: 1, first_touch: 0.4 },
  engine: { stamina: 1, tackling: 0.5 },
  rest: {},
};
export const ATTITUDES: Record<FootballCareer['attitude'], { label: string; hint: string; learn: number; ceiling: number; load: number }> = {
  graft: { label: 'Graft', hint: 'First in, last out. You get more out of yourself, and you are tired.', learn: 1.6, ceiling: 0.6, load: 2 },
  normal: { label: 'Do the job', hint: 'Train properly, go home.', learn: 1, ceiling: 0, load: 0 },
  coast: { label: 'Coast', hint: 'Fresher legs, more life outside football. It shows in the end.', learn: 0.35, ceiling: -0.9, load: -2 },
};

export function trainSkills(sim: Sim, f: FootballLife, me: FootballCareer, days: number, activeShare: number): void {
  const weeks = days / 7;
  const g = growth(sim, exactAge(sim));
  const attitude = ATTITUDES[me.attitude];
  const drills = DRILLS[f.focus];
  for (const id of skillIds(sim)) {
    const rate = (drills[id] ?? 0) * 0.012 * attitude.learn * activeShare;
    let d = me.drilled[id] ?? 0;
    d = rate > 0 ? 2 + (d - 2) * Math.exp(-rate * weeks) : d * Math.exp(-0.0016 * weeks);
    me.drilled[id] = Math.round(d * 1000) / 1000;
    const target = clamp((me.potentialHidden + attitude.ceiling + (me.bent[id] ?? 0) + d) * g, 1, 20);
    const now = me.skills[id] ?? target;
    me.skills[id] = round2(target + (now - target) * Math.exp(-0.06 * weeks));
  }
}

/** The level the player's matches are played at, on the same scale. */
export function standard(sim: Sim, f: FootballLife): number {
  const age = exactAge(sim);
  if (f.season?.kind === 'league') {
    const club = clubById(sim.state, f.season.own);
    const comp = competitionOf(sim, club);
    if (club && comp) return levelStandard(club.country, club.ladder, comp);
  }
  return youthStandard(f.tier) * (age < 18 ? growth(sim, age) : 1);
}
const youthStandard = (tier: number): number => (tier === 0 ? 8.4 : tier === 1 ? 9.9 : tier === 2 ? 11.4 : 13);

/** What a trial at a rung is judged against (on the grown-up scale). */
export function trialStandard(sim: Sim, tier: number, club: FootballClub): number {
  const comp = competitionOf(sim, club);
  if (tier === 1) return 9.4;
  if (tier === 3 || !comp) return 12.7;
  return levelStandard(club.country, club.ladder, comp) - (tier === 4 ? 0.7 : 0.9);
}

// ---------------------------------------------------------------------------------------------------------------------
// Clubs

export const tierOf = (comp: Competition | undefined): 2 | 4 => (comp && (comp.level === 'professional' || (comp.tier === 1 && comp.level === 'semi_pro')) ? 4 : 2);

/** The season year the leagues are in on this day. */
export function leagueYear(sim: Sim, country: Country): number {
  const y = yearOfDay(sim.state.day);
  const comp = competitionsOf(sim, country, ladderOf(sim), y)[0] ?? competitionsOf(sim, country, 'men', y)[0];
  return comp ? seasonYearAt(comp.seasonMonths, sim.state.day) : y;
}

/** A named club for a rung of the ladder, or undefined when there is none here in this era. */
export function findClub(sim: Sim, tier: number, opts: { not?: string; key: string; at?: number }): FootballClub | undefined {
  const s = sim.state;
  const country = s.country;
  const ladder = ladderOf(sim);
  const world = ensureWorld(sim, country);
  const rng = keyed(sim, `find:${opts.key}:${tier}:${s.day}`);
  if (tier <= 1) {
    const list = (tier === 1 ? world.local[ladder].slice(0, 10) : world.local[ladder].slice(10)).filter((id) => id !== opts.not);
    return world.clubs[rng.pick(list)];
  }
  if (closedLadder(sim)) return undefined;
  ladderAt(sim, country, ladder, leagueYear(sim, country));
  let clubs: FootballClub[];
  if (tier === 3) clubs = clubsWhere(sim, country, ladder, (c) => c.tier <= 3 && (c.tier === 1 || c.level === 'professional'));
  else clubs = clubsWhere(sim, country, ladder, (c) => tierOf(c) === tier);
  clubs = clubs.filter((c) => c.id !== opts.not);
  if (!clubs.length) return undefined;
  // Youngsters sign near home when home has a club with a youth side.
  if (tier === 3) {
    const near = clubs.filter((c) => isHome(country, ladder, c));
    return rng.pick(near.length ? near : clubs);
  }
  // Senior clubs: the best division that would seriously look at this player.
  const at = opts.at;
  if (at !== undefined) {
    const near = clubs.filter((c) => Math.abs(levelStandard(country, ladder, competitionOf(sim, c)!) - at) <= 1.1);
    if (near.length) return rng.pick(near);
    const byGap = [...clubs].sort((x, y) => Math.abs(x.strength - at) - Math.abs(y.strength - at));
    return rng.pick(byGap.slice(0, 5));
  }
  return rng.pick(clubs);
}

/** Give any football life a real club, season and career. Safe to call as often as you like. */
export function ensureFootball(sim: Sim, f: FootballLife): FootballCareer {
  const s = sim.state;
  const me = (f.me ??= newCareer(sim));
  if (f.stopped) return me;
  const world = ensureWorld(sim, s.country);
  const ladder = ladderOf(sim);
  const year = yearOfDay(s.day);
  if (competitionsOf(sim, s.country, ladder, year).length && year >= ladderFrom(s.country, ladder)) ladderAt(sim, s.country, ladder, leagueYear(sim, s.country), f.clubId);
  let club = clubById(s, f.clubId);
  const wantsLeague = f.tier >= 2;
  const fits = club && club.country === s.country && club.ladder === ladder && (club.kind === 'league') === wantsLeague && (f.tier === 3 || !wantsLeague || !club.competitionId || tierOf(competitionOf(sim, club)) === f.tier);
  if (!fits) {
    club = undefined;
    const name = f.club.replace(/ (Academy|Youth|U\d+)$/, '');
    if (f.clubId === undefined && name && !NAMELESS.test(name)) {
      club = clubByName(s, s.country, name);
      if (!club || (club.kind === 'league') !== wantsLeague) {
        const levels = world.ladder[ladder].length - 1;
        const at = competitionsOf(sim, s.country, ladder, world.year[ladder]).filter((c) => (f.tier === 3 ? c.tier === 1 : tierOf(c) === f.tier)).at(f.tier === 4 ? 0 : -1)?.tier;
        club = !wantsLeague ? adoptClub(sim, s.country, ladder, name, 'local') : at && levels > 0 ? adoptClub(sim, s.country, ladder, name, { level: at }) : undefined;
      }
    }
    club ??= findClub(sim, f.tier, { key: 'ensure', at: ability(sim, me) });
    // No such rung in this country and era: the best local side is where it ends.
    if (!club) {
      f.tier = 1;
      club = findClub(sim, 1, { key: 'ensure' })!;
    }
    f.clubId = club.id;
  }
  f.club = clubLabel(sim, f, club!);
  if (!f.season || f.season.own !== club!.id || (f.season.kind === 'league') !== (f.tier === 2 || f.tier === 4)) f.season = seasonFor(sim, f, club!);
  return me;
}

/** Placeholder club names older saves carried ("a professional club", "a pro academy in Queens"). */
export const NAMELESS = /^(a|an|the) |professional club/i;

export const clubLabel = (sim: Sim, f: Pick<FootballLife, 'tier'>, club: FootballClub): string => (f.tier === 3 ? `${club.name} ${academyName(sim)}` : club.name);

export function seasonFor(sim: Sim, f: FootballLife, club: FootballClub, minYear?: number): Season | undefined {
  const age = playerAge(sim);
  if (f.tier === 2 || f.tier === 4) {
    const comp = competitionOf(sim, club);
    if (!comp) return undefined;
    // Same division as before: the table so far stands, only the shirt changes.
    if (f.season?.kind === 'league' && f.season.clubs.includes(club.id) && !minYear) return { ...f.season, own: club.id, cup: undefined, matches: [] };
    return leagueSeason(sim, club, comp, Math.max(minYear ?? 0, leagueYear(sim, club.country)));
  }
  const bracket = ageBracket(age);
  return youthSeason(sim, club, { name: leagueName(sim, f.tier, bracket), bracket, academy: f.tier === 3, minYear });
}

function leagueName(sim: Sim, tier: number, bracket: string): string {
  const senior = bracket === 'Senior';
  const city = { london: ['London County League', 'London Junior League', 'Sunday League'], new_york: ['New York State League', 'Metro Junior League', 'Five Boroughs League'], berlin: ['Landesliga Berlin', 'Berliner Jugendliga', 'Kreisliga Berlin'] }[sim.state.city];
  if (tier === 3) return `${academyName(sim)} League ${bracket}`;
  if (senior) return tier === 1 ? city[0]! : city[2]!;
  return `${city[1]!} ${bracket}, ${tier === 1 ? 'top division' : 'second division'}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Contract

const wholeMoney = (m: Money, day: Day): Money => {
  const major = toMajor(m, day);
  return fromMajor(m.currency, major >= 5 ? Math.round(major) : Math.round(major * 10) / 10, day);
};

export function averageWage(sim: Sim): Money {
  const s = sim.state;
  return sim.economy.convert(sim.economy.averageWeeklyEarnings(s.country, s.day), s.player.money.currency, s.day);
}

/** What a club would pay this player a week. */
export function wageAt(sim: Sim, f: FootballLife, club: FootballClub, tier = f.tier): Money {
  const s = sim.state;
  const age = playerAge(sim);
  const comp = competitionOf(sim, club);
  let share: number;
  if ((tier === 4 || tier === 2) && comp?.level === 'professional') {
    const gap = f.me ? ability(sim, f.me) - levelStandard(club.country, club.ladder, comp) : 0;
    const year = yearOfDay(s.day);
    // Under England's maximum wage nobody earned more than the maximum, however good.
    const capped = year < FOOTBALL_RULES[club.country].maximumWageUntil;
    share = wageShare(club.country, club.ladder, comp.tier, year) * clamp(Math.exp(gap * (gap > 0 && year >= 1992 ? 0.42 : 0.3)), 0.4, capped ? 1 : starCap(year)) * (age < 18 ? 0.35 : age < 21 ? 0.65 : 1);
  } else share = tierPay(sim, tier === 4 ? 2 : tier, age).share * (tier === 4 ? 2 : 1);
  return wholeMoney(multiply(averageWage(sim), share), s.day);
}

export interface Terms {
  years: number;
  mult?: number;
  minutes?: boolean;
  releaseClause?: Money;
  wage?: Money;
  onLoanFrom?: string;
}

/** Put the player on paper at their present club. */
export function signContract(sim: Sim, f: FootballLife, terms: Terms): void {
  const me = ensureFootball(sim, f);
  const club = clubById(sim.state, f.clubId)!;
  const s = sim.state;
  const wage = terms.wage ?? wholeMoney(multiply(wageAt(sim, f, club), terms.mult ?? 1), s.day);
  let until = contractEnd(club.country, s.day, terms.years);
  // A new deal at the same club always runs past the old one.
  if (f.tier === 4 && me.contract?.clubId === club.id) while (until <= me.contract.untilDay) until = addYears(until, 1);
  const comp = competitionOf(sim, club);
  me.contract = {
    clubId: club.id,
    role: f.tier === 3 ? (playerAge(sim) >= 16 ? 'scholar' : 'youth') : f.tier === 4 ? 'first_team' : 'squad',
    weeklyWage: wage,
    fromDay: s.day,
    untilDay: until,
    ...(terms.releaseClause ? { releaseClause: terms.releaseClause } : {}),
    ...(terms.onLoanFrom ? { onLoanFrom: terms.onLoanFrom } : {}),
  };
  me.fullTime = f.tier === 4 && comp?.level === 'professional';
  f.contract = { until, wageMult: terms.mult ?? 1, minutes: terms.minutes ?? false };
}

/** Yearly and on a move: youth money follows age; children's sides pay nothing and need no contract. */
export function refreshYouthPay(sim: Sim, f: FootballLife): void {
  const me = f.me!;
  if (f.tier <= 1) {
    me.contract = undefined;
    me.fullTime = false;
    f.contract = undefined;
    return;
  }
  if (f.tier === 3 || (f.tier === 2 && playerAge(sim) < 18)) signContract(sim, f, { years: 1 });
}

// ---------------------------------------------------------------------------------------------------------------------
// The event stream

const EVENTS_KEPT = 40;

export function sportEvent(sim: Sim, me: FootballCareer, kind: SportEvent['kind'], text: string, extra: Partial<Pick<SportEvent, 'day' | 'clubId' | 'competitionId' | 'value'>> = {}): void {
  const day = extra.day ?? sim.state.day;
  me.events.push({ id: `fb-${day}-${me.events.length}-${kind}`, sportId: 'football', kind, personId: 'player', text, ...extra, day });
  if (me.events.length > EVENTS_KEPT) me.events.splice(0, me.events.length - EVENTS_KEPT);
}
