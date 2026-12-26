/**
 * The mind when it gives way: anxiety, burnout and trauma. Depression is an illness like any other and lives with the
 * rest of them (npc/heredity.ts, treated by systems/doctor.ts); drink and pills are habits (systems/vices.ts).
 *
 * Every one of these gets better, faster with help, and none of them makes anybody dangerous.
 */
import { fedness, lovesView } from '../../npc/loves';
import { clamp, isAlive, playerAge, type Sim } from '../../engine/sim';
import { byRegion } from '../../world/countries';
import { feedHabit, habitsOf } from '../vices';
import { innerOf } from './loves';
import { bond, charge, family, feel, living, note, partner, price, rngOf, short, yearNow, type Chapter, type Deed } from './kit';
import type { MindId, MindTrouble } from './types';

const NAMES: Record<MindId, (year: number) => string> = {
  anxiety: (y) => (y < 1980 ? 'Nerves' : 'Anxiety'),
  burnout: (y) => (y < 1975 ? 'Overwork' : y < 1995 ? 'Exhaustion' : 'Burnout'),
  trauma: (y) => (y < 1980 ? 'It keeps coming back' : 'Trauma'),
};
const START: Record<MindId, [string, string]> = {
  anxiety: ['The four o’clock ceiling', 'Your heart goes off like an alarm in somebody else’s house. Nothing has happened. Nothing is going to happen. You lie there and list the things that might.'],
  burnout: ['The car park', 'You arrive at work and cannot get out of the car. It is not dramatic. You sit there with your hand on the door for forty minutes, and then you drive home.'],
  trauma: ['It is not over', 'A door slams somewhere, and you are back there. Everybody in the shop is looking at you. You are holding on to a shelf.'],
};
const NOW: Record<MindId, string> = {
  anxiety: 'You check the door, and the stove, and then the door.',
  burnout: 'You are so tired that sleeping does not touch it.',
  trauma: 'Some days you are here all day. Some days a noise takes you back.',
};
const EASED: Record<MindId, string> = {
  anxiety: 'You realise on the way home that you have not thought about the front door since breakfast.',
  burnout: 'You wake up before the alarm and lie there wanting something. Toast, it turns out.',
  trauma: 'It is something that happened. It took a long time to become that.',
};

export function giveTrouble(sim: Sim, id: MindId, what?: string): void {
  const mind = innerOf(sim).mind;
  if (mind[id]) return;
  mind[id] = { since: sim.state.day, eased: 0, ...(what ? { what } : {}) };
  feel(sim, { stress: 10, happiness: -6 });
  note(sim, START[id][0], `${what ? `${what} ` : ''}${START[id][1]}`, { weight: 3, kind: 'system' });
}

/** Things that stay with a person. Most people who go through them are not ill afterwards; some are. */
const SCARS: readonly [RegExp, number, string][] = [
  [/^street_stabbed$/, 0.45, 'It was a few seconds, on a street you still have to use.'],
  [/^street_victim$/, 0.5, 'You see his face. You did that, and he had a name.'],
  [/^street_ride_hurt$/, 0.4, 'You were in the car. You did not do it, and you were in the car.'],
  [/^prison_fight$/, 0.12, 'You learned to sleep facing the door in there.'],
  [/^uniform_loss$/, 0.4, 'He was next to you, and then he was not.'],
  [/^hold_over$/, 0.45, 'You are free, and you still listen for the key in the door.'],
  [/^home_repossessed$/, 0.06, 'They changed the locks while you were standing there.'],
];

function month(sim: Sim): undefined {
  const s = sim.state;
  const p = s.player;
  const age = playerAge(sim);
  const inner = innerOf(sim);
  if (age < 8) return undefined;
  const rng = rngOf(sim, 'mind');
  const frail = 0.6 + p.attributes.mentalHealthFragility / 9 + (10 - p.attributes.resilience) / 40;

  for (const e of s.log.slice(-40)) {
    if (s.day - e.day > 32 || inner.mind.trauma) continue;
    const hit = SCARS.find(([re]) => e.eventId && re.test(e.eventId));
    if (hit && rngOf(sim, `mind:scar:${e.title}`).chance(hit[1] * frail * 0.6)) giveTrouble(sim, 'trauma', hit[2]);
  }
  for (const n of Object.values(s.npcs)) {
    if (n.deathDay === undefined || s.day - n.deathDay > 32 || inner.mind.trauma) continue;
    const child = n.relation === 'child';
    const early = (n.relation === 'mother' || n.relation === 'father') && age < 16;
    if ((child || early) && rngOf(sim, `mind:loss:${n.firstName}:${n.birthDay}`).chance((child ? 0.4 : 0.25) * frail)) giveTrouble(sim, 'trauma', `${n.firstName} is dead, and the world has gone on as if that were allowed.`);
  }
  if (!inner.mind.anxiety && age >= 12 && p.stress >= 78 && rng.chance(0.012 * frail)) giveTrouble(sim, 'anxiety');
  // Burnout is about work, and happens to people who love it as well.
  if (!inner.mind.burnout && p.job && p.job.intensity !== 'minimal' && p.stress >= 72 && rngOf(sim, 'mind:worn').chance((p.job.intensity === 'intense' ? 0.002 : 0.0007) * frail)) giveTrouble(sim, 'burnout');

  const good = fedness(lovesView(s, p).held);
  const talking = Boolean(s.care?.talk);
  for (const [id, t] of Object.entries(inner.mind) as [MindId, MindTrouble][]) {
    if (id === 'anxiety') feel(sim, { stress: p.stress < 70 ? 3 : 0 });
    if (id === 'burnout') { feel(sim, { happiness: p.happiness > 28 ? -2 : 0 }); if (p.job) p.job.performance = clamp(p.job.performance - 2, 0, 100); }
    if (id === 'trauma') { feel(sim, { stress: p.stress < 75 ? 2 : 0, happiness: p.happiness > 30 ? -1 : 0 }); if (rng.chance(0.03) && age >= 18 && !habitsOf(sim).some((h) => h.id === 'drink')) feedHabit(sim, 'drink', 8); }
    t.eased += 0.25 + (talking ? 1 : 0) + (t.help === 'talk' ? 1 : t.help === 'pills' ? 0.7 : t.help === 'rest' ? 1.2 : 0) + (good >= 55 ? 0.6 : good >= 38 ? 0.25 : 0);
    if (id === 'burnout' && p.job?.intensity === 'intense' && !t.help) t.eased = Math.max(0, t.eased - 0.5);
    const need = { anxiety: 9, burnout: 7, trauma: 15 }[id];
    if (t.eased < need) continue;
    delete inner.mind[id];
    feel(sim, { happiness: 8, stress: -12 });
    note(sim, 'Better', EASED[id], { weight: 3, kind: 'system' });
  }
  return undefined;
}

