/**
 * Going to the same place until somebody knows your order. Regulars are ordinary people in the save; years later, when
 * things go wrong, they are the ones who turn up.
 */
import type { PlaceKind } from '../../contracts/city';
import { ageOf, clamp, fullName, isAlive, playerAge, type Sim } from '../../engine/sim';
import type { GameState, Npc } from '../../engine/state';
import { pace, tooSoon } from '../../engine/pace';
import { districtPlan, placeIn } from '../../world/places';
import { bond, charge, feel, give, note, person, price, short } from '../ordinary/kit';
import { cityOf, cityView, dice, type Haunt } from './state';

export const HAUNT_KINDS = ['cafe', 'pub', 'library', 'park', 'allotment', 'pitch'] as const satisfies readonly PlaceKind[];
export type HauntKind = (typeof HAUNT_KINDS)[number];
export const isHaunt = (k: PlaceKind): k is HauntKind => (HAUNT_KINDS as readonly string[]).includes(k);

const RULES: Record<HauntKind, { cost: number; from: number; to: number; does: string; ages: [number, number]; jobs: string[] }> = {
  cafe: { cost: 0.006, from: 12, to: 200, does: 'Have a tea and sit by the window', ages: [25, 75], jobs: ['nurse', 'bus driver', 'cleaner', 'retired'] },
  pub: { cost: 0.011, from: 18, to: 200, does: 'Have a drink at the end of the bar', ages: [22, 72], jobs: ['builder', 'electrician', 'postal worker', 'teacher'] },
  library: { cost: 0, from: 6, to: 200, does: 'Read for an hour in the warm', ages: [20, 80], jobs: ['librarian', 'student', 'retired', 'clerk'] },
  park: { cost: 0, from: 5, to: 200, does: 'Walk round the park', ages: [20, 78], jobs: ['dog walker', 'gardener', 'retired', 'shop assistant'] },
  allotment: { cost: 0.01, from: 16, to: 200, does: 'Dig, weed and be told you are doing it wrong', ages: [40, 80], jobs: ['retired', 'plumber', 'cook', 'machinist'] },
  pitch: { cost: 0.008, from: 14, to: 45, does: 'Play on Sunday morning', ages: [17, 42], jobs: ['roofer', 'office worker', 'warehouse worker', 'driver'] },
};

const VISIT: Record<HauntKind, readonly string[]> = {
  cafe: ['The tea is the colour of a good fence. You stay for two.', 'Somebody has left a newspaper with the crossword half done, and wrong.', 'A man at the counter is explaining his knee. Everybody listens, since it is raining.', 'Your cup arrives before you have said anything.', 'It is quiet enough to hear the fridge. You think a thing through, all the way to the end.'],
  pub: ['You mean to stay for one. You stay for the argument about the bridge.', 'Somebody buys you a drink for a favour you had forgotten.', 'The quiz machine takes your money and somebody else’s advice.', 'There is a fire on and a dog in front of it. You sit where the dog allows.', 'An old man tells you what this street looked like before. You look out of the window twice.'],
  library: ['You read the first four chapters of something, standing up.', 'It is warm, and nobody wants anything from you.', 'You find a pencil note in a margin that is better than the book.', 'A child is being taught to whisper, loudly.', 'You look something up and come out knowing about bees instead.'],
  park: ['You go round twice. The second time is slower.', 'Somebody’s dog decides you are a friend. You go along with it.', 'The bench by the gate is free, which it never is.', 'It has just rained, and everything smells of the ground.', 'Two children are digging. They will not say what for.'],
  allotment: ['You go home with mud to the elbow and one carrot.', 'Somebody hands you a bag of beans, and it is not a question.', 'The slugs have been. You take it personally.', 'You and the next plot over look at the sky together for some time.', 'A thing you planted has come up. You check it is the thing you planted.'],
  pitch: ['You lose. You also hit the post, which is what gets talked about.', 'You win, on a surface that is mostly soup.', 'Nine of you turn up, then ten, then a cousin.', 'You are kicked by a man who asks after your mother.', 'You play the whole of the second half on memory.'],
};

