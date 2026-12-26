/**
 * One adult making another adult smaller: watching, money, friends going quiet, and then fear. Both sides of it
 * (owner, Dec 2026). Adults only, never a child, never described; written as what it does to a life. Leaving is always
 * one of the choices, on every card and on the page, and it always works. What the law would do depends on the year.
 */
import { LOVES } from '../../npc/lovesPool';
import { alive, darkness, feed, holds, lose, lovesOf } from '../../npc/loves';
import { log } from '../../engine/events';
import { recordCrimeCase, setCaseStatus } from '../../engine/justiceLedger';
import { clamp, isAlive, playerAge, type Sim } from '../../engine/sim';
import type { Card, Npc } from '../../engine/state';
import { nudge } from '../../paths/effects';
import { byRegion } from '../../world/countries';
import { breakUp, divorce, partnerView } from '../partner';
import { ageNow, bond, cap, deal, family, feel, he, him, his, living, ordOf, partner, pick, rngOf, yearNow, type Chapter, type Deed, type Told } from './kit';
import type { Hold } from './types';

/** What there was, by city and year. Before the refuges there was a sister with a sofa. */
export function helpNear(sim: Sim): { place: string; police: string; order: boolean } {
  const y = yearNow(sim);
  return byRegion(sim.state.region, {
    uk: { place: y >= 1971 ? 'a refuge' : 'your people', police: y >= 2016 ? 'They have a name for it now, and a law.' : y >= 1977 ? 'There are court orders for this, and an officer who has been told to take it seriously.' : 'They call it a domestic, and suggest you both sleep on it.', order: y >= 1977 },
    us: { place: y >= 1976 ? 'a shelter' : 'your people', police: y >= 1995 ? 'They are obliged to arrest somebody now, and they do.' : y >= 1962 ? 'Family Court can make an order. The officer explains it as if it were a favour.' : 'They walk him round the block, and bring him back.', order: y >= 1962 },
    de: { place: y >= 1976 ? 'a women’s house, or its men’s line' : 'your people', police: y >= 2002 ? 'They can put somebody out of the flat that same night, and they do.' : 'They write it down, and call it a private matter.', order: y >= 2002 },
  });
}

const other = (sim: Sim, h: Hold): Npc | undefined => sim.state.npcs[h.npcId];
const confidant = (sim: Sim, not: string) => living(sim).filter((n) => n.id !== not && ageNow(sim, n) >= 18 && (n.relation || n.bond === 'friend')).sort((a, b) => b.relationship - a.relationship)[0];

function end(sim: Sim, how: string): void {
  const o = ordOf(sim);
  if (!o.hold) return;
  (o.holdsPast ??= []).push({ npcId: o.hold.npcId, by: o.hold.by, ended: sim.state.day, how });
  o.hold = undefined;
}
function part(sim: Sim): void {
  if (!partner(sim)) return;
  if (partnerView(sim)?.living === 'together') divorce(sim); else breakUp(sim);
}

// ---------------------------------------------------------------------------------------------------------------------
// Done to you

function leave(sim: Sim, how: 'tonight' | 'help' | 'police'): string {
  const h = ordOf(sim).hold!;
  const n = other(sim, h);
  const help = helpNear(sim);
  const who = n && confidant(sim, n.id);
  part(sim);
  if (n) { n.relationship = clamp(n.relationship - 40, -100, 100); n.grudge = clamp(n.grudge + 8, 0, 20); }
  if (who) bond(sim, who.id, { liking: 10 });
  feel(sim, { stress: -14, happiness: 8 });
  if (how === 'police' && n) {
    const file = recordCrimeCase(sim, { crimeType: 'abuse_at_home', perpetratorIds: [n.id], witnessIds: [sim.state.player.id] });
    setCaseStatus(sim, file.caseId, help.order ? 'convicted' : 'investigating', help.order ? { sentenceYears: rngOf(sim, 'hold:court').chance(0.4) ? 1 : 0 } : undefined);
  }
  end(sim, 'left');
  log(sim, { kind: 'milestone', title: 'Out of the house', text: `You left ${n?.firstName ?? 'them'}.`, significance: 4, npcIds: n ? [n.id] : [], eventId: 'hold_over' });
  if (how === 'police') return `${help.police} You sign it with somebody else’s pen. ${n?.firstName ?? 'They'} is told not to come near you, and mostly does not.`;
  if (how === 'help') return `They answer on the second ring and do not ask why you stayed. There is ${help.place}, a bed, a key of your own, and a kitchen full of people who finish your sentences.`;
  return `One bag, the documents, and the coat you are wearing. ${who ? `${who.firstName} opens the door, looks at the bag, and does not ask a single thing until morning.` : 'You sit in an all-night café until it gets light, and it is the best coffee you have ever had.'}`;
}

