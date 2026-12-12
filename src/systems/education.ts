/**
 * Education — UK (London) system for Milestone 1.
 *   5: primary school · 11: the eleven-plus (until ~1976 in London) → grammar or secondary modern; comprehensive after
 *   school-leaving age: 15 (until 1972), then 16 (ROSLA, effective 1972–73)
 *   at leaving age: stay on (sixth form, A-levels at 18) or leave · 18: university (3 years) if A-levels are good enough
 */
import { yearOfDay } from '../engine/calendar';
import { systemCard, log } from '../engine/events';
import { clamp, playerAge, write, type Sim } from '../engine/sim';
import type { Card } from '../engine/state';
import { mailElevenPlus, mailUniversityOffer, universityFor } from './mail';

export function schoolLeavingAge(year: number): number {
  return year >= 1973 ? 16 : 15;
}

function academicScore(sim: Sim): number {
  const a = sim.state.player.attributes;
  return (a.intelligence * 2 + a.memory + a.analytical + a.languageAptitude + a.mathAptitude) / 6;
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
    ed.stage = 'secondary';
    if (p.socialClass === 'upper' && sim.rng.events.chance(0.6)) {
      ed.school = 'private';
      cards.push(systemCard(sim, 'school_private', {
        title: 'Packed Off',
        body: write(sim, 'A trunk, a uniform with too much room to grow into, and a school whose fees your parents never discuss in front of you. {{@new_school_feeling}}'),
        category: 'school',
        significance: 3,
      }));
    } else if (year <= 1976) {
      const pass = academicScore(sim) + (sim.rng.events.next() - 0.5) * 4 >= 12;
      ed.elevenPlus = pass ? 'passed' : 'failed';
      ed.school = pass ? 'grammar' : 'secondary_modern';
      mailElevenPlus(sim, pass);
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

  const leaving = schoolLeavingAge(year);
  if (age === leaving && ed.stage === 'secondary') {
    // O-levels / CSEs / GCSEs
    const schoolBonus = ed.school === 'grammar' || ed.school === 'private' ? 2 : ed.school === 'secondary_modern' && year < 1965 ? -3 : 0;
    if (academicScore(sim) + schoolBonus + (sim.rng.events.next() - 0.5) * 4 >= 9.5) ed.level = 1;
    cards.push(systemCard(sim, 'leave_school', {
      title: 'Leaving Age',
      body: write(sim, ed.level >= 1
        ? 'Your results are good enough to stay on into the sixth form. Some of your friends have already been promised jobs. {{@leaving_school_mood}}'
        : 'The results are not much to write home about. Most of your year is leaving for work, and nobody expects otherwise. {{@leaving_school_mood}}'),
      choices: [
        ...(ed.level >= 1 ? [{ id: 'stay_on', label: 'Stay on for A-levels' }] : []),
        { id: 'leave', label: 'Leave school and find work' },
      ],
      category: 'school',
    }));
  }

  if (age === 18 && ed.stage === 'sixth_form') {
    const good = academicScore(sim) + (sim.rng.events.next() - 0.5) * 4 >= 10;
    ed.level = good ? 2 : ed.level;
    // University places expanded hugely over the period (~5% of school leavers in the 1960s, ~40% by the 2000s).
    const uniBar = year < 1965 ? 12.5 : year < 1990 ? 11.5 : year < 2000 ? 10.5 : 9.5;
    const uniChance = good && academicScore(sim) >= uniBar;
    if (uniChance) {
      ed.university = universityFor(sim);
      mailUniversityOffer(sim, ed.university);
    }
    cards.push(systemCard(sim, 'a_levels', {
      title: 'A-Level Results',
      body: good
        ? write(sim, uniChance ? 'Your results open the door to university. Nobody in the family quite knows what that involves.' : 'Decent results. Enough for a better class of job, if not a place at university.')
        : write(sim, 'The results are a disappointment. Two years, and not much to show for it.'),
      choices: uniChance ? [{ id: 'university', label: 'Go to university' }, { id: 'work', label: 'Start work instead' }] : [{ id: 'work', label: 'Start looking for work' }],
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
    ed.stage = 'finished';
    return 'You walk out of the gates for the last time and do not look back. Much.';
  }
  if (kind === 'a_levels') {
    if (choiceId === 'university') {
      ed.stage = 'university';
      log(sim, { kind: 'milestone', title: 'University', text: 'Went up to university.', significance: 4 });
      return 'Three years. A room of your own. A different world.';
    }
    ed.stage = 'finished';
    return 'Time to earn a living.';
  }
  return '';
}
