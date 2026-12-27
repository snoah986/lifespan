/**
 * Interactive school life (DECISIONS.md #68): Primary → Secondary → College / Sixth Form → University, with UK and
 * US names. The player spends a small budget of actions each school term (study, sport, clubs, friends, trouble,
 * hustles, track and major choices). Those choices build visible attributes, grades, conduct, a sports record,
 * clubs, qualifications and honours. Grades feed the exam rolls in src/systems/education.ts via `schoolingBonus`.
 * Slice 2 reads the record for job and path pipelines.
 *
 * Pure: no DOM or React. Rolls use the `events` stream; friends come from the `npc` stream.
 */
import { effortRoom, roomFor } from '../systems/week';
import { TERM_DAYS, yearOfDay, yearsBetween, type Day } from './calendar';
import { log } from './events';
import { multiply, money, UNITS_PER_MAJOR } from './money';
import { addMoney, birthDayForAge, clamp, createNpc, playerAge, type Sim } from './sim';
import { takeMortgageWithSavings } from '../systems/housing';
import { joinFameLane } from '../paths/fame';
import type { VisibleAttributeId } from './attributes';
import { sportsStageAt } from '../world/historicalRuntime';
import type { SchoolLife } from './state';
import { FAILING_GRADES, HOT_HEAT, policeHeat, recentCaution, streetBar } from './earlyLife';
import { byCountry, byRegion, currencyOfCountry, type Region } from '../world/countries';
import { resolveCredential } from '../world/credentials';

export type SchoolStage = 'primary' | 'secondary' | 'college' | 'university' | 'adult';

export interface Option {
  id: string;
  label: string;
  /** Outcome tags tied to what the option actually does ("+Cash", "+Police heat"). */
  tags?: string[];
  /** Set when this option is closed right now (too hot, benched…). */
  reason?: string;
}

export interface SchoolActionView {
  id: string;
  stage: SchoolStage;
  label: string;
  hint: string;
  available: boolean;
  reason?: string;
  options?: Option[];
  /** The option already chosen (focus, track, major). */
  chosen?: string;
  /** Outcome tags tied to real mechanics ("+Grades", "-Energy"). */
  tags?: string[];
}

/** School actions per term (a term is ~4 months; primary steps are a term long). */
export const TERM_ACTIONS = 3;
const MAX_SCHOOL_FRIENDS = 6;

export const SPORT_LEVELS = ['Kickabout', 'House team', 'School team', 'District / county', 'Academy / varsity', 'Scouted'] as const;
export const MUSIC_LEVELS = ['Bedroom demos', 'School band', 'Gigs around town', 'Support slots', 'Signed', 'Scouted'] as const;

/** The four school crowds. They shape who you know, and who still knows you at forty. */
export const CLIQUES: Record<NonNullable<SchoolLife['clique']>, { label: string; hint: string }> = {
  popular: { label: 'Popular', hint: 'Parties, status and a wide circle. Reputation rises faster than grades.' },
  brainy: { label: 'Brainy', hint: 'The library crowd. Grades and qualifications; fewer parties.' },
  troublemakers: { label: 'Troublemakers', hint: 'The back row. Nerves, stories and a conduct record.' },
  sporty: { label: 'Sporty', hint: 'Training, teams and early mornings. Scouting notices.' },
};

const CLIQUE_TAGS: Record<string, string[]> = {
  popular: ['++Social', '+Rival'],
  brainy: ['+Grades', '+Social'],
  troublemakers: ['+Nerve', '-Conduct'],
  sporty: ['+Fitness', '+Stamina'],
};

/** Upkeep is charged weekly by the finance system, in weeks of average earnings. */
export const VEHICLES: Record<NonNullable<SchoolLife['vehicle']>, { label: string; costWeeks: number; upkeepWeeks: number }> = {
  scooter: { label: 'Scooter', costWeeks: 8, upkeepWeeks: 0.03 },
  car: { label: 'Second-hand car', costWeeks: 30, upkeepWeeks: 0.07 },
};

/** Where you live while studying. Deposits are real cash; rent and mortgages run through finance.ts. */
export const LIVING: Record<NonNullable<SchoolLife['living']>, { label: string; depositWeeks: number; hint: string }> = {
  family: { label: 'Family home', depositWeeks: 0, hint: 'No deposit, no freedom. Cheap and quiet.' },
  flatshare: { label: 'Flatshare', depositWeeks: 4, hint: 'A room in a shared flat. Independence, thin walls.' },
  own_place: { label: 'Your own place', depositWeeks: 12, hint: 'A small flat of your own. Expensive, and yours.' },
};

export function emptySchooling(): SchoolLife {
  return { grades: 50, conduct: 70, social: 40, dissertation: 0, internships: 0, sports: {}, clubs: {}, record: { detentions: 0, suspensions: 0, truancies: 0, expulsions: 0 }, qualifications: [], term: { index: -1, taken: [] } };
}

export function schooling(sim: Sim): SchoolLife {
  return (sim.state.player.schooling ??= emptySchooling());
}

export function schoolStage(sim: Sim): SchoolStage | undefined {
  const st = sim.state.player.education.stage;
  return st === 'primary' ? 'primary' : st === 'secondary' ? 'secondary' : st === 'sixth_form' ? 'college' : st === 'university' ? 'university' : undefined;
}

/** "Sixth form" in London, "High school" in New York, etc. */
export function stageLabel(sim: Sim, stage = schoolStage(sim)): string {
  const region = sim.state.region;
  const age = playerAge(sim);
  switch (stage) {
    case 'primary':
      return byRegion(region, { us: 'Elementary school', uk: 'Primary school', de: 'Grundschule' });
    case 'secondary':
      return byRegion(region, { us: age < 14 ? 'Middle school' : 'High school', uk: 'Secondary school', de: 'Oberschule' });
    case 'college':
      return byRegion(region, { us: 'High school (senior years)', uk: 'Sixth form / College', de: 'Gymnasiale Oberstufe' });
    case 'university':
      return byRegion(region, { us: 'College', uk: 'University', de: 'Universität' });
    case 'adult':
      return 'Adult study';
    default:
      return sim.state.player.education.stage === 'finished' ? 'Left education' : 'Not at school yet';
  }
}

/** Grades shift the exam rolls: −3 … +3 on the 1–20 academic scale. 50 (the default) changes nothing. */
export function schoolingBonus(sim: Sim): number {
  const sc = sim.state.player.schooling;
  return sc ? clamp((sc.grades - 50) / 12, -3, 3) : 0;
}

// ---------------------------------------------------------------------------------------------------------------------
// Catalogues

export const SUBJECT_FOCUS: Record<string, { label: string; attributes: VisibleAttributeId[] }> = {
  sciences: { label: 'Sciences', attributes: ['analytical', 'intelligence'] },
  maths: { label: 'Maths', attributes: ['mathAptitude', 'analytical'] },
  humanities: { label: 'History and English', attributes: ['languageAptitude', 'memory'] },
  languages: { label: 'Languages', attributes: ['languageAptitude', 'memory'] },
  arts: { label: 'Art, music and drama', attributes: ['creativity', 'charisma'] },
  technical: { label: 'Technical drawing and woodwork', attributes: ['coordination', 'analytical'] },
};

export const SPORTS: Record<string, { uk: string; us: string; de: string; attributes: VisibleAttributeId[] }> = {
  football: { uk: 'Football', us: 'Soccer', de: 'Football', attributes: ['fitness', 'coordination'] },
  athletics: { uk: 'Athletics', us: 'Track and field', de: 'Athletics', attributes: ['fitness', 'stamina'] },
  basketball: { uk: 'Basketball', us: 'Basketball', de: 'Basketball', attributes: ['coordination', 'strength'] },
  bat_ball: { uk: 'Cricket', us: 'Baseball', de: 'Handball', attributes: ['coordination', 'courage'] },
  swimming: { uk: 'Swimming', us: 'Swimming', de: 'Swimming', attributes: ['stamina', 'fitness'] },
  rugby: { uk: 'Rugby', us: 'Football', de: 'Rugby', attributes: ['strength', 'courage'] },
};