const MEETS: Record<HauntKind, readonly string[]> = {
  cafe: ['always has the table by the radiator'], pub: ['has the stool at the end'], library: ['reads the papers in order, front to back'], park: ['has a dog with one ear up'], allotment: ['has the plot next to yours'], pitch: ['plays in the wrong boots'],
};

/** Six visits, and they stop asking who you are. */
export const REGULAR_AT = 6;
export const isRegular = (h: Haunt): boolean => h.visits >= REGULAR_AT;

export function visitReason(sim: Sim, kind: HauntKind): string | undefined {
  const s = sim.state;
  const r = RULES[kind];
  const age = playerAge(sim);
  const place = placeIn(districtPlan(s.city, s.player.neighbourhood), kind);
  const shut = cityView(s).shut[place.id];
  if (shut) return `It is ${shut.now} now.`;
  if (age < r.from) return 'You are not old enough yet.';
  if (age > r.to) return 'Your knees have retired from this.';
  return tooSoon(sim, `haunt_${place.id}`) ?? (r.cost ? short(sim, r.cost) : undefined);
}
export const visitWords = (sim: Sim, kind: HauntKind): { label: string; hint: string } => ({ label: RULES[kind].does, hint: RULES[kind].cost ? price(sim, RULES[kind].cost) : 'Free' });

export function hauntHere(s: GameState, kind: HauntKind): Haunt | undefined {
  const id = placeIn(districtPlan(s.city, s.player.neighbourhood), kind).id;
  return cityView(s).haunts.find((h) => h.placeId === id);
}

/** Go. Once a month counts; the rest of the month you are only passing. */
export function visit(sim: Sim, kind: HauntKind): string {
  const why = visitReason(sim, kind);
  if (why) return why;
  const s = sim.state;
  const c = cityOf(sim);
  const place = placeIn(districtPlan(s.city, s.player.neighbourhood), kind);
  pace(sim, `haunt_${place.id}`);
  let h = c.haunts.find((x) => x.placeId === place.id);
  if (!h) c.haunts.push((h = { placeId: place.id, kind, name: place.name, visits: 0, since: s.day, last: s.day, people: [] }));
  const rules = RULES[kind];
  const rng = dice(sim, `visit:${place.id}`);
  if (rules.cost) charge(sim, rules.cost);
  // Away for a year or more, and they have to learn your face again.
  if (s.day - h.last > 400) h.visits = Math.min(h.visits, REGULAR_AT - 2);
  h.visits++;
  h.last = s.day;
  feel(sim, { happiness: 1.5, stress: kind === 'park' || kind === 'allotment' || kind === 'library' ? -3 : -2, ...(kind === 'pitch' || kind === 'allotment' || kind === 'park' ? { health: 0.4 } : {}) });
  for (const id of h.people) if (s.npcs[id] && isAlive(s.npcs[id]!)) bond(sim, id, { liking: 2 });

  if (h.visits === 3 || h.visits === 9) {
    const n = person(sim, rng, { from: rules.ages[0], to: rules.ages[1], job: rng.pick(rules.jobs), context: 'neighbourhood', liking: 18 });
    h.people.push(n.id);
    note(sim, `${n.firstName}, from ${h.name}`, `${fullName(n)} ${rng.pick(MEETS[kind])}. After ${h.visits} visits you are on first names.`, { weight: 2, people: [n.id] });
    return `You get talking to ${n.firstName}, who ${rng.pick(MEETS[kind])}.`;
  }
  if (h.visits === REGULAR_AT) {
    note(sim, `A regular at ${h.name}`, 'Nobody announces it. One day they just start keeping your place.', { weight: 3, people: h.people });
    return 'They have started keeping your place.';
  }
  return rng.pick(VISIT[kind]);
}

