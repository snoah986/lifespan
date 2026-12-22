/**
 * One season of football: the fixture list, every result in the division, the table and the cup run.
 *
 * - Fixtures are a proper round-robin with dates. Every other match is played out from the two sides' strength;
 *   "our" matches come back through `ownMatch`, so the player's result is the one in the table.
 * - Rolls are keyed to the season and the round. The same season plays out the same way whether the game moves a week
 *   or a year at a time.
 *
 * Pure.
 */
import { addYears, dayFromYmd, yearOfDay, type Day } from '../engine/calendar';
import type { RandomStream } from '../engine/rng';
import { clamp, type Sim } from '../engine/sim';
import type { Country } from '../world/historyTypes';
import { clubById, downFrom, ensureWorld, keyed, ladderAt, pointsRule, upFrom, type Competition } from './footballClubs';
import { FOOTBALL_RULES } from './footballCountries';
import type { FootballClub, Ladder, OwnMatch, PointsRule, Season } from './footballTypes';

const mod = (n: number, m: number) => ((n % m) + m) % m;
/** 0 Sunday … 6 Saturday (day 0 is 1 January 1900, a Monday). */
export const weekday = (day: Day): number => mod(day + 1, 7);
const nextWeekday = (day: Day, wanted: number): Day => day + mod(wanted - weekday(day), 7);

export function poisson(rng: RandomStream, lambda: number): number {
  const limit = Math.exp(-lambda);
  let k = 0;
  let p = rng.next();
  while (p > limit && k < 14) {
    k++;
    p *= rng.next();
  }
  return k;
}

/** First and last match day of a season starting in `year`. */
export function seasonSpan(months: readonly number[], year: number): { from: Day; to: Day } {
  const first = months[0]!;
  const last = months.at(-1)!;
  return { from: dayFromYmd(year, first, 14), to: dayFromYmd(last < first ? year + 1 : year, last, first === 8 ? 12 : 20) };
}

function matchDays(from: Day, to: Day, rounds: number, dow: number): Day[] {
  const weekends: Day[] = [];
  for (let d = nextWeekday(from, dow); d <= to; d += 7) weekends.push(d);
  const n = weekends.length;
  if (rounds <= n) return Array.from({ length: rounds }, (_, i) => weekends[rounds === 1 ? 0 : Math.round((i * (n - 1)) / (rounds - 1))]!);
  const extra = rounds - n;
  const midweek = Array.from({ length: extra }, (_, k) => weekends[Math.min(n - 1, Math.floor(((k + 0.5) * n) / extra))]! + 3);
  return [...new Set([...weekends, ...midweek])].sort((a, b) => a - b);
}

/** Who plays whom in a round: circle method, everybody home and away in turn. */
export function pairings(clubs: readonly string[], round: number): [string, string][] {
  const ring: (string | undefined)[] = clubs.length % 2 ? [...clubs, undefined] : [...clubs];
  const n = ring.length;
  const cycle = Math.floor(round / (n - 1));
  const r = round % (n - 1);
  const out: [string, string][] = [];
  for (let i = 0; i < n / 2; i++) {
    const a = i === 0 ? ring[n - 1] : ring[(r + i) % (n - 1)];
    const b = ring[mod(r - i, n - 1)];
    if (!a || !b) continue;
    const flip = (i === 0 ? r % 2 === 1 : i % 2 === 1) !== (cycle % 2 === 1);
    out.push(flip ? [b, a] : [a, b]);
  }
  return out;
}

export interface OwnFixture {
  round: number;
  day: Day;
  comp: 'league' | 'cup';
  home: boolean;
  opponentId: string;
  note?: string;
}

export function ownFixture(season: Season, round: number): OwnFixture | undefined {
  const day = season.days[round];
  if (day === undefined) return undefined;
  const pair = pairings(season.clubs, round).find((p) => p.includes(season.own));
  if (!pair) return undefined;
  const home = pair[0] === season.own;
  return { round, day, comp: 'league', home, opponentId: home ? pair[1] : pair[0] };
}