export const CLUBS: Record<string, { label: string; attributes: VisibleAttributeId[] }> = {
  reading: { label: 'Reading club', attributes: ['languageAptitude', 'memory'] },
  art: { label: 'Art club', attributes: ['creativity'] },
  music: { label: 'Music', attributes: ['creativity', 'coordination'] },
  drama: { label: 'Drama', attributes: ['charisma', 'publicSpeaking'] },
  debate: { label: 'Debating', attributes: ['publicSpeaking', 'assertiveness'] },
  chess: { label: 'Chess club', attributes: ['analytical', 'memory'] },
  student_paper: { label: 'Student paper', attributes: ['languageAptitude', 'networking'] },
  politics: { label: 'Political society', attributes: ['publicSpeaking', 'networking'] },
  film: { label: 'Film society', attributes: ['creativity', 'networking'] },
};

export const TRACKS: Record<string, { uk: string; us: string; de: string; academic: boolean }> = {
  academic: { uk: 'A-levels', us: 'College prep / AP classes', de: 'Abitur', academic: true },
  applied: { uk: 'BTEC', us: 'General diploma', de: 'Fachabitur', academic: true },
  vocational: { uk: 'Vocational trade course', us: 'Vocational / shop classes', de: 'Berufsfachschule', academic: false },
  apprenticeship: { uk: 'Apprenticeship', us: 'Apprenticeship', de: 'Ausbildung (dual apprenticeship)', academic: false },
};

/** Exam-room ability on the 1–20 attribute scale, moved ±3 by school-life grades (0 by default). */
export function academicScore(sim: Sim): number {
  const a = sim.state.player.attributes;
  return (a.intelligence * 2 + a.memory + a.analytical + a.languageAptitude + a.mathAptitude) / 6 + schoolingBonus(sim);
}

export const MAJORS: Record<string, { label: string; attributes: VisibleAttributeId[]; minGrades: number }> = {
  law: { label: 'Law', attributes: ['languageAptitude', 'assertiveness'], minGrades: 62 },
  medicine: { label: 'Medicine', attributes: ['intelligence', 'stressTolerance'], minGrades: 68 },
  stem: { label: 'Sciences and computing', attributes: ['analytical', 'mathAptitude'], minGrades: 55 },
  engineering: { label: 'Engineering', attributes: ['mathAptitude', 'analytical'], minGrades: 55 },
  business: { label: 'Economics and business', attributes: ['mathAptitude', 'networking'], minGrades: 50 },
  media: { label: 'Arts and media', attributes: ['creativity', 'charisma'], minGrades: 45 },
  politics: { label: 'Humanities (history, politics, languages)', attributes: ['languageAptitude', 'publicSpeaking'], minGrades: 50 },
  sports_science: { label: 'Sports science', attributes: ['fitness', 'analytical'], minGrades: 45 },
  education: { label: 'Education', attributes: ['empathy', 'publicSpeaking'], minGrades: 45 },
};

/** Police heat one risky hustle adds (paths.crime.heat; it cools by about four a month while you are not in the trade). */
export const RISKY_HEAT = 10;

function hustleOption(sim: Sim, id: string): Option {
  const h = HUSTLES[id]!;
  const f = sim.state.player.football;
  const weekend = (id === 'saturday_job' || id === 'cafe_weekend') && f && !f.stopped;
  const tags = h.risky ? ['++Cash', '+Police heat', 'Caught risk'] : weekend ? ['+Cash', '-Grades', '-Match form'] : ['+Cash', '-Grades'];
  const reason = h.risky && policeHeat(sim) >= HOT_HEAT ? 'Too hot. Lie low a few months.' : undefined;
  return { id, label: h.label, tags, ...(reason ? { reason } : {}) };
}

/** A police caution: on the record, off the team sheet, and the scouts stop calling for a while. */
function caution(sim: Sim, sc: SchoolLife, what: string): string {
  sc.cautions = (sc.cautions ?? 0) + 1;
  sc.lastCautionDay = sim.state.day;
  bump(sc, 'conduct', -12);
  if (!sim.state.player.flags.includes('police_caution')) sim.state.player.flags.push('police_caution');
  log(sim, { kind: 'event', title: 'Police caution', text: `${what}: picked up by the police and cautioned, with a parent in the room.`, significance: 3, eventId: 'police_caution' });
  return 'A police car, a station waiting room, a parent who will not look at you. A formal caution. It goes on the record, and the coach hears by Monday.';
}

/** Why the school team won't pick you this term. */
function teamBlocker(sim: Sim, sc: SchoolLife): string | undefined {
  if (sc.grades < FAILING_GRADES) return 'Benched: failing grades. Get them back above 25.';
  const term = termIndex(sim.state.day);
  if (sc.term.index === term && sc.term.taken.includes('truant')) return 'Dropped: you bunked off this term.';
  const f = sim.state.player.football;
  if (f && !f.stopped && f.outDays > 0) return `Injured: out for ${f.outDays} more days.`;
  if (recentCaution(sim, sc) || policeHeat(sim) >= HOT_HEAT) return streetBar(sim);
  return undefined;
}

/** School football on top of a club: the scouts see more of you, and so do the knocks. */
function schoolFootballLoad(sim: Sim): string {
  const f = sim.state.player.football;
  if (!f || f.stopped) return '';
  f.buzz = clamp(f.buzz + 4, 0, 100);
  f.fatigue = clamp(f.fatigue + 8, 0, 100);
  if (f.outDays === 0 && sim.rng.health.chance(0.08 + f.fatigue / 500)) {
    f.outDays = sim.rng.health.int(7, 21);
    return ` A knock in the last minute: out for ${f.outDays} days.`;
  }
  return '';
}

const HUSTLES: Record<string, { label: string; share: number; risky: boolean }> = {
  paper_round: { label: 'Paper round', share: 0.05, risky: false },
  saturday_job: { label: 'Saturday job', share: 0.1, risky: false },
  babysitting: { label: 'Babysitting for the neighbours', share: 0.06, risky: false },
  cafe_weekend: { label: 'Weekend café shift', share: 0.12, risky: false },
  tutoring: { label: 'Tutoring the year below', share: 0.14, risky: false },
  selling: { label: 'Selling things in the playground', share: 0.12, risky: true },
  ticket_tout: { label: 'Touting tickets outside the ground', share: 0.2, risky: true },
  essay_mill: { label: 'Writing essays for money', share: 0.22, risky: true },
};

/** Exam marks read coursework as well as the running grade. */
export function courseworkBonus(sim: Sim): number {
  const sc = sim.state.player.schooling;
  return sc ? (sc.coursework ?? 0) / 100 * 2 : 0;
}

/** Scouting bars for the two routes out of school sport and music. */
export function scoutingBars(sim: Sim): { sports: { id: string; label: string; level: number; max: number; scouted: boolean }[]; music: { level: number; max: number; scouted: boolean } | undefined } {
  const sc = sim.state.player.schooling;
  const sports = Object.entries(sc?.sports ?? {}).filter(([, r]) => r.seasons > 0).map(([id, r]) => ({ id, label: SPORTS[id]?.[sim.state.region] ?? id, level: r.level, max: SPORT_LEVELS.length - 1, scouted: r.level >= 4 }));
  const music = sc?.music ? { level: sc.music.level, max: MUSIC_LEVELS.length - 1, scouted: sc.music.level >= 3 } : undefined;
  return { sports, music };
}

// ---------------------------------------------------------------------------------------------------------------------
// Helpers

function nudgeAttr(sim: Sim, id: VisibleAttributeId, delta: number): void {
  const a = sim.state.player.attributes;
  a[id] = clamp(a[id] + delta, 1, 20);
}

/** A chance at +1 to each attribute, better with effort (deterministic `events` stream). */
function practise(sim: Sim, ids: readonly VisibleAttributeId[], chance = 0.35): void {
  for (const id of ids) if (sim.rng.events.chance(chance)) nudgeAttr(sim, id, 1);
}

function skillOf(sim: Sim, ids: readonly VisibleAttributeId[]): number {
  const a = sim.state.player.attributes;
  return ids.reduce((sum, id) => sum + a[id], 0) / ids.length / 20; // 0–1
}

function bump(sc: SchoolLife, field: 'grades' | 'conduct' | 'social', delta: number): void {
  sc[field] = clamp(Math.round(sc[field] + delta), 0, 100);
}

function sportName(sim: Sim, id: string): string {
  return SPORTS[id]?.[sim.state.region] ?? id;
}

