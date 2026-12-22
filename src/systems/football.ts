/**
 * Football from U6: a grassroots club, school and cup fixtures, one-tap weekly training, matchday choices and scout
 * trials up the ladder (top grassroots → non-league → academy → professional).
 *
 * - The club runs on its own: every step plays the fixtures that fell in it, trains the chosen focus and rolls for
 *   knocks. One fixture per step becomes a matchday card with a real choice.
 * - A standout game with enough scouting buzz brings a trial card. Pay follows age and era: nothing (kit and lifts)
 *   for young children, expenses at an academy, a scholarship stipend at 16–17, part-time wages in senior
 *   non-league, and a professional contract through the athlete career.
 * - Setbacks are real: knocks, longer injuries, missed trials, and the retained list (released, then rebuilding).
 * - Women's football is modelled as it was paid and organised at the time (expenses, not wages, before the
 *   professional era), never as a stat penalty.
 *
 * Pure: no DOM or React. Rolls only while the player is in football (`events` for play, `health` for knocks), so a
 * life without football rolls exactly as before. Reads visible attributes only.
 */
import { roomFor } from './week';
import { careerBeat, moodOf, nudgeClub, roleOf, trustOf, type Role } from './footballCareer';
import { FAILING_GRADES, streetBar } from '../engine/earlyLife';
import { addCorrespondence, correspondenceKind } from '../engine/desk';
import { log, systemCard } from '../engine/events';
import { currencySymbol, formatMoney, multiply, type Money } from '../engine/money';
import { yearOfDay } from '../engine/calendar';
import { addMoney, clamp, playerAge, type Sim } from '../engine/sim';
import type { Card, CardChoice, FixtureStakes, FootballLife } from '../engine/state';
import { schooling } from '../engine/schooling';
import { startJob } from './career';
import { joinFameLane } from '../paths/fame';
import { inPrison } from '../paths/paths';
import { byRegion, currencyOfCountry } from '../world/countries';

export type TrainingFocus = FootballLife['focus'];
export type FootballTier = FootballLife['tier'];

/** Youngest and oldest ages to join a club. */
export const FOOTBALL_MIN_AGE = 5;
export const FOOTBALL_MAX_JOIN_AGE = 25;
const RETIRE_AGE = 36;
/** Fatigue at or above this counts like a knock at a trial: you go tired or you miss it. */
export const EXHAUSTED = 80;

type TrainedAttr = keyof FootballLife['progress'];

export const TRAINING: Record<TrainingFocus, { label: string; hint: string; attr?: TrainedAttr; load: number; form: number }> = {
  finishing: { label: 'Finishing', hint: 'Shots after practice. Sharper touch; legs get tired.', attr: 'coordination', load: 3, form: 1.2 },
  pace: { label: 'Pace', hint: 'Sprints and hill runs. Faster; more knocks.', attr: 'fitness', load: 4, form: 0.6 },
  composure: { label: 'Composure', hint: 'Pressure drills. Calmer on the ball; less tiring.', attr: 'stressTolerance', load: 2, form: 0.8 },
  engine: { label: 'Engine', hint: 'Laps and box-to-box. More stamina; heavy legs.', attr: 'stamina', load: 5, form: 0.5 },
  rest: { label: 'Rest', hint: 'Recover. Fatigue drops; form slips a little.', load: -6, form: -0.4 },
};

const TIER_PLACES = {
  london: ['Hackney', 'Peckham', 'Walthamstow', 'Ealing', 'Lewisham', 'Brixton', 'Tottenham', 'Croydon', 'Wembley', 'Bermondsey'],
  new_york: ['Queens', 'Bronx', 'Flatbush', 'Astoria', 'Harlem', 'Bay Ridge', 'Jamaica', 'Bushwick', 'Inwood', 'Red Hook'],
} as const;
const GRASS_SUFFIX = ['Rangers', 'Rovers', 'Colts', 'Juniors', 'Athletic', 'Wanderers', 'Celtic', 'Town'];

function places(sim: Sim): readonly string[] {
  return sim.state.city === 'new_york' ? TIER_PLACES.new_york : TIER_PLACES.london;
}

const female = (sim: Sim) => sim.state.player.sex === 'female';

/**
 * Before 1971 the FA barred women's teams from its members' grounds; before Title IX (1972) American schools and
 * colleges had almost no girls' or women's soccer. A girl can play and shine, but there is no ladder above the best
 * local side. A structural fact of the era, not a rating penalty.
 */
function closedLadder(sim: Sim): boolean {
  return female(sim) && yearOfDay(sim.state.day) < byRegion(sim.state.region, { us: 1972, uk: 1971, de: 1971 });
}

export function ladderNote(sim: Sim): string | undefined {
  if (!closedLadder(sim)) return undefined;
  return byRegion(sim.state.region, {
    us: 'No school or college soccer for girls yet. Title IX arrives in 1972.',
    uk: 'The FA bars women’s teams from league grounds until 1971. The best local side is as far as it goes, for now.',
    de: 'Since 1955 the DFB has barred its clubs from fielding women’s teams; the ban lasts until October 1970. The best informal side is as far as it goes, for now.',
  });
}
const year = (sim: Sim) => yearOfDay(sim.state.day);

