/**
 * Bringing up children. Each has a school year, something they love, a friend and a worry of their own, all fixed from who
 * they are. Once a month there is time for one thing with each of them; what they love goes in easily and what they hate
 * costs you. The path they practise most (`lifePath`) survives into the heir's record. Grown, they find work and a home.
 */
import { yearOfDay } from '../engine/calendar';
import { surname as familyName, givenName } from '../data/names';
import { pace, tooSoon } from '../engine/pace';
import { multiply, neg, type Money } from '../engine/money';
import { createRng, type RandomStream } from '../engine/rng';
import { addMoney, ageOf, clamp, personSeed, type Sim } from '../engine/sim';
import { log } from '../engine/events';
import type { AttributeId } from '../engine/attributes';
import type { Npc } from '../engine/state';
import { neighbourhoodsOf } from '../world/countries';
import { workFor } from './partnerWork';
import { yearGroup } from './schoolLife';

export type LifePath = 'academic' | 'football' | 'mma' | 'music';

export interface ParentingFocus {
  label: string;
  hint: string;
  raises: AttributeId[];
  costWeeks: number;
  stress: number;
}

export const PARENTING_FOCUS: Record<LifePath, ParentingFocus> = {
  academic: { label: 'Homework at the table', hint: 'The books open, and a tutor on Thursdays.', raises: ['intelligence', 'memory'], costWeeks: 0.12, stress: 2 },
  football: { label: 'Football on Saturdays', hint: 'A cold pitch, and you on the touchline.', raises: ['fitness', 'coordination'], costWeeks: 0.08, stress: 2 },
  mma: { label: 'Judo club', hint: 'A church hall, a mat and a child who learns to fall.', raises: ['fitness', 'resilience'], costWeeks: 0.08, stress: 2 },
  music: { label: 'Music lessons', hint: 'An instrument that is too big, and a patient teacher.', raises: ['creativity', 'publicSpeaking'], costWeeks: 0.15, stress: 2 },
};

export function childrenOf(sim: Sim): Npc[] {
  return Object.values(sim.state.npcs).filter((npc) => npc.relation === 'child' && npc.deathDay === undefined).sort((a, b) => a.birthDay - b.birthDay || a.id.localeCompare(b.id));
}

export function childAge(sim: Sim, child: Npc): number {
  return ageOf(child, sim.state.day);
}

const cap = (t: string): string => t[0]!.toUpperCase() + t.slice(1);
const roll = (sim: Sim, child: Npc, key: string): RandomStream => createRng(`${sim.state.seed}:child:${personSeed(child)}:${key}`, 'text');

interface Love {
  words: string;
  path?: LifePath;
  from?: number;
}
const LOVES: readonly Love[] = [
  { words: 'football, and will tell you the score of matches nobody else remembers', path: 'football' },
  { words: 'running, climbing and anything that ends in a plaster', path: 'mma' },
  { words: 'singing, mostly in the bath', path: 'music' },
  { words: 'drumming on things that are not drums', path: 'music' },
  { words: 'books, under the covers, with a torch', path: 'academic' },
  { words: 'numbers, and correcting yours', path: 'academic' },
  { words: 'drawing horses. The legs are nearly right' },
  { words: 'animals, including the ones with too many legs' },
  { words: 'taking things apart. Putting them back is a later hobby' },
  { words: 'the computer, which is on whenever you are not looking', path: 'academic', from: 1984 },
];

/** What they love, and what they cannot stand. */
export function tastes(sim: Sim, child: Npc): { loves: Love; hates?: LifePath } {
  const rng = roll(sim, child, 'loves');
  const loves = rng.pick(LOVES.filter((l) => !l.from || yearOfDay(child.birthDay) + 7 >= l.from));
  const other = (Object.keys(PARENTING_FOCUS) as LifePath[]).filter((p) => p !== loves.path);
  return { loves, ...(rng.chance(0.6) ? { hates: rng.pick(other) } : {}) };
}

const WORRIES = {
  small: ['the dark at the top of the stairs', 'being picked last', 'the dog at number nine', 'swimming lessons'],
  middle: ['a boy in the year above who takes things', 'reading aloud', 'whether you and the bills are all right', 'losing their best friend to somebody louder'],
  teen: ['exams, though they say they do not care', 'how they look in photographs', 'somebody who has not written back', 'not knowing what they want to be'],
} as const;

export interface ChildLife {
  /** "Year 6", "Nursery", or what they do now they are grown. */
  now: string;
  report?: string;
  loves?: string;
  friend?: string;
  worry?: string;
  between: string;
}