export function examName(sim: Sim): string {
  if (sim.state.region === 'us') return 'finals';
  // Berlin's Mittlerer Schulabschluss exam at the end of year 10 dates from the 2004 school law.
  if (sim.state.region === 'de') return yearOfDay(sim.state.day) >= 2004 ? 'the MSA (year 10 exams)' : 'year 10 exams';
  return yearOfDay(sim.state.day) >= 1988 ? 'GCSEs' : 'O-levels';
}

function termIndex(day: Day): number {
  return Math.floor(day / TERM_DAYS);
}

function opts(record: Record<string, { label?: string; uk?: string; us?: string; de?: string }>, sim: Sim): Option[] {
  return Object.entries(record).map(([id, v]) => ({ id, label: v.label ?? v[sim.state.region] ?? id }));
}

// ---------------------------------------------------------------------------------------------------------------------
// Actions

interface ActionDef {
  id: string;
  stages: SchoolStage[];
  label: (sim: Sim) => string;
  hint: string;
  options?: (sim: Sim) => Option[];
  chosen?: (sc: SchoolLife) => string | undefined;
  minAge?: number;
  blocker?: (sim: Sim, sc: SchoolLife) => string | undefined;
  /** Doesn't use the term budget (a decision, not an activity). */
  free?: boolean;
  /** Outcome tags for the action as a whole (options carry their own). */
  tags?: (sim: Sim, sc: SchoolLife) => string[];
  run: (sim: Sim, sc: SchoolLife, option?: string) => string;
}

function sportAction(sim: Sim, sc: SchoolLife, sport: string, ceiling: number): string {
  const def = SPORTS[sport];
  if (!def) return '';
  const rec = (sc.sports[sport] ??= { level: 0, seasons: 0 });
  rec.seasons++;
  practise(sim, def.attributes, 0.4);
  const odds = 0.25 + skillOf(sim, def.attributes) * 0.6 - rec.level * 0.08;
  const name = sportName(sim, sport);
  const score = Math.round(def.attributes.reduce((sum, id) => sum + (sim.state.player.attributes[id] ?? 10), 0) / def.attributes.length / 20 * 100);
  const datedStage = sportsStageAt(sim.content.sportsPathways, sim.state.country, sport === 'bat_ball' ? (byCountry(sim.state.country, { US: 'baseball', UK: 'cricket', DE: 'handball' })) : sport, playerAge(sim), score);
  const datedStages = sim.content.sportsPathways.find((pack) => pack.country === sim.state.country)?.sports.find((item) => item.id === (sport === 'bat_ball' ? (byCountry(sim.state.country, { US: 'baseball', UK: 'cricket', DE: 'handball' })) : sport))?.stages ?? [];
  const datedCeiling = datedStage ? Math.min(ceiling, Math.max(1, datedStages.findIndex((stage) => stage.id === datedStage.id) + 2)) : ceiling;
  if (rec.level < datedCeiling && sim.rng.events.chance(clamp(odds, 0.05, 0.9))) {
    rec.level++;
    bump(sc, 'social', 3);
    if (rec.level >= 3) log(sim, { kind: 'milestone', title: `${name}: ${SPORT_LEVELS[rec.level]}`, text: `Picked for ${SPORT_LEVELS[rec.level]!.toLowerCase()} ${name.toLowerCase()}.`, significance: rec.level >= 4 ? 4 : 2, eventId: 'school_sport' });
    return `${name}: you make the ${SPORT_LEVELS[rec.level]!.toLowerCase()}.`;
  }
  return rec.level >= datedCeiling ? `${name}: another season at ${SPORT_LEVELS[rec.level]!.toLowerCase()} level. You are as good as this stage of life allows.` : `${name}: a season of mud and early mornings. Not picked this time.`;
}

function clubAction(sim: Sim, sc: SchoolLife, club: string): string {
  const def = CLUBS[club];
  if (!def) return '';
  const fresh = sc.clubs[club] === undefined;
  sc.clubs[club] ??= sim.state.day;
  delete sc.clubsLeft?.[club];
  practise(sim, def.attributes, fresh ? 0.3 : 0.45);
  bump(sc, 'social', 2);
  return fresh ? `You join ${def.label.toLowerCase()}.` : `Another term of ${def.label.toLowerCase()}. You are getting good at it.`;
}

function trouble(sim: Sim, sc: SchoolLife, severity: number): string {
  bump(sc, 'conduct', -severity);
  if (sc.conduct <= 0) return expel(sim, sc);
  if (sc.conduct < 25 && sim.rng.events.chance(0.4)) {
    sc.record.suspensions++;
    bump(sc, 'grades', -4);
    log(sim, { kind: 'system', title: 'Suspended', text: 'Sent home for a week. A letter went with you.', significance: 3, eventId: 'school_trouble' });
    return 'Suspended for a week. A letter goes home with you.';
  }
  sc.record.detentions++;
  return 'Detention. You learn the exact pattern of the classroom ceiling.';
}

function expel(sim: Sim, sc: SchoolLife): string {
  const ed = sim.state.player.education;
  sc.record.expulsions++;
  if (!sim.state.player.flags.includes('expelled')) sim.state.player.flags.push('expelled');
  if (ed.stage === 'university' || ed.stage === 'sixth_form') {
    const where = stageLabel(sim).toLowerCase();
    ed.stage = 'finished';
    sc.droppedOut = true;
    log(sim, { kind: 'milestone', title: 'Asked to leave', text: `Asked to leave ${where}, and not invited back.`, significance: 4, eventId: 'school_expelled' });
    return 'You are asked to leave, and not invited back. Your education is over, for now.';
  }
  // Below leaving age you are simply moved on to another school, with a fresh, wary start.
  sc.conduct = 40;
  sc.social = Math.max(10, sc.social - 15);
  log(sim, { kind: 'milestone', title: 'Expelled', text: 'Expelled, and sent to another school across the borough.', significance: 4, eventId: 'school_expelled' });
  return 'Expelled. On Monday you start at another school, where they have already heard about you.';
}

