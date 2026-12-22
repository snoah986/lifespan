/**
 * The named clubs and the divisions they play in: UK, US and Germany, men and women, 1945 onwards.
 *
 * - Clubs are invented (footballNames.ts); the structure (which divisions existed, how many games) comes from the
 *   `football` sport pack. A club keeps its name, ground, colours and record once made.
 * - `rollLadder` moves every division on by a year: finishing orders, promotion, relegation and era changes.
 *
 * Pure. Every roll is keyed to the save's seed and the season, so it never moves another random stream.
 */
import { createRng, type RandomStream } from '../engine/rng';
import type { Sim } from '../engine/sim';
import type { GameState } from '../engine/state';
import { cityName, homeCityOf } from '../world/countries';
import type { City, Country } from '../world/historyTypes';
import type { SportPack } from '../contracts/sport';
import { CLUB_SEEDS, LOCAL_PLACES, LOCAL_SUFFIX } from './footballNames';
import type { FootballClub, Ladder, LeagueWorld, PointsRule } from './footballTypes';

export type Competition = SportPack['competitions'][number];

export const footballPack = (sim: Pick<Sim, 'content'>): SportPack | undefined => sim.content.sports.find((p) => p.sportId === 'football');

export const keyed = (sim: { state: GameState }, key: string): RandomStream => createRng(`${sim.state.seed}:football:${key}`, 'events');

/** Roughly normal, mean 0, spread 1. */
export const bell = (rng: RandomStream): number => (rng.next() + rng.next() + rng.next() + rng.next() - 2) * 1.73;

export const ladderOf = (sim: Sim): Ladder => (sim.state.player.sex === 'female' ? 'women' : 'men');

/** The first year there were organised divisions for this ladder. */
export const ladderFrom = (country: Country, ladder: Ladder): number => (ladder === 'men' ? 1945 : country === 'US' ? 1972 : 1971);

/** Every division of a ladder in a season that started in `year`, top first. */
export function competitionsOf(sim: Pick<Sim, 'content'>, country: Country, ladder: Ladder, year: number): Competition[] {
  const prefix = `${country.toLowerCase()}_${ladder === 'men' ? 'm' : 'w'}`;
  return (footballPack(sim)?.competitions ?? [])
    .filter((c) => c.id.startsWith(prefix) && c.from <= year && (c.to === undefined || c.to >= year))
    .sort((a, b) => a.tier - b.tier);
}

/** Leagues whose size is not simply "everyone twice". */
const TEAMS: Record<string, number> = {
  us_m1_nasl: 18, us_m1_apsl: 8, us_m1_mls_early: 12, us_m1_mls: 20, us_m2_a_league: 18, us_m2_usl_first: 12, us_m2_usl: 24,
  us_w1_wusa: 8, us_w1_wps: 7,
};
export const teamsIn = (c: Competition): number => TEAMS[c.id] ?? Math.round(c.fixturesPerSeason / 2) + 1;

/** Divisions that only take clubs from the home region. */
const REGIONAL = /^(uk_m3_south|uk_m5_southern|uk_m6_|de_m1_oberliga|de_m2_amateurliga|de_m2_regionalliga|de_m3_amateurliga|de_m3_oberliga|de_m3_regionalliga|de_m4_|us_m1_asl|us_m2_cosmopolitan|us_m3_|de_w1_berlin|de_w2_landesliga|us_w1_none|us_w1_w_league)/;

export const pointsRule = (country: Country, year: number): PointsRule => {
  if (country === 'UK') return year >= 1981 ? 'three' : 'two';
  if (country === 'DE') return year >= 1995 ? 'three' : 'two';
  return year >= 1968 && year <= 1984 ? 'six_bonus' : year >= 1985 ? 'three' : 'two';
};

