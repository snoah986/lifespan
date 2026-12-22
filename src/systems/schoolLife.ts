/**
 * The school as a place: its name, which year you are in, a teacher who remembers you, what the report says in words,
 * and the next exam with a month on it. The lessons, terms and results themselves are engine/schooling.ts.
 */
import { addYears, dayFromYmd, yearOfDay, type Day } from '../engine/calendar';
import { createRng } from '../engine/rng';
import { schoolStage, examName } from '../engine/schooling';
import { birthDayForAge, clamp, createNpc, isAlive, playerAge, type Sim } from '../engine/sim';
import type { Npc, SchoolLife } from '../engine/state';
import { byRegion, type Region } from '../world/countries';
import { schoolLeavingDay } from './education';

const FOUNDERS = { uk: ['St Alban’s', 'Holloway Road', 'St Bride’s', 'Coopers’', 'St Jude’s', 'Fairfield'], us: ['Lincoln', 'Franklin', 'Riverside', 'Eastgate', 'Hamilton', 'Parkside'], de: ['Linden', 'Humboldt', 'Lessing', 'Rosen', 'Goethe', 'Park'] } as const;

/** The name over the door. It follows the place you live and the kind of school, so a move means a new one. */
export function schoolName(sim: Sim): string | undefined {
  const s = sim.state;
  const stage = schoolStage(sim);
  if (!stage || stage === 'adult') return undefined;
  const kind = s.player.education.school;
  const place = s.player.neighbourhood;
  const pick = (key: string) => createRng(`${s.seed}:school:${key}`, 'text').pick([...FOUNDERS[s.region]]);
  if (stage === 'university') return byRegion(s.region, { uk: `${pick('uni')} College`, us: `${pick('uni')} State`, de: `${pick('uni')}-Universität` });
  if (stage === 'primary') return byRegion(s.region, { uk: `${place} Primary School`, us: `P.S. ${20 + createRng(`${s.seed}:ps:${place}`, 'text').int(0, 170)}`, de: `${pick(place)}-Grundschule` });
  const founder = pick(`${place}:${kind ?? ''}`);
  return byRegion(s.region, {
    uk: kind === 'grammar' ? `${founder} Grammar School` : kind === 'private' ? `${founder} College` : kind === 'secondary_modern' ? `${place} Secondary Modern` : `${place} ${yearOfDay(s.day) >= 2012 ? 'Academy' : 'Comprehensive'}`,
    us: kind === 'private' ? `${founder} Academy` : playerAge(sim) < 14 ? `${founder} Middle School` : `${founder} High School`,
    de: kind === 'grammar' || kind === 'private' ? `${founder}-Gymnasium` : `${founder}-Oberschule`,
  });
}

const FORMS = ['First', 'Second', 'Third', 'Fourth', 'Fifth'];

/** "Third form" in 1964, "Year 9" in 1994, "9th grade" in New York. */
export function schoolYear(sim: Sim): string | undefined {
  const s = sim.state;
  const age = playerAge(sim);
  const stage = schoolStage(sim);
  if (stage === 'university') return ['First year', 'Second year', 'Final year'][clamp(age - 18, 0, 2)];
  if (!stage || stage === 'adult') return undefined;
  return yearGroup(s.region, yearOfDay(s.day), age);
}

/** What a year at school is called there and then, for anybody aged 5 to 17. */
export function yearGroup(region: Region, year: number, age: number): string {
  const nth = age - 5;
  return byRegion(region, {
    uk: age >= 16 ? (age < 17 ? 'Lower sixth' : 'Upper sixth') : year >= 1990 ? `Year ${Math.max(1, age - 4)}` : age < 11 ? (age < 7 ? 'Infants' : 'Juniors') : `${FORMS[clamp(age - 11, 0, 4)]} form`,
    us: nth < 1 ? 'Kindergarten' : `Grade ${Math.min(12, nth)}`,
    de: `Class ${clamp(nth, 1, 13)}`,
  });
}