const ACTIONS: readonly ActionDef[] = [
  // ---- Primary ----
  {
    id: 'study',
    tags: () => ['+Grades', '+Coursework', '-Social'],
    stages: ['primary', 'secondary', 'college'],
    label: () => 'Study hard',
    hint: 'Homework done, hand up, front row. Grades and a sharper mind.',
    run: (sim, sc) => {
      const focus = sc.focus ? SUBJECT_FOCUS[sc.focus]?.attributes : undefined;
      practise(sim, focus ?? ['intelligence', 'memory'], 0.3);
      bump(sc, 'grades', 4 + Math.round(skillOf(sim, ['intelligence', 'memory', 'analytical']) * 6));
      sc.coursework = clamp((sc.coursework ?? 0) + 4, 0, 100);
      bump(sc, 'social', -1);
      return 'You put the work in. The teachers notice, and so, less kindly, does everyone else.';
    },
  },
  {
    id: 'sports_day',
    tags: () => ['+Fitness', '+Social'],
    stages: ['primary'],
    label: () => 'Sports day and playground games',
    hint: 'Running, kicking, falling over. Fitness, and a first taste of a sport.',
    options: (sim) => opts(SPORTS, sim).filter((o) => o.id !== 'rugby'),
    run: (sim, sc, option = 'athletics') => {
      bump(sc, 'social', 2);
      return sportAction(sim, sc, option, 2);
    },
  },
  {
    id: 'club',
    tags: () => ['+Skills', '+Social'],
    stages: ['primary', 'secondary', 'college'],
    label: () => 'Join a club',
    hint: 'Reading, art, music, drama, debating, chess. Skills, and people like you.',
    options: (sim) => {
      const stage = schoolStage(sim);
      const list = stage === 'primary' ? ['reading', 'art', 'music'] : ['music', 'drama', 'debate', 'chess', 'art'];
      return list.map((id) => ({ id, label: CLUBS[id]!.label }));
    },
    run: (sim, sc, option = 'reading') => clubAction(sim, sc, option),
  },
  {
    id: 'make_friends',
    tags: () => ['+Social', 'Friend chance'],
    stages: ['primary', 'secondary', 'college', 'university'],
    label: () => 'Make friends',
    hint: 'Swap things, share things, sit together at lunch. A friend can last a lifetime.',
    run: (sim, sc) => {
      bump(sc, 'social', 6);
      practise(sim, ['charisma', 'empathy'], 0.25);
      const s = sim.state;
      const friends = Object.values(s.npcs).filter((n) => n.context === 'school' && n.bond === 'friend').length;
      if (friends >= MAX_SCHOOL_FRIENDS || !sim.rng.events.chance(0.45 + skillOf(sim, ['charisma', 'empathy']) * 0.4)) return 'Lunchtimes are friendlier, though nobody you would call a best friend yet.';
      const age = playerAge(sim);
      const npc = createNpc(sim, sim.rng.npc, { birthDay: birthDayForAge(sim, sim.rng.npc, age), bond: 'friend', context: 'school', relationship: 45 });
      log(sim, { kind: 'event', title: 'A new friend', text: `Became friends with ${npc.firstName} ${npc.surname} at school.`, significance: 2, npcIds: [npc.id], eventId: 'school_friend' });
      return `You and ${npc.firstName} become inseparable, at least until the next falling-out.`;
    },
  },
  {
    id: 'act_up',
    tags: () => ['+Nerve', '+Social', '-Conduct'],
    stages: ['primary', 'secondary'],
    label: (sim) => (schoolStage(sim) === 'primary' ? 'Act up' : 'Playground trouble'),
    hint: 'Talk back, start something, see what happens. Courage and popularity of a kind; the school keeps a record.',
    run: (sim, sc) => {
      practise(sim, ['courage', 'assertiveness'], 0.3);
      bump(sc, 'social', 3);
      return trouble(sim, sc, schoolStage(sim) === 'primary' ? 10 : 16);
    },
  },
  // ---- Secondary ----
  {
    id: 'focus',
    stages: ['secondary'],
    label: () => 'Choose subjects',
    hint: 'What you concentrate on shapes what you are good at, and which doors open later.',
    options: (sim) => opts(SUBJECT_FOCUS, sim),
    chosen: (sc) => sc.focus,
    free: true,
    minAge: 13,
    run: (_sim, sc, option = 'sciences') => {
      sc.focus = option;
      return `You put your name down for ${SUBJECT_FOCUS[option]!.label.toLowerCase()}.`;
    },
  },
  {
    id: 'exam_prep',
    tags: (_sim, sc) => (sc.effort === 'cramming' ? ['++Exam marks', '+Stress', '-Health'] : sc.effort === 'coasting' ? ['+Exam marks', '+Stress'] : ['+Exam marks', '+Stress']),
    stages: ['secondary', 'college'],
    label: (sim) => (schoolStage(sim) === 'college' ? (byRegion(sim.state.region, { us: 'Cram for the SATs', uk: 'Revise for finals', de: 'Revise for the Abitur' })) : `Revise for ${examName(sim)}`),
    hint: 'Past papers and late nights. Better results, at the price of some stress and sleep.',
    minAge: 14,
    run: (sim, sc) => {
      const effort = sc.effort ?? 'steady';
      const gain = (effort === 'cramming' ? 9 : effort === 'coasting' ? 3 : 6) + Math.round(skillOf(sim, ['memory', 'stressTolerance']) * 6);
      bump(sc, 'grades', gain);
      sc.coursework = clamp((sc.coursework ?? 0) + (effort === 'cramming' ? 8 : 4), 0, 100);
      sim.state.player.stress = clamp(sim.state.player.stress + (effort === 'cramming' ? 12 : 6), 0, 100);
      if (effort === 'cramming') sim.state.player.health = clamp(sim.state.player.health - 1, 0, 100);
      practise(sim, ['memory'], 0.3);
      return effort === 'cramming'
        ? 'Past papers until two in the morning, every night for a fortnight. It goes in, and so does the tiredness.'
        : 'Flashcards, past papers, a desk lamp at midnight. It goes in, mostly.';
    },
  },
  {
    id: 'effort',
    stages: ['secondary', 'college', 'university'],
    label: () => 'Set your study effort',
    hint: 'Coast, keep steady, or cram. Cramming buys marks with stress and sleep.',
    options: () => [
      { id: 'coasting', label: 'Coast: do the minimum', tags: ['-Stress', '-Exam marks'] },
      { id: 'steady', label: 'Steady: keep up', tags: ['Normal exam marks'] },
      { id: 'cramming', label: 'Cram: all hours', tags: ['+Exam marks', '+Stress', '-Health'] },
    ],
    chosen: (sc) => sc.effort,
    free: true,
    run: (sim, sc, option = 'steady') => {
      sc.effort = option as NonNullable<SchoolLife['effort']>;
      if (option === 'coasting') sim.state.player.stress = clamp(sim.state.player.stress - 4, 0, 100);
      return option === 'coasting' ? 'You do enough to stay out of trouble, and not a page more.' : option === 'cramming' ? 'Every hour is a study hour from now on. Sleep is a rumour.' : 'A steady term: enough work, enough rest.';
    },
  },
  {
    id: 'cheat',
    tags: () => ['+Grades', '-Conduct', 'Caught risk'],
    stages: ['secondary', 'college', 'university'],
    label: () => 'Bend the rules',
    hint: 'Copy the answers, buy the essay, use the phone in the exam. Grades now; a record if you are caught.',
    minAge: 14,
    run: (sim, sc) => {
      const caught = sim.rng.events.chance(clamp(0.16 + (sc.cheated ?? 0) * 0.1 + (70 - sc.conduct) / 300, 0.1, 0.6));
      if (caught) {
        sc.cheated = (sc.cheated ?? 0) + 1;
        bump(sc, 'grades', -6);
        const severity = 12 + (sc.cheated ?? 1) * 6;
        return `Caught. The paper is taken off you and the word “malpractice” goes in the file. ${trouble(sim, sc, severity)}`;
      }
      bump(sc, 'grades', 9);
      sc.coursework = clamp((sc.coursework ?? 0) + 12, 0, 100);
      bump(sc, 'conduct', -3);
      practise(sim, ['assertiveness', 'analytical'], 0.25);
      return 'It works. The marks are better than the work, and only you know the difference.';
    },
  },
  {
    id: 'team',
    tags: (sim) => (sim.state.player.football && !sim.state.player.football.stopped ? ['+Selection odds', '+Scout buzz', '-Energy', '+Knock risk'] : ['+Selection odds', '+Fitness']),
    stages: ['secondary', 'college', 'university'],
    label: (sim) => (schoolStage(sim) === 'university' ? 'Varsity sport' : schoolStage(sim) === 'college' ? 'Sports trials' : 'School team'),
    hint: 'Train, try out, travel to away matches. The best get noticed by people who matter.',
    options: (sim) => opts(SPORTS, sim),
    blocker: (sim, sc) => teamBlocker(sim, sc),
    run: (sim, sc, option = 'football') => {
      const stage = schoolStage(sim);
      const text = sportAction(sim, sc, option, stage === 'secondary' ? 3 : stage === 'college' ? 4 : 5);
      return option === 'football' ? `${text}${schoolFootballLoad(sim)}` : text;
    },
  },
  {
    id: 'truant',
    tags: () => ['+Happiness', '-Grades', '+Truancy record', '45% caught'],
    stages: ['secondary', 'college'],
    label: (sim) => (byRegion(sim.state.region, { us: 'Cut class', uk: 'Bunk off', de: 'Skip school' })),
    hint: 'A day in the park instead of double maths. Fun now; the register remembers.',
    run: (sim, sc) => {
      sc.record.truancies++;
      bump(sc, 'grades', -3);
      sim.state.player.happiness = clamp(sim.state.player.happiness + 4, 0, 100);
      if (sim.rng.events.chance(0.45)) return `Caught. ${trouble(sim, sc, 10)}`;
      return 'A whole day nobody accounts for. It is glorious, and it is not repeated in your report.';
    },
  },
  {
    id: 'hustle',
    stages: ['secondary', 'college'],
    label: () => 'Earn some money',
    hint: 'A paper round, a Saturday job, or selling things you probably should not. Money, less homework.',
    minAge: 13,
    options: (sim) => Object.keys(HUSTLES).map((id) => hustleOption(sim, id)),
    run: (sim, sc, option = 'paper_round') => {
      const h = HUSTLES[option] ?? HUSTLES.paper_round!;
      if (h.risky && policeHeat(sim) >= HOT_HEAT) return 'Too hot. Lie low for a few months first.';
      const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
      const earned = multiply(awe, h.share * 4);
      addMoney(sim, earned);
      sc.hustleEarned = sc.hustleEarned ? { currency: earned.currency, units: sc.hustleEarned.units + earned.units } : earned;
      bump(sc, 'grades', -1);
      practise(sim, ['ambition', 'networking'], 0.25);
      if (h.risky) {
        if (!sim.state.player.flags.includes('teen_hustler')) sim.state.player.flags.push('teen_hustler');
        sc.streetHustles = (sc.streetHustles ?? 0) + 1;
        const c = sim.state.player.paths.crime;
        const before = c.heat;
        c.heat = clamp(c.heat + RISKY_HEAT, 0, 100);
        // Police take an interest once a name keeps coming up: a caution goes on the record.
        if (before >= 15 && sim.rng.events.chance(0.2 + before / 100)) return `${caution(sim, sc, h.label)}`;
        if (sim.rng.events.chance(0.3)) return `Good money until a teacher finds the stock. ${trouble(sim, sc, 14)}`;
        return 'Business is brisk. You learn about supply, demand and keeping a straight face.';
      }
      const weekend = option === 'saturday_job' || option === 'cafe_weekend';
      const f = sim.state.player.football;
      if (weekend && f && !f.stopped) {
        f.fatigue = clamp(f.fatigue + 10, 0, 100);
        f.form = clamp(f.form - 5, 0, 100);
        return `${h.label}: money of your own, and Saturday mornings with legs like lead. The coach notices.`;
      }
      return `${h.label}: early mornings and a little money of your own.`;
    },
  },
  {
    id: 'band',
    tags: () => ['+Music level', '+Social'],
    stages: ['secondary', 'college'],
    label: () => 'Play in a band',
    hint: 'Rehearsals in a garage, first gigs, a demo passed around. Scouting notices at three levels.',
    minAge: 13,
    run: (sim, sc) => {
      const rec = (sc.music ??= { level: 0, terms: 0 });
      rec.terms++;
      delete sc.clubsLeft?.band;
      practise(sim, ['creativity', 'coordination', 'charisma'], 0.4);
      bump(sc, 'social', 3);
      const odds = clamp(0.3 + skillOf(sim, ['creativity', 'coordination']) * 0.55 - rec.level * 0.07, 0.1, 0.9);
      if (rec.level < MUSIC_LEVELS.length - 1 && sim.rng.events.chance(odds)) {
        rec.level++;
        if (rec.level >= 3) log(sim, { kind: 'milestone', title: `Music: ${MUSIC_LEVELS[rec.level]}`, text: `The band reaches ${MUSIC_LEVELS[rec.level]!.toLowerCase()}.`, significance: rec.level >= 4 ? 4 : 2, eventId: 'school_music' });
        return `The band gets to ${MUSIC_LEVELS[rec.level]!.toLowerCase()}. Somebody in the audience knows somebody.`;
      }
      return rec.level >= MUSIC_LEVELS.length - 1 ? 'Another term of the same set, tighter every time. You are as good as this stage allows.' : 'Rehearsals, a cancelled gig, a demo nobody hears. Not this term.';
    },
  },
  {
    id: 'clique',
    stages: ['secondary', 'college'],
    label: () => 'Pick your crowd',
    hint: 'Popular, brainy, troublemakers or sporty. It shapes your term, and the people who remember you.',
    options: () => Object.entries(CLIQUES).map(([id, c]) => ({ id, label: c.label, tags: CLIQUE_TAGS[id] ?? [] })),
    chosen: (sc) => sc.clique,
    free: true,
    run: (sim, sc, option = 'popular') => {
      const cafe = option as NonNullable<SchoolLife['clique']>;
      sc.clique = cafe;
      (sc.classmateIds ??= []);
      const rng = sim.rng.npc;
      const age = playerAge(sim);
      const names: string[] = [];
      for (let i = 0; i < 2; i++) {
        if (sc.classmateIds.length >= 6) break;
        const npc = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, age), bond: 'friend', context: 'school', relationship: 40 });
        sc.classmateIds.push(npc.id);
        names.push(`${npc.firstName} ${npc.surname}`);
      }
      if (!sc.rivalId) {
        const rival = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, age), bond: 'acquaintance', context: 'school', relationship: -25 });
        sc.rivalId = rival.id;
        names.push(`${rival.firstName} ${rival.surname} (a rival, from the start)`);
      }
      bump(sc, 'social', cafe === 'popular' ? 8 : cafe === 'troublemakers' ? 3 : 4);
      if (cafe === 'brainy') bump(sc, 'grades', 3);
      if (cafe === 'troublemakers') bump(sc, 'conduct', -6);
      if (cafe === 'sporty') practise(sim, ['fitness', 'stamina'], 0.5);
      if (!sim.state.player.flags.includes(`school_clique_${cafe}`)) sim.state.player.flags.push(`school_clique_${cafe}`);
      return `You fall in with the ${CLIQUES[cafe].label.toLowerCase()} crowd: ${names.join(', ') || 'the usual faces'}.`;
    },
  },
  // ---- College / sixth form ----
  {
    id: 'track',
    stages: ['college'],
    label: () => 'Choose a track',
    hint: 'Academic, applied, a trade, or an apprenticeship. It decides what comes after.',
    options: (sim) => opts(TRACKS, sim),
    chosen: (sc) => sc.track,
    free: true,
    blocker: (_sim, sc) => (sc.track ? 'You have already chosen a track.' : undefined),
    run: (sim, sc, option = 'academic') => {
      sc.track = option;
      const label = TRACKS[option]![sim.state.region];
      log(sim, { kind: 'milestone', title: label, text: `Chose ${label.toLowerCase()}.`, significance: 2, eventId: 'school_track' });
      return `${label} it is.`;
    },
  },
  {
    id: 'coursework',
    stages: ['secondary', 'college'],
    label: () => 'Push the coursework',
    hint: 'Folders, practicals and deadlines. Steady marks for steady work; exams read it.',
    run: (sim, sc) => {
      bump(sc, 'grades', 4);
      sc.coursework = clamp((sc.coursework ?? 0) + 14, 0, 100);
      practise(sim, sc.track === 'vocational' || sc.track === 'apprenticeship' ? ['coordination', 'stamina'] : ['analytical', 'languageAptitude'], 0.35);
      return 'Everything handed in on time, which surprises everyone, including you.';
    },
  },
  {
    id: 'activism',
    stages: ['college', 'university'],
    label: (sim) => (schoolStage(sim) === 'university' ? 'Student union and activism' : 'Student council and campaigns'),
    hint: 'Meetings, marches and motions. A voice, and a reputation with the authorities.',
    run: (sim, sc) => {
      practise(sim, ['publicSpeaking', 'assertiveness', 'networking'], 0.35);
      if (!sim.state.player.flags.includes('student_activist')) sim.state.player.flags.push('student_activist');
      bump(sc, 'social', 3);
      if (sim.rng.events.chance(0.2)) {
        bump(sc, 'conduct', -8);
        return 'A sit-in that goes on a night too long. Your name is taken down.';
      }
      return 'You speak at a meeting and people listen. Some of them even agree.';
    },
  },
  // ---- University ----
  {
    id: 'major',
    stages: ['university'],
    label: (sim) => (byRegion(sim.state.region, { us: 'Declare a major', uk: 'Choose your degree', de: 'Choose your subject' })),
    hint: 'Law, medicine, sciences, engineering, business, media, politics, sport, teaching. It decides your first jobs.',
    options: () => Object.entries(MAJORS).map(([id, m]) => ({ id, label: m.label })),
    chosen: (sc) => sc.major,
    free: true,
    blocker: (sim, sc) =>
      sim.state.player.education.applications?.accepted && sim.state.player.education.applications.accepted !== 'declined'
        ? 'Your course was set when you accepted the offer.'
        : sc.major && sc.majorDay !== undefined && yearsBetween(sc.majorDay, sim.state.day) >= 1
          ? 'Too late to change course now.'
          : undefined,
    run: (sim, sc, option = 'stem') => {
      const m = MAJORS[option]!;
      if (sc.grades < m.minGrades) return `The ${m.label.toLowerCase()} faculty want better grades than yours. Try another course, or raise your grades.`;
      sc.major = option;
      sc.majorDay = sim.state.day;
      log(sim, { kind: 'milestone', title: m.label, text: `Reading ${m.label.toLowerCase()}.`, significance: 3, eventId: 'school_major' });
      return `You are now reading ${m.label.toLowerCase()}.`;
    },
  },
  {
    id: 'lectures',
    stages: ['university'],
    label: () => 'Go to every lecture',
    hint: 'Library, seminars, essays in on time. Grades, and an education.',
    run: (sim, sc) => {
      bump(sc, 'grades', 5 + Math.round(skillOf(sim, ['intelligence', 'analytical']) * 5));
      practise(sim, sc.major ? MAJORS[sc.major]!.attributes : ['intelligence'], 0.4);
      return 'You go to the nine o’clocks. Hardly anyone else does.';
    },
  },
  {
    id: 'dissertation',
    stages: ['university'],
    label: (sim) => (byRegion(sim.state.region, { us: 'Senior thesis', uk: 'Dissertation', de: 'Final thesis' })),
    hint: 'The long piece of work at the end. It weighs heavily in your final result.',
    blocker: (sim, sc) => (!sc.major ? 'Choose a course first.' : playerAge(sim) < 20 ? 'That comes in your final year.' : sc.dissertation >= 100 ? 'Finished and bound.' : undefined),
    run: (sim, sc) => {
      const gain = 20 + Math.round(skillOf(sim, ['intelligence', 'resilience']) * 20);
      sc.dissertation = clamp(sc.dissertation + gain, 0, 100);
      bump(sc, 'grades', 2);
      return sc.dissertation >= 100 ? 'Bound, submitted, and out of your hands.' : `Chapter by chapter: about ${sc.dissertation}% there.`;
    },
  },
  {
    id: 'society',
    stages: ['university'],
    label: () => 'Join a society',
    hint: 'Debating, drama, the student paper, politics, music, film. Where careers quietly start.',
    options: () => ['debate', 'drama', 'student_paper', 'politics', 'music', 'film'].map((id) => ({ id, label: CLUBS[id]!.label })),
    run: (sim, sc, option = 'debate') => clubAction(sim, sc, option),
  },
  {
    id: 'internship',
    stages: ['university'],
    label: () => 'Summer internship',
    hint: 'Unpaid or nearly; makes the tea, meets the people. A real head start after graduation.',
    blocker: (_sim, sc) => (!sc.major ? 'Choose a course first.' : sc.internships >= 3 ? 'Three summers is enough.' : undefined),
    run: (sim, sc) => {
      const m = MAJORS[sc.major!]!;
      const odds = 0.35 + skillOf(sim, ['networking', 'charisma']) * 0.4 + (sc.grades - 50) / 200;
      if (!sim.rng.events.chance(clamp(odds, 0.1, 0.9))) {
        practise(sim, ['resilience'], 0.3);
        return 'Forty letters, three replies, no offers. Next summer, perhaps.';
      }
      sc.internships++;
      practise(sim, ['networking', ...m.attributes], 0.4);
      log(sim, { kind: 'milestone', title: 'Internship', text: `A summer placement in ${m.label.toLowerCase()}.`, significance: 2, eventId: 'school_internship' });
      return `A summer placement in ${m.label.toLowerCase()}. You make the tea and remember everyone’s name.`;
    },
  },
  {
    id: 'nightlife',
    stages: ['university'],
    label: () => 'Nights out',
    hint: 'Bars, parties, bad decisions. Friends and happiness; grades suffer, trouble finds some people.',
    run: (sim, sc) => {
      bump(sc, 'social', 6);
      bump(sc, 'grades', -3);
      sim.state.player.happiness = clamp(sim.state.player.happiness + 5, 0, 100);
      practise(sim, ['charisma', 'humour'], 0.25);
      if (sim.rng.events.chance(0.15)) return `A night that ends with campus security. ${trouble(sim, sc, 20)}`;
      return 'You come home with the sunrise and a story you will be telling for forty years.';
    },
  },
  {
    id: 'drop_out',
    stages: ['college', 'university'],
    label: () => 'Leave early',
    hint: 'Walk away and start earning now. You keep the qualifications you already have.',
    free: true,
    run: (sim, sc) => {
      sim.state.player.education.stage = 'finished';
      sc.droppedOut = true;
      sc.legacy = legacyFor(sim, sc, 'Left early, without finishing.');
      log(sim, { kind: 'milestone', title: 'Left early', text: `Left ${stageLabel(sim, 'university').toLowerCase()} without finishing.`, significance: 3, eventId: 'school_dropout' });
      return 'You pack your things. The world of work is waiting, and does not ask why.';
    },
  },
  // ---- The way out: 16 and 18 ----
  {
    id: 'next_step',
    stages: ['college'],
    label: () => 'Choose what comes next',
    hint: 'University, a trade or apprenticeship, a gap year, straight to work, or the scouting route in sport or music.',
    options: () => [
      { id: 'university', label: 'University / college' },
      { id: 'trade', label: 'Trade or apprenticeship' },
      { id: 'gap_year', label: 'Gap year' },
      { id: 'work', label: 'Straight to work' },
      { id: 'sports', label: 'Pro sports scouting' },
      { id: 'music', label: 'Music scouting' },
    ],
    chosen: (sc) => sc.nextStep,
    free: true,
    minAge: 16,
    blocker: (sim, sc) => {
      if (sc.nextStep) return 'You have already chosen. Say it out loud enough times and it becomes true.';
      return playerAge(sim) >= 16 ? undefined : 'This comes at sixteen.';
    },
    run: (sim, sc, option = 'work') => {
      const ed = sim.state.player.education;
      const choice = option as NonNullable<SchoolLife['nextStep']>;
      if (choice === 'sports') {
        const sporty = Object.values(sc.sports).some((r) => r.level >= 4) || sim.state.player.attributes.fitness >= 15;
        if (!sporty) return 'No scout is interested yet. Get to academy level in a sport first.';
        sc.nextStep = 'sports';
        ed.stage = 'finished'; if (ed.level < 1) ed.level = 1;
        joinFameLane(sim, 'sports', 'Signed as a young athlete, with a scout’s card in your pocket.');
        sc.legacy = legacyFor(sim, sc, 'Left school for a trial, and a contract.');
        log(sim, { kind: 'milestone', title: 'Scouted', text: 'A scout signs you on the strength of a school season.', significance: 4, eventId: 'school_scouted' });
        return 'A scout watches you twice and offers a trial. You leave school with a contract and a coach who does not smile.';
      }
      if (choice === 'music') {
        const musical = (sc.music?.level ?? 0) >= 3 || sc.clubs.music !== undefined;
        if (!musical) return 'Nobody is listening yet. Play in a band until someone is.';
        sc.nextStep = 'music';
        ed.stage = 'finished'; if (ed.level < 1) ed.level = 1;
        joinFameLane(sim, 'music', 'Signed off the back of a demo recorded in a bedroom.');
        sc.legacy = legacyFor(sim, sc, 'Left school with a demo and a deal.');
        log(sim, { kind: 'milestone', title: 'Signed', text: 'A small label picks up the demo.', significance: 4, eventId: 'school_scouted' });
        return 'A small label hears the demo and offers a deal with a lot of clauses. You sign it anyway.';
      }
      sc.nextStep = choice;
      if (choice === 'university') return 'You fill in the application. Now it belongs to somebody else.';
      if (choice === 'trade') {
        sc.track = 'apprenticeship';
        ed.stage = 'finished'; if (ed.level < 1) ed.level = 1;
        sc.legacy = legacyFor(sim, sc, 'Left school for a trade.');
        log(sim, { kind: 'milestone', title: 'Apprenticeship', text: 'Left school for a trade, learning on the tools.', significance: 3, eventId: 'school_trade' });
        return 'You take an apprenticeship: low pay, real work, and a qualification at the end that nobody can take away.';
      }
      if (choice === 'gap_year') {
        ed.stage = 'finished';
        sc.legacy = legacyFor(sim, sc, 'Took a year out before the rest of it.');
        if (!sim.state.player.flags.includes('gap_year')) sim.state.player.flags.push('gap_year');
        sim.state.player.happiness = clamp(sim.state.player.happiness + 6, 0, 100);
        log(sim, { kind: 'milestone', title: 'A gap year', text: 'A year out before the rest of it.', significance: 2, eventId: 'school_gap_year' });
        return 'A year out: a job that pays for the travel, and a rucksack that outlives it.';
      }
      ed.stage = 'finished';
      sc.legacy = legacyFor(sim, sc, 'Left school and started earning.');
      log(sim, { kind: 'milestone', title: 'Straight to work', text: 'Left school and started earning.', significance: 2, eventId: 'school_work' });
      return 'You start work on Monday. The uniform is the wrong size and the money is real.';
    },
  },
  // ---- Money and digs ----
  {
    id: 'digs',
    stages: ['college', 'university'],
    label: () => 'Sort out where you live',
    hint: 'Family home, a flatshare, or a small place of your own. Deposits come out of your own cash.',
    options: () => Object.entries(LIVING).map(([id, l]) => ({ id, label: `${l.label}${l.depositWeeks ? ` · deposit ${l.depositWeeks} weeks’ pay` : ''}` })),
    chosen: (sc) => sc.living,
    free: true,
    minAge: 18,
    run: (sim, sc, option = 'family') => {
      const living = option as NonNullable<SchoolLife['living']>;
      const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
      const deposit = multiply(awe, LIVING[living].depositWeeks);
      if (deposit.units > 0n && sim.state.player.money.units < deposit.units) return `That deposit is ${LIVING[living].depositWeeks} weeks’ pay you do not have yet.`;
      if (deposit.units > 0n) sim.state.player.money = money(sim.state.player.money.currency, sim.state.player.money.units - deposit.units);
      sc.living = living;
      sim.state.player.happiness = clamp(sim.state.player.happiness + (living === 'family' ? -1 : 4), 0, 100);
      sim.state.player.stress = clamp(sim.state.player.stress + (living === 'own_place' ? 3 : 1), 0, 100);
      return living === 'family'
        ? 'You stay in your old room, with the same posters and a shorter leash.'
        : living === 'flatshare'
          ? 'A room in a shared flat: two strangers, one bathroom, and a landlord who never answers.'
          : 'A small flat of your own. The deposit hurts; the key does not.';
    },
  },
  {
    id: 'buy_vehicle',
    stages: ['college', 'university'],
    label: () => 'Buy a scooter or a car',
    hint: 'Real freedom, real running costs. Insurance and upkeep are charged every week.',
    options: () => Object.entries(VEHICLES).map(([id, v]) => ({ id, label: `${v.label} · ${v.costWeeks} weeks’ pay` })),
    chosen: (sc) => sc.vehicle,
    free: true,
    minAge: 17,
    blocker: (sc) => undefined,
    run: (sim, sc, option = 'scooter') => {
      const kind = option as NonNullable<SchoolLife['vehicle']>;
      const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
      const cost = multiply(awe, VEHICLES[kind].costWeeks);
      if (sim.state.player.money.units < cost.units) return `${VEHICLES[kind].label} costs ${VEHICLES[kind].costWeeks} weeks’ pay. You are short.`;
      sim.state.player.money = money(sim.state.player.money.currency, sim.state.player.money.units - cost.units);
      sc.vehicle = kind;
      sim.state.player.happiness = clamp(sim.state.player.happiness + 4, 0, 100);
      return kind === 'scooter' ? 'A scooter, second-hand, with a dent in the panel and a full tank. The city shrinks overnight.' : 'A car old enough to vote. It starts on the third try and the radio only gets one station.';
    },
  },
  {
    id: 'buy_home',
    stages: ['university'],
    label: () => 'Put down a deposit',
    hint: 'A mortgage of your own: a real deposit from cash, then monthly payments instead of rent.',
    options: () => [{ id: 'variable', label: 'Variable-rate mortgage' }, { id: 'fixed', label: 'Fixed-rate mortgage' }],
    free: true,
    minAge: 20,
    run: (sim, _sc, option = 'variable') => {
      const rateType = option === 'fixed' ? 'fixed' : 'variable';
      if (!sim.state.player.assets || sim.state.player.assets.housing.tenure !== 'renting') return 'You already own a home.';
      const deal = takeMortgageWithSavings(sim, rateType);
      if (!deal.ok) return `${deal.message} The Home page has smaller places.`;
      return 'You sign more papers than you have ever signed, and are handed a key that is actually yours.';
    },
  },
];

