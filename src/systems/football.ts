/**
 * Football from U6: a named club, a real fixture list and table, training, matchday choices and scout trials up the
 * ladder (top grassroots → non-league → academy → professional).
 *
 * - Every step plays the fixtures that fell in it (footballSeason.ts) with the player in them (footballMatch.ts). One
 *   of them may stop for a matchday card; its result goes into the same table.
 * - A standout game with enough scouting buzz brings a trial card from a named club. Pay follows age and era: nothing
 *   (kit and lifts) for young children, expenses or a stipend at an academy, part-time wages in senior non-league,
 *   and a professional contract. The contract is the living: football never opens an ordinary job.
 * - Setbacks are real: knocks, longer injuries, missed trials, and the retained list (released, then rebuilding).
 * - Women's football is modelled as it was paid and organised at the time, never as a stat penalty.
 *
 * Pure: no DOM or React. Rolls only while the player is in football, so a life without it rolls exactly as before.
 * Results are keyed to the season; training and trials use `events`, knocks use `health`. Reads visible attributes.
 */
import { athleteJobIsFootball, footballLeads } from './footballPay';
import { roomFor } from './week';
import { careerBeat } from './footballCareer';
import { transferTick, loanEnds, contractExpires } from './footballTransfers';
import { afterMatch, nudgeClub, openingScore, ownMatch, rate, roleOf, scoreLine, type Approach } from './footballMatch';
import { ATTITUDES, ability, averageWage, clubLabel, ensureFootball, findClub, promise, refreshYouthPay, seasonFor, signContract, sportEvent, tierOf, trainSkills, trialStandard, wageAt } from './footballCore';
import { clubById, competitionOf, keyed, ladderAt } from './footballClubs';
import { currentSetting, keyFixture, nextDay, nextFixture, ownFixture, playNext, seasonOver, tableOf, weekday, type OwnFixture } from './footballSeason';
import { SCHOOL_NAMES } from './footballNames';
import { momentGoals, planMoments } from './footballMoments';
import { ageBracket, closedLadder, tierLabel, tierPay, type FootballTier } from './footballWords';
import { retireCard } from './footballAfter';
import type { FootballClub, OwnMatch } from './footballTypes';
import { FAILING_GRADES, streetBar } from '../engine/earlyLife';
import { addCorrespondence, correspondenceKind } from '../engine/desk';
import { log, systemCard } from '../engine/events';
import { formatMoney } from '../engine/money';
import { clamp, isAlive, playerAge, weeklyWage, type Sim } from '../engine/sim';
import type { Card, CardChoice, FixtureStakes, FootballLife } from '../engine/state';
import { schooling } from '../engine/schooling';
import { joinFameLane } from '../paths/fame';
import { inPrison } from '../paths/paths';
import { streetRecoveryDays } from './injuries';

export { ageBracket, ladderNote, tierLabel, tierPay, type FootballTier } from './footballWords';

export type TrainingFocus = FootballLife['focus'];
export type FootballTrialRouteId = 'open_trial' | 'school_coach' | 'referral';

export interface FootballTrialRoute {
  id: FootballTrialRouteId | 'matches' | 'tournaments';
  label: string;
  detail: string;
  available: boolean;
  reason?: string;
}

/** Youngest and oldest ages to join a club. */
export const FOOTBALL_MIN_AGE = 5;
export const FOOTBALL_MAX_JOIN_AGE = 25;
const RETIRE_AGE = 36;
const PRO_RETIRE_AGE = 39;
/** Fatigue at or above this counts like a knock at a trial: you go tired or you miss it. */
export const EXHAUSTED = 80;

type TrainedAttr = keyof FootballLife['progress'];

export const TRAINING: Record<TrainingFocus, { label: string; hint: string; attr?: TrainedAttr; load: number; form: number }> = {
  finishing: { label: 'Finishing', hint: 'Shots after practice. Sharper touch; legs get tired.', attr: 'coordination', load: 3, form: 1.2 },
  passing: { label: 'Passing', hint: 'Wall passes until the wall complains. First touch comes with it.', attr: 'coordination', load: 2, form: 0.9 },
  pace: { label: 'Pace', hint: 'Sprints and hill runs. Faster; more knocks.', attr: 'fitness', load: 4, form: 0.6 },
  composure: { label: 'Composure', hint: 'Pressure drills. Calmer on the ball; less tiring.', attr: 'stressTolerance', load: 2, form: 0.8 },
  engine: { label: 'Engine', hint: 'Laps and box-to-box. More stamina; heavy legs.', attr: 'stamina', load: 5, form: 0.5 },
  rest: { label: 'Rest', hint: 'Recover. Fatigue drops; form slips a little.', load: -6, form: -0.4 },
};

export function football(sim: Sim): FootballLife | undefined {
  const f = sim.state.player.football;
  return f && !f.stopped ? f : undefined;
}

/**
 * The next rung a scout can offer. Children go park → top grassroots → academy (from U9); non-league is the 16+
 * route (and where released academy players drop to). Strong late starters can still earn a professional trial up to 29.
 */
export function nextRung(sim: Sim, tier: FootballTier, age: number): FootballTier | undefined {
  if (closedLadder(sim)) return tier < 1 ? 1 : undefined;
  if (age < 8) return tier < 1 ? 1 : undefined;
  if (age < 16) return tier === 0 ? 1 : tier < 3 ? 3 : undefined;
  if (age < 18) return tier <= 1 ? 2 : tier === 2 ? 3 : undefined;
  if (age <= 23) return tier <= 1 ? 2 : tier < 4 ? 4 : undefined;
  if (age <= 29) {
    if (tier <= 1) return 2;
    const me = football(sim)?.me;
    return tier === 2 && me && ability(sim, me) >= 14.2 ? 4 : undefined;
  }
  return undefined;
}

export function push(f: FootballLife, line: string): void {
  f.recent.push(line);
  if (f.recent.length > 6) f.recent.splice(0, f.recent.length - 6);
}

/** The school sports record follows the club, so scholarships and the pro door respond. */
function syncSchoolSport(sim: Sim, f: FootballLife): void {
  const sc = schooling(sim);
  const level = f.tier >= 4 ? 5 : f.tier === 3 ? 4 : f.tier >= 1 ? 3 : f.doubleUp ? 2 : 1;
  const rec = (sc.sports.football ??= { level: 0, seasons: 0 });
  rec.level = Math.max(rec.level, level);
}

// ---------------------------------------------------------------------------------------------------------------------
// Player actions

export function canJoinFootball(sim: Sim): string | undefined {
  const age = playerAge(sim);
  if (football(sim)) return 'Already at a club.';
  if (age < FOOTBALL_MIN_AGE) return `Clubs start at U6. You are ${age}.`;
  if (age > FOOTBALL_MAX_JOIN_AGE) return 'Too late to start; Sunday league is a pub, not a pathway.';
  if (inPrison(sim)) return 'Not from a cell.';
  return roomFor(sim, 'football');
}

export function joinFootball(sim: Sim): string | undefined {
  if (canJoinFootball(sim)) return undefined;
  const s = sim.state;
  const before = s.player.football;
  const f: FootballLife = {
    tier: 0,
    club: '',
    joinedDay: s.day,
    focus: 'finishing',
    doubleUp: false,
    form: 50,
    fatigue: 10,
    outDays: 0,
    buzz: 0,
    apps: before?.apps ?? 0,
    goals: before?.goals ?? 0,
    standouts: before?.standouts ?? 0,
    trials: before?.trials ?? 0,
    trialsMissed: before?.trialsMissed ?? 0,
    releases: before?.releases ?? 0,
    progress: {},
    recent: [],
    ...(before?.me ? { me: { ...before.me, contract: undefined, fullTime: false, story: undefined } } : {}),
  };
  s.player.football = f;
  ensureFootball(sim, f);
  syncSchoolSport(sim, f);
  const age = playerAge(sim);
  push(f, `Signed for ${f.club} (${ageBracket(age)}).`);
  log(sim, { kind: 'milestone', title: 'Joined a football club', text: `${f.club}, ${ageBracket(age)}. Training on Tuesdays, games at the weekend.`, significance: 2, eventId: 'football_join' });
  return `You're in: ${f.club}, ${ageBracket(age)}. Pick a training focus.`;
}