export function football(sim: Sim): FootballLife | undefined {
  const f = sim.state.player.football;
  return f && !f.stopped ? f : undefined;
}

/** "U9", "U14", "Senior". */
export function ageBracket(age: number): string {
  return age >= 18 ? 'Senior' : `U${clamp(age + 1, 6, 18)}`;
}

/** What a tier is called for this player, here and now. */
export function tierLabel(sim: Sim, tier: FootballTier): string {
  const y = year(sim);
  switch (tier) {
    case 0:
      return byRegion(sim.state.region, { us: 'Rec league', uk: 'Grassroots', de: 'Kreisliga' });
    case 1:
      return byRegion(sim.state.region, { us: 'Travel team', uk: 'Top grassroots', de: 'Top amateur side' });
    case 2:
      return byRegion(sim.state.region, { us: 'Semi-pro', uk: 'Non-league', de: 'Oberliga' });
    case 3:
      if (female(sim)) return byRegion(sim.state.region, { us: y >= 1990 ? 'Elite girls’ club' : 'Regional girls’ squad', uk: y >= 1998 ? 'Girls’ centre of excellence' : 'County girls’ squad', de: 'Regional girls’ squad' });
      return byRegion(sim.state.region, { us: y >= 2007 ? 'Pro academy' : 'Development squad', uk: y >= 1998 ? 'Academy' : 'Schoolboy forms', de: y >= 2002 ? 'Youth academy (NLZ)' : 'Youth team' });
    case 4:
      return 'Professional';
  }
}

/** Weekly pay as a share of average earnings, and the plain-words line for it. */
export function tierPay(sim: Sim, tier: FootballTier, age = playerAge(sim)): { share: number; line: string } {
  const y = year(sim);
  const proWomen = y >= byRegion(sim.state.region, { us: 2013, uk: 2018, de: 1990 });
  const sym = currencySymbol(currencyOfCountry(sim.state.country), sim.state.day);
  const zero = sym.length > 1 ? `${sym} 0` : `${sym}0`;
  if (tier <= 1) return { share: 0, line: age < 12 ? `${zero} · free kit and lifts to away games` : `${zero} · kit and match fees covered` };
  if (tier === 2) {
    if (age < 16) return { share: 0, line: `${zero} · travel paid` };
    if (age < 18) return { share: 0.03, line: 'Travel expenses' };
    return female(sim) && !proWomen ? { share: 0.02, line: 'Expenses only, as the women’s game paid then' } : { share: 0.12, line: 'Part-time wage, cash on a Saturday' };
  }
  if (tier === 3) {
    if (age < 12) return { share: 0, line: `${zero} · kit, boots and travel covered` };
    if (age < 16) return { share: 0.02, line: 'Pocket money · kit and travel covered' };
    if (sim.state.region === 'us') return { share: 0.02, line: 'Expenses · college scouts at every game' };
    return female(sim) && !proWomen ? { share: 0.02, line: 'Expenses · no scholarship wage yet in the women’s game' } : { share: 0.18, line: y >= 1983 ? 'Scholarship stipend, weekly' : 'Apprentice wage, weekly' };
  }
  return { share: 0, line: female(sim) && !proWomen ? 'Semi-pro terms · a day job still needed' : 'Professional contract' };
}

export function weeklyAverage(sim: Sim): Money {
  const s = sim.state;
  return sim.economy.convert(sim.economy.averageWeeklyEarnings(s.country, s.day), s.player.money.currency, s.day);
}

export function clubName(sim: Sim, tier: FootballTier): string {
  const rng = sim.rng.events;
  const place = rng.pick(places(sim));
  const girls = female(sim) && playerAge(sim) < 18;
  switch (tier) {
    case 0:
      return `${place} ${rng.pick(GRASS_SUFFIX)}${girls ? ' Girls' : ''}`;
    case 1:
      return `${place} ${rng.pick(['Elite', 'Academy FC', 'Sporting', 'United'])}${girls ? ' Girls' : ''}`;
    case 2:
      if (sim.state.region === 'de') return `${rng.pick(['SV', 'FC', 'SC', 'VfB', 'TSV'])} ${place}${female(sim) ? ' (women)' : ''}`;
      return `${place} ${sim.state.region === 'us' ? 'FC' : rng.pick(['Town', 'Borough', 'Athletic'])}${female(sim) ? ' Women' : ''}`;
    case 3:
      return byRegion(sim.state.region, { us: `a ${tierLabel(sim, 3).toLowerCase()} in ${place}`, uk: `a professional club’s ${tierLabel(sim, 3).toLowerCase()}`, de: `a professional club’s ${tierLabel(sim, 3).toLowerCase()}` });
    case 4:
      return 'a professional club';
  }
}

/**
 * The next rung a scout can offer. Children go park → top grassroots → academy (from U9); non-league is the 16+
 * route (and where released academy players drop to); the professional trial is for 18–23s.
 */
