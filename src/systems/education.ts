/**
 * Education — UK (London) system for Milestone 1.
 *   5: primary school · 11: the eleven-plus (until ~1976 in London) → grammar or secondary modern; comprehensive after
 *   school-leaving age: 15 (until 1972), then 16 (ROSLA, effective 1972–73)
 *   at leaving age: stay on (sixth form, A-levels at 18) or leave · 18: university (3 years) if A-levels are good enough
 */
import { dayFromYmd, yearOfDay, ymdFromDay } from '../engine/calendar';
import { systemCard, log } from '../engine/events';
import { clamp, playerAge, write, type Sim } from '../engine/sim';
import type { Card } from '../engine/state';
import { academicScore, courseworkBonus } from '../engine/schooling';
import { openApplications } from '../engine/university';
import { byRegion } from '../world/countries';

export function schoolLeavingAge(year: number): number {
  return year >= 1973 ? 16 : 15;
}

/**
 * The day the Leaving Age card fires: the end of the summer after Year 11, once the exams are sat.
 * A child born in February is 16 by then; a child born in September sits GCSEs at 15 and leaves after the summer.
 */
export function schoolLeavingDay(birthDay: number): number {
  const { year: birthYear } = ymdFromDay(birthDay);
  const leaveAge = schoolLeavingAge(birthYear + 16);
  return dayFromYmd(birthYear + leaveAge, 8, 31);
}

/**
 * Raising of the participation age: read from the active laws pack (a law tagged `raising_participation_age`).
 * No hard-coded date; until Agent C supplies the sourced entry the lower leaving age stands.
 */
export function raisingParticipationAge(sim: Sim): number | undefined {
  const active = new Set(sim.state.activeLaws);
  for (const law of sim.content.laws.values()) {
    if (active.has(law.id) && law.tags.includes('raising_participation_age')) return 18;
  }
  return undefined;
}

/** Fires the Leaving Age card once, after the summer exams, not on the birthday before them. */
export function leavingSchoolCheck(sim: Sim): Card[] {
  const s = sim.state;
  const p = s.player;
  const ed = p.education;
  if (ed.stage !== 'secondary') return [];
  if (s.eventHistory.leave_school?.length) return [];
  if (s.day < schoolLeavingDay(p.birthDay)) return [];
  const year = yearOfDay(s.day);
  const schoolBonus = ed.school === 'grammar' || ed.school === 'private' ? 2 : ed.school === 'secondary_modern' && year < 1965 ? -3 : 0;
  if (academicScore(sim) + courseworkBonus(sim) + schoolBonus + (sim.rng.events.next() - 0.5) * 4 >= 9.5) ed.level = 1;
  const participation = raisingParticipationAge(sim);
  const choices = [
    ...(ed.level >= 1 ? [{ id: 'stay_on', label: byRegion(s.region, { uk: 'Stay on for A-levels', us: 'Stay for junior and senior year', de: 'Stay on for the Abitur' }), tags: ['+Qualifications', 'University route', 'No wage yet'] }] : []),
    ...(participation ? [{ id: 'training', label: 'Start college or an apprenticeship', tags: ['+Qualifications', 'Training to 18', 'No wage yet'] }] : []),
    ...(participation ? [] : [{ id: 'leave', label: 'Leave school and find work', tags: ['+Wage now', 'Jobs open', 'School ends'] }]),
  ];
  (s.eventHistory.leave_school ??= []).push(s.day);
  return [systemCard(sim, 'leave_school', {
    title: 'Leaving Age',
    body: write(sim, (ed.level >= 1
      ? 'Your results are good enough to stay on. Some of your friends have already been promised jobs. {{@leaving_school_mood}}'
      : 'The results are not much to write home about. Most of your year is leaving for work, and nobody expects otherwise. {{@leaving_school_mood}}')
      + (participation ? ` You have to stay in education or training until you are ${participation}.` : '')),
    choices,
    category: 'school',
  })];
}