export function setTrainingFocus(sim: Sim, focus: TrainingFocus): string | undefined {
  const f = football(sim);
  if (!f || !TRAINING[focus]) return undefined;
  f.focus = focus;
  return `${TRAINING[focus].label}: ${TRAINING[focus].hint}`;
}

export function setAttitude(sim: Sim, attitude: keyof typeof ATTITUDES): string | undefined {
  const f = football(sim);
  if (!f || !ATTITUDES[attitude]) return undefined;
  ensureFootball(sim, f).attitude = attitude;
  return `${ATTITUDES[attitude].label}: ${ATTITUDES[attitude].hint}`;
}

/** Children try everything. From 18 the club has you down as one thing. */
export function setPosition(sim: Sim, id: string): string | undefined {
  const f = football(sim);
  const pos = sim.content.sports.find((p) => p.sportId === 'football')?.positions.find((p) => p.id === id);
  if (!f || !pos || positionLocked(sim)) return undefined;
  ensureFootball(sim, f).positionId = id;
  return `${pos.label}. The coach writes it on the back of his hand.`;
}
export const positionLocked = (sim: Sim): string | undefined => (playerAge(sim) >= 18 && (football(sim)?.tier ?? 0) >= 2 ? 'Settled: at this level the club picks the position.' : undefined);

/** Whether school and cup fixtures are open to the player (in school, old enough for a school team). */
export function schoolFixturesOpen(sim: Sim): boolean {
  const st = sim.state.player.education.stage;
  return playerAge(sim) >= 7 && (st === 'primary' || st === 'secondary' || st === 'sixth_form');
}

export function setDoubleUp(sim: Sim, on: boolean): string | undefined {
  const f = football(sim);
  if (!f) return undefined;
  if (on && !schoolFixturesOpen(sim)) return 'No school team to play for right now.';
  f.doubleUp = on;
  syncSchoolSport(sim, f);
  return on ? 'Club and school: more games, more eyes on you, heavier legs.' : 'Club only. Fresher legs, fewer scouts.';
}