/** How good an average side is at a level, on the 1–20 skill scale. */
export function levelStandard(country: Country, ladder: Ladder, comp: Competition): number {
  if (ladder === 'women') return (comp.level === 'professional' ? 15.2 : comp.level === 'semi_pro' ? 13.2 : 11.4) - (comp.tier - 1) * 1.6;
  if (country === 'UK') return [16.6, 15.3, 14.2, 13.3, 12.2, 11][comp.tier - 1] ?? 10.5;
  if (country === 'DE') return comp.id === 'de_m1_oberliga' ? 14 : comp.id === 'de_m2_amateurliga' ? 11.4 : ([16.6, 15.2, 13.6, 11.8][comp.tier - 1] ?? 11) - (comp.level === 'amateur' ? 1.2 : 0);
  return comp.level === 'professional' ? 15 - (comp.tier - 1) * 1.6 : comp.level === 'semi_pro' ? 12.2 : 10.8;
}

/** [clubs up into the level above, clubs down out of this level]. */
function moves(country: Country, ladder: Ladder, tier: number, year: number): number {
  // How many go down from `tier` to `tier + 1` (and the same number come up).
  if (country === 'US') return 0;
  if (ladder === 'women') return 1;
  if (country === 'DE') return tier === 1 ? (year < 1974 ? 2 : 3) : tier === 2 ? (year < 1963 ? 2 : 3) : 2;
  if (tier === 1) return year < 1973 ? 2 : 3;
  if (tier === 2) return year < 1958 ? 1 : year < 1973 ? 2 : 3;
  if (tier === 3) return year < 1958 ? 0 : 4;
  if (tier === 4) return year < 1986 ? 0 : year < 2002 ? 1 : 2;
  return 2;
}
export const upFrom = (country: Country, ladder: Ladder, tier: number, year: number): number => (tier <= 1 ? 0 : moves(country, ladder, tier - 1, year));
export const downFrom = (country: Country, ladder: Ladder, tier: number, year: number, levels: number): number => (tier >= levels ? 0 : moves(country, ladder, tier, year));

const COLOURS = ['#a3262e', '#1f4e8c', '#1c6b45', '#e0b23c', '#f2efe6', '#20242b', '#7a3b8f', '#d46a28', '#5fa8d3', '#6d1f33'];
const GROUNDS: Record<Country, readonly string[]> = {
  UK: ['Priory Lane', 'the Tannery Ground', 'Station Road', 'the Vale', 'Foundry Park', 'Gasworks Lane', 'Mill Road', 'Cemetery End', 'the Recreation Ground', 'Victoria Park', 'Canal Street', 'Church Field', 'Brickfield Road', 'the Old Showground'],
  US: ['Memorial Field', 'Harbor Stadium', 'Union Park', 'Railyard Field', 'Veterans Stadium', 'the Armory Field', 'Lincoln Oval', 'Riverfront Stadium', 'Municipal Stadium', 'Ferry Street Field'],
  DE: ['Stadion am Anger', 'Sportpark am Kanal', 'Stadion an der Mühle', 'Waldstadion', 'Volksstadion', 'Platz an der Brücke', 'Stadion am Güterbahnhof', 'Sportplatz am Ring', 'Lindenstadion', 'Stadion am Hafen'],
};

/** Stable small number from a name, for looks only. */
function hash(name: string): number {
  let h = 7;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return h;
}