const closest = (sim: Sim) => [partner(sim), ...family(sim, 'mother', 'father', 'sibling'), ...living(sim).filter((n) => n.bond === 'friend')].filter((n) => n && isAlive(n)).sort((a, b) => b!.relationship - a!.relationship)[0];
const PILLS = (y: number) => (y < 1963 ? 'barbiturates, one at night' : y < 1980 ? 'little yellow tablets, which half the street is on' : y < 1990 ? 'tablets, and a leaflet that says not for long' : 'tablets that take six weeks to work');
const freeCare = (sim: Sim) => byRegion(sim.state.region, { uk: yearNow(sim) >= 1948, us: false, de: true });

export const mind: Chapter = {
  id: 'mind',
  topic(sim) {
    const mine = Object.entries(sim.state.ordinary?.inner?.mind ?? {}) as [MindId, MindTrouble][];
    if (!mine.length) return undefined;
    const y = yearNow(sim);
    const grown = playerAge(sim) >= 16;
    const who = closest(sim);
    const deeds: Deed[] = [];
    const cost = freeCare(sim) ? 0 : 0.6;
    for (const [id, t] of mine) {
      if (!t.told && who) deeds.push({ id: `mind:say:${id}`, label: `Tell ${who.firstName}`, hint: 'You do not have to have the right words.' });
      if (!t.help && id !== 'burnout') {
        deeds.push({ id: `mind:talk:${id}`, label: y < 1965 ? 'See somebody about your nerves' : 'See somebody about it', hint: `Once a week, in a chair, with a box of tissues nobody mentions.${cost ? ` ${price(sim, cost)}.` : ''}`, ...(cost && short(sim, cost) ? { reason: short(sim, cost)! } : {}), primary: true });
        if (grown) deeds.push({ id: `mind:pills:${id}`, label: 'Ask for something to take', hint: `The doctor gives you ${PILLS(y)}. They help, and some people find them hard to put down.` });
      }
      if (!t.help && id === 'burnout') deeds.push({ id: 'mind:rest:burnout', label: 'Stop for a while', hint: 'Signed off, then back on shorter hours. Somebody will manage without you, which will be hard to watch.', primary: true });
    }
    return { id: 'mind', title: mine.map(([id]) => NAMES[id](y)).join(', '), lines: mine.map(([id, t]) => `${t.what ? `${t.what} ` : ''}${NOW[id]}${t.help === 'talk' ? ' You are seeing somebody about it.' : t.help === 'pills' ? ' You are taking something for it.' : t.help === 'rest' ? ' You are resting, badly at first.' : ''}`), ...(who ? { people: [who.id] } : {}), deeds };
  },
  act(sim, what, arg) {
    const id = arg as MindId;
    const t = innerOf(sim).mind[id];
    if (!t) return 'It has passed.';
    if (what === 'say') {
      const who = closest(sim)!;
      t.told = sim.state.day; t.eased += 1.5;
      bond(sim, who.id, { liking: 7 });
      feel(sim, { stress: -8, happiness: 4 });
      return `You tell ${who.firstName} in the car, where neither of you has to look at the other. ${who.firstName} says, “How long?” And then, “You could have said.” You could not have, but now you have.`;
    }
    if (what === 'talk') { if (!freeCare(sim)) charge(sim, 0.6); t.help = 'talk'; return 'The first week you talk about the parking. The third week you say the thing, and look up, and they have not flinched.'; }
    if (what === 'pills') { t.help = 'pills'; if (yearNow(sim) < 1995) feedHabit(sim, 'pills', 14); feel(sim, { stress: -10 }); return 'The edges go soft. You sleep. You are not sure it is you who is sleeping, but somebody is.'; }
    t.help = 'rest';
    const job = sim.state.player.job;
    if (job) { job.intensity = 'minimal'; job.performance = Math.max(job.performance, 45); }
    feel(sim, { stress: -18 });
    return 'A doctor writes a word on a form. The first week you answer the telephone. The second week somebody takes it off you. The third week you hear birds.';
  },
  month,
};