export function leaveFootball(sim: Sim, reason = 'Hung up the boots.'): string | undefined {
  const f = football(sim);
  if (!f) return undefined;
  if (f.season && f.season.matches.some((m) => m.rating !== undefined)) recordSeason(sim, f);
  f.stopped = { day: sim.state.day, reason };
  f.matchday = undefined;
  f.offer = undefined;
  f.season = undefined;
  if (f.me) {
    f.me.contract = undefined;
    f.me.fullTime = false;
    f.me.story = undefined;
    sportEvent(sim, f.me, 'retired', `${reason} ${f.apps} games, ${f.goals} goals.`);
  }
  // An older save may still hold the office-style athlete job football used to open.
  if (sim.state.player.job?.careerId === 'athlete' && athleteJobIsFootball(sim.state)) sim.state.player.job = undefined;
  log(sim, { kind: 'milestone', title: 'Stopped playing', text: `${reason} ${f.apps} games, ${f.goals} goals.`, significance: 2, eventId: 'football_stop' });
  return `${reason} ${f.apps} games, ${f.goals} goals.`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Simulation

/** Moved abroad since the last match: the old contract ends at the border and a local side takes you in. */
function settleAbroad(sim: Sim, f: FootballLife): void {
  const club = clubById(sim.state, f.clubId);
  if (!club || club.country === sim.state.country) return;
  const me = f.me!;
  const from = f.club;
  me.contract = undefined;
  me.fullTime = false;
  me.story = undefined;
  f.contract = undefined;
  f.season = undefined;
  f.matchday = undefined;
  if (f.tier === 3) f.tier = 1;
  const next = findClub(sim, f.tier, { key: 'abroad', at: promise(sim, me) }) ?? findClub(sim, 1, { key: 'abroad' })!;
  if (next.kind === 'local' && f.tier > 1) f.tier = 1;
  f.clubId = next.id;
  ensureFootball(sim, f);
  if (f.tier >= 2) signContract(sim, f, { years: 1 });
  me.transfers.push({ day: sim.state.day, from, to: f.club, kind: 'free' });
  log(sim, { kind: 'milestone', title: `Signed for ${f.club}`, text: `${from} is a flight away now. ${f.club} find you a peg.`, significance: 2, eventId: 'football_abroad' });
}

/** Advance football over a step. Returns any cards (matchday, a knock, a trial, a bid). */
export function tickFootball(sim: Sim, days: number): Card[] {
  const f = football(sim);
  if (!f || inPrison(sim)) return [];
  const s = sim.state;
  const age = playerAge(sim);
  if (age >= (f.tier === 4 ? PRO_RETIRE_AGE : RETIRE_AGE)) {
    const pro = f.tier === 4;
    leaveFootball(sim, 'Retired: the knees voted first.');
    return pro ? [retireCard(sim, f)] : [];
  }
  if (f.me) settleAbroad(sim, f);
  const me = ensureFootball(sim, f);
  // Serious street injuries take the player out of matches and training for the saved recovery window.
  f.outDays = Math.max(f.outDays, streetRecoveryDays(sim));
  if (f.doubleUp && !schoolFixturesOpen(sim)) f.doubleUp = false;

  const from = s.day - days;
  const weeks = days / 7;
  const fitFrom = from + f.outDays;
  const outWeeks = Math.min(weeks, f.outDays / 7);
  f.outDays = Math.max(0, f.outDays - days);
  const active = weeks - outWeeks;
  const cards: Card[] = [];
  const t = TRAINING[f.focus];

  // Training and recovery.
  // Fatigue settles towards where the week's load meets recovery (~25 on finishing, ~55 on engine while doubling
  // up, 0 on rest or when injured), exponentially, so a term-long step lands in the same place as 17 weekly ones.
  const load = active > 0 ? Math.max(f.focus === 'rest' ? -6 : 0.5, t.load + ATTITUDES[me.attitude].load + (f.doubleUp ? 1.5 : 0)) * (active / weeks) : 0;
  const settle = Math.exp(-0.12 * weeks);
  const fatigueTarget = clamp(load / 0.12, 0, 100);
  f.fatigue = clamp(fatigueTarget + (f.fatigue - fatigueTarget) * settle, 0, 100);
  if (t.attr && active > 0) {
    const youngBoost = age < 16 ? 1.2 : age > 26 ? 0.6 : 1;
    const gain = active * 0.03 * youngBoost * (f.tier >= 3 ? 1.25 : 1) * (me.attitude === 'coast' ? 0.5 : 1);
    const banked = (f.progress[t.attr] ?? 0) + gain;
    const whole = Math.floor(banked);
    f.progress[t.attr] = banked - whole;
    if (whole > 0) s.player.attributes[t.attr] = clamp(s.player.attributes[t.attr] + whole, 1, 20);
  }
  trainSkills(sim, f, me, days, weeks > 0 ? active / weeks : 0);
  if (f.tier >= 2 && active > 0) nudgeClub(f, { trust: (me.attitude === 'graft' ? 0.12 : me.attitude === 'coast' ? -0.2 : 0) * active });
  if (me.attitude === 'graft' && active > 0) s.player.stress = clamp(s.player.stress + active * 0.04, 0, 100);
  // Schoolwork pays for the extra fixtures and heavy weeks.
  const sc = s.player.schooling;
  if (sc && schoolFixturesOpen(sim) && active > 0) {
    const pressure = (f.doubleUp ? 0.12 : 0) + (f.focus === 'rest' ? 0 : 0.04) + (me.attitude === 'graft' ? 0.03 : 0);
    sc.grades = clamp(sc.grades - pressure * active, 0, 100);
    if (f.doubleUp) s.player.stress = clamp(s.player.stress + active * 0.15, 0, 100);
  }

  // The fixtures that fell in this step: ours, and everybody else's.
  const feature = playUpTo(sim, f, s.day, from, fitFrom);

  // Knocks: fatigue, doubling up and hard sessions raise the odds.
  if (active > 0 && f.outDays === 0) {
    const perWeek = 0.003 + (f.fatigue / 100) * 0.012 + (f.doubleUp ? 0.003 : 0) + (f.focus === 'pace' || f.focus === 'engine' ? 0.0015 : 0);
    if (sim.rng.health.chance(1 - Math.pow(1 - perWeek, active))) cards.push(...knock(sim, f, false));
  }

  if (feature.played) {
    // Scouts watch ordinary weekends too: a big game with the buzz already up brings a trial without a matchday card.
    if (feature.best >= 8.4 && f.buzz >= 45 && f.tier !== 4 && !(f.tier === 2 && feature.best < 8.8)) {
      const trial = offerTrial(sim, f);
      if (trial) cards.push(trial);
    }
  }
  if (feature.fixture && !f.offer && f.outDays === 0 && !cards.length) cards.push(matchdayCard(sim, f, feature.fixture));

  f.buzz = clamp(f.buzz * Math.pow(0.97, weeks), 0, 100);
  // Form drifts back towards a level set by the training focus; injuries knock it down.
  const formTarget = 50 + t.form * 6 - (outWeeks > 0 ? 10 : 0) + ((f.mood ?? 60) - 60) / 8;
  f.form = clamp(formTarget + (f.form - formTarget) * Math.exp(-0.08 * weeks), 0, 100);

  if (f.season && seasonOver(f.season)) cards.push(...endSeason(sim, f));
  // Contracts, bids, slumps, rivals and being dropped: one thing at a time, now and then.
  if (!cards.length && !f.stopped) {
    const expiry = contractExpires(sim, f);
    const next = expiry ?? transferTick(sim, f, days) ?? careerBeat(sim, f, days);
    if (next) cards.push(next);
  }
  if (!f.stopped) settleMainCareer(sim, f);
  return cards;
}

/** Main job or side job: whichever pays more, decided once a step so every page agrees. */
function settleMainCareer(sim: Sim, f: FootballLife): void {
  const me = f.me!;
  const main = footballLeads(sim.state, weeklyWage(sim));
  if (main === me.isMainCareer) return;
  me.isMainCareer = main;
  me.mainSinceDay = main ? sim.state.day : undefined;
  // Only worth a line when there are two jobs to compare.
  if (!sim.state.player.job) return;
  log(sim, {
    kind: 'milestone', significance: 3, eventId: 'football_main_career',
    title: main ? 'Football pays more now' : 'The day job pays more now',
    text: main ? `The envelope from ${f.club} is thicker than the one from work. When people ask what you do, you say football.` : `Work pays more than ${f.club} do. When people ask what you do, football comes second.`,
  });
}

/** Play everything due by `day`. The last of our own matches may be left for a card. */
function playUpTo(sim: Sim, f: FootballLife, day: number, from: number, fitFrom: number): { played: number; best: number; fixture?: OwnFixture } {
  const s = sim.state;
  const age = playerAge(sim);
  let best = 0;
  let played = 0;
  let fixture: OwnFixture | undefined;
  // A card that never got its answer: the game went ahead without the drama.
  if (f.matchday) f.matchday = undefined;
  const season = f.season;
  if (season) {
    for (let due = nextDay(season); due !== undefined && due <= day; due = nextDay(season)) {
      const next = nextFixture(season);
      if (next && next.day <= day && next.day >= fitFrom && !f.offer && lastBefore(f, next, day)) {
        const key = keyFixture(season, next);
        const senior = age >= 18;
        const often = !senior ? (age < 13 ? 1 : 0.5) : f.tier >= 2 ? (key ? 0.75 : 0.04) : key ? 0.3 : 0.02;
        if (keyed(sim, `feature:${season.id}:${next.day}`).chance(often)) {
          fixture = next;
          break;
        }
      }
      const m = playNext(sim, season, ownMatch(sim, f, due >= fitFrom));
      if (m?.rating !== undefined) {
        played++;
        best = Math.max(best, m.rating);
        afterMatch(sim, f, m, { form: 0.9, buzz: 1.6, trust: 1 });
      }
    }
  }
  // School matches: midweek, against named schools, on top of the club.
  if (f.doubleUp && season) {
    for (let d = Math.floor(Math.max(from + 1, fitFrom)); d <= day; d++) {
      if (weekday(d) !== 3) continue;
      const rng = keyed(sim, `school:${d}`);
      if (!rng.chance(0.35)) continue;
      const rating = rate(sim, f, rng, 1);
      const gf = Math.max(0, Math.round((rating - 5.2) * 0.9 + rng.next() * 1.6 - 0.4));
      const ga = rng.int(0, 3);
      const goals = Array.from({ length: gf }).filter(() => rng.chance(0.33)).length;
      const m: OwnMatch = { day: d, comp: 'school', opponent: rng.pick(SCHOOL_NAMES[s.city]), home: rng.chance(0.5), gf, ga, rating: Math.round(rating * 10) / 10, goals, assists: 0, won: gf > ga };
      season.matches.push(m);
      season.matches.sort((a, b) => a.day - b.day);
      played++;
      best = Math.max(best, m.rating!);
      afterMatch(sim, f, m, { form: 0.7, buzz: 2.2, trust: 0 });
    }
  }
  return { played, best, fixture };
}

/** No other match of ours falls between this one and `day`. */
function lastBefore(f: FootballLife, next: OwnFixture, day: number): boolean {
  const season = f.season!;
  if (next.comp === 'league' && season.cup && season.cup.day <= day) return false;
  for (let r = next.comp === 'cup' ? season.scores.length : next.round + 1; r < season.days.length && season.days[r]! <= day; r++) if (ownFixture(season, r)) return false;
  return true;
}

/** Close the book on a season: the line in your record, and what the club won or lost. */
function recordSeason(sim: Sim, f: FootballLife): ReturnType<typeof tableOf> {
  const season = f.season!;
  const me = f.me!;
  const table = tableOf(season);
  const position = table.findIndex((r) => r.clubId === season.own) + 1;
  const done = season.scores.length === season.days.length;
  const played = season.matches.filter((m) => m.rating !== undefined);
  const outcome = !done ? undefined : position === 1 ? 'champions' : position <= season.up ? 'promoted' : season.down && position > table.length - season.down ? 'relegated' : undefined;
  me.seasons.push({
    year: season.startYear, club: f.club, clubId: season.own, league: season.name, position, of: table.length,
    apps: played.length, goals: played.reduce((n, m) => n + (m.goals ?? 0), 0), ...(outcome ? { outcome } : {}),
  });
  if (me.seasons.length > 40) me.seasons.shift();
  return table;
}

function endSeason(sim: Sim, f: FootballLife): Card[] {
  const season = f.season!;
  const me = f.me!;
  const table = recordSeason(sim, f);
  const record = me.seasons.at(-1)!;
  const club = clubById(sim.state, season.own)!;
  const senior = season.kind === 'league';
  if (record.outcome) {
    const word = record.outcome === 'champions' ? `Champions: ${f.club}` : record.outcome === 'promoted' ? `Promoted with ${f.club}` : `Relegated with ${f.club}`;
    const text = `${record.league}, ${ordinalPlace(record.position)} of ${record.of}. You played ${record.apps}, scored ${record.goals}.`;
    sportEvent(sim, me, record.outcome === 'relegated' ? 'loss' : 'trophy', `${word}. ${text}`, { clubId: club.id });
    log(sim, { kind: 'milestone', title: word, text, significance: senior ? 3 : 1, eventId: 'football_season' });
    nudgeClub(f, { mood: record.outcome === 'relegated' ? -8 : 8 });
  }
  push(f, `${season.startYear}: ${ordinalPlace(record.position)} of ${record.of}`);
  const next = season.startYear + 1;
  if (club.competitionId || senior) {
    const before = competitionOf(sim, club);
    ladderAt(sim, club.country, club.ladder, next, club.id, senior ? { level: season.level, order: table.map((r) => r.clubId) } : undefined);
    const after = competitionOf(sim, club);
    if (senior && after && before) {
      const tier = tierOf(after);
      f.tier = tier;
      const paid = after.level === 'professional';
      if (me.contract && (paid !== (before.level === 'professional') || after.tier < before.tier)) {
        // A new division is a new wage: up with the club, or part-time when the league stops paying.
        me.contract.weeklyWage = wageAt(sim, f, club);
        const was = me.fullTime;
        me.fullTime = tier === 4 && paid;
        if (was && !me.fullTime) log(sim, { kind: 'event', title: 'Part-time football', text: `${f.club} cannot pay full-time wages at this level. Your contract says so now.`, significance: 3, eventId: 'football_part_time' });
        else if (!was && me.fullTime) becomePro(sim, f);
      }
    }
  }
  const back = loanEnds(sim, f);
  me.lastResults = season.matches.slice(-6);
  f.season = undefined;
  f.season = seasonFor(sim, f, clubById(sim.state, f.clubId)!, next);
  if (f.tier <= 1 || f.tier === 3) f.club = clubLabel(sim, f, clubById(sim.state, f.clubId)!);
  return back ? [back] : [];
}

export const ordinalPlace = (n: number): string => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

const weeksOf = (days: number): string => (Math.round(days / 7) <= 1 ? 'a week' : `${Math.round(days / 7)} weeks`);

function knock(sim: Sim, f: FootballLife, inGame: boolean): Card[] {
  const rng = sim.rng.health;
  const serious = rng.chance(inGame ? 0.3 : 0.15);
  const days = serious ? rng.int(42, 120) : rng.int(7, 21);
  f.outDays = Math.max(f.outDays, days);
  f.form = clamp(f.form - (serious ? 12 : 4), 0, 100);
  const p = sim.state.player;
  if (serious) p.health = clamp(p.health - 2, 0, 100);
  const what = serious ? rng.pick(['a torn hamstring', 'a broken wrist', 'ankle ligaments', 'a stress fracture']) : rng.pick(['a dead leg', 'a tight hamstring', 'a rolled ankle', 'a whack on the shin']);
  if (f.me) sportEvent(sim, f.me, 'injury', `Out for about ${weeksOf(days)} with ${what}.`, { clubId: f.clubId, value: days });
  const weeks = Math.round(days / 7);
  push(f, `Out: ${what} (${weeks} wk)`);
  if (!serious) return [];
  return [systemCard(sim, 'football_injury', { title: 'Injured', body: `${what[0]!.toUpperCase()}${what.slice(1)}. Out for about ${weeksOf(days)}. The team plays on without you.`, category: 'health', interrupt: 'danger', significance: 2 })];
}

function matchdayCard(sim: Sim, f: FootballLife, next: OwnFixture): Card {
  const season = f.season!;
  const at = currentSetting(sim, season)!;
  const rng = keyed(sim, `card:${season.id}:${season.own}:${next.day}`);
  const opponent = at.opponent.name;
  const key = keyFixture(season, next);
  const comp = next.comp;
  const age = playerAge(sim);
  const what = comp === 'cup' ? `${season.cup!.name}, ${next.note!.toLowerCase()}` : season.name;
  const where = next.home ? 'at home' : `away at ${at.opponent.ground}`;
  if (!key && rng.chance(0.2)) {
    f.matchday = { opponent, comp, knock: true, score: [0, 0] };
    return systemCard(sim, 'football_matchday', {
      title: `Matchday: ${opponent}`,
      body: `${what}, ${where}. Twenty minutes in, a late tackle. It hurts. The coach looks over.`,
      category: 'leisure',
      interrupt: 'people',
      choices: [
        { id: 'play_through', label: 'Play through it', hint: 'Stay on. Big chance to impress, or make it worse.', tags: ['+Scout buzz', '+Injury risk'] },
        { id: 'sub_off', label: 'Ask to come off', hint: 'Lose the moment. Keep the season.', tags: ['-Form', 'Season safe'] },
      ],
    });
  }
  // How the game stands when it comes to you, and what is riding on it.
  const minute = key ? 60 : 45;
  const score = openingScore({ ...at, rng }, minute);
  const scenario = score[0] > score[1] ? 'leading' : score[0] < score[1] ? 'chasing' : 'level';
  const stakes: FixtureStakes = key === 'derby' ? 'derby' : key === 'cup' ? 'cup' : f.tier === 4 && key ? 'big_stage' : comp === 'cup' ? 'cup' : 'league';
  f.matchday = { opponent, comp, knock: false, stakes, scenario, score, ...(key ? { key, moments: { plan: planMoments(sim, f, key, `${season.id}:${next.day}`), results: [] } } : {}) };
  const stands = `${score[0]}–${score[1]}`;
  const moment = scenario === 'leading' ? `${stands} up ${key ? 'with half an hour to go' : 'at half-time'}.` : scenario === 'chasing' ? `${stands} down ${key ? 'with half an hour to go' : 'at half-time'}.` : `${stands} ${key ? 'on the hour' : 'at half-time'}, and the game is opening up.`;
  const crowd =
    key === 'derby' ? 'The one everybody has been talking about all week.'
    : key === 'run_in' ? `The table is tight and there are ${season.days.length - season.scores.length} left to play.`
    : key === 'cup' ? 'One of these sides goes home tonight and stays there.'
    : f.buzz >= 30 ? 'Someone with a notebook is on the touchline.'
    : age < 16 ? 'Cold morning, half-time oranges, parents shouting.' : 'A thin crowd, a decent pitch, a tannoy nobody can follow.';
  const third: CardChoice =
    scenario === 'leading'
      ? { id: 'sit_deep', label: 'Protect the lead', hint: 'Sit deep, kill the clock. The manager loves it; the scouts yawn.', tags: ['+Manager trust', '-Scout buzz', 'Late-goal risk'] }
      : scenario === 'level' && key
        ? { id: 'set_piece', label: 'Play for the big moment', hint: 'Wait for the free kick, the corner, the one chance. Hero or villain.', tags: ['++Buzz if it lands', '-Dressing room if not'] }
        : { id: 'press_high', label: 'Press high', hint: 'Win it back in their half. Chances come; so do cramp and late tackles.', tags: ['+Win chance', '+Fatigue', '+Knock risk'] };
  return systemCard(sim, 'football_matchday', {
    title: `${key === 'derby' ? 'Derby' : 'Matchday'}: ${f.club} v ${opponent}`,
    body: `${what}, ${where}. ${crowd} ${moment}`,
    category: 'leisure',
    interrupt: 'people',
    choices: [
      ...(key ? [{ id: 'moments', label: 'Take the big moments yourself', hint: `${f.matchday.moments!.plan.length} chances fall to you. Draw them yourself.`, tags: ['On your boots', '++Buzz if they land'] }, { id: 'moments_auto', label: 'Trust your feet', hint: 'The same chances, decided by your ability. Nothing to play.', tags: ['On your ability', '++Buzz if they land'] }] : []),
      { id: 'teamplay', label: 'Play for the team', hint: 'Pass, press, track back. Solid game, coach trusts you.', tags: ['+Form', '+Manager trust'] },
      { id: 'spotlight', label: 'Go for the stats', hint: 'Shoot on sight. Highlight reel or a howler.', tags: ['+Scout buzz', '+Howler risk', '-Dressing room'] },
      third,
    ],
  });
}

/** Trial odds: what you look like becoming, form and freshness, against the club that is watching. */
function trialChance(sim: Sim, f: FootballLife, to: FootballTier, club: FootballClub, hurt: boolean): number {
  const gap = promise(sim, f.me!) - trialStandard(sim, to, club);
  const x = gap * 1.1 - 0.35 + (f.form - 50) / 45 - f.fatigue / 160 - (hurt ? 0.9 : 0) - (to === 4 ? 0.5 : 0);
  return clamp(1 / (1 + Math.exp(-x)), 0.03, 0.88);
}

function trialEstimate(sim: Sim, f: FootballLife, to: FootballTier, club: FootballClub, hurt: boolean): string {
  // This is a noisy read of recent form and condition. In particular, it never reads the hidden potential field.
  const visibleRead = ability(sim, f.me!) + (f.form - 50) / 12 - f.fatigue / 24 - (hurt ? 1.5 : 0);
  const noise = keyed(sim, `trial-estimate:${f.trials}:${sim.state.day}:${club.id}`).int(-3, 3);
  const gap = visibleRead + noise - trialStandard(sim, to, club);
  return gap >= 1.5 ? 'Looks promising' : gap >= -1.5 ? 'Could go either way' : 'Looks a long shot';
}

function offerTrial(
  sim: Sim,
  f: FootballLife,
  request?: { id: FootballTrialRouteId; label: string; target: 1 | 2 | 3 | 4; person?: string },
): Card | undefined {
  const age = playerAge(sim);
  const me = f.me!;
  const next = nextRung(sim, f.tier, age);
  if (next === undefined || f.offer || (f.nextTrialDay !== undefined && sim.state.day < f.nextTrialDay)) return undefined;
  // Scouts ask around: a caution or a name the police know closes the door until it cools.
  if (streetBar(sim)) return undefined;
  const rng = sim.rng.events;
  // A big buzz can skip a rung: straight from the park to an academy, while the player is young.
  const to = request?.target ?? (f.tier === 0 && age >= 8 && age < 14 && f.buzz >= 70 && rng.chance(0.35) ? 3 : next) as 1 | 2 | 3 | 4;
  const club = findClub(sim, to, { key: `trial:${request?.id ?? 'match'}`, not: f.clubId, at: promise(sim, me) + (to === 4 ? 0.4 : 0) });
  if (!club) return undefined;
  // Nobody from a professional club drives out for a player they cannot use.
  if (to === 4 && promise(sim, me) < trialStandard(sim, to, club) - 0.8) return undefined;
  f.offer = { tier: to, club: clubLabel(sim, { tier: to }, club), clubId: club.id };
  f.trials++;
  f.nextTrialDay = sim.state.day + 120;
  const pay = tierPay(sim, to, age);
  // The trial is next week, and next week is a long time in football.
  const lateKnock = f.outDays === 0 && sim.rng.health.chance(0.12);
  if (lateKnock) f.outDays = sim.rng.health.int(7, 14);
  const spent = f.fatigue >= EXHAUSTED;
  const hurt = f.outDays > 0 || spent;
  const estimate = trialEstimate(sim, f, to, club, hurt);
  const comp = competitionOf(sim, club);
  return systemCard(sim, 'football_trial', {
    title: `Scout trial: ${f.offer.club}`,
    body: `${request?.person ? `${request.person} put your name forward. ` : ''}${request ? `${request.label}: ` : ''}${f.offer.club}${to === 1 ? '' : comp ? ` (${to === 3 ? `their first team is in the ${comp.name}` : comp.name})` : ''} want a look at you. ${pay.line}.${lateKnock ? ' Then you turn an ankle in training on Thursday.' : f.outDays > 0 ? ' You are still carrying a knock.' : spent ? ' You are running on empty: too many games, not enough sleep.' : ''}`,
    category: 'leisure',
    interrupt: 'people',
    choices: hurt
      ? [
          { id: 'go_hurt', label: f.outDays > 0 ? 'Go anyway, strapped up' : 'Go anyway, tired', hint: `${estimate}. Going hurt or exhausted can make it worse.`, tags: ['-Trial chance', '+Knock risk'] },
          { id: 'miss', label: 'Miss it', hint: 'They might not call back.', tags: ['-Scout buzz', '+Rest'] },
        ]
      : [
          { id: 'go', label: 'Go to the trial', hint: `${estimate}. Scouts can get it wrong.`, tags: ['Step up a level'] },
          { id: 'stay', label: `Stay at ${f.club}`, hint: 'No pressure. The buzz fades.', tags: ['-Scout buzz', '+Social'] },
        ],
  });
}

function trialBlock(sim: Sim, f: FootballLife): string | undefined {
  if (f.stopped) return 'Your playing career has stopped.';
  if (f.offer) return 'You already have a trial to answer.';
  if (f.nextTrialDay !== undefined && sim.state.day < f.nextTrialDay) return `Give it a little time. The next trial door opens in about ${Math.ceil((f.nextTrialDay - sim.state.day) / 30)} months.`;
  if (streetBar(sim)) return `The club will not put your name forward yet: ${streetBar(sim)!.split(': ')[1] ?? 'something needs to cool down first'}.`;
  if (f.fatigue >= EXHAUSTED) return 'You are running on empty. Rest a week before asking for a trial.';
  return undefined;
}

function knownFootballReferrer(sim: Sim): { id: string; name: string; relationship: number } | undefined {
  const person = Object.values(sim.state.npcs).find((npc) =>
    isAlive(npc) && npc.metDay <= sim.state.day && npc.relationship >= 20 &&
    /(football|soccer).*(coach|scout|agent|manager)|(coach|scout|agent|manager).*(football|soccer)/i.test(npc.occupation ?? ''),
  );
  return person ? { id: person.id, name: `${person.firstName} ${person.surname}`, relationship: person.relationship } : undefined;
}

/** Routes to the next honest look at a player; passive match and tournament routes do not need a button. */
export function footballScoutingRoutes(sim: Sim): FootballTrialRoute[] {
  const f = football(sim);
  if (!f) return [];
  const age = playerAge(sim);
  const next = nextRung(sim, f.tier, age);
  const common = trialBlock(sim, f);
  const schoolRecord = sim.state.player.schooling?.sports.football;
  const schoolReason = age > 18 ? 'School and academy coaches are for players aged 18 or younger.'
    : !schoolRecord && f.tier < 3 ? 'Build a school-team or academy record first.'
      : common;
  const referrer = knownFootballReferrer(sim);
  const referralReason = !referrer ? 'Get to know a football coach, scout, agent or manager first.' : common;
  return [
    { id: 'matches', label: 'Stand out in matches', detail: 'Strong league performances can bring a scout to the touchline.', available: true },
    { id: 'tournaments', label: 'Play in tournaments', detail: 'Cup and school matches put you in front of people from other clubs.', available: true },
    { id: 'school_coach', label: 'Ask a school or academy coach', detail: 'A coach can put your name forward for a step-up trial.', available: !schoolReason, ...(schoolReason ? { reason: schoolReason } : {}) },
    { id: 'open_trial', label: 'Ask for an open trial', detail: 'You can put yourself forward; the club may say no.', available: Boolean(next && !common), ...(!next ? { reason: age > 29 ? 'The usual playing route has closed. Coaching and management are still open.' : 'There is no next step at this age and level.' } : common ? { reason: common } : {}) },
    { id: 'referral', label: 'Ask someone you know', detail: referrer ? `${referrer.name} may be willing to vouch for you.` : 'A trusted football contact can vouch for you.', available: Boolean(referrer && next && !common), ...(!referrer || !next ? { reason: referralReason } : common ? { reason: common } : {}) },
  ];
}

/** Request a trial through one of the routes on the Football page. The route roll has its own keyed stream. */
export function requestFootballTrial(sim: Sim, route: FootballTrialRouteId): { text: string; card?: Card } {
  const f = football(sim);
  if (!f) return { text: 'Join a club before asking for a trial.' };
  const routes = footballScoutingRoutes(sim);
  const row = routes.find((item) => item.id === route);
  if (!row?.available) return { text: row?.reason ?? 'That route is not open right now.' };
  const next = nextRung(sim, f.tier, playerAge(sim));
  const referrer = route === 'referral' ? knownFootballReferrer(sim) : undefined;
  const schoolRecord = sim.state.player.schooling?.sports.football;
  const target = route === 'school_coach' && playerAge(sim) <= 18 && f.tier < 3 ? 3 : next;
  if (!target) return { text: 'There is no next step at this age and level.' };
  const rng = keyed(sim, `trial-request:${route}:${sim.state.day}:${f.trials}`);
  const current = f.me ? ability(sim, f.me) : 8;
  const chance = route === 'school_coach'
    ? clamp(0.3 + (schoolRecord?.level ?? 0) * 0.08 + (f.form - 50) / 180 + current / 120, 0.28, 0.78)
    : route === 'referral'
      ? clamp(0.28 + (referrer?.relationship ?? 0) / 250 + (f.form - 50) / 220 + current / 150, 0.25, 0.78)
      : clamp(0.24 + (f.form - 50) / 160 + f.buzz / 300 + current / 150, 0.2, 0.72);
  if (!rng.chance(chance)) {
    f.nextTrialDay = sim.state.day + 90;
    f.buzz = clamp(f.buzz + (route === 'referral' ? 2 : 1), 0, 100);
    return { text: route === 'referral'
      ? `${referrer?.name ?? 'Your contact'} is not ready to put their name behind it yet. Build form and trust, then ask again in about three months.`
      : route === 'school_coach'
        ? 'The coach wants more strong games first. Keep turning up, and ask again in about three months.'
        : 'The open-trial list is full for now. Keep playing and try again in about three months.' };
  }
  const card = offerTrial(sim, f, { id: route, label: row.label, target, ...(referrer ? { person: referrer.name } : {}) });
  return card ? { text: 'A club has agreed to take a look.', card } : { text: 'No club has a suitable place to look at you today. Keep playing and try another route later.' };
}

/** Football becomes the living: the fame lane opens, and an ordinary job is handed back. */
export function becomePro(sim: Sim, f: FootballLife): void {
  const p = sim.state.player;
  if (!p.paths.fame.active || p.paths.fame.lane !== 'sports') joinFameLane(sim, 'sports', `Signed professional forms with ${f.club}.`);
  if (p.job && f.me?.fullTime) {
    const athlete = p.job.careerId === 'athlete';
    p.job = undefined;
    if (!athlete) log(sim, { kind: 'milestone', title: 'Handed in your notice', text: `Football pays now. The job goes back to somebody who wants it.`, significance: 2, eventId: 'football_notice' });
  }
}

/** Join a named club at a rung. The one way a player changes level by trial or offer. */
export function moveUp(sim: Sim, f: FootballLife, to: FootballTier, club: FootballClub): string {
  const from = f.tier;
  const me = f.me!;
  const left = f.club;
  f.tier = to;
  f.clubId = club.id;
  f.buzz = Math.round(f.buzz * 0.3);
  f.trust = 50;
  f.mood = 55;
  f.season = undefined;
  me.contract = undefined;
  ensureFootball(sim, f);
  me.transfers.push({ day: sim.state.day, from: left, to: f.club, kind: 'youth' });
  if (to >= 2 && !(to === 3 && playerAge(sim) < 12)) signContract(sim, f, { years: to === 4 ? 2 : 1 });
  syncSchoolSport(sim, f);
  const age = playerAge(sim);
  const pay = tierPay(sim, to, age);
  const signed = f.me!.contract;
  const wage = signed && signed.weeklyWage.units > 0n ? ` ${formatMoney(signed.weeklyWage, { date: sim.state.day })} a week.` : '';
  log(sim, { kind: 'milestone', title: `Signed: ${to === 4 && !f.me!.fullTime ? 'Top division, part-time' : tierLabel(sim, to)}`, text: `${f.club}, ${ageBracket(age)}. ${pay.line}.${wage}`, significance: to >= 3 ? 4 : 3, eventId: 'football_signed' });
  push(f, `Signed: ${f.club}`);
  sportEvent(sim, me, 'signing', `Signed for ${f.club}.`, { clubId: club.id });
  if (to === 4) becomePro(sim, f);
  else if (to === 3 && from < 3) {
    addCorrespondence(sim, { kind: correspondenceKind(sim, 'letter'), sender: `Head of youth development, ${club.name}`, subject: 'Welcome', body: `Training is Tuesday and Thursday, games on Sunday. ${pay.line}. Bring shin pads and a parent.` });
  }
  return `You're in. ${f.club}. ${pay.line}.${wage}`;
}

const dropTo = (tier: FootballTier): FootballTier => (tier === 4 ? 2 : tier >= 2 ? 1 : 0) as FootballTier;

export function release(sim: Sim, f: FootballLife, why: string): Card {
  ensureFootball(sim, f);
  f.releases++;
  const down = dropTo(f.tier);
  f.offer = undefined;
  f.matchday = undefined;
  push(f, `Released by ${f.club}`);
  return systemCard(sim, 'football_release', {
    title: `Released by ${f.club}`,
    body: `${why} ${f.club} let you go.`,
    category: 'leisure',
    interrupt: 'people',
    significance: 3,
    choices: [
      { id: 'rebuild', label: 'Drop down and go again', hint: `${tierLabel(sim, down)}. More games, a point to prove.`, tags: ['-Level', '+Game time'] },
      { id: 'quit', label: 'Hang up the boots', hint: 'More time for school, mates and sleep.', tags: ['Football ends', '+Free time'] },
    ],
  });
}

/** Yearly: seasons on the school record, the retained list, and the U18 decision at an academy. */
export function footballBirthday(sim: Sim): Card[] {
  const f = football(sim);
  if (!f || inPrison(sim)) return [];
  const me = ensureFootball(sim, f);
  const age = playerAge(sim);
  const sc = schooling(sim);
  const rec = (sc.sports.football ??= { level: 0, seasons: 0 });
  rec.seasons++;
  syncSchoolSport(sim, f);
  const rng = sim.rng.events;
  if (age < 18 && f.tier !== 2 && f.tier !== 3) sc.truanciesAtBirthday = sc.record.truancies;
  if (f.tier === 3 && age >= 18) {
    // The retained list: your own club if you look like making it, a smaller named one if you nearly do.
    const mine = clubById(sim.state, f.clubId)!;
    const seen = promise(sim, me) + (f.form - 50) / 60 + f.buzz / 200;
    const ownComp = competitionOf(sim, mine);
    const club = ownComp && tierOf(ownComp) === 4 && seen >= trialStandard(sim, 4, mine) - 0.2 ? mine : findClub(sim, 4, { key: 'retained', not: mine.id, at: seen });
    const odds = club ? clamp(0.5 + (seen - trialStandard(sim, 4, club) - 0.3) * 0.35, 0.02, 0.9) : 0;
    if (club && f.form >= 45 && rng.chance(odds)) {
      f.offer = { tier: 4, club: club.name, clubId: club.id };
      const pay = tierPay(sim, 4, age);
      return [
        systemCard(sim, 'football_pro', {
          title: `Contract offer: ${club.name}`,
          body: `${club === mine ? `${mine.name} want to keep you` : `${mine.name} are letting you go, but ${club.name} rang the same afternoon`}. ${pay.line}. ${formatMoney(wageAt(sim, { ...f, tier: 4 }, club, 4), { date: sim.state.day })} a week for two years, and then it is up to you.`,
          category: 'leisure',
          interrupt: 'people',
          significance: 4,
          choices: [
            { id: 'sign', label: 'Sign it', hint: 'Football is the job now.', tags: ['+Wage', '+Fame', 'Full-time football'] },
            { id: 'study', label: 'Turn it down for study', hint: 'A degree lasts longer than hamstrings.', tags: ['Football ends', 'Study path'] },
          ],
        }),
      ];
    }
    return [release(sim, f, 'The scholarship ends and there is no contract.')];
  }
  if ((f.tier === 2 || f.tier === 3) && age < 18) {
    // Academies have an education officer: failing grades or a truancy habit get you released.
    const truantYear = sc.record.truancies - (sc.truanciesAtBirthday ?? 0);
    sc.truanciesAtBirthday = sc.record.truancies;
    if (f.tier === 3 && (sc.grades < FAILING_GRADES || truantYear >= 3) && rng.chance(0.6)) {
      return [release(sim, f, sc.grades < FAILING_GRADES ? 'The education officer reads your school report.' : 'Too many days off school on the register.')];
    }
    const risk = 0.08 + (f.form < 45 ? 0.2 : 0) + (f.outDays > 30 ? 0.15 : 0) - f.buzz / 500 + (promise(sim, me) < 11.5 ? 0.12 : 0);
    if (rng.chance(clamp(risk, 0.02, 0.5))) return [release(sim, f, f.outDays > 30 ? 'Too long on the treatment table.' : 'Not growing fast enough, they say.')];
    refreshYouthPay(sim, f);
  } else if (f.tier === 2 && age === 18) signContract(sim, f, { years: 1 });
  if (f.tier === 4 && age >= 34) return [retireCard(sim, f, true)];
  return [];
}

/** Finish the fixture on the card with the way the player chose to play it. */
function finishMatch(sim: Sim, f: FootballLife, choiceId: string, how: Approach): OwnMatch | undefined {
  const season = f.season;
  if (!season) return undefined;
  const score = f.matchday?.score ?? [0, 0];
  const minute = f.matchday?.knock ? 20 : f.matchday?.key ? 60 : 45;
  const day = nextFixture(season)?.day;
  // Rounds with no match of ours in between (a bye) are played first.
  for (let guard = 0; guard < 4; guard++) {
    const m = playNext(sim, season, (at) => ownMatch(sim, f, true, { ...how, from: score, left: 1 - minute / 90 })({ ...at, rng: keyed(sim, `play:${season.id}:${season.own}:${day}:${choiceId}`) }));
    if (m) return m;
  }
  return undefined;
}

/** Resolve a football card. Returns the outcome text and any follow-up cards (a trial after a standout game). */
export function resolveFootballChoice(sim: Sim, card: Card, choiceId: string): { text: string; cards: Card[] } {
  const f = sim.state.player.football;
  if (!f) return { text: '', cards: [] };
  const rng = sim.rng.events;
  switch (card.eventId) {
    case 'football_matchday': {
      const md = f.matchday;
      if (!md || f.stopped) {
        f.matchday = undefined;
        return { text: 'The game went ahead without you.', cards: [] };
      }
      const me = ensureFootball(sim, f);
      const cards: Card[] = [];
      const big = md.stakes === 'big_stage' ? 1.3 : md.stakes === 'derby' ? 1.15 : 1;
      const APPROACH: Record<string, Approach> = {
        sub_off: { fixed: 5.8 },
        play_through: { swing: 1.4, bonus: -0.3 },
        spotlight: { swing: 1.7 * big, bonus: 0.2, risk: 1.12 },
        press_high: { swing: 1.2 * big, bonus: 0.2, attack: 1.2, risk: 1.1 },
        sit_deep: { swing: 0.5, bonus: 0.1, attack: 0.55, risk: 0.7 },
        set_piece: { swing: 2 * big },
        teamplay: { swing: 0.6, bonus: 0.25, attack: 1.05 },
        moments: { swing: 1.1 * big },
      };
      const how: Approach = { ...(APPROACH[choiceId] ?? APPROACH.teamplay!) };
      if ((choiceId === 'moments' || choiceId === 'moments_auto') && md.moments) {
        how.moments = momentGoals(sim, f);
        // Taking a chance or wasting one is most of what people remember.
        how.bonus = (how.bonus ?? 0) + md.moments.results.reduce((n, r) => n + (r.success ? 0.2 : -0.35), 0);
      }
      const m = finishMatch(sim, f, choiceId, how);
      const chances = md.moments?.results ?? [];
      f.matchday = undefined;
      if (!m || m.rating === undefined) return { text: 'Rain stops play. The fixture is lost to the weather.', cards };
      const rating = m.rating;
      afterMatch(sim, f, m, { form: 1.5, buzz: (md.comp === 'league' ? 5.5 : 7) * (choiceId === 'spotlight' ? 1.4 : choiceId === 'sit_deep' ? 0.5 : 1) * (md.stakes === 'big_stage' ? 1.5 : 1), trust: 1.5 });
      const said = rating.toFixed(1);
      let text: string;
      switch (choiceId) {
        case 'sub_off':
          f.form = clamp(f.form - 2, 0, 100);
          text = `Off at twenty minutes. Ice, a bag of crisps, no harm done. ${said}.`;
          break;
        case 'play_through':
          if (sim.rng.health.chance(0.35)) {
            cards.push(...knock(sim, f, true));
            text = `You stay on and limp through it (${said}). It's worse in the morning.`;
          } else text = rating >= 7.5 ? `You stay on and run it off. ${said}: the touchline noticed.` : `You stay on but it shows. ${said}.`;
          break;
        case 'spotlight':
          nudgeClub(f, { mood: rating >= 8 ? 1 : -3, trust: rating < 5.5 ? -3 : 0 });
          text = rating >= 8 ? `Shot on sight and it paid off. ${said}, highlights material.` : rating < 5.5 ? `Every shot went in the car park. ${said}. The coach says nothing, loudly.` : `Some hits, some misses. ${said}.`;
          break;
        case 'press_high':
          f.fatigue = clamp(f.fatigue + 8, 0, 100);
          nudgeClub(f, { trust: 2, mood: 1 });
          if (sim.rng.health.chance(0.12)) {
            cards.push(...knock(sim, f, true));
            text = `You press until your hamstring files a complaint (${said}).`;
          } else text = rating >= 7.5 ? `You hunt in packs and they crack. ${said}.` : `All running, not much end product. ${said}, and legs like lead.`;
          break;
        case 'sit_deep': {
          const held = m.gf > m.ga;
          nudgeClub(f, held ? { trust: 4 } : { trust: -3, mood: -3 });
          text = held ? `Ten men behind the ball and the clock does the rest. ${said}. The manager points at you.` : `Too deep, too long, and they find a way through. ${said}.`;
          break;
        }
        case 'set_piece':
          if (rating >= 7.5) {
            f.buzz = clamp(f.buzz + 10, 0, 100);
            nudgeClub(f, { trust: 3, mood: 4 });
            text = (m.goals ?? 0) > 0 ? `The one chance, and you take it. ${said}, and people will describe it wrongly for years.` : `Everything good comes through you. ${said}.`;
          } else {
            nudgeClub(f, { mood: -2 });
            text = `The big moment came and went. ${said}.`;
          }
          break;
        case 'moments':
        case 'moments_auto': {
          const landed = chances.filter((c) => c.success).length;
          if (landed === chances.length && landed > 0) f.buzz = clamp(f.buzz + 8, 0, 100);
          text = `${landed === 0 ? 'None of your chances comes off' : landed === chances.length ? 'Every chance that falls to you comes off' : `${landed} of your ${chances.length} chances come off`}. ${said}.`;
          break;
        }
        default:
          f.form = clamp(f.form + 2, 0, 100);
          nudgeClub(f, { trust: 3, mood: 2 });
          text = rating >= 7.5 ? `You run the game. ${said}, and the coach shakes your hand.` : `Tidy, honest, unspectacular. ${said}.`;
      }
      // The occasion: a derby swings the dressing room, the big stage swings everything.
      if (md.stakes === 'derby') nudgeClub(f, { mood: m.won ? 4 : m.gf === m.ga ? 0 : -4 });
      else if (md.stakes === 'big_stage') {
        const p = sim.state.player;
        p.stress = clamp(p.stress + 4, 0, 100);
        if (p.paths.fame.active) p.paths.fame.reputation = clamp((p.paths.fame.reputation ?? 50) + (rating >= 7.5 ? 2 : rating < 5.5 ? -2 : 0), 0, 100);
      }
      const goals = m.goals ?? 0;
      text = `${f.club} ${scoreLine(m)} against ${m.opponent}${m.note?.includes('penalties') ? ` (${m.note.split(', ').at(-1)})` : ''}. ${text}${goals ? (goals === 1 ? ' A goal.' : goals === 2 ? ' Two goals.' : ` ${goals} goals.`) : ''}`;
      push(f, `${md.stakes === 'derby' ? 'Derby' : md.comp === 'cup' ? 'Cup' : 'League'} v ${m.opponent}: ${m.gf}–${m.ga}`);
      if (rating >= 7.8 && !me.fullTime && (f.buzz >= 25 || rating >= 9.2)) {
        const trial = offerTrial(sim, f);
        if (trial) cards.push(trial);
      }
      if (f.season && seasonOver(f.season)) cards.push(...endSeason(sim, f));
      return { text, cards };
    }
    case 'football_trial': {
      const offer = f.offer;
      f.offer = undefined;
      if (!offer || f.stopped) return { text: 'The offer lapsed.', cards: [] };
      const me = ensureFootball(sim, f);
      const club = clubById(sim.state, offer.clubId) ?? findClub(sim, offer.tier, { key: 'late', at: promise(sim, me) });
      if (!club) return { text: 'The offer lapsed.', cards: [] };
      if (choiceId === 'stay') {
        f.buzz = Math.round(f.buzz * 0.6);
        push(f, `Turned down ${offer.club}`);
        return { text: `You stay at ${f.club}. Your mates are pleased. Keep playing; another trial route opens in about four months.`, cards: [] };
      }
      if (choiceId === 'miss') {
        f.trialsMissed++;
        f.buzz = Math.round(f.buzz * 0.5);
        push(f, 'Missed a trial');
        log(sim, { kind: 'system', title: 'Missed a trial', text: `Injured on the day ${offer.club} wanted to see you.`, significance: 2, eventId: 'football_trial_missed' });
        return { text: `You miss it. ${offer.club} say they will call. Keep playing, or ask another route again in about four months.`, cards: [] };
      }
      const hurt = choiceId === 'go_hurt';
      if (hurt && sim.rng.health.chance(0.3)) f.outDays += sim.rng.health.int(14, 42);
      if (rng.chance(trialChance(sim, f, offer.tier, club, hurt))) return { text: moveUp(sim, f, offer.tier, club), cards: [] };
      f.buzz = Math.round(f.buzz * 0.5);
      f.form = clamp(f.form - 3, 0, 100);
      push(f, `${offer.club}: not this time`);
      const note = f.fatigue >= EXHAUSTED ? 'They noticed the tired legs; rest before the next look.' : f.focus === 'passing' ? 'They want cleaner first touch and decisions under pressure.' : f.focus === 'pace' || f.focus === 'engine' ? 'They want sharper control as well as the running.' : 'They want a stronger run of form and a little more consistency.';
      return { text: `Not this time. ${offer.club} give you something to work on: ${note} Back to ${f.club}; matches, tournaments, a coach or an open trial can all lead to another look in about four months.`, cards: [] };
    }
    case 'football_pro': {
      const offer = f.offer;
      f.offer = undefined;
      if (choiceId === 'sign' && offer) {
        const me = ensureFootball(sim, f);
        const club = clubById(sim.state, offer.clubId) ?? findClub(sim, 4, { key: 'late-pro', at: promise(sim, me) });
        if (club) return { text: moveUp(sim, f, 4, club), cards: [] };
      }
      leaveFootball(sim, 'Chose study over a contract.');
      return { text: 'You turn it down. The coach calls it brave, then wrong, then brave again.', cards: [] };
    }
    case 'football_release': {
      if (choiceId === 'quit') {
        const pro = f.tier === 4;
        return { text: leaveFootball(sim, 'Released, and done.') ?? '', cards: pro ? [retireCard(sim, f)] : [] };
      }
      if (f.stopped) return { text: 'Football is behind you now.', cards: [] };
      if (sim.state.player.job?.careerId === 'athlete') sim.state.player.job = undefined;
      const me = ensureFootball(sim, f);
      const from = f.club;
      f.tier = dropTo(f.tier);
      me.contract = undefined;
      me.fullTime = false;
      me.story = undefined;
      f.contract = undefined;
      f.season = undefined;
      const club = findClub(sim, f.tier, { key: 'rebuild', not: f.clubId, at: promise(sim, me) }) ?? findClub(sim, (f.tier = 1), { key: 'rebuild', not: f.clubId })!;
      f.clubId = club.id;
      ensureFootball(sim, f);
      if (f.tier >= 2) signContract(sim, f, { years: 1 });
      me.transfers.push({ day: sim.state.day, from, to: f.club, kind: 'free' });
      f.form = 50;
      f.buzz = 10;
      f.trust = 60;
      push(f, `Rebuilding at ${f.club}`);
      log(sim, { kind: 'system', title: 'Rebuilding', text: `Released, then straight back to it at ${f.club}.`, significance: 2, eventId: 'football_rebuild' });
      return { text: `${f.club} snap you up. More minutes, and a chip on your shoulder.`, cards: [] };
    }
  }
  return { text: '', cards: [] };
}

/** Why scouts won't call right now (police heat, a caution, exhaustion), in one line. */
export function trialBar(sim: Sim, f: FootballLife | undefined): string | undefined {
  if (!f || f.stopped) return undefined;
  const street = streetBar(sim);
  if (street) return `No scout trials: ${street.split(': ')[1] ?? street}`;
  if (f.fatigue >= EXHAUSTED) return 'Running on empty: a trial now would be on tired legs. Rest a week.';
  return undefined;
}

export { averageWage, roleOf };