/** The next match still to be played: the league round or the cup tie, whichever comes first. */
export function nextFixture(season: Season): OwnFixture | undefined {
  let league: OwnFixture | undefined;
  for (let r = season.scores.length; r < season.days.length && !league; r++) league = ownFixture(season, r);
  const cup = season.cup;
  if (cup && (!league || cup.day < league.day)) return { round: -1, day: cup.day, comp: 'cup', home: cup.home, opponentId: cup.opponentId, note: cupRoundName(season) };
  return league;
}

// ---------------------------------------------------------------------------------------------------------------------
// Setting a season up

const YOUTH_TEAMS = 8;

function draw(sim: Sim, id: string, clubs: readonly string[]): string[] {
  const rng = keyed(sim, `draw:${id}`);
  return clubs.map((c) => ({ c, at: rng.next() })).sort((a, b) => a.at - b.at).map((x) => x.c);
}

/** The first season (by start year) that has not finished by `day`. */
export function seasonYearAt(months: readonly number[], day: Day): number {
  const y = yearOfDay(day);
  return seasonSpan(months, y - 1).to + 12 >= day ? y - 1 : seasonSpan(months, y).to + 12 >= day ? y : y + 1;
}

const YOUTH_MONTHS: Record<Country, number[]> = { UK: [9, 10, 11, 12, 1, 2, 3, 4], DE: [9, 10, 11, 12, 1, 2, 3, 4, 5], US: [3, 4, 5, 6, 7, 8, 9, 10] };

/** A small local or academy league for an age group. */
export function youthSeason(sim: Sim, own: FootballClub, opts: { name: string; bracket: string; academy: boolean; minYear?: number }): Season {
  const world = ensureWorld(sim, own.country);
  const months = YOUTH_MONTHS[own.country];
  const year = Math.max(opts.minYear ?? 0, seasonYearAt(months, sim.state.day));
  const pool = opts.academy
    ? world.ladder[own.ladder].slice(0, 3).flat()
    : world.local[own.ladder].slice(...(world.local[own.ladder].indexOf(own.id) < 10 ? [0, 10] : [10, 20]));
  const id = `${own.country}-${opts.academy ? 'academy' : 'local'}-${opts.bracket}-${year}-${own.id}`;
  const clubs = draw(sim, id, [own.id, ...draw(sim, `${id}-who`, pool.filter((c) => c !== own.id)).slice(0, YOUTH_TEAMS - 1)]);
  const span = seasonSpan(months, year);
  return {
    id,
    kind: opts.academy ? 'academy' : 'youth',
    ladder: own.ladder,
    level: 0,
    name: opts.name,
    startYear: year,
    pointsRule: pointsRule(own.country, year) === 'three' ? 'three' : 'two',
    clubs,
    own: own.id,
    days: matchDays(span.from, span.to, (clubs.length - 1) * 2, 0),
    scores: [],
    matches: [],
    up: 0,
    down: 0,
  };
}

/** The season of the division a senior club plays in. */
export function leagueSeason(sim: Sim, own: FootballClub, comp: Competition, year: number): Season {
  const world = ladderAt(sim, own.country, own.ladder, year, own.id);
  const level = comp.tier;
  const list = world.ladder[own.ladder][level - 1]!;
  const id = `${comp.id}-${year}`;
  const clubs = draw(sim, id, [...list].sort());
  const levels = world.ladder[own.ladder].length - 1;
  const span = seasonSpan(comp.seasonMonths, year);
  const full = clubs.length % 2 ? Math.round((comp.fixturesPerSeason * clubs.length) / (clubs.length - 1)) : comp.fixturesPerSeason;
  const season: Season = {
    id,
    kind: 'league',
    ladder: own.ladder,
    level,
    name: comp.name,
    startYear: year,
    pointsRule: pointsRule(own.country, year),
    clubs,
    own: own.id,
    days: matchDays(span.from, span.to, full, 6),
    scores: [],
    matches: [],
    up: upFrom(own.country, own.ladder, level, year),
    down: downFrom(own.country, own.ladder, level, year, levels),
  };
  const first = cupEntry(own.country, level);
  if (cupExists(own, year)) drawCup(sim, season, first);
  return season;
}