function stageOk(sim: Sim, def: ActionDef): boolean {
  const stage = schoolStage(sim);
  return stage !== undefined && def.stages.includes(stage) && playerAge(sim) >= (def.minAge ?? 0);
}

/** Activities that take a regular slot in the week need room for it (systems/week.ts). */
function weekBlocker(sim: Sim, id: string): string | undefined {
  if (id === 'team') return roomFor(sim, 'team');
  if (id === 'hustle') return roomFor(sim, 'earning');
  if (id === 'band') return roomFor(sim, 'band');
  return undefined;
}

/** Clubs already joined cost nothing extra; a new one needs its hours. Cramming needs its hours too. */
function weekOptions(sim: Sim, id: string, options: Option[]): Option[] {
  if (id !== 'club' && id !== 'society' && id !== 'effort') return options;
  return options.map((o) => {
    const reason = o.reason ?? (id === 'effort' ? effortRoom(sim, o.id) : roomFor(sim, 'club', { id: `club:${o.id}` }));
    return reason ? { ...o, reason } : o;
  });
}

export function listSchoolActions(sim: Sim): SchoolActionView[] {
  const stage = schoolStage(sim);
  if (sim.state.ended) return [];
  if (!stage && sim.state.player.education.stage === 'finished' && playerAge(sim) >= 18) {
    const sc = sim.state.player.schooling;
    const courses = [
      { id: 'night_school', label: 'Night school certificate', fee: 300, sessions: 3 },
      { id: 'trade_cert', label: 'Trade certificate', fee: 650, sessions: 5 },
      { id: 'open_university', label: 'Open University course', fee: 900, sessions: 6 },
      { id: 'business_degree', label: 'Part-time business degree', fee: 1800, sessions: 8 },
    ].filter((c) => !sc?.adultCredentials?.some((done) => done.id === c.id) && (c.id !== 'business_degree' || sc?.qualifications.some((q) => q.id === 'degree')));
    if (sc?.adultCourse) return [{ id: 'adult_study', stage: 'adult', label: `Study: ${sc.adultCourse.label}`, hint: `${sc.adultCourse.progress}/${sc.adultCourse.required} sessions complete.`, available: true }];
    if (!courses.length) return [];
    return [{ id: 'adult_course', stage: 'adult', label: 'Enrol in adult study', hint: 'Night school, a trade certificate, Open University or a business degree. Fees are paid up front.', available: true, options: courses.map(({ id, label }) => ({ id, label })) }];
  }
  if (!stage) return [];
  // Read-only: listing never creates the record (only taking an action does).
  const sc = sim.state.player.schooling ?? emptySchooling();
  const term = termIndex(sim.state.day);
  const taken = sc.term.index === term ? sc.term.taken : [];
  return ACTIONS.filter((def) => stageOk(sim, def)).map((def) => {
    let reason = def.blocker?.(sim, sc) ?? weekBlocker(sim, def.id);
    if (!reason && !def.free) {
      if (taken.includes(def.id)) reason = 'Already done this term.';
      else if (taken.length >= TERM_ACTIONS) reason = 'No time left this term.';
    }
    return { id: def.id, stage, label: def.label(sim), hint: def.hint, available: !reason, ...(reason ? { reason } : {}), ...(def.options ? { options: weekOptions(sim, def.id, def.options(sim)) } : {}), ...(def.chosen?.(sc) ? { chosen: def.chosen(sc) } : {}), ...(def.tags ? { tags: def.tags(sim, sc) } : {}) };
  });
}