const outs = (sim: Sim): ReturnType<typeof pick>[] => [
  pick('go', 'Leave tonight', 'One bag. You do not have to explain it to anybody.'),
  pick('help', 'Ring for help', cap(`${helpNear(sim).place}. Somebody who has heard it before.`)),
];

function victimCard(sim: Sim, h: Hold, n: Npc): Card {
  const y = yearNow(sim);
  const friend = confidant(sim, n.id);
  const text: Record<Hold['stage'], [string, string]> = {
    1: ['Only because I care', `${n.firstName} likes to know where you are. ${y >= 1998 ? 'It is nice, at first, to have somebody who texts.' : 'It is nice, at first, to have somebody who waits up.'} Tonight you are twenty minutes late, and ${he(n)} has rung ${friend ? friend.firstName : 'the office'} to check.`],
    2: ['Housekeeping', `It makes sense for ${n.firstName} to look after the money, ${he(n)} says, since you worry so. You are given some on Fridays. You have started keeping the receipts without being asked.`],
    3: ['Nobody rings any more', `You used to see people. ${friend ? `${friend.firstName} said something about ${n.firstName} once, and it was easier not to have ${him(friend)} round. ` : ''}${n.firstName} says you are better off, just the two of you. You check ${his(n)} face when the key goes in the door, to see what sort of evening it will be.`],
    4: ['The door', `It was the wall ${he(n)} hit, ${n.firstName} says. It was next to your head. ${cap(he(n))} is very sorry, and there are flowers, and you find you are the one saying it is all right.`],
  };
  const [title, body] = text[h.stage];
  return deal(sim, `hold:theirs`, title, body, [
    ...(friend ? [pick('tell', `Tell ${friend.firstName}`, 'You might only say half of it. Half is enough to start with.')] : []),
    ...outs(sim),
    pick('stay', h.stage >= 3 ? 'Say it is fine' : 'Let it go', h.stage >= 3 ? 'You are very good at saying it is fine.' : 'It is only a small thing. They are all only small things.'),
  ], { them: n.id });
}

function victimAnswer(sim: Sim, choice: string, h: Hold, n: Npc): string {
  if (choice === 'go') return leave(sim, 'tonight');
  if (choice === 'help') return leave(sim, 'help');
  if (choice === 'police') return leave(sim, 'police');
  if (choice === 'tell') {
    const friend = confidant(sim, n.id);
    if (friend && !h.told.includes(friend.id)) h.told.push(friend.id);
    if (friend) bond(sim, friend.id, { liking: 6 });
    feel(sim, { stress: -6, happiness: 3 });
    if (h.told.length >= 2) return leave(sim, 'tonight');
    return `${friend?.firstName ?? 'They'} listens, and does not say “just leave”. ${friend ? cap(he(friend)) : 'They'} says there is a spare key under the blue pot, and that it will be there whenever, at any hour, and that this is not a thing you did.`;
  }
  h.stage = Math.min(4, h.stage + 1) as Hold['stage'];
  feel(sim, { happiness: -6 - h.stage, stress: 6 + h.stage * 2 });
  for (const f of living(sim).filter((x) => x.bond === 'friend')) bond(sim, f.id, { liking: -3 });
  return 'You let it go. It is surprising how much there is to let go of, once you start, and how little room is left afterwards.';
}

// ---------------------------------------------------------------------------------------------------------------------
// Done by you