/** Whether to go every month without having to say so. */
export function setHabit(sim: Sim, kind: HauntKind, on: boolean): string {
  const h = hauntHere(sim.state, kind);
  if (!h) return 'Go once first.';
  h.habit = on || undefined;
  return on ? `You will go to ${h.name} most weeks.` : `You will go to ${h.name} when you feel like it.`;
}

type Trouble = 'broke' | 'no_work' | 'ill' | 'old';
function trouble(sim: Sim): Trouble | undefined {
  const p = sim.state.player;
  const age = playerAge(sim);
  if (age < 18) return undefined;
  if (p.health < 35) return 'ill';
  if (p.money.units < 0n) return 'broke';
  if (!p.job && !p.retired && p.education.stage === 'finished' && age < 65) return 'no_work';
  return age >= 78 ? 'old' : undefined;
}

const HELP: Record<Trouble, readonly ((n: Npc, place: string) => string)[]> = {
  broke: [
    (n, at) => `${n.firstName} puts an envelope under your saucer and talks about the weather until you stop arguing. There was a whip-round at ${at}.`,
    (n) => `${n.firstName} says it is a loan, and that ${n.firstName} is very bad at remembering loans.`,
    (n, at) => `Somebody at ${at} has been paying for your drinks. It turns out to be everybody.`,
  ],
  no_work: [
    (n) => `${n.firstName} knows a man who needs somebody for a fortnight. It is cash, and it is outdoors.`,
    (n, at) => `There is a card behind the counter at ${at} with your name and a telephone number on it. ${n.firstName} has already told them you are good.`,
    (n) => `${n.firstName} asks you to help with a job that does not need two people, and pays you as if it did.`,
  ],
  ill: [
    (n) => `${n.firstName} turns up with soup in a flask, and then on Thursday turns up again.`,
    (n, at) => `The people from ${at} have drawn up a rota. You find it on your own fridge. ${n.firstName} has Tuesdays.`,
    (n) => `${n.firstName} sits by the bed and reads you the racing. You do not follow racing. It helps.`,
  ],
  old: [
    (n) => `${n.firstName} carries your shopping up, as though the bag had simply been in the way.`,
    (n, at) => `You did not come to ${at} on Friday. By noon ${n.firstName} is knocking on your window.`,
    (n) => `${n.firstName} drives you to the hospital for the appointment, and waits, and has brought a sandwich for each of you.`,
  ],
};

/** What years of turning up are worth. At most about twice a year. */
function helpingHands(sim: Sim): void {
  const s = sim.state;
  const c = cityOf(sim);
  if (c.lastHelp !== undefined && s.day - c.lastHelp < 170) return;
  const what = trouble(sim);
  if (!what) return;
  const known = c.haunts.filter(isRegular).flatMap((h) => h.people.map((id) => ({ h, n: s.npcs[id] })));
  const friends = known.filter((k): k is { h: Haunt; n: Npc } => k.n !== undefined && isAlive(k.n) && k.n.relationship >= 15 && ageOf(k.n, s.day) < 90);
  if (!friends.length) return;
  const rng = dice(sim, 'help');
  if (!rng.chance(0.3)) return;
  const { h, n } = rng.pick(friends);
  c.lastHelp = s.day;
  if (what === 'broke') give(sim, 0.8);
  else if (what === 'no_work') give(sim, 0.6);
  else feel(sim, { happiness: 6, stress: -8, health: what === 'ill' ? 3 : 1 });
  bond(sim, n.id, { liking: 4 });
  note(sim, 'Somebody turned up', rng.pick(HELP[what])(n, h.name), { weight: 3, people: [n.id] });
}

export function hauntsMonthly(sim: Sim): void {
  for (const kind of HAUNT_KINDS) if (hauntHere(sim.state, kind)?.habit && !visitReason(sim, kind)) visit(sim, kind);
  helpingHands(sim);
}