/** Take a school action. Returns the outcome text, or undefined if it isn't available. */
export function takeSchoolAction(sim: Sim, id: string, option?: string): string | undefined {
  if (!schoolStage(sim) && sim.state.player.education.stage === 'finished' && playerAge(sim) >= 18) {
    const sc = schooling(sim);
    if (id === 'adult_course') {
      const courses = [
        { id: 'night_school', label: 'Night school certificate', fee: 300, sessions: 3 },
        { id: 'trade_cert', label: 'Trade certificate', fee: 650, sessions: 5 },
        { id: 'open_university', label: 'Open University course', fee: 900, sessions: 6 },
        { id: 'business_degree', label: 'Part-time business degree', fee: 1800, sessions: 8 },
      ];
      const course = courses.find((c) => c.id === option);
      if (!course || sc.adultCredentials?.some((c) => c.id === course.id) || (course.id === 'business_degree' && !sc.qualifications.some((q) => q.id === 'degree'))) return undefined;
      const full = roomFor(sim, 'course');
      if (full) return full;
      const currency = currencyOfCountry(sim.state.country);
      const fee = money(currency, BigInt(course.fee) * UNITS_PER_MAJOR[currency]);
      if (sim.state.player.money.currency !== fee.currency || sim.state.player.money.units < fee.units) return 'There is not enough cash to cover the course fee.';
      addMoney(sim, { ...fee, units: -fee.units });
      sc.adultCourse = { id: course.id, label: course.label, progress: 0, required: course.sessions };
      return `Enrolled in ${course.label}. The fee is paid; fit study around the rest of life.`;
    }
    if (id === 'adult_study' && sc.adultCourse) {
      sc.adultCourse.progress++;
      if (sc.adultCourse.progress >= sc.adultCourse.required) {
        const completed = sc.adultCourse;
        (sc.adultCredentials ??= []).push({ id: completed.id, label: completed.label, day: sim.state.day });
        sc.adultCourse = undefined;
        log(sim, { kind: 'milestone', title: 'Adult qualification earned', text: `${completed.label} completed.`, significance: 3, eventId: 'adult_education' });
        return `Course complete: ${completed.label}. It is now part of your education record.`;
      }
      return `Study session done. ${sc.adultCourse.progress}/${sc.adultCourse.required} sessions complete.`;
    }
    return undefined;
  }
  const view = listSchoolActions(sim).find((a) => a.id === id);
  const def = ACTIONS.find((a) => a.id === id);
  if (!view?.available || !def) return undefined;
  if (view.options && option !== undefined && !view.options.some((o) => o.id === option)) return undefined;
  if (view.options?.find((o) => o.id === (option ?? view.options?.[0]?.id))?.reason) return undefined;
  const sc = schooling(sim);
  const term = termIndex(sim.state.day);
  if (sc.term.index !== term) {
    // A clean term or two lets a bad record fade, towards the unremarkable 70.
    const elapsed = sc.term.index < 0 ? 0 : Math.min(6, term - sc.term.index);
    if (sc.conduct < 70) sc.conduct = Math.min(70, sc.conduct + elapsed * 6);
    sc.term = { index: term, taken: [] };
  }
  const text = def.run(sim, sc, option ?? view.options?.[0]?.id);
  if (!def.free) sc.term.taken.push(id);
  return text;
}