/** Called once per player birthday. Returns any cards to show. */
export function onBirthdayEducation(sim: Sim): Card[] {
  const s = sim.state;
  const p = s.player;
  const age = playerAge(sim);
  const year = yearOfDay(s.day);
  const ed = p.education;
  const cards: Card[] = [];

  if (age === 5 && ed.stage === 'none') {
    ed.stage = 'primary';
    ed.school = 'primary';
    log(sim, { kind: 'milestone', title: 'First day at school', text: `Started at primary school in ${p.neighbourhood}.`, significance: 2 });
  }

  if (age === 11 && ed.stage === 'primary') {
    /** How this country decides which school comes next. */
    const sorting = byRegion(s.region, { uk: 'exam', us: 'none', de: 'letter' });
    ed.stage = 'secondary';
    if (p.socialClass === 'upper' && sim.rng.events.chance(0.6)) {
      ed.school = 'private';
      cards.push(systemCard(sim, 'school_private', {
        title: 'Packed Off',
        body: write(sim, 'A trunk, a uniform with too much room to grow into, and a school whose fees your parents never discuss in front of you. {{@new_school_feeling}}'),
        category: 'school',
        significance: 3,
      }));
    } else if (sorting === 'letter') {
      // The primary school's recommendation decides: Gymnasium, or not.
      const recommended = academicScore(sim) + (sim.rng.events.next() - 0.5) * 4 >= 12;
      ed.school = recommended ? 'grammar' : 'comprehensive';
      log(sim, { kind: 'milestone', title: recommended ? 'Recommended for the Gymnasium' : 'A new school', text: recommended ? 'The letter from the primary school says Gymnasium. Your parents read it twice.' : 'The letter from the primary school does not say Gymnasium. You start at the Oberschule with most of your class.', significance: 3 });
    } else if (sorting === 'none') {
      ed.school = 'comprehensive';
      log(sim, { kind: 'milestone', title: 'Middle school', text: 'Started at middle school: a locker, a timetable and a different room for everything.', significance: 2 });
    } else if (year <= 1976) {
      const pass = academicScore(sim) + (sim.rng.events.next() - 0.5) * 4 >= 12;
      ed.elevenPlus = pass ? 'passed' : 'failed';
      ed.school = pass ? 'grammar' : 'secondary_modern';
      cards.push(systemCard(sim, 'eleven_plus', {
        title: pass ? 'The Eleven-Plus: Passed' : 'The Eleven-Plus: Failed',
        body: pass
          ? write(sim, 'The letter comes in a brown envelope. You have passed, and in September you will be going to the grammar school. {{@parent_pride}}')
          : write(sim, 'The letter is short. In September you will go to the secondary modern, with most of your street. {{@eleven_plus_fail_reaction}}'),
        category: 'school',
        interrupt: 'none',
        significance: 4,
      }));
    } else {
      ed.school = 'comprehensive';
      log(sim, { kind: 'milestone', title: 'Secondary school', text: 'Started at the local comprehensive.', significance: 2 });
    }
  }

  if (age === 18 && ed.stage === 'sixth_form') {
    const good = academicScore(sim) + courseworkBonus(sim) + (sim.rng.events.next() - 0.5) * 4 >= 10;
    ed.level = good ? 2 : ed.level;
    // University places expanded hugely over the period (~5% of school leavers in the 1960s, ~40% by the 2000s).
    // Whether the results make a university place likely is now decided course by course (src/engine/university.ts).
    const uniBar = year < 1965 ? 12.5 : year < 1990 ? 11.5 : year < 2000 ? 10.5 : 9.5;
    const strong = good && academicScore(sim) + courseworkBonus(sim) >= uniBar;
    const region = s.region;
    cards.push(systemCard(sim, 'a_levels', {
      title: byRegion(region, { us: 'Senior Year Grades', uk: 'A-Level Results', de: 'Abitur Results' }),
      body: good
        ? write(sim, strong
          ? 'Your results are strong enough to apply for a university place. Nobody in the family quite knows what that involves.'
          : 'Decent results. Enough to apply for a university place, if not to count on one, and enough for a better class of job either way.')
        : write(sim, 'The results are a disappointment. Two years, and not much to show for it.'),
      choices: good
        ? [{ id: 'apply', label: byRegion(region, { us: 'Apply to college', uk: 'Apply to university', de: 'Apply to university' }), hint: 'Choose up to three courses in the School tab; offers follow.', tags: ['Degree route', 'Offers follow'] }, { id: 'work', label: 'Start work instead', tags: ['+Wage now', 'Jobs open'] }]
        : [{ id: 'work', label: 'Start looking for work' }],
      category: 'school',
    }));
  }

  if (age === 21 && ed.stage === 'university') {
    ed.level = 3;
    ed.stage = 'finished';
    p.attributes.intelligence = clamp(p.attributes.intelligence + 1, 1, 20);
    cards.push(systemCard(sim, 'graduation', {
      title: 'Graduation',
      body: write(sim, 'A gown, a mortarboard and a photograph your {{uk:mum|us:mom}} will keep on the mantelpiece for the rest of her life.'),
      category: 'school',
      significance: 4,
    }));
  }
  return cards;
}

/** Apply the player's choice on an education card. Returns outcome text. */
export function resolveEducationChoice(sim: Sim, kind: string, choiceId: string): string {
  const ed = sim.state.player.education;
  if (kind === 'leave_school') {
    if (choiceId === 'stay_on') {
      ed.stage = 'sixth_form';
      return 'Two more years of uniforms and homework, then.';
    }
    if (choiceId === 'training') {
      ed.stage = 'sixth_form';
      return 'A college place or an apprenticeship, with training on the timetable until you are 18.';
    }
    ed.stage = 'finished';
    return 'You walk out of the gates for the last time and do not look back. Much.';
  }
  if (kind === 'a_levels') {
    // 'university' is the old choice id (saves made before applications): it opens the applications too.
    if (choiceId === 'apply' || choiceId === 'university') return openApplications(sim);
    ed.stage = 'finished';
    return 'Time to earn a living.';
  }
  return '';
}
