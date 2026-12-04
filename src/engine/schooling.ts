/**
 * Interactive school life (DECISIONS.md #68): Primary → Secondary → College / Sixth Form → University, with UK and
 * US names. The player spends a small budget of actions each school term (study, sport, clubs, friends, trouble,
 * hustles, track and major choices). Those choices build visible attributes, grades, conduct, a sports record,
 * clubs, qualifications and honours. Grades feed the exam rolls in src/systems/education.ts via `schoolingBonus`.
 * Slice 2 reads the record for job and path pipelines.
 *
 * Pure: no DOM or React. Rolls use the `events` stream; friends come from the `npc` stream.
 */
import { yearOfDay, yearsBetween, type Day } from './calendar';
import { log } from './events';
import { multiply } from './money';
import { addMoney, birthDayForAge, clamp, createNpc, playerAge, type Sim } from './sim';
import type { VisibleAttributeId } from './attributes';
import { sportsStageAt } from '../world/historicalRuntime';
import type { SchoolLife } from './state';

export type SchoolStage = 'primary' | 'secondary' | 'college' | 'university';

export interface Option {
  id: string;
  label: string;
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
}

/** School actions per term (a term is ~4 months; primary steps are a term long). */
export const TERM_ACTIONS = 3;
const TERM_DAYS = 121.75;
const MAX_SCHOOL_FRIENDS = 6;