export function nextRung(sim: Sim, tier: FootballTier, age: number): FootballTier | undefined {
  if (closedLadder(sim)) return tier < 1 ? 1 : undefined;
  if (age < 8) return tier < 1 ? 1 : undefined;
  if (age < 16) return tier === 0 ? 1 : tier < 3 ? 3 : undefined;
  if (age < 18) return tier <= 1 ? 2 : tier === 2 ? 3 : undefined;
  if (age <= 23) return tier <= 1 ? 2 : tier < 4 ? 4 : undefined;
  if (age <= 29) return tier <= 1 ? 2 : undefined;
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
    club: clubName(sim, 0),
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
  };
  s.player.football = f;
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
  f.stopped = { day: sim.state.day, reason };
  f.matchday = undefined;
  f.offer = undefined;
  // The athlete job is the football career. Never keep paying it after the player has stopped playing.
  if (sim.state.player.job?.careerId === 'athlete') sim.state.player.job = undefined;
  log(sim, { kind: 'milestone', title: 'Stopped playing', text: `${reason} ${f.apps} games, ${f.goals} goals.`, significance: 2, eventId: 'football_stop' });
  return `${reason} ${f.apps} games, ${f.goals} goals.`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Simulation

/** Match rating out of 10 from visible attributes, form, fatigue and the level being played at. */
function matchRating(sim: Sim, f: FootballLife, swing = 1): number {
  const a = sim.state.player.attributes;
  const base = ((a.fitness + a.coordination + a.stamina + a.stressTolerance) / 4 - 1) / 19;
  const age = playerAge(sim);
  // Each tier up is a stronger league; age cancels some of it out for children (everyone is small at U8).
  const level = f.tier * (age < 12 ? 0.25 : 0.45);
  const rng = sim.rng.events;
  const noise = (rng.next() + rng.next() + rng.next() - 1.5) * 1.6 * swing;
  return clamp(5.6 + (base - 0.45) * 6 + (f.form - 50) / 28 - f.fatigue / 70 - level + noise, 3, 10);
}

function scoreGoals(sim: Sim, rating: number): number {
  if (rating < 6.5) return 0;
  const rng = sim.rng.events;
  return (rng.chance((rating - 6) / 5) ? 1 : 0) + (rating >= 8.5 && rng.chance(0.4) ? 1 : 0);
}

const OPPONENTS = ['Dynamo', 'Albion', 'Villa', 'Park Rangers', 'Saints', 'City', 'Wanderers', 'Hotspurs'];

/** Advance football over a step. Returns any cards (matchday, a knock). */
export function tickFootball(sim: Sim, days: number): Card[] {
  const f = football(sim);
  if (!f || inPrison(sim)) return [];
  const s = sim.state;
  const age = playerAge(sim);
  if (age >= RETIRE_AGE) {
    leaveFootball(sim, 'Retired: the knees voted first.');
    return [];
  }
  // Professionals are paid by the athlete career; the football life still runs their matchdays and career beats.
  const paidByCareer = f.tier === 4 && s.player.job?.careerId === 'athlete';
  if (f.doubleUp && !schoolFixturesOpen(sim)) f.doubleUp = false;

  const weeks = days / 7;
  const outWeeks = Math.min(weeks, f.outDays / 7);
  f.outDays = Math.max(0, f.outDays - days);
  const active = weeks - outWeeks;
  const cards: Card[] = [];
  const t = TRAINING[f.focus];

  // Training and recovery.
  // Fatigue settles towards where the week's load meets recovery (~25 on finishing, ~55 on engine while doubling
  // up, 0 on rest or when injured), exponentially, so a term-long step lands in the same place as 17 weekly ones.
  const load = active > 0 ? (t.load + (f.doubleUp ? 1.5 : 0)) * (active / weeks) : 0;
  const settle = Math.exp(-0.12 * weeks);
  const fatigueTarget = clamp(load / 0.12, 0, 100);
  f.fatigue = clamp(fatigueTarget + (f.fatigue - fatigueTarget) * settle, 0, 100);
  if (t.attr && active > 0) {
    const youngBoost = age < 16 ? 1.2 : age > 26 ? 0.6 : 1;
    const gain = active * 0.03 * youngBoost * (f.tier >= 3 ? 1.25 : 1);
    const banked = (f.progress[t.attr] ?? 0) + gain;
    const whole = Math.floor(banked);
    f.progress[t.attr] = banked - whole;
    if (whole > 0) s.player.attributes[t.attr] = clamp(s.player.attributes[t.attr] + whole, 1, 20);
  }
  // Schoolwork pays for the extra fixtures and heavy weeks.
  const sc = s.player.schooling;
  if (sc && schoolFixturesOpen(sim) && active > 0) {
    const pressure = (f.doubleUp ? 0.12 : 0) + (f.focus === 'rest' ? 0 : 0.04);
    sc.grades = clamp(sc.grades - pressure * active, 0, 100);
    if (f.doubleUp) s.player.stress = clamp(s.player.stress + active * 0.15, 0, 100);
  }

  // Knocks: fatigue, doubling up and hard sessions raise the odds.
  if (active > 0) {
    const perWeek = 0.003 + f.fatigue / 100 * 0.012 + (f.doubleUp ? 0.003 : 0) + (f.focus === 'pace' || f.focus === 'engine' ? 0.0015 : 0);
    if (sim.rng.health.chance(1 - Math.pow(1 - perWeek, active))) cards.push(...knock(sim, f, false));
  }

  // Fixtures that fell in this step.
  if (active > 0 && f.outDays === 0) {
    const rng = sim.rng.events;
    const expect = (n: number) => Math.floor(n) + (rng.chance(n - Math.floor(n)) ? 1 : 0);
    const minutes = roleOf(f) === 'bench' ? 0.4 : roleOf(f) === 'rotation' ? 0.75 : 1;
    const games = Math.min(30, expect(active * 0.72 * minutes) + (f.doubleUp ? expect(active * 0.35) : 0));
    let best = 0;
    for (let i = 0; i < games; i++) {
      const rating = matchRating(sim, f);
      best = Math.max(best, rating);
      f.apps++;
      f.goals += scoreGoals(sim, rating);
      f.form = clamp(f.form + (rating - 6.3) * 0.9, 0, 100);
      f.buzz = clamp(f.buzz + Math.max(0, rating - 6.8) * (f.doubleUp ? 2 : 1.5), 0, 100);
      if (rating >= 8) f.standouts++;
    }
    if (games > 0) push(f, `${games} game${games === 1 ? '' : 's'} · best ${best.toFixed(1)}`);
    // Scouts watch ordinary weekends too: a big game with the buzz already up brings a trial without a matchday card.
    if (best >= 8.6 && f.buzz >= 45) {
      const trial = offerTrial(sim, f);
      if (trial) cards.push(trial);
    }
    // The featured fixture: one real choice. Younger players see one most steps; older ones every few weeks.
    const chance = age < 13 ? 1 : age < 18 ? 0.55 : 0.2;
    if (games > 0 && !f.matchday && !f.offer && !cards.some((c) => c.eventId === 'football_trial') && rng.chance(chance)) cards.push(matchdayCard(sim, f));
  }
  f.buzz = clamp(f.buzz * Math.pow(0.97, weeks), 0, 100);
  // Form drifts back towards a level set by the training focus; injuries knock it down.
  const formTarget = 50 + t.form * 8 - (outWeeks > 0 ? 10 : 0) + ((f.mood ?? 60) - 60) / 8;
  f.form = clamp(formTarget + (f.form - formTarget) * Math.exp(-0.08 * weeks), 0, 100);

  // Pay.
  const pay = tierPay(sim, f.tier, age);
  if (pay.share > 0 && active > 0 && !paidByCareer) addMoney(sim, multiply(weeklyAverage(sim), pay.share * active * (f.contract?.wageMult ?? 1)));
  // Contracts, bids, slumps, rivals and being dropped: one career beat now and then (footballCareer.ts).
  if (!cards.length) {
    const beat = careerBeat(sim, f, days);
    if (beat) cards.push(beat);
  }
  return cards;
}