export function childLife(sim: Sim, child: Npc): ChildLife {
  const s = sim.state;
  const age = childAge(sim, child);
  const r = child.relationship;
  const between = r >= 75 ? (age < 11 ? 'You are still the first person they tell.' : 'They tell you things. You try not to look surprised.') : r >= 45 ? 'You get on, in the ordinary way.' : r >= 15 ? 'They are polite to you.' : 'They would rather be anywhere you are not.';
  if (age >= 18) {
    const work = child.occupation ?? (age < 21 && child.attributes.intelligence >= 12 ? 'student' : undefined);
    return { now: `${work ? work[0]!.toUpperCase() + work.slice(1) : 'Looking for work'}${child.livesIn ? `, living in ${child.livesIn}` : ''}.`, between: r >= 60 ? 'They ring on Sundays.' : r >= 25 ? 'They ring when there is news.' : 'You hear about them from other people.' };
  }
  const now = age < 1 ? 'A baby. Up at four.' : age < 3 ? 'At home, and into everything.' : age < 5 ? 'At nursery.' : `${yearGroup(s.region, yearOfDay(s.day), age)}.`;
  if (age < 5) return { now, between: 'You are the whole world, for now.' };
  const bright = child.attributes.intelligence;
  const tough = child.attributes.resilience;
  const report = `${bright >= 14 ? 'Near the top of the class' : bright >= 10 ? 'Doing well enough' : bright >= 7 ? 'Finds the work hard, and tries' : 'Has fallen behind'}${tough >= 13 ? ', and never gives up' : tough <= 6 ? ', but gives up too soon' : ''}.`;
  const rng = roll(sim, child, 'friend');
  const friend = `${givenName(s.region, child.sex, yearOfDay(child.birthDay), rng, '')} ${familyName(s.region, rng)}`;
  const group = age < 8 ? 'small' : age < 13 ? 'middle' : 'teen';
  // Teenagers do not say, until they do.
  const worry = group === 'teen' && !child.confided ? 'Nothing, they say. It is not nothing' : `${cap(roll(sim, child, group).pick([...WORRIES[group]]))}`;
  return { now, report, loves: cap(tastes(sim, child).loves.words), friend, worry, between };
}

// ---------------------------------------------------------------------------------------------------------------------
// One thing a month

export type ChildThing = LifePath | 'read' | 'park' | 'talk' | 'visit' | 'help';

const THINGS: { id: ChildThing; from: number; to: number; label: string; hint: string }[] = [
  { id: 'read', from: 0, to: 8, label: 'Read to them', hint: 'The same book again. You know it by heart.' },
  { id: 'park', from: 1, to: 9, label: 'An afternoon at the park', hint: 'Swings, a dropped ice cream, home by six.' },
  { id: 'academic', from: 5, to: 17, ...PARENTING_FOCUS.academic },
  { id: 'football', from: 5, to: 17, ...PARENTING_FOCUS.football },
  { id: 'mma', from: 5, to: 17, ...PARENTING_FOCUS.mma },
  { id: 'music', from: 5, to: 17, ...PARENTING_FOCUS.music },
  { id: 'talk', from: 10, to: 17, label: 'A talk in the car', hint: 'Nobody has to look at anybody.' },
  { id: 'visit', from: 18, to: 200, label: 'See them', hint: 'Lunch, and you do not mention the hair.' },
  { id: 'help', from: 18, to: 200, label: 'Help them out with money', hint: 'Slipped into a card, so nobody has to say anything.' },
];

export function thingsFor(sim: Sim, child: Npc): { id: ChildThing; label: string; hint: string; cost: Money }[] {
  const age = childAge(sim, child);
  return THINGS.filter((t) => age >= t.from && age <= t.to).map(({ id, label, hint }) => ({ id, label, hint, cost: price(sim, id) }));
}

function price(sim: Sim, id: ChildThing): Money {
  const s = sim.state;
  const weeks = id === 'help' ? 2 : id in PARENTING_FOCUS ? PARENTING_FOCUS[id as LifePath].costWeeks : 0;
  return multiply(sim.economy.convert(sim.economy.averageWeeklyEarnings(s.country, s.day), s.player.money.currency, s.day), weeks);
}

export const childBlocker = (sim: Sim, child: Npc): string | undefined => (tooSoon(sim, `coach:${child.id}`) ? `You have had your afternoon with ${child.firstName} this month.` : undefined);

/** Spend this month's time with one child. */
export function withChild(sim: Sim, childId: string, thing: ChildThing): string {
  const child = sim.state.npcs[childId];
  if (!child || child.relation !== 'child' || child.deathDay !== undefined) return 'That child is not here.';
  if (thing in PARENTING_FOCUS) return coachChild(sim, childId, thing as LifePath);
  const known = thingsFor(sim, child).find((t) => t.id === thing);
  if (!known) return 'They are the wrong age for that.';
  if (sim.state.player.money.units < known.cost.units) return 'You do not have it to give.';
  const soon = childBlocker(sim, child) ?? pace(sim, `coach:${childId}`);
  if (soon) return soon;
  addMoney(sim, neg(known.cost));
  const warm = (n: number) => { child.relationship = clamp(child.relationship + n, -100, 100); };
  child.lastMemoryDay = sim.state.day;
  sim.state.player.happiness = clamp(sim.state.player.happiness + 2, 0, 100);
  switch (thing) {
    case 'read': warm(4); return `You do all the voices. ${child.firstName} corrects the bear.`;
    case 'park': warm(5); return `${child.firstName} goes higher on the swing than you would like, and looks to see that you saw.`;
    case 'visit': warm(5); return `${child.firstName} pays for lunch, and will not discuss it.`;
    case 'help': warm(child.relationship < 20 ? 2 : 6); return `${child.firstName} rings to say you should not have. You both know you should.`;
    default: {
      if (child.relationship < 50 && childAge(sim, child) >= 13) { warm(3); return `“Fine,” says ${child.firstName}, to every question, in a different voice each time.`; }
      warm(6);
      if (childAge(sim, child) >= 13 && !child.confided) {
        child.confided = true;
        const worry = roll(sim, child, 'teen').pick([...WORRIES.teen]);
        log(sim, { kind: 'system', title: `What ${child.firstName} told you`, text: `At the lights, looking straight ahead: ${worry}. You keep your eyes on the road and say the right thing, or near it.`, significance: 3, npcIds: [child.id], eventId: 'child_confides' });
        return `At the lights, looking straight ahead, ${child.firstName} tells you what has been wrong.`;
      }
      return `You talk about nothing for twenty minutes. ${child.firstName} does not reach for the radio.`;
    }
  }
}