/** Month a season started, for the page: "1998–99" or "1998". */
export function seasonLabel(season: Season): string {
  const last = yearOfDay(season.days.at(-1)!);
  return last === season.startYear ? String(season.startYear) : `${season.startYear}–${String(last).slice(2)}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// The cup

const CUP: Record<Country, { name: string; rounds: { name: string; at: number }[] }> = {
  UK: {
    name: 'National Cup',
    rounds: [
      { name: 'First round', at: 0.33 }, { name: 'Second round', at: 0.42 }, { name: 'Third round', at: 0.53 }, { name: 'Fourth round', at: 0.61 },
      { name: 'Fifth round', at: 0.7 }, { name: 'Quarter-final', at: 0.78 }, { name: 'Semi-final', at: 0.89 }, { name: 'Final', at: 1.04 },
    ],
  },
  DE: { name: 'Pokal', rounds: [{ name: 'First round', at: 0.05 }, { name: 'Second round', at: 0.25 }, { name: 'Round of 16', at: 0.45 }, { name: 'Quarter-final', at: 0.65 }, { name: 'Semi-final', at: 0.85 }, { name: 'Final', at: 1.03 }] },
  US: { name: 'Open Cup', rounds: [{ name: 'First round', at: 0.2 }, { name: 'Second round', at: 0.35 }, { name: 'Round of 16', at: 0.5 }, { name: 'Quarter-final', at: 0.63 }, { name: 'Semi-final', at: 0.78 }, { name: 'Final', at: 1.03 }] },
};

const cupEntry = (country: Country, level: number): number => {
  const [round, levels] = FOOTBALL_RULES[country].cupEntry;
  return level <= levels ? round : 0;
};
const cupExists = (club: FootballClub, year: number): boolean => year >= FOOTBALL_RULES[club.country].cupFrom[club.ladder];

function clubCountry(sim: Sim, season: Season): Country {
  return clubById(sim.state, season.own)?.country ?? sim.state.country;
}

/** Look the round name up from the club id prefix, so the page can call it without a sim. */
export function cupRoundName(season: Season): string {
  const country = (season.own.slice(0, 2).toUpperCase() as Country);
  return season.cup ? CUP[country].rounds[season.cup.round]?.name ?? 'Cup tie' : '';
}

function drawCup(sim: Sim, season: Season, round: number): void {
  const country = clubCountry(sim, season);
  const def = CUP[country];
  const at = def.rounds[round];
  if (!at) {
    season.cup = undefined;
    return;
  }
  const world = ensureWorld(sim, country);
  const rng = keyed(sim, `cup:${season.id}:${season.own}:${round}`);
  const levels = world.ladder[season.ladder].slice(0, -1);
  // The later the round, the more of the big clubs are left.
  const deep = round / (def.rounds.length - 1);
  const level = clamp(Math.floor(Math.pow(rng.next(), 0.6 + deep * 2.4) * Math.min(4, levels.length)), 0, levels.length - 1);
  const pool = levels[level]!.filter((c) => c !== season.own);
  const start = season.days[0]!;
  const end = season.days.at(-1)!;
  season.cup = {
    name: def.name,
    round,
    last: def.rounds.length - 1,
    day: nextWeekday(Math.round(start + (end - start) * at.at), at.at > 1 ? 6 : 3),
    opponentId: rng.pick(pool),
    home: rng.chance(0.5),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Playing it

export interface MatchSetting {
  comp: 'league' | 'cup';
  day: Day;
  round: number;
  home: boolean;
  opponent: FootballClub;
  /** Goals each side would be expected to score without the player's say. */
  expectFor: number;
  expectAgainst: number;
  rng: RandomStream;
}

/** Plays our match: returns the score and the player's part in it. */
export type OwnMatchFn = (at: MatchSetting) => Omit<OwnMatch, 'day' | 'comp' | 'opponent' | 'opponentId' | 'home' | 'won'>;

function expected(home: number, away: number, youth: boolean): [number, number] {
  const gap = clamp((home - away) * (youth ? 0.2 : 0.15), -1.4, 1.4);
  const base = youth ? 1.8 : 1.33;
  return [base * Math.exp(gap / 1.3 + 0.14), base * Math.exp(-gap / 1.3 - 0.08)];
}

function setting(sim: Sim, season: Season, f: OwnFixture): MatchSetting {
  const own = clubById(sim.state, season.own)!;
  const opponent = clubById(sim.state, f.opponentId)!;
  const [h, a] = expected(f.home ? own.strength : opponent.strength, f.home ? opponent.strength : own.strength, season.kind !== 'league');
  return {
    comp: f.comp,
    day: f.day,
    round: f.round,
    home: f.home,
    opponent,
    expectFor: f.home ? h : a,
    expectAgainst: f.home ? a : h,
    rng: keyed(sim, `own:${season.id}:${season.own}:${f.comp}:${f.comp === 'cup' ? season.cup!.round : f.round}`),
  };
}

export const currentSetting = (sim: Sim, season: Season): MatchSetting | undefined => {
  const f = nextFixture(season);
  return f ? setting(sim, season, f) : undefined;
};

/** Play the next match in the diary. Returns our match when it was ours. */
export function playNext(sim: Sim, season: Season, own: OwnMatchFn): OwnMatch | undefined {
  const f = nextFixture(season);
  if (f?.comp === 'cup') {
    const at = setting(sim, season, f);
    const r = own(at);
    const pens = r.gf === r.ga;
    const won = pens ? at.rng.chance(0.5) : r.gf > r.ga;
    const cup = season.cup!;
    const isFinal = cup.round === cup.last;
    const match: OwnMatch = { ...r, day: f.day, comp: 'cup', opponent: at.opponent.name, opponentId: at.opponent.id, home: f.home, won, note: `${cupRoundName(season)}${pens ? `, ${won ? 'won' : 'lost'} on penalties` : ''}${isFinal && won ? ' — winners' : ''}` };
    season.matches.push(match);
    if (won && !isFinal) drawCup(sim, season, cup.round + 1);
    else season.cup = undefined;
    return match;
  }
  const round = season.scores.length;
  const day = season.days[round];
  if (day === undefined) return undefined;
  const rng = keyed(sim, `round:${season.id}:${round}`);
  const world = ensureWorld(sim, clubCountry(sim, season));
  const row: number[] = [];
  let mine: OwnMatch | undefined;
  for (const [home, away] of pairings(season.clubs, round)) {
    const [eh, ea] = expected(world.clubs[home]!.strength, world.clubs[away]!.strength, season.kind !== 'league');
    // Always rolled, so our own score never changes anybody else's.
    let gh = poisson(rng, eh);
    let ga = poisson(rng, ea);
    if (home === season.own || away === season.own) {
      const at = setting(sim, season, { round, day, comp: 'league', home: home === season.own, opponentId: home === season.own ? away : home });
      const r = own(at);
      mine = { ...r, day, comp: 'league', opponent: at.opponent.name, opponentId: at.opponent.id, home: at.home, won: r.gf > r.ga };
      season.matches.push(mine);
      [gh, ga] = at.home ? [r.gf, r.ga] : [r.ga, r.gf];
    }
    row.push(gh, ga);
  }
  season.scores.push(row);
  return mine;
}

/** The day of the next thing on the calendar (a round or a cup tie). */
export function nextDay(season: Season): Day | undefined {
  const round = season.days[season.scores.length];
  const cup = season.cup?.day;
  return round === undefined ? cup : cup === undefined ? round : Math.min(round, cup);
}

export const seasonOver = (season: Season): boolean => nextDay(season) === undefined;

// ---------------------------------------------------------------------------------------------------------------------
// The table

export interface TableRow {
  clubId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
}

function points(rule: PointsRule, gf: number, ga: number): number {
  if (rule === 'six_bonus') return (gf > ga ? 6 : gf === ga ? 3 : 0) + Math.min(3, gf);
  return gf > ga ? (rule === 'three' ? 3 : 2) : gf === ga ? 1 : 0;
}

/** Goal average decided ties until 1976 in England and 1969 in Germany. */
export function tieBreak(season: Season): 'average' | 'difference' {
  const country = season.own.slice(0, 2).toUpperCase() as Country;
  return season.startYear < FOOTBALL_RULES[country].goalAverageUntil ? 'average' : 'difference';
}

export function tableOf(season: Season): TableRow[] {
  const rows = new Map(season.clubs.map((c) => [c, { clubId: c, played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, points: 0 } satisfies TableRow as TableRow]));
  season.scores.forEach((row, round) => {
    pairings(season.clubs, round).forEach(([home, away], i) => {
      const h = row[i * 2]!;
      const a = row[i * 2 + 1]!;
      for (const [club, gf, ga] of [[home, h, a], [away, a, h]] as const) {
        const r = rows.get(club)!;
        r.played++;
        if (gf > ga) r.won++;
        else if (gf === ga) r.drawn++;
        else r.lost++;
        r.goalsFor += gf;
        r.goalsAgainst += ga;
        r.points += points(season.pointsRule, gf, ga);
      }
    });
  });
  const average = tieBreak(season) === 'average';
  const spread = (r: TableRow) => (average ? r.goalsFor / Math.max(1, r.goalsAgainst) : r.goalsFor - r.goalsAgainst);
  return [...rows.values()].sort((a, b) => b.points - a.points || spread(b) - spread(a) || b.goalsFor - a.goalsFor || a.clubId.localeCompare(b.clubId));
}

export const positionOf = (season: Season, club = season.own): number => tableOf(season).findIndex((r) => r.clubId === club) + 1;

/** The neighbour the crowd cares about most: one fixed opponent per club and division. */
export function derbyRival(season: Season): string | undefined {
  const near = (id: string) => {
    let h = 11;
    for (const ch of [id, season.own].sort().join('|')) h = (h * 33 + ch.charCodeAt(0)) >>> 0;
    return h;
  };
  return season.clubs.filter((c) => c !== season.own).sort((a, b) => near(a) - near(b))[0];
}

/** Something hangs on this one: a derby, a late cup round, or a run-in with a place to win or lose. */
export function keyFixture(season: Season, f: OwnFixture): 'derby' | 'cup' | 'run_in' | undefined {
  if (f.comp === 'cup') return season.cup && season.cup.round >= season.cup.last - 2 ? 'cup' : undefined;
  const left = season.days.length - season.scores.length;
  if (left <= 4 && season.scores.length > 4) {
    const table = tableOf(season);
    const at = table.findIndex((r) => r.clubId === season.own);
    const close = (line: number) => {
      const other = table[at < line ? line : line - 1];
      const max = season.pointsRule === 'two' ? 2 : season.pointsRule === 'three' ? 3 : 9;
      return other !== undefined && Math.abs(other.points - table[at]!.points) <= left * max * 0.75;
    };
    if (close(Math.max(1, season.up)) || (season.down > 0 && close(table.length - season.down))) return 'run_in';
  }
  return f.opponentId === derbyRival(season) ? 'derby' : undefined;
}

/** When contracts signed for `years` seasons run out. */
export function contractEnd(country: Country, day: Day, years: number): Day {
  const y = yearOfDay(day);
  const [month, date] = FOOTBALL_RULES[country].contractEnd;
  const end = dayFromYmd(y, month, date);
  return addYears(end > day + 90 ? end : addYears(end, 1), years - 1);
}