function knock(sim: Sim, f: FootballLife, inGame: boolean): Card[] {
  const rng = sim.rng.health;
  const serious = rng.chance(inGame ? 0.3 : 0.15);
  const days = serious ? rng.int(42, 120) : rng.int(7, 21);
  f.outDays = Math.max(f.outDays, days);
  f.form = clamp(f.form - (serious ? 12 : 4), 0, 100);
  const p = sim.state.player;
  if (serious) p.health = clamp(p.health - 2, 0, 100);
  const what = serious ? rng.pick(['a torn hamstring', 'a broken wrist', 'ankle ligaments', 'a stress fracture']) : rng.pick(['a dead leg', 'a tight hamstring', 'a rolled ankle', 'a whack on the shin']);
  const weeks = Math.round(days / 7);
  push(f, `Out: ${what} (${weeks} wk)`);
  if (!serious) return [];
  return [systemCard(sim, 'football_injury', { title: 'Injured', body: `${what[0]!.toUpperCase()}${what.slice(1)}. Out for about ${weeks} weeks. The team plays on without you.`, category: 'health', interrupt: 'danger', significance: 2 })];
}

function matchdayCard(sim: Sim, f: FootballLife): Card {
  const rng = sim.rng.events;
  const comp: 'league' | 'school' | 'cup' = f.doubleUp && rng.chance(0.4) ? (rng.chance(0.4) ? 'cup' : 'school') : rng.chance(0.15) ? 'cup' : 'league';
  const opponent = `${rng.pick(places(sim))} ${rng.pick(OPPONENTS)}`;
  const knockVariant = rng.chance(0.22);
  f.matchday = { opponent, comp, knock: knockVariant };
  const age = playerAge(sim);
  const what = comp === 'cup' ? 'Cup tie' : comp === 'school' ? 'School match' : `${ageBracket(age)} league`;
  if (knockVariant) {
    return systemCard(sim, 'football_matchday', {
      title: `Matchday: ${what} v ${opponent}`,
      body: 'Twenty minutes in, a late tackle. It hurts. The coach looks over.',
      category: 'leisure',
      interrupt: 'people',
      choices: [
        { id: 'play_through', label: 'Play through it', hint: 'Stay on. Big chance to impress, or make it worse.', tags: ['+Scout buzz', '+Injury risk'] },
        { id: 'sub_off', label: 'Ask to come off', hint: 'Lose the moment. Keep the season.', tags: ['-Form', 'Season safe'] },
      ],
    });
  }
  // Stakes and the state of the game decide which call is on the table.
  const stakes: FixtureStakes = (f.tier >= 3 || (f.tier === 2 && age >= 17)) && rng.chance(f.tier === 4 ? 0.3 : 0.15) ? 'big_stage' : rng.chance(0.18) ? 'derby' : comp === 'cup' ? 'cup' : 'league';
  const scenario = rng.pick(['level', 'leading', 'chasing'] as const);
  f.matchday.stakes = stakes;
  f.matchday.scenario = scenario;
  const label = stakes === 'derby' ? `Derby v ${opponent}` : stakes === 'big_stage' ? `Big stage v ${opponent}` : `${what} v ${opponent}`;
  const moment = scenario === 'leading' ? 'One up with fifteen to go.' : scenario === 'chasing' ? 'One down at half-time.' : 'Level, and the game is opening up.';
  const crowd = stakes === 'derby' ? 'Their lot have been singing about you all week.' : stakes === 'big_stage' ? 'Cameras, a full stand, your name on the teamsheet.' : f.buzz >= 30 ? 'Someone with a notebook is on the touchline.' : 'Cold morning, half-time oranges, parents shouting.';
  const third: CardChoice =
    scenario === 'leading'
      ? { id: 'sit_deep', label: 'Protect the lead', hint: 'Sit deep, kill the clock. The manager loves it; the scouts yawn.', tags: ['+Manager trust', '-Scout buzz', 'Late-goal risk'] }
      : scenario === 'level' && stakes !== 'league'
        ? { id: 'set_piece', label: 'Play for the big moment', hint: 'Wait for the free kick, the corner, the one chance. Hero or villain.', tags: ['++Buzz if it lands', '-Dressing room if not'] }
        : { id: 'press_high', label: 'Press high', hint: 'Win it back in their half. Chances come; so do cramp and late tackles.', tags: ['+Win chance', '+Fatigue', '+Knock risk'] };
  return systemCard(sim, 'football_matchday', {
    title: `Matchday: ${label}`,
    body: `${crowd} ${moment}`,
    category: 'leisure',
    interrupt: 'people',
    choices: [
      { id: 'teamplay', label: 'Play for the team', hint: 'Pass, press, track back. Solid game, coach trusts you.', tags: ['+Form', '+Manager trust'] },
      { id: 'spotlight', label: 'Go for the stats', hint: 'Shoot on sight. Highlight reel or a howler.', tags: ['+Scout buzz', '+Howler risk', '-Dressing room'] },
      third,
    ],
  });
}