// ---------------------------------------------------------------------------------------------------------------------
// Qualifications and honours

function legacyFor(sim: Sim, sc: SchoolLife, headline: string): string[] {
  return [
    headline,
    ...(sc.clique ? [`School crowd: ${CLIQUES[sc.clique].label}.`] : []),
    ...(sc.coursework ? [`Coursework banked: ${Math.round(sc.coursework)}/100.`] : []),
    ...(sc.cheated ? [`Caught bending the rules ${sc.cheated} time${sc.cheated === 1 ? '' : 's'}.`] : []),
    ...(sc.music?.level ? [`Music: ${MUSIC_LEVELS[sc.music.level]}.`] : []),
  ];
}

function honoursFor(sim: Sim, sc: SchoolLife): string {
  const score = sc.grades * 0.7 + sc.dissertation * 0.3;
  if (sim.state.region === 'us') return score >= 85 ? 'summa cum laude' : score >= 75 ? 'magna cum laude' : score >= 65 ? 'cum laude' : 'no honours';
  // German degrees are graded on the 1.0–4.0 scale, not classed.
  if (sim.state.region === 'de') return score >= 80 ? 'sehr gut (1.3)' : score >= 62 ? 'gut (2.0)' : score >= 45 ? 'befriedigend (2.7)' : score >= 30 ? 'ausreichend (3.7)' : 'a bare pass (4.0)';
  return score >= 80 ? 'First' : score >= 62 ? 'Upper second (2:1)' : score >= 45 ? 'Lower second (2:2)' : score >= 30 ? 'Third' : 'Pass';
}