export interface NextExam {
  what: string;
  when: Day;
}

/** The next thing that will be marked, and when. */
export function nextExam(sim: Sim): NextExam | undefined {
  const s = sim.state;
  const p = s.player;
  const stage = schoolStage(sim);
  const june = (day: Day): Day => dayFromYmd(yearOfDay(day), 6, 15);
  if (stage === 'primary') return byRegion(s.region, { uk: true, us: false, de: false }) && yearOfDay(addYears(p.birthDay, 11)) <= 1976 ? { what: 'The eleven-plus', when: addYears(p.birthDay, 11) } : undefined;
  if (stage === 'secondary') return { what: byRegion(s.region, { uk: `Your ${examName(sim)}`, us: 'Your final exams', de: 'Your year 10 exams' }), when: june(schoolLeavingDay(p.birthDay)) };
  if (stage === 'college') return { what: byRegion(s.region, { uk: 'Your A-levels', us: 'Your senior finals', de: 'The Abitur' }), when: addYears(p.birthDay, 18) };
  if (stage === 'university') return { what: 'Your finals', when: addYears(p.birthDay, 21) };
  return undefined;
}

/** The report, as a teacher would write it. */
export function reportLines(sc: SchoolLife): string[] {
  const g = sc.grades;
  const c = sc.conduct;
  const f = sc.social;
  return [
    g >= 75 ? 'Near the top of the class in most things, and aware of it.' : g >= 55 ? 'Good work, and capable of better when it matters.' : g >= 35 ? 'Gets by. Looks out of the window.' : 'A long way behind, and has stopped asking for help.',
    c >= 75 ? 'No trouble to anybody.' : c >= 50 ? 'Behaves, on the whole.' : c >= 25 ? 'Talks back. We have written home once already.' : 'One more incident and we will have to think about another school.',
    f >= 70 ? 'Never short of company.' : f >= 45 ? 'Has a few good friends.' : f >= 25 ? 'Often alone at lunchtime.' : 'Sits by the door and is first out of it.',
  ];
}

/** The teacher at this stage of school, once term has begun. */
export function yourTeacher(sim: Sim): Npc | undefined {
  const t = sim.state.player.schooling?.teacher;
  const n = t && t.stage === schoolStage(sim) ? sim.state.npcs[t.id] : undefined;
  return n && isAlive(n) ? n : undefined;
}

/** Each new school brings a new teacher. The roll has its own stream, so it moves nothing else. */
export function meetTeacher(sim: Sim): void {
  const sc = sim.state.player.schooling;
  const stage = schoolStage(sim);
  if (!sc || !stage || stage === 'adult' || yourTeacher(sim)) return;
  const rng = createRng(`${sim.state.seed}:teacher:${stage}:${sim.state.day}`, 'npc');
  const n = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(27, 58)), context: 'school', occupation: stage === 'university' ? 'lecturer' : 'teacher', relationship: 10 });
  sc.teacher = { id: n.id, stage };
}

const NOTICED: Record<string, number> = { study: 6, exam_prep: 5, coursework: 5, lectures: 5, dissertation: 6, act_up: -9, truant: -7, cheat: -8 };

/** What you do in a term is seen by the person at the front. One who believes in you is worth a little on the marks. */
export function teacherNotices(sim: Sim, actionId: string): void {
  const change = NOTICED[actionId];
  meetTeacher(sim);
  const n = yourTeacher(sim);
  const sc = sim.state.player.schooling;
  if (!n || !sc || !change) return;
  if (change > 0 && n.relationship >= 35) sc.grades = clamp(sc.grades + 1, 0, 100);
  n.relationship = clamp(n.relationship + change, -100, 100);
}

export function teacherLine(n: Npc): string {
  return n.relationship >= 45 ? 'Thinks you could go a long way, and tells other people so.' : n.relationship >= 15 ? 'Knows your name for the right reasons.' : n.relationship >= -10 ? 'Has thirty others to think about.' : 'Has moved you to the front, where you can be seen.';
}