/** Trial odds: ability, form and freshness against the size of the step up. */
function trialChance(sim: Sim, f: FootballLife, to: FootballTier, hurt: boolean): number {
  const a = sim.state.player.attributes;
  const base = ((a.fitness + a.coordination + a.stamina + a.stressTolerance) / 4 - 1) / 19;
  // Each rung is harder to win than the last: the professional trial is the hardest door in the game.
  const skip = ((to === 3 && f.tier === 0) || (to === 4 && f.tier <= 2) ? 0.12 : 0) + (to === 4 ? 0.12 : 0);
  return clamp(0.3 + base * 0.6 + (f.form - 50) / 200 + f.buzz / 500 - f.fatigue / 300 - to * 0.06 - skip - (hurt ? 0.2 : 0), 0.03, 0.85);
}

function offerTrial(sim: Sim, f: FootballLife): Card | undefined {
  const age = playerAge(sim);
  const next = nextRung(sim, f.tier, age);
  if (next === undefined || f.offer || (f.nextTrialDay !== undefined && sim.state.day < f.nextTrialDay)) return undefined;
  // Scouts ask around: a caution or a name the police know closes the door until it cools.
  if (streetBar(sim)) return undefined;
  const rng = sim.rng.events;
  // A big buzz can skip a rung: straight from the park to an academy, while the player is young.
  const to = (f.tier === 0 && age >= 8 && age < 14 && f.buzz >= 70 && rng.chance(0.35) ? 3 : next) as 1 | 2 | 3 | 4;
  f.offer = { tier: to, club: clubName(sim, to) };
  f.trials++;
  f.nextTrialDay = sim.state.day + 365;
  const pay = tierPay(sim, to, age);
  // The trial is next week, and next week is a long time in football.
  const lateKnock = f.outDays === 0 && sim.rng.health.chance(0.12);
  if (lateKnock) f.outDays = sim.rng.health.int(7, 14);
  const spent = f.fatigue >= EXHAUSTED;
  const hurt = f.outDays > 0 || spent;
  return systemCard(sim, 'football_trial', {
    title: `Scout trial: ${tierLabel(sim, to)}`,
    body: `${f.offer.club} want a look at you. ${pay.line}.${lateKnock ? ' Then you turn an ankle in training on Thursday.' : f.outDays > 0 ? ' You are still carrying a knock.' : spent ? ' You are running on empty: too many games, not enough sleep.' : ''}`,
    category: 'leisure',
    interrupt: 'people',
    choices: hurt
      ? [
          { id: 'go_hurt', label: f.outDays > 0 ? 'Go anyway, strapped up' : 'Go anyway, tired', hint: 'Worse odds. Could end in an injury.', tags: ['-Trial odds', '+Knock risk'] },
          { id: 'miss', label: 'Miss it', hint: 'They might not call back.', tags: ['-Scout buzz', '+Rest'] },
        ]
      : [
          { id: 'go', label: 'Go to the trial', hint: `${Math.round(trialChance(sim, f, to, false) * 100)}% chance, roughly.`, tags: [`${Math.round(trialChance(sim, f, to, false) * 100)}% odds`, 'Step up a level'] },
          { id: 'stay', label: 'Stay with your mates', hint: 'No pressure. The buzz fades.', tags: ['-Scout buzz', '+Social'] },
        ],
  });
}