export const clubId = (country: Country, name: string): string =>
  `${country.toLowerCase()}-${name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;

function makeClub(country: Country, city: City, ladder: Ladder, kind: FootballClub['kind'], name: string, strength: number): FootballClub {
  const h = hash(name);
  const a = h % COLOURS.length;
  const b = (a + 1 + ((h >>> 8) % (COLOURS.length - 1))) % COLOURS.length;
  return {
    id: clubId(country, name),
    name,
    city,
    country,
    competitionId: '',
    colours: [COLOURS[a]!, COLOURS[b]!],
    ladder,
    kind,
    ground: kind === 'local' ? `${name.split(' ')[0]} ${country === 'DE' ? 'Sportplatz' : country === 'US' ? 'Park Field' : 'Recreation Ground'}` : GROUNDS[country][(h >>> 4) % GROUNDS[country].length]!,
    strength,
    past: [],
  };
}

export const isHome = (country: Country, ladder: Ladder, club: FootballClub): boolean => HOME[country][ladder].has(club.name);
const homeSet = (country: Country, ladder: Ladder) => new Set(CLUB_SEEDS[country][ladder].filter((c) => c.home).map((c) => c.name));
const HOME: Record<Country, Record<Ladder, Set<string>>> = {
  UK: { men: homeSet('UK', 'men'), women: homeSet('UK', 'women') },
  US: { men: homeSet('US', 'men'), women: homeSet('US', 'women') },
  DE: { men: homeSet('DE', 'men'), women: homeSet('DE', 'women') },
};

/** Put clubs (best first) into the year's divisions; whoever does not fit goes in the last list. */
function slice(world: LeagueWorld, country: Country, ladder: Ladder, order: readonly string[], comps: readonly Competition[], keep?: string): string[][] {
  const left = [...order];
  const out: string[][] = [];
  for (const [i, comp] of comps.entries()) {
    const regional = REGIONAL.test(comp.id);
    const level: string[] = [];
    // Regional divisions further down still need clubs from the region: the national ones leave them enough.
    const reserved = comps.slice(i + 1).filter((c) => REGIONAL.test(c.id)).reduce((n, c) => n + teamsIn(c), 0);
    let spare = regional ? Infinity : left.filter((id) => isHome(country, ladder, world.clubs[id]!)).length - reserved;
    for (let k = 0; k < left.length && level.length < teamsIn(comp); ) {
      const club = world.clubs[left[k]!]!;
      const home = isHome(country, ladder, club);
      if (club.id === keep || (regional ? home : !home || spare > 0)) {
        if (home) spare--;
        level.push(...left.splice(k, 1));
      } else k++;
    }
    // The player's club never falls off the edge of the simulated leagues.
    if (i === comps.length - 1 && keep && left.includes(keep)) {
      const dropped = level.pop();
      left.splice(left.indexOf(keep), 1);
      if (dropped) left.unshift(dropped);
      level.push(keep);
    }
    for (const id of level) world.clubs[id]!.competitionId = comp.id;
    out.push(level);
  }
  for (const id of left) world.clubs[id]!.competitionId = '';
  out.push(left);
  return out;
}

/** Years when a country rebuilt its leagues rather than just promoting into them. */
const REBUILT: Record<Country, readonly number[]> = { UK: [], DE: [1963, 1974, 1994], US: [1968, 1985, 1996] };

function buildLadder(sim: Sim, world: LeagueWorld, country: Country, ladder: Ladder, year: number, keep?: string): void {
  const comps = competitionsOf(sim, country, ladder, year);
  const rng = keyed(sim, `ladder:${country}:${ladder}:${year}`);
  const order = CLUB_SEEDS[country][ladder]
    .map((c, i) => ({ id: clubId(country, c.name), at: i + bell(rng) * 3 }))
    .sort((a, b) => a.at - b.at)
    .map((x) => x.id);
  world.ladder[ladder] = slice(world, country, ladder, order, comps, keep);
  world.year[ladder] = year;
  settleStrength(sim, world, country, ladder, comps, 1);
}

/** Each club's strength moves towards its division's standard: `pull` 1 resets it, less keeps some history. */
function settleStrength(sim: Sim, world: LeagueWorld, country: Country, ladder: Ladder, comps: readonly Competition[], pull: number): void {
  comps.forEach((comp, i) => {
    const std = levelStandard(country, ladder, comp);
    const rng = keyed(sim, `strength:${comp.id}:${world.year[ladder]}`);
    for (const id of world.ladder[ladder][i]!) {
      const club = world.clubs[id]!;
      club.strength = Math.round((club.strength + (std - club.strength) * pull + bell(rng) * 0.55) * 100) / 100;
    }
  });
}

/** The country's clubs, made on first use. */
export function ensureWorld(sim: Sim, country: Country = sim.state.country): LeagueWorld {
  const s = sim.state;
  const worlds = (s.footballWorld ??= {});
  const existing = worlds[country];
  if (existing) return existing;
  const city = homeCityOf(country);
  const world: LeagueWorld = { year: { men: 0, women: 0 }, ladder: { men: [], women: [] }, local: { men: [], women: [] }, clubs: {} };
  worlds[country] = world;
  for (const ladder of ['men', 'women'] as const) {
    for (const seed of CLUB_SEEDS[country][ladder]) {
      const club = makeClub(country, city, ladder, 'league', seed.name, 12);
      world.clubs[club.id] = club;
    }
    const rng = keyed(sim, `local:${city}:${ladder}`);
    for (const kind of ['strong', 'park'] as const) {
      const suffixes = LOCAL_SUFFIX[city][kind];
      const start = rng.int(0, suffixes.length - 1);
      LOCAL_PLACES[city].forEach((place, i) => {
        const word = suffixes[(start + i) % suffixes.length]!;
        const base = city === 'berlin' ? `${word} ${place}` : `${place} ${word}`;
        const name = ladder === 'women' ? `${base} ${city === 'berlin' ? 'Frauen' : city === 'new_york' ? 'Women' : 'Ladies'}` : base;
        const club = makeClub(country, city, ladder, 'local', name, (kind === 'strong' ? 9.4 : 7.8) + bell(rng) * 0.5);
        world.clubs[club.id] = club;
        world.local[ladder].push(club.id);
      });
    }
  }
  return world;
}

/** Bring a ladder to `year` (building it if need be). `table` supplies the finishing order of a division we watched. */
export function ladderAt(sim: Sim, country: Country, ladder: Ladder, year: number, keep?: string, table?: { level: number; order: readonly string[] }): LeagueWorld {
  const world = ensureWorld(sim, country);
  if (year < ladderFrom(country, ladder)) return world;
  if (!world.year[ladder] || year - world.year[ladder] > 60) buildLadder(sim, world, country, ladder, year, keep);
  while (world.year[ladder] < year) {
    rollLadder(sim, world, country, ladder, keep, table);
    table = undefined;
  }
  return world;
}

function rollLadder(sim: Sim, world: LeagueWorld, country: Country, ladder: Ladder, keep?: string, table?: { level: number; order: readonly string[] }): void {
  const year = world.year[ladder];
  const comps = competitionsOf(sim, country, ladder, year);
  const levels = world.ladder[ladder].slice(0, comps.length);
  const rest = world.ladder[ladder].slice(comps.length).flat();
  // Finishing orders: the division we watched as it finished, the others from how good each side was.
  const finished = levels.map((ids, i) => {
    if (table && table.level === i + 1) return [...table.order];
    const rng = keyed(sim, `finish:${comps[i]!.id}:${year}`);
    return ids.map((id) => ({ id, at: world.clubs[id]!.strength + bell(rng) * 0.6 })).sort((a, b) => b.at - a.at).map((x) => x.id);
  });
  finished.forEach((ids, i) =>
    ids.forEach((id, pos) => {
      const past = world.clubs[id]!.past;
      past.push([year, i + 1, pos + 1]);
      if (past.length > 8) past.shift();
    }),
  );
  world.year[ladder] = year + 1;
  const next = competitionsOf(sim, country, ladder, year + 1);
  if (REBUILT[country].includes(year + 1) || next.length === 0) {
    buildLadder(sim, world, country, ladder, year + 1, keep);
    return;
  }
  for (let i = 0; i < finished.length - 1; i++) {
    const n = moves(country, ladder, i + 1, year);
    if (!n) continue;
    const up = finished[i + 1]!.slice(0, n);
    const down = finished[i]!.slice(-n);
    finished[i] = [...finished[i]!.slice(0, -n), ...up];
    finished[i + 1] = [...down, ...finished[i + 1]!.slice(n)];
  }
  // Last season's stragglers in the lowest division make way for sides from outside, but not the club we follow.
  if (country !== 'US' && rest.length > 2 && finished.length > 0) {
    const last = finished.length - 1;
    const out = finished[last]!.slice(-2).filter((id) => id !== keep);
    finished[last] = finished[last]!.filter((id) => !out.includes(id));
    rest.splice(Math.min(rest.length, 6), 0, ...out);
    finished[last]!.push(...rest.splice(0, out.length));
  }
  world.ladder[ladder] = slice(world, country, ladder, [...finished.flat(), ...rest], next, keep);
  settleStrength(sim, world, country, ladder, next, 0.4);
}

// ---------------------------------------------------------------------------------------------------------------------
// Lookups

export function clubById(state: GameState, id: string | undefined): FootballClub | undefined {
  if (!id) return undefined;
  for (const world of Object.values(state.footballWorld ?? {})) {
    const club = world?.clubs[id];
    if (club) return club;
  }
  return undefined;
}

export function clubByName(state: GameState, country: Country, name: string): FootballClub | undefined {
  return Object.values(state.footballWorld?.[country]?.clubs ?? {}).find((c) => c.name === name);
}

/** The words of any club named in a line of text, so a headline can keep their capitals. */
export function clubWords(state: GameState, text: string): ReadonlySet<string> {
  const words = new Set<string>();
  for (const world of Object.values(state.footballWorld ?? {})) for (const c of Object.values(world?.clubs ?? {})) if (text.includes(c.name)) for (const w of c.name.split(' ')) words.add(w);
  return words;
}

/** The division a club is in now. */
export function competitionOf(sim: Pick<Sim, 'content'>, club: FootballClub | undefined): Competition | undefined {
  return club && club.competitionId ? footballPack(sim)?.competitions.find((c) => c.id === club.competitionId) : undefined;
}

export const isPaidLevel = (comp: Competition | undefined): boolean => comp?.level === 'professional';

/** Clubs in the divisions that match, best first. */
export function clubsWhere(sim: Sim, country: Country, ladder: Ladder, pick: (comp: Competition) => boolean): FootballClub[] {
  const world = ensureWorld(sim, country);
  const comps = footballPack(sim)?.competitions ?? [];
  return world.ladder[ladder].flat().map((id) => world.clubs[id]!).filter((c) => {
    const comp = c.competitionId ? comps.find((x) => x.id === c.competitionId) : undefined;
    return comp !== undefined && pick(comp);
  });
}

/** Keep a club an older save already named: give it a place among the local sides or in a division. */
export function adoptClub(sim: Sim, country: Country, ladder: Ladder, name: string, kind: 'local' | { level: number }): FootballClub {
  const world = ensureWorld(sim, country);
  const known = clubByName(sim.state, country, name);
  if (known) return known;
  const city = sim.state.city;
  if (kind === 'local') {
    const club = makeClub(country, city, ladder, 'local', name, 8.2);
    const list = world.local[ladder];
    const gone = list.pop();
    if (gone) delete world.clubs[gone];
    list.push(club.id);
    world.clubs[club.id] = club;
    return club;
  }
  const level = world.ladder[ladder][kind.level - 1];
  const club = makeClub(country, city, ladder, 'league', name, 12);
  world.clubs[club.id] = club;
  const replaced = level?.pop();
  if (level && replaced) {
    const old = world.clubs[replaced]!;
    club.strength = old.strength;
    club.competitionId = old.competitionId;
    old.competitionId = '';
    level.push(club.id);
    world.ladder[ladder].at(-1)!.push(replaced);
  }
  return club;
}

export const homeTown = (country: Country): string => cityName(homeCityOf(country));