function gradeWord(g: number): string {
  return g >= 80 ? 'excellent' : g >= 62 ? 'good' : g >= 45 ? 'fair' : 'poor';
}

/**
 * Called after the yearly education roll (game.ts): records qualifications when the level rises, and the honours
 * at graduation. `before` is the education state before the roll.
 */
export function recordEducationChange(sim: Sim, before: { stage: string; level: number }): void {
  const ed = sim.state.player.education;
  if (ed.level <= before.level) return;
  const sc = schooling(sim);
  const region = sim.state.region;
  const add = (id: string, label: string, grade?: string) => {
    if (sc.qualifications.some((q) => q.id === id)) return;
    sc.qualifications.push({ id, label, day: sim.state.day, ...(grade ? { grade } : {}) });
  };
  if (ed.level >= 1 && before.level < 1) add('level1', byRegion(region, { us: 'High school credits', uk: examName(sim), de: examName(sim) }), gradeWord(sc.grades));
  if (ed.level >= 2 && before.level < 2) {
    const track = TRACKS[sc.track ?? 'academic']!;
    add('level2', byRegion(region, { us: sc.track === 'academic' || !sc.track ? 'High school diploma (college prep)' : `High school diploma: ${track.us.toLowerCase()}`, uk: track.uk, de: track.de }), gradeWord(sc.grades));
  }
  if (ed.level >= 3 && before.level < 3) {
    if (!sc.major) {
      // Nobody chose: the degree follows the strongest subject (or a general degree).
      sc.major = sc.focus === 'sciences' || sc.focus === 'maths' ? 'stem' : sc.focus === 'arts' ? 'media' : sc.focus === 'humanities' || sc.focus === 'languages' ? 'politics' : 'business';
      sc.majorDay = sim.state.day;
    }
    sc.honours = honoursFor(sim, sc);
    sc.legacy = [
      `${sc.honours} in ${MAJORS[sc.major]!.label.toLowerCase()}.`,
      ...(sc.clique ? [`School crowd: ${CLIQUES[sc.clique].label}.`] : []),
      ...(sc.coursework ? [`Coursework banked: ${Math.round(sc.coursework)}/100.`] : []),
      ...(sc.cheated ? [`Caught bending the rules ${sc.cheated} time${sc.cheated === 1 ? '' : 's'}.`] : []),
      ...(sc.music?.level ? [`Music: ${MUSIC_LEVELS[sc.music.level]}.`] : []),
    ];
    const m = MAJORS[sc.major]!;
    add('degree', byRegion(region, { us: `BA/BS, ${m.label}`, uk: `BA/BSc, ${m.label}`, de: resolveCredential(sim.content.qualifications, 'DE', { id: 'degree', day: sim.state.day }) === 'diplom' ? `Diplom / Magister, ${m.label}` : `Bachelor, ${m.label}` }), sc.honours);
    log(sim, { kind: 'milestone', title: 'Degree awarded', text: `${m.label}, ${sc.honours}.`, significance: 4, eventId: 'school_honours' });
  }
}

/** Short human summary for the Chronicle's Education section. */
export function describeSchooling(sc: SchoolLife | undefined, region: Region): string[] {
  if (!sc) return [];
  const out: string[] = [];
  const sports = Object.entries(sc.sports).filter(([, r]) => r.level >= 2).sort((a, b) => b[1].level - a[1].level);
  if (sports.length) out.push(`Sport: ${sports.map(([id, r]) => `${SPORTS[id]?.[region] ?? id} (${SPORT_LEVELS[r.level]!.toLowerCase()})`).join(', ')}.`);
  const clubs = Object.keys(sc.clubs).map((id) => CLUBS[id]?.label.toLowerCase() ?? id);
  if (clubs.length) out.push(`Clubs and societies: ${clubs.join(', ')}.`);
  if (sc.clique) out.push(`School crowd: ${CLIQUES[sc.clique].label}.`);
  if (sc.music?.level) out.push(`Music: ${MUSIC_LEVELS[sc.music.level]}.`);
  if (sc.qualifications.length) out.push(`Qualifications: ${sc.qualifications.map((q) => `${q.label}${q.grade ? ` (${q.grade})` : ''}`).join('; ')}.`);
  const r = sc.record;
  if (r.expulsions || r.suspensions || r.detentions >= 3 || r.truancies >= 3) out.push(`School record: ${[r.expulsions && `${r.expulsions} expulsion${r.expulsions > 1 ? 's' : ''}`, r.suspensions && `${r.suspensions} suspension${r.suspensions > 1 ? 's' : ''}`, r.detentions && `${r.detentions} detentions`, r.truancies && `${r.truancies} days truant`].filter(Boolean).join(', ')}.`);
  if (sc.droppedOut) out.push('Left education early.');
  return out;
}
