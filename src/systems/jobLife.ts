/**
 * What a job does to the rest of a life, month by month: the hours, the knocks, the tips and the company. A job says
 * what it is like in data/careers.ts (`life`); this is the only place that acts on it. Private rolls, so a job with a
 * `life` never moves anybody else's dice.
 */
import { careerById, type CareerDef } from '../data/careers';
import { ymdFromDay } from '../engine/calendar';
import { log } from '../engine/events';
import { multiply } from '../engine/money';
import { createRng } from '../engine/rng';
import { addMoney, birthDayForAge, clamp, createNpc, payFor, type Sim } from '../engine/sim';
import { startHealthCondition } from './healthConditions';

/** For the advert, in the order anybody would ask. */
export function jobWords(c: CareerDef): string[] {
  const l = c.life;
  if (!l) return [];
  return [l.nights && 'Nights or early starts', l.away && 'Days away from home', l.active && 'On your feet all day', (l.accident?.bp ?? 0) >= 80 ? 'People get hurt doing it' : undefined, l.sad && 'Hard to leave at work', l.joy && 'People love doing it', l.tips && 'Tips', l.strangers && 'You meet everybody'].filter((x): x is string => Boolean(x));
}

/** Tips a month, as a share of the wage: nothing for the charmless, a good deal for the very good. */
const tipShare = (skill: number): number => clamp((skill - 4) / 16, 0, 1) * 0.22;

export function jobLifeMonthly(sim: Sim): void {
  const p = sim.state.player;
  const c = p.job && careerById(p.job.careerId);
  const l = c?.life;
  if (!p.job || !c || !l) return;
  const { year, month } = ymdFromDay(sim.state.day);
  const rng = createRng(`${sim.state.seed}:job-life:${c.id}:${year}-${month}`, 'health');
  const toll = (l.nights ? 1 : 0) + (l.away ? 0.5 : 0) + (l.sad ? 1 : 0) - (l.joy ? 1 : 0);
  // It wears on people up to a point, and what they are used to stops wearing.
  if (toll > 0 && p.stress < 62) p.stress = clamp(p.stress + toll * 0.6, 0, 100);
  if (l.joy && p.happiness < 78) p.happiness = clamp(p.happiness + 0.6, 0, 100);
  if (l.active && month % 3 === 0 && p.attributes.fitness < 13) p.attributes.fitness = clamp(p.attributes.fitness + 0.25, 0, 20);
  if (l.tips) {
    const tips = multiply(payFor(sim, c.id, p.job.level), tipShare(p.attributes[l.tips] ?? 10) * 4.3);
    if (tips.units > 0n) addMoney(sim, tips);
  }
  if (l.accident && rng.chance((l.accident.bp / 10_000) * (1.35 - Math.min(0.7, p.job.mastery / 20)))) {
    const hurt = startHealthCondition(sim, rng.pick(l.accident.what));
    if (hurt) log(sim, { kind: 'milestone', title: 'Hurt at work', text: `It happens in a second, on an ordinary ${year < 1974 ? 'morning, and somebody tells you to walk it off' : 'morning, and somebody writes it in the accident book'}. Your health page says how long it will take.`, significance: 3, eventId: 'job_accident' });
  }
  if (l.strangers && rng.chance(0.045)) {
    const npc = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(20, 68)), context: 'other', occupation: 'met through your work' });
    npc.relationship = clamp(npc.relationship + rng.int(8, 20), -100, 100);
    log(sim, { kind: 'system', title: `${npc.firstName} ${npc.surname}`, text: `You keep running into ${npc.firstName} through work, and one day you both stop and talk properly.`, significance: 1, npcIds: [npc.id], eventId: 'job_met' });
  }
}