export function moveUp(sim: Sim, f: FootballLife, to: FootballTier, club: string): string {
  const from = f.tier;
  f.tier = to;
  f.club = club;
  f.buzz = Math.round(f.buzz * 0.3);
  syncSchoolSport(sim, f);
  const age = playerAge(sim);
  const pay = tierPay(sim, to, age);
  log(sim, { kind: 'milestone', title: `Signed: ${tierLabel(sim, to)}`, text: `${club}, ${ageBracket(age)}. ${pay.line}.`, significance: to >= 3 ? 4 : 3, eventId: 'football_signed' });
  push(f, `Signed: ${tierLabel(sim, to)}`);
  if (to === 4) {
    joinFameLane(sim, 'sports', 'Signed professional forms.');
    startJob(sim, 'athlete', 1);
  } else if (to === 3 && from < 3) {
    addCorrespondence(sim, { kind: correspondenceKind(sim, 'letter'), sender: 'Head of youth development', subject: 'Welcome', body: `Training is Tuesday and Thursday, games on Sunday. ${pay.line}. Bring shin pads and a parent.` });
  }
  return `You're in. ${club}. ${pay.line}.`;
}

export function release(sim: Sim, f: FootballLife, why: string): Card {
  f.releases++;
  const down = Math.max(0, f.tier - 2) as FootballTier;
  f.offer = undefined;
  push(f, 'Released');
  return systemCard(sim, 'football_release', {
    title: 'Released',
    body: `${why} ${tierLabel(sim, f.tier)} let you go.`,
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
  const age = playerAge(sim);
  const sc = schooling(sim);
  const rec = (sc.sports.football ??= { level: 0, seasons: 0 });
  rec.seasons++;
  syncSchoolSport(sim, f);
  const rng = sim.rng.events;
  if (age < 18 && f.tier !== 2 && f.tier !== 3) sc.truanciesAtBirthday = sc.record.truancies;
  if (f.tier === 3 && age >= 18) {
    const a = sim.state.player.attributes;
    const base = ((a.fitness + a.coordination + a.stamina + a.stressTolerance) / 4 - 1) / 19;
    if (f.form >= 50 && rng.chance(clamp(0.18 + (base - 0.5) * 1.2 + f.buzz / 300, 0.05, 0.6))) {
      f.offer = { tier: 4, club: 'a professional club' };
      const pay = tierPay(sim, 4, age);
      return [
        systemCard(sim, 'football_pro', {
          title: 'Pro contract offer',
          body: `The academy want to keep you. ${pay.line}. Two years, and then it is up to you.`,
          category: 'leisure',
          interrupt: 'people',
          significance: 4,
          choices: [
            { id: 'sign', label: 'Sign it', hint: 'Football is the job now.', tags: ['+Wage', '+Fame', 'Career: athlete'] },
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
    const risk = 0.08 + (f.form < 45 ? 0.2 : 0) + (f.outDays > 30 ? 0.15 : 0) - f.buzz / 500;
    if (rng.chance(clamp(risk, 0.02, 0.5))) return [release(sim, f, f.outDays > 30 ? 'Too long on the treatment table.' : 'Not growing fast enough, they say.')];
  }
  return [];
}

/** Resolve a football card. Returns the outcome text and any follow-up cards (a trial after a standout game). */
export function resolveFootballChoice(sim: Sim, card: Card, choiceId: string): { text: string; cards: Card[] } {
  const f = sim.state.player.football;
  if (!f) return { text: '', cards: [] };
  const rng = sim.rng.events;
  switch (card.eventId) {
    case 'football_matchday': {
      const md = f.matchday;
      f.matchday = undefined;
      if (!md || f.stopped) return { text: 'The game went ahead without you.', cards: [] };
      const cards: Card[] = [];
      let rating: number;
      let text: string;
      const swing = md.stakes === 'big_stage' ? 1.3 : md.stakes === 'derby' ? 1.15 : 1;
      let buzzMult = 1;
      if (choiceId === 'sub_off') {
        rating = 5.5;
        f.form = clamp(f.form - 2, 0, 100);
        text = 'Off at twenty minutes. Ice, a bag of crisps, no harm done.';
      } else if (choiceId === 'play_through') {
        rating = matchRating(sim, f, 1.6) - 0.3;
        if (sim.rng.health.chance(0.35)) {
          cards.push(...knock(sim, f, true));
          text = `You stay on and limp through it (${rating.toFixed(1)}). It's worse in the morning.`;
        } else text = rating >= 7.5 ? `You stay on and run it off. ${rating.toFixed(1)}: the touchline noticed.` : `You stay on but it shows. ${rating.toFixed(1)}.`;
      } else if (choiceId === 'spotlight') {
        rating = matchRating(sim, f, 1.8 * swing) + 0.2;
        text = rating >= 8 ? `Shot on sight and it paid off. ${rating.toFixed(1)}, highlights material.` : rating < 5.5 ? `Every shot went in the car park. ${rating.toFixed(1)}. The coach says nothing, loudly.` : `Some hits, some misses. ${rating.toFixed(1)}.`;
        nudgeClub(f, { mood: rating >= 8 ? 1 : -3, trust: rating < 5.5 ? -3 : 0 });
      } else if (choiceId === 'press_high') {
        rating = matchRating(sim, f, 1.2 * swing) + 0.3;
        f.fatigue = clamp(f.fatigue + 8, 0, 100);
        nudgeClub(f, { trust: 2, mood: 1 });
        if (sim.rng.health.chance(0.12)) {
          cards.push(...knock(sim, f, true));
          text = `You press until your hamstring files a complaint (${rating.toFixed(1)}).`;
        } else text = rating >= 7.5 ? `You hunt in packs and they crack. ${rating.toFixed(1)}.` : `All running, not much end product. ${rating.toFixed(1)}, and legs like lead.`;
      } else if (choiceId === 'sit_deep') {
        rating = matchRating(sim, f, 0.5) + 0.1;
        buzzMult *= 0.5;
        if (rng.chance(0.2)) {
          nudgeClub(f, { trust: -3, mood: -3 });
          f.form = clamp(f.form - 3, 0, 100);
          text = `Ninety-first minute: they equalise from a ball you should have cleared. ${rating.toFixed(1)}.`;
        } else {
          nudgeClub(f, { trust: 4 });
          text = `Ten men behind the ball and the clock does the rest. ${rating.toFixed(1)}. The manager points at you.`;
        }
      } else if (choiceId === 'set_piece') {
        rating = matchRating(sim, f, 2.2 * swing);
        if (rating >= 7.5) {
          f.buzz = clamp(f.buzz + 10, 0, 100);
          nudgeClub(f, { trust: 3, mood: 4 });
          text = `The free kick. Top corner. ${rating.toFixed(1)}, and the moment people will describe wrongly for years.`;
        } else {
          rating -= 0.5;
          nudgeClub(f, { mood: -2 });
          text = `The big moment came and went over the bar. ${rating.toFixed(1)}.`;
        }
      } else {
        rating = matchRating(sim, f, 0.6) + 0.3;
        f.form = clamp(f.form + 2, 0, 100);
        nudgeClub(f, { trust: 3, mood: 2 });
        text = rating >= 7.5 ? `Ran the midfield. ${rating.toFixed(1)}, and the coach shook your hand.` : `Tidy, honest, unspectacular. ${rating.toFixed(1)}.`;
      }
      // The occasion: a derby swings the dressing room, the big stage swings everything.
      if (md.stakes === 'derby') {
        nudgeClub(f, { mood: rating >= 7 ? 4 : -4 });
        text += rating >= 7 ? ' Derby won, and the group chat is unbearable.' : ' A derby lost. Monday is long.';
      } else if (md.stakes === 'big_stage') {
        sim.state.player.stress = clamp(sim.state.player.stress + 4, 0, 100);
        buzzMult *= 1.5;
        if (sim.state.player.paths.fame.active) sim.state.player.paths.fame.reputation = clamp((sim.state.player.paths.fame.reputation ?? 50) + (rating >= 7.5 ? 2 : rating < 5.5 ? -2 : 0), 0, 100);
      }
      const goals = scoreGoals(sim, rating);
      f.apps++;
      f.goals += goals;
      if (goals) text += goals === 2 ? ' Two goals.' : ' A goal.';
      f.form = clamp(f.form + (rating - 6.3) * 1.5, 0, 100);
      f.buzz = clamp(f.buzz + Math.max(0, rating - 6.5) * (md.comp === 'league' ? 6 : 8) * (choiceId === 'spotlight' ? 1.4 : 1) * buzzMult, 0, 100);
      push(f, `${md.stakes === 'derby' ? 'Derby' : md.stakes === 'big_stage' ? 'Big stage' : md.comp === 'cup' ? 'Cup' : md.comp === 'school' ? 'School' : 'League'} v ${md.opponent}: ${rating.toFixed(1)}`);
      if (rating >= 7.8) {
        f.standouts++;
        if (f.buzz >= 25 || rating >= 9.2) {
          const trial = offerTrial(sim, f);
          if (trial) cards.push(trial);
        }
      }
      return { text, cards };
    }
    case 'football_trial': {
      const offer = f.offer;
      f.offer = undefined;
      if (!offer || f.stopped) return { text: 'The offer lapsed.', cards: [] };
      if (choiceId === 'stay') {
        f.buzz = Math.round(f.buzz * 0.6);
        push(f, 'Turned down a trial');
        return { text: `You stay at ${f.club}. Your mates are pleased. The scout's number stays in a drawer.`, cards: [] };
      }
      if (choiceId === 'miss') {
        f.trialsMissed++;
        f.buzz = Math.round(f.buzz * 0.5);
        push(f, 'Missed a trial');
        log(sim, { kind: 'system', title: 'Missed a trial', text: `Injured on the day ${offer.club} wanted to see you.`, significance: 2, eventId: 'football_trial_missed' });
        return { text: 'You miss it. They say they will call. Maybe they will.', cards: [] };
      }
      const hurt = choiceId === 'go_hurt';
      if (hurt && sim.rng.health.chance(0.3)) f.outDays += sim.rng.health.int(14, 42);
      if (rng.chance(trialChance(sim, f, offer.tier, hurt))) return { text: moveUp(sim, f, offer.tier, offer.club), cards: [] };
      f.buzz = Math.round(f.buzz * 0.5);
      f.form = clamp(f.form - 3, 0, 100);
      push(f, `Trial: not this time`);
      return { text: `Not this time. "Keep working," they say. Back to ${f.club} on Saturday.`, cards: [] };
    }
    case 'football_pro': {
      const offer = f.offer;
      f.offer = undefined;
      if (choiceId === 'sign' && offer) return { text: moveUp(sim, f, 4, offer.club), cards: [] };
      leaveFootball(sim, 'Chose study over a contract.');
      return { text: 'You turn it down. The coach calls it brave, then wrong, then brave again.', cards: [] };
    }
    case 'football_release': {
      if (choiceId === 'quit') return { text: leaveFootball(sim, 'Released, and done.') ?? '', cards: [] };
      if (f.tier === 4 && sim.state.player.job?.careerId === 'athlete') sim.state.player.job = undefined;
      const down = Math.max(0, f.tier - 2) as FootballTier;
      f.tier = down;
      f.club = clubName(sim, down);
      f.form = 50;
      f.buzz = 10;
      push(f, `Rebuilding at ${f.club}`);
      log(sim, { kind: 'system', title: 'Rebuilding', text: `Released, then straight back to it at ${f.club}.`, significance: 2, eventId: 'football_rebuild' });
      return { text: `${f.club} snap you up. More minutes, and a chip on your shoulder.`, cards: [] };
    }
  }
  return { text: '', cards: [] };
}

export interface FootballView {
  joined: boolean;
  canJoin?: string;
  club?: string;
  tier?: FootballTier;
  tierLabel?: string;
  bracket: string;
  pay?: string;
  focus?: TrainingFocus;
  doubleUp?: boolean;
  schoolOpen: boolean;
  form?: number;
  fatigue?: number;
  buzz?: number;
  outWeeks?: number;
  apps: number;
  goals: number;
  standouts: number;
  recent: string[];
  stopped?: string;
  /** Why the ladder stops here, when the era closes it. */
  ladderNote?: string;
  /** Why scouts won't call right now (police heat, a caution, exhaustion), in one line. */
  trialBar?: string;
  /** Paid football: manager trust, dressing-room mood, role, contract and rival. */
  trust?: number;
  mood?: number;
  role?: Role;
  contract?: string;
  rival?: string;
}

function trialBar(sim: Sim, f: FootballLife | undefined): string | undefined {
  if (!f || f.stopped) return undefined;
  const street = streetBar(sim);
  if (street) return `No scout trials: ${street.split(': ')[1] ?? street}`;
  if (f.fatigue >= EXHAUSTED) return 'Running on empty: a trial now would be on tired legs. Rest a week.';
  return undefined;
}

/** Everything the panel shows, in plain words. */
export function footballView(sim: Sim): FootballView {
  const raw = sim.state.player.football;
  const f = football(sim);
  const age = playerAge(sim);
  const base = { bracket: ageBracket(age), schoolOpen: schoolFixturesOpen(sim), apps: raw?.apps ?? 0, goals: raw?.goals ?? 0, standouts: raw?.standouts ?? 0, recent: raw?.recent ?? [] };
  if (!f) return { ...base, joined: false, canJoin: canJoinFootball(sim), ...(raw?.stopped ? { stopped: raw.stopped.reason } : {}) };
  const pay = tierPay(sim, f.tier, age);
  const weekly = pay.share > 0 ? ` (about ${formatMoney(multiply(weeklyAverage(sim), pay.share), { date: sim.state.day })} a week)` : '';
  return {
    ...base,
    joined: true,
    club: f.club,
    tier: f.tier,
    tierLabel: tierLabel(sim, f.tier),
    pay: `${pay.line}${weekly}`,
    focus: f.focus,
    doubleUp: f.doubleUp,
    form: Math.round(f.form),
    fatigue: Math.round(f.fatigue),
    buzz: Math.round(f.buzz),
    outWeeks: Math.ceil(f.outDays / 7),
    ...(ladderNote(sim) ? { ladderNote: ladderNote(sim) } : {}),
    ...(trialBar(sim, f) ? { trialBar: trialBar(sim, f) } : {}),
    ...(f.tier >= 2 ? { trust: Math.round(trustOf(f)), mood: Math.round(moodOf(f)), role: roleOf(f) } : {}),
    ...(f.contract ? { contract: `${f.contract.minutes ? 'Minutes promised' : f.contract.wageMult > 1 ? 'Top wage' : 'Standard'} · until ${yearOfDay(f.contract.until)}` } : {}),
    ...(f.rival ? { rival: f.rival.name } : {}),
  };
}
