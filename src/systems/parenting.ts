/**
 * Hands-on parenting: a school-age child can be coached at a path — homework, football, MMA or music. The work is weekly,
 * costs the player energy and buys the child attributes plus a `lifePath` that survives into the heir's legacy record.
 */
import { pace } from '../engine/pace';
import { multiply, neg } from '../engine/money';
import { addMoney, ageOf, playerAge, type Sim } from '../engine/sim';
import { log } from '../engine/events';
import type { AttributeId } from '../engine/attributes';
import type { Npc } from '../engine/state';

export type LifePath = 'academic' | 'football' | 'mma' | 'music';

export interface ParentingFocus {
  label: string;
  hint: string;
  raises: AttributeId[];
  costWeeks: number;
  stress: number;
}

export const PARENTING_FOCUS: Record<LifePath, ParentingFocus> = {
  academic: {
    label: 'Homework and tutors',
    hint: 'Sat at the kitchen table with the books open. Boring, and it works.',
    raises: ['intelligence', 'memory'],
    costWeeks: 0.25,
    stress: 2,
  },
  football: {
    label: 'Football training',
    hint: 'Saturday mornings on a cold pitch, and a parent on the touchline.',
    raises: ['fitness', 'coordination'],
    costWeeks: 0.2,
    stress: 3,
  },
  mma: {
    label: 'MMA gym',
    hint: 'A proper coach, a gumshield and a child who learns to fall without fear.',
    raises: ['fitness', 'resilience'],
    costWeeks: 0.35,
    stress: 4,
  },
  music: {
    label: 'Music lessons',
    hint: 'An instrument that is too big, a teacher with patience, and a recital nobody forgets.',
    raises: ['creativity', 'publicSpeaking'],
    costWeeks: 0.3,
    stress: 2,
  },
};

export function childrenOf(sim: Sim): Npc[] {
  return Object.values(sim.state.npcs).filter((npc) => npc.relation === 'child' && npc.deathDay === undefined);
}

export function childAge(sim: Sim, child: Npc): number {
  return ageOf(child, sim.state.day);
}

/** Coach one child for a week. Returns a readable outcome; refuses if the child is too young, too old or absent. */
export function coachChild(sim: Sim, childId: string, path: LifePath): string {
  const child = sim.state.npcs[childId];
  if (!child || child.relation !== 'child' || child.deathDay !== undefined) return 'That child is not here.';
  const age = childAge(sim, child);
  if (age < 5) return `${child.firstName} is too young for structured coaching. Play instead.`;
  if (age > 18) return `${child.firstName} is grown and makes their own choices now.`;
  const focus = PARENTING_FOCUS[path];
  const cost = multiply(sim.economy.convert(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), sim.state.player.money.currency, sim.state.day), focus.costWeeks);
  if (sim.state.player.money.units < cost.units) return 'The club fees are more than you have this week.';
  if (sim.state.player.stress > 92) return 'You are too wrung out to give them a proper session. Rest first.';
  const soon = pace(sim, `coach:${childId}`);
  if (soon) return soon;
  addMoney(sim, neg(cost));
  sim.state.player.stress = Math.min(100, sim.state.player.stress + focus.stress);
  for (const attribute of focus.raises) child.attributes[attribute] = Math.min(20, child.attributes[attribute] + 1);
  child.relationship = Math.min(100, child.relationship + 6);
  child.lifePath = path;
  if (playerAge(sim) > 0) sim.state.player.happiness = Math.min(100, sim.state.player.happiness + 2);
  log(sim, {
    kind: 'system',
    title: `${focus.label} with ${child.firstName}`,
    text: `A week of ${focus.label.toLowerCase()}. ${child.firstName} ${path === 'academic' ? 'finishes the work without being asked twice' : 'comes home tired and pleased with themselves'}.`,
    significance: 2,
    npcIds: [child.id],
    eventId: 'parenting_session',
  });
  return `${child.firstName}'s ${focus.raises.join(' and ')} improve. The path is set: ${path}.`;
}

/** What the child would carry into the heir record if the player died today. */
export function childLegacy(sim: Sim, child: Npc): { attributes: Partial<Record<AttributeId, number>>; lifePath?: LifePath } {
  return { attributes: { fitness: child.attributes.fitness, intelligence: child.attributes.intelligence, creativity: child.attributes.creativity }, lifePath: child.lifePath };
}