/** Coach one child this month. Refuses if the child is too young, too old or absent. */
export function coachChild(sim: Sim, childId: string, path: LifePath): string {
  const child = sim.state.npcs[childId];
  if (!child || child.relation !== 'child' || child.deathDay !== undefined) return 'That child is not here.';
  const age = childAge(sim, child);
  if (age < 5) return `${child.firstName} is too young for lessons. Play instead.`;
  if (age >= 18) return `${child.firstName} is grown and makes their own choices now.`;
  const focus = PARENTING_FOCUS[path];
  const cost = price(sim, path);
  if (sim.state.player.money.units <= 0n || sim.state.player.money.units < cost.units) return 'The fees are more than you have this week.';
  if (sim.state.player.stress > 92) return 'You are too wrung out to be any use to them. Rest first.';
  const soon = childBlocker(sim, child) ?? pace(sim, `coach:${childId}`);
  if (soon) return soon;
  addMoney(sim, neg(cost));
  sim.state.player.stress = Math.min(100, sim.state.player.stress + focus.stress);
  const { loves, hates } = tastes(sim, child);
  const loved = loves.path === path;
  const hated = hates === path;
  const sessions = (child.sessions ??= {});
  const before = sessions[path] ?? 0;
  sessions[path] = before + 1;
  // It takes a season to see the difference. What they love comes twice as fast.
  if (before % (loved ? 3 : 6) === 0 && !(hated && before > 0)) for (const attribute of focus.raises) child.attributes[attribute] = Math.min(20, child.attributes[attribute] + 1);
  child.relationship = clamp(child.relationship + (loved ? 7 : hated ? -4 : 3), -100, 100);
  child.lastMemoryDay = sim.state.day;
  child.lifePath = (Object.keys(sessions) as LifePath[]).reduce((best, p) => ((sessions[p] ?? 0) > (sessions[best] ?? 0) ? p : best), path);
  sim.state.player.happiness = Math.min(100, sim.state.player.happiness + (hated ? 0 : 2));
  if (before === 0) log(sim, { kind: 'system', title: `${focus.label}: ${child.firstName}`, text: hated ? `${child.firstName} goes, because you said so.` : loved ? `${child.firstName} is ready an hour early, with everything on.` : `${child.firstName} says it was all right.`, significance: 2, npcIds: [child.id], eventId: 'parenting_session' });
  return hated ? `${focus.label}. ${child.firstName} does it with their coat on, and does not speak on the way home.` : loved ? `${focus.label}. ${child.firstName} talks about it until the light goes off, and for some time after.` : `${focus.label}. ${child.firstName} says it was all right.`;
}

/** Grown children find work and somewhere to live, without being told to. */
export function childrenMonthly(sim: Sim): void {
  const s = sim.state;
  for (const child of childrenOf(sim)) {
    const age = childAge(sim, child);
    if (age < 18) continue;
    const settles = age >= (child.attributes.intelligence >= 12 ? 21 : 18);
    if (!child.occupation && settles) child.occupation = workFor(sim, child).title;
    if (!child.livesIn && age >= 21) {
      child.livesIn = roll(sim, child, 'home').pick(Object.values(neighbourhoodsOf(s.city, yearOfDay(s.day))).flat());
      log(sim, { kind: 'milestone', title: `${child.firstName} moves out`, text: `A room in ${child.livesIn}, a kettle, and most of your towels. ${child.occupation ? `Work is ${child.occupation}.` : ''}`.trim(), significance: 3, npcIds: [child.id], eventId: 'child_moves_out' });
    }
  }
}

/** What the child would carry into the heir record if the player died today. */
export function childLegacy(_sim: Sim, child: Npc): { attributes: Partial<Record<AttributeId, number>>; lifePath?: LifePath } {
  return { attributes: { fitness: child.attributes.fitness, intelligence: child.attributes.intelligence, creativity: child.attributes.creativity }, lifePath: child.lifePath };
}