export const SPORT_LEVELS = ['Kickabout', 'House team', 'School team', 'District / county', 'Academy / varsity', 'Scouted'] as const;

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
  const us = sim.state.region === 'us';
  const age = playerAge(sim);
  switch (stage) {
    case 'primary':
      return us ? 'Elementary school' : 'Primary school';
    case 'secondary':
      return us ? (age < 14 ? 'Middle school' : 'High school') : 'Secondary school';
    case 'college':
      return us ? 'High school (senior years)' : 'Sixth form / College';
    case 'university':
      return us ? 'College' : 'University';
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

export const SPORTS: Record<string, { uk: string; us: string; attributes: VisibleAttributeId[] }> = {
  football: { uk: 'Football', us: 'Soccer', attributes: ['fitness', 'coordination'] },
  athletics: { uk: 'Athletics', us: 'Track and field', attributes: ['fitness', 'stamina'] },
  basketball: { uk: 'Basketball', us: 'Basketball', attributes: ['coordination', 'strength'] },
  bat_ball: { uk: 'Cricket', us: 'Baseball', attributes: ['coordination', 'courage'] },
  swimming: { uk: 'Swimming', us: 'Swimming', attributes: ['stamina', 'fitness'] },
  rugby: { uk: 'Rugby', us: 'Football', attributes: ['strength', 'courage'] },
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

export const TRACKS: Record<string, { uk: string; us: string; academic: boolean }> = {
  academic: { uk: 'A-levels', us: 'College prep / AP classes', academic: true },
  applied: { uk: 'BTEC', us: 'General diploma', academic: true },
  vocational: { uk: 'Vocational trade course', us: 'Vocational / shop classes', academic: false },
  apprenticeship: { uk: 'Apprenticeship', us: 'Apprenticeship', academic: false },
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

const HUSTLES: Record<string, { label: string; share: number; risky: boolean }> = {
  paper_round: { label: 'Paper round', share: 0.05, risky: false },
  saturday_job: { label: 'Saturday job', share: 0.1, risky: false },
  selling: { label: 'Selling things in the playground', share: 0.12, risky: true },
};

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

function examName(sim: Sim): string {
  if (sim.state.region === 'us') return 'finals';
  return yearOfDay(sim.state.day) >= 1988 ? 'GCSEs' : 'O-levels';
}

function termIndex(day: Day): number {
  return Math.floor(day / TERM_DAYS);
}

function opts(record: Record<string, { label?: string; uk?: string; us?: string }>, sim: Sim): Option[] {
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
  const datedStage = sportsStageAt(sim.content.sportsPathways, sim.state.country, sport === 'bat_ball' ? (sim.state.country === 'US' ? 'baseball' : 'cricket') : sport, playerAge(sim), score);
  const datedStages = sim.content.sportsPathways.find((pack) => pack.country === sim.state.country)?.sports.find((item) => item.id === (sport === 'bat_ball' ? (sim.state.country === 'US' ? 'baseball' : 'cricket') : sport))?.stages ?? [];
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
    stages: ['primary', 'secondary', 'college'],
    label: () => 'Study hard',
    hint: 'Homework done, hand up, front row. Grades and a sharper mind.',
    run: (sim, sc) => {
      const focus = sc.focus ? SUBJECT_FOCUS[sc.focus]?.attributes : undefined;
      practise(sim, focus ?? ['intelligence', 'memory'], 0.3);
      bump(sc, 'grades', 4 + Math.round(skillOf(sim, ['intelligence', 'memory', 'analytical']) * 6));
      bump(sc, 'social', -1);
      return 'You put the work in. The teachers notice, and so, less kindly, does everyone else.';
    },
  },
  {
    id: 'sports_day',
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
    stages: ['secondary', 'college'],
    label: (sim) => (schoolStage(sim) === 'college' ? (sim.state.region === 'us' ? 'Cram for the SATs' : 'Revise for finals') : `Revise for ${examName(sim)}`),
    hint: 'Past papers and late nights. Better results, at the price of some stress.',
    minAge: 14,
    run: (sim, sc) => {
      bump(sc, 'grades', 6 + Math.round(skillOf(sim, ['memory', 'stressTolerance']) * 6));
      sim.state.player.stress = clamp(sim.state.player.stress + 6, 0, 100);
      practise(sim, ['memory'], 0.3);
      return 'Flashcards, past papers, a desk lamp at midnight. It goes in, mostly.';
    },
  },
  {
    id: 'team',
    stages: ['secondary', 'college', 'university'],
    label: (sim) => (schoolStage(sim) === 'university' ? 'Varsity sport' : schoolStage(sim) === 'college' ? 'Sports trials' : 'School team'),
    hint: 'Train, try out, travel to away matches. The best get noticed by people who matter.',
    options: (sim) => opts(SPORTS, sim),
    run: (sim, sc, option = 'football') => {
      const stage = schoolStage(sim);
      return sportAction(sim, sc, option, stage === 'secondary' ? 3 : stage === 'college' ? 4 : 5);
    },
  },
  {
    id: 'truant',
    stages: ['secondary', 'college'],
    label: (sim) => (sim.state.region === 'us' ? 'Cut class' : 'Bunk off'),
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
    options: () => Object.entries(HUSTLES).map(([id, h]) => ({ id, label: h.label })),
    run: (sim, sc, option = 'paper_round') => {
      const h = HUSTLES[option] ?? HUSTLES.paper_round!;
      const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
      const earned = multiply(awe, h.share * 4);
      addMoney(sim, earned);
      sc.hustleEarned = sc.hustleEarned ? { currency: earned.currency, units: sc.hustleEarned.units + earned.units } : earned;
      bump(sc, 'grades', -1);
      practise(sim, ['ambition', 'networking'], 0.25);
      if (h.risky) {
        if (!sim.state.player.flags.includes('teen_hustler')) sim.state.player.flags.push('teen_hustler');
        if (sim.rng.events.chance(0.3)) return `Good money until a teacher finds the stock. ${trouble(sim, sc, 14)}`;
        return 'Business is brisk. You learn about supply, demand and keeping a straight face.';
      }
      return `${h.label}: early mornings and a little money of your own.`;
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
    stages: ['college'],
    label: () => 'Push the coursework',
    hint: 'Folders, practicals and deadlines. Steady marks for steady work.',
    run: (sim, sc) => {
      bump(sc, 'grades', 5);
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
    label: (sim) => (sim.state.region === 'us' ? 'Declare a major' : 'Choose your degree'),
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
    label: (sim) => (sim.state.region === 'us' ? 'Senior thesis' : 'Dissertation'),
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
      log(sim, { kind: 'milestone', title: 'Left early', text: `Left ${stageLabel(sim, 'university').toLowerCase()} without finishing.`, significance: 3, eventId: 'school_dropout' });
      return 'You pack your things. The world of work is waiting, and does not ask why.';
    },
  },
];

function stageOk(sim: Sim, def: ActionDef): boolean {
  const stage = schoolStage(sim);
  return stage !== undefined && def.stages.includes(stage) && playerAge(sim) >= (def.minAge ?? 0);
}

export function listSchoolActions(sim: Sim): SchoolActionView[] {
  const stage = schoolStage(sim);
  if (!stage || sim.state.ended) return [];
  // Read-only: listing never creates the record (only taking an action does).
  const sc = sim.state.player.schooling ?? emptySchooling();
  const term = termIndex(sim.state.day);
  const taken = sc.term.index === term ? sc.term.taken : [];
  return ACTIONS.filter((def) => stageOk(sim, def)).map((def) => {
    let reason = def.blocker?.(sim, sc);
    if (!reason && !def.free) {
      if (taken.includes(def.id)) reason = 'Already done this term.';
      else if (taken.length >= TERM_ACTIONS) reason = 'No time left this term.';
    }
    return { id: def.id, stage, label: def.label(sim), hint: def.hint, available: !reason, ...(reason ? { reason } : {}), ...(def.options ? { options: def.options(sim) } : {}), ...(def.chosen?.(sc) ? { chosen: def.chosen(sc) } : {}) };
  });
}

/** Take a school action. Returns the outcome text, or undefined if it isn't available. */
export function takeSchoolAction(sim: Sim, id: string, option?: string): string | undefined {
  const view = listSchoolActions(sim).find((a) => a.id === id);
  const def = ACTIONS.find((a) => a.id === id);
  if (!view?.available || !def) return undefined;
  if (view.options && option !== undefined && !view.options.some((o) => o.id === option)) return undefined;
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

function honoursFor(sim: Sim, sc: SchoolLife): string {
  const score = sc.grades * 0.7 + sc.dissertation * 0.3;
  if (sim.state.region === 'us') return score >= 85 ? 'summa cum laude' : score >= 75 ? 'magna cum laude' : score >= 65 ? 'cum laude' : 'no honours';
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
  const us = sim.state.region === 'us';
  const add = (id: string, label: string, grade?: string) => {
    if (sc.qualifications.some((q) => q.id === id)) return;
    sc.qualifications.push({ id, label, day: sim.state.day, ...(grade ? { grade } : {}) });
  };
  if (ed.level >= 1 && before.level < 1) add('level1', us ? 'High school credits' : examName(sim), gradeWord(sc.grades));
  if (ed.level >= 2 && before.level < 2) {
    const track = TRACKS[sc.track ?? 'academic']!;
    add('level2', us ? (sc.track === 'academic' || !sc.track ? 'High school diploma (college prep)' : `High school diploma: ${track.us.toLowerCase()}`) : track.uk, gradeWord(sc.grades));
  }
  if (ed.level >= 3 && before.level < 3) {
    if (!sc.major) {
      // Nobody chose: the degree follows the strongest subject (or a general degree).
      sc.major = sc.focus === 'sciences' || sc.focus === 'maths' ? 'stem' : sc.focus === 'arts' ? 'media' : sc.focus === 'humanities' || sc.focus === 'languages' ? 'politics' : 'business';
      sc.majorDay = sim.state.day;
    }
    sc.honours = honoursFor(sim, sc);
    const m = MAJORS[sc.major]!;
    add('degree', us ? `BA/BS, ${m.label}` : `BA/BSc, ${m.label}`, sc.honours);
    log(sim, { kind: 'milestone', title: 'Degree awarded', text: `${m.label}, ${sc.honours}.`, significance: 4, eventId: 'school_honours' });
  }
}

/** Short human summary for the Chronicle's Education section. */
export function describeSchooling(sc: SchoolLife | undefined, region: 'uk' | 'us'): string[] {
  if (!sc) return [];
  const out: string[] = [];
  const sports = Object.entries(sc.sports).filter(([, r]) => r.level >= 2).sort((a, b) => b[1].level - a[1].level);
  if (sports.length) out.push(`Sport: ${sports.map(([id, r]) => `${SPORTS[id]?.[region] ?? id} (${SPORT_LEVELS[r.level]!.toLowerCase()})`).join(', ')}.`);
  const clubs = Object.keys(sc.clubs).map((id) => CLUBS[id]?.label.toLowerCase() ?? id);
  if (clubs.length) out.push(`Clubs and societies: ${clubs.join(', ')}.`);
  if (sc.qualifications.length) out.push(`Qualifications: ${sc.qualifications.map((q) => `${q.label}${q.grade ? ` (${q.grade})` : ''}`).join('; ')}.`);
  const r = sc.record;
  if (r.expulsions || r.suspensions || r.detentions >= 3 || r.truancies >= 3) out.push(`School record: ${[r.expulsions && `${r.expulsions} expulsion${r.expulsions > 1 ? 's' : ''}`, r.suspensions && `${r.suspensions} suspension${r.suspensions > 1 ? 's' : ''}`, r.detentions && `${r.detentions} detentions`, r.truancies && `${r.truancies} days truant`].filter(Boolean).join(', ')}.`);
  if (sc.droppedOut) out.push('Left education early.');
  return out;
}