function yoursCard(sim: Sim, h: Hold, n: Npc): Card {
  const text: Record<Hold['stage'], [string, string]> = {
    1: ['Where were you', `${n.firstName} has a new friend at work, and mentions them twice. You notice that you are counting. You could ask about it. You could ask about it until ${he(n)} stops mentioning people.`],
    2: ['It is simpler this way', `You could look after the money. ${n.firstName} is hopeless with it, you tell people, and ${he(n)} laughs a moment after everybody else does.`],
    3: ['Very quiet these days', `${n.firstName} asks before ${he(n)} rings ${his(n)} sister. You have never told ${him(n)} to. When you come in, ${he(n)} looks at your face first, to see which of you it is.`],
    4: ['The look on the stairs', `You raised your voice, and ${n.firstName} put ${his(n)} hands up. You had not moved. You stand there and see, quite clearly, what you are in this house.`],
  };
  const [title, body] = text[h.stage];
  return deal(sim, 'hold:yours', title, body, [
    pick('stop', 'Stop', `Say sorry, and mean it, and do not ask ${him(n)} for anything in return.`),
    pick('group', 'Get help with it', yearNow(sim) >= 1985 ? 'A room of people on a Tuesday, saying it out loud.' : 'A doctor, or a priest, or anyone who will not laugh it off.'),
    pick('end', `Let ${him(n)} go`, 'The decent version. It will feel like losing.'),
    pick('more', h.stage >= 3 ? 'It is your house' : 'Ask again', h.stage >= 3 ? 'You know what this is. You are doing it anyway.' : 'You only want to know.'),
  ], { them: n.id });
}

function yoursAnswer(sim: Sim, choice: string, h: Hold, n: Npc): string {
  const s = sim.state;
  const rng = rngOf(sim, 'hold:yours');
  if (choice === 'stop' || choice === 'group') {
    const holdsOn = rng.chance(choice === 'group' ? 0.85 : 0.45 + s.player.attributes.impulseControl / 60);
    bond(sim, n.id, { liking: holdsOn ? 10 : 2 });
    feel(sim, { stress: 6 });
    if (!holdsOn) { h.next = s.day + 240; return `You stop. You are proud of how you have stopped. In the spring you hear yourself asking ${him(n)} what time ${he(n)} left, in the light voice.`; }
    end(sim, 'you stopped');
    if (choice === 'group') { const l = lovesOf(s, s.player); if (holds(s, s.player, 'control')) { lose(l, 'control'); } }
    return choice === 'group' ? `The first week you explain about ${n.firstName}. The fourth week somebody asks you to say it again without ${his(n)} name in it. You go for two years. It does not make you good. It makes you careful, which ${n.firstName} says, one day, is a start.` : `You say it without a “but” in it. ${n.firstName} does not believe you, and is right not to, and you have to be the same person every day for a very long time before ${he(n)} rings ${his(n)} sister without looking round.`;
  }
  if (choice === 'end') { part(sim); end(sim, 'you let them go'); feel(sim, { happiness: -8, stress: 4 }); return `You help carry the boxes. ${n.firstName} keeps the van between you the whole time. You see that, and you say nothing, and it is the first kind thing you have done in a year.`; }
  // It works, in the way it works.
  h.stage = Math.min(4, h.stage + 1) as Hold['stage'];
  h.police = (h.police ?? 0) + 1;
  feed(lovesOf(s, s.player), 'control', 25);
  bond(sim, n.id, { liking: -14, grudge: 4 });
  n.happiness = clamp(n.happiness - 14, 0, 100);
  n.stress = clamp(n.stress + 14, 0, 100);
  for (const k of family(sim, 'child')) bond(sim, k.id, { liking: -6, grudge: ageNow(sim, k) >= 10 ? 2 : 0 });
  const goes = rng.chance(0.12 + h.stage * 0.12 + (helpNear(sim).order ? 0.08 : 0));
  if (!goes) return `${n.firstName} says sorry. ${cap(he(n))} is getting quicker at it.`;
  part(sim);
  end(sim, 'they got out');
  n.grudge = clamp(n.grudge + 8, 0, 20);
  const charged = h.stage >= 3 && rng.chance(helpNear(sim).order ? 0.6 : 0.12);
  if (charged) { recordCrimeCase(sim, { crimeType: 'abuse_at_home', perpetratorIds: [s.player.id], forensicClues: ['A diary, kept for two years', 'Neighbours who had stopped pretending not to hear'], witnessIds: [n.id] }); nudge(s.player.paths.crime, { heat: 45 }); }
  feel(sim, { happiness: -12, stress: 14 });
  log(sim, { kind: 'milestone', title: `${n.firstName} is gone`, text: `The wardrobe is empty, and ${his(n)} key is on the table, quite straight.`, significance: 4, npcIds: [n.id], eventId: 'hold_they_left' });
  return `You come home and the wardrobe is empty. ${n.firstName}’s key is on the table, quite straight. ${cap(he(n))} must have planned it for months, in the evenings, across the room from you.${charged ? ` Two officers come on the Thursday. ${n.firstName} kept a diary, the older one says, and it is thick.` : ''}`;
}

// ---------------------------------------------------------------------------------------------------------------------

function month(sim: Sim): Card | undefined {
  const s = sim.state;
  const o = ordOf(sim);
  const mate = partner(sim);
  const h = o.hold;
  if (h) {
    const n = other(sim, h);
    if (!n || !isAlive(n) || mate?.id !== n.id) { end(sim, 'over'); return undefined; }
    feel(sim, h.by === 'them' ? { happiness: s.player.happiness > 20 ? -1 : 0, stress: s.player.stress < 80 ? 1 : 0 } : {});
    if (s.day < h.next || s.queue.some((q) => q.choices.length && !q.outcome)) return undefined;
    h.next = s.day + rngOf(sim, 'hold:next').int(120, 240);
    return h.by === 'them' ? victimCard(sim, h, n) : yoursCard(sim, h, n);
  }
  // Rare, and it does not begin like that. Never before both are grown.
  if (!mate || playerAge(sim) < 18 || ageNow(sim, mate) < 18 || partnerView(sim)?.living !== 'together') return undefined;
  if (o.holdsPast?.some((x) => x.npcId === mate.id)) return undefined;
  const theirs = alive(lovesOf(s, mate), ageNow(sim, mate)).some((x) => LOVES[x.id].dark);
  const risk = theirs ? 0.03 : darkness(mate) >= 9 ? 0.006 : mate.attributes.manipulation >= 15 && mate.attributes.empathy <= 6 ? 0.004 : 0;
  if (!risk || !rngOf(sim, 'hold:start').chance(risk)) return undefined;
  o.hold = { npcId: mate.id, by: 'them', since: s.day, stage: 1, next: s.day + 150, told: [] };
  return victimCard(sim, o.hold, mate);
}

export const hold: Chapter = {
  id: 'hold',
  topic(sim) {
    const h = sim.state.ordinary?.hold;
    const n = h && other(sim, h);
    if (!h || !n) return undefined;
    const help = helpNear(sim);
    if (h.by === 'you') {
      return { id: 'hold', title: 'How it is at home', people: [n.id], lines: [h.stage >= 3 ? `${n.firstName} is afraid of you.` : `${n.firstName} has started asking before ${he(n)} does things.`], deeds: [
        { id: 'hold:group', label: 'Get help with it', hint: 'Before it is somebody else’s job to stop you.', primary: true },
        { id: 'hold:end', label: `Let ${him(n)} go`, hint: 'The decent version.' },
      ] };
    }
    const deeds: Deed[] = [
      { id: 'hold:go', label: 'Leave tonight', hint: 'One bag, the documents, and somebody’s sofa.', primary: true },
      { id: 'hold:help', label: 'Ring for help', hint: cap(`${help.place}. They will not ask why you stayed.`) },
      { id: 'hold:police', label: 'Go to the police', hint: help.police },
    ];
    return { id: 'hold', title: 'How it is at home', people: [n.id], lines: ['You plan your days around somebody else’s mood.', ...(h.told.length ? [`${h.told.map((id) => sim.state.npcs[id]?.firstName).filter(Boolean).join(' and ')} knows. There is a key.`] : [])], deeds };
  },
  act(sim, what) {
    const h = sim.state.ordinary?.hold;
    const n = h && other(sim, h);
    if (!h || !n) return 'It is over.';
    return h.by === 'them' ? victimAnswer(sim, what, h, n) : yoursAnswer(sim, what, h, n);
  },
  month,
  answer(sim, what, choice): Told {
    const h = sim.state.ordinary?.hold;
    const n = h && other(sim, h);
    if (!h || !n) return { text: '' };
    return { text: what === 'theirs' ? victimAnswer(sim, choice, h, n) : yoursAnswer(sim, choice, h, n) };
  },
};
