/**
 * Knives, fear and the people left afterwards (docs/CRIME_REDESIGN.md §8). Carrying is a choice with a price: a search
 * ends in court, a row ends in hospital, and the person most likely to be hurt is the one carrying. Everything that
 * happens, happens off the page: one line, then the ward, the railings, the mother.
 *
 * The hurt and the dead stay in the world with their families, who remember. And living near it touches people who
 * have never broken a law.
 *
 * Pure. Rolls come from the street layer's own streams.
 */
import { log, systemCard } from '../engine/events';
import { addYears } from '../engine/calendar';
import { recordCrimeCase } from '../engine/justiceLedger';
import { birthDayForAge, clamp, createNpc, playerAge, write, type Sim } from '../engine/sim';
import type { Card, Npc } from '../engine/state';

import { fileIncident } from '../systems/investigation';
import { searchChance } from '../systems/localJustice';
import { byRegion } from '../world/countries';
import { crewsNear, eraAt, isYoungStyle, stirBeef } from '../world/crews';
import { currentTie, districtsNextTo, pushArea } from '../world/streets';
import type { KnifeState, StreetState } from '../world/streetState';
import { nudge } from './effects';
import { card, type ActionDef } from './paths';
import { alive, clearOf, fullName, hisOf, homeArea, homeCell, mark, myCrew, parentOf, remember, streetRoll, yearNow } from './streetCore';
import { worstBeef } from './street';

const knifeOf = (st: StreetState): KnifeState => (st.knife ??= { carrying: false, convictions: [], victims: [] });
export const carrying = (sim: Sim): boolean => sim.state.streets?.knife?.carrying ?? false;

/** How common knives are here and now, 0–1. */
function commonness(sim: Sim): number {
  return (eraAt(sim.content, sim.state.city, yearNow(sim))?.knifeCarryBp ?? 0) / 10_000;
}
const violence = (sim: Sim): number => (homeArea(sim)?.violenceBp ?? 0) / 10_000;

export function setCarrying(sim: Sim, on: boolean): void {
  const k = knifeOf(sim.state.streets!);
  if (k.carrying === on) return;
  k.carrying = on;
  k.sinceDay = on ? sim.state.day : undefined;
}

// ---------------------------------------------------------------------------------------------------------------------
// Actions

/** Shown only to somebody with a reason to be thinking about it. */
const onTheirMind = (sim: Sim): boolean => {
  const st = sim.state.streets;
  return Boolean(st && playerAge(sim) >= 13 && playerAge(sim) <= 50 && (currentTie(st) || carrying(sim) || (st.knife && st.wary >= 40 && playerAge(sim) <= 24)));
};

export function knifeActions(): ActionDef[] {
  return [
    {
      id: 'knife_leave', path: 'crime', group: 'The streets', free: true,
      label: () => 'Stop carrying a knife',
      hint: 'Into a bin with a slot in it. Nothing you do this year will make you safer.',
      show: (sim) => carrying(sim),
      run: (sim) => {
        setCarrying(sim, false);
        sim.state.player.stress = clamp(sim.state.player.stress - 3, 0, 100);
        return [card(sim, 'path_street', 'Lighter', 'It makes less noise going in than you expected. You walk home with nothing on you that anybody could use, including you.', { significance: 3 })];
      },
    },
    {
      id: 'knife_carry', path: 'crime', group: 'The streets', free: true,
      label: () => 'Start carrying a knife',
      hint: 'It feels like safety. People who carry are searched, sentenced and stabbed more often than people who do not.',
      show: (sim) => onTheirMind(sim) && !carrying(sim),
      run: (sim) => {
        setCarrying(sim, true);
        return [card(sim, 'path_street', 'Something in your coat', 'You know where it is every second of the day. Your mother asks why you have started keeping your coat on indoors.', { significance: 3 })];
      },
    },
  ];
}

// ---------------------------------------------------------------------------------------------------------------------
// The month

const c3 = (id: string, label: string, hint: string): Card['choices'][number] => ({ id, label, hint });

export function tickKnife(sim: Sim, st: StreetState): Card | undefined {
  if (sim.state.player.paths.crime.busy) return undefined;
  return search(sim, st) ?? offered(sim, st) ?? row(sim, st) ?? fear(sim, st);
}

/** Somebody the same age shows them theirs. */
function offered(sim: Sim, st: StreetState): Card | undefined {
  const age = playerAge(sim);
  if (age < 13 || age > 18 || st.knife || sim.state.queue.length) return undefined;
  const common = commonness(sim);
  if (!streetRoll(sim, 'offered').chance(common * violence(sim) * 0.05)) return undefined;
  knifeOf(st);
  return systemCard(sim, 'path_knife', {
    title: 'What he keeps in his bag',
    body: write(sim, `A boy in your year shows you a kitchen knife wrapped in a sock. Everybody carries, he says, which is not true: most people here never have. He says it is in case. He is ${age}, and he is frightened, and so now are you.`),
    choices: [
      c3('no', 'Leave it alone', 'You are safer without one. It does not feel that way, which is the whole trouble.'),
      c3('carry', 'Start carrying one', 'A search means court. A row means blood, and very often your own.'),
      c3('tell', 'Tell somebody about him', 'He will not thank you this year.'),
    ],
    category: 'path', interrupt: 'danger',
  });
}

export function resolveKnifeOffer(sim: Sim, id: string): string {
  const st = sim.state.streets!;
  if (id === 'carry') {
    setCarrying(sim, true);
    return 'You take one from the drawer at home. Your mother looks for it on Sunday and buys another. You walk differently. Everybody notices except you.';
  }
  if (id === 'tell') {
    pushArea(sim, sim.state.player.neighbourhood, { violence: -40, youth: 30 });
    return 'You tell a grown-up you trust, badly, on a staircase. There is an assembly nobody listens to, and a quiet conversation that somebody does. He is alive at twenty. You never find out how near a thing it was.';
  }
  st.wary = clamp(st.wary + 4, 0, 100);
  return 'You leave it alone and change which side of the road you walk on. Nothing happens to you, and nobody ever gives you credit for that.';
}

function search(sim: Sim, st: StreetState): Card | undefined {
  const tie = currentTie(st);
  const rng = streetRoll(sim, 'search');
  if (!rng.chance(searchChance(sim, tie ? 0.012 : 0))) return undefined;
  const who = byRegion(sim.state.region, { uk: 'Two officers', us: 'Two patrolmen', de: 'Two officers' });
  if (carrying(sim)) {
    setCarrying(sim, false);
    foundWithKnife(sim);
    return card(sim, 'path_search', 'Stopped with it on you', `${who} stop you outside a shop and ask if there is anything in your pockets you should not have. You both already know. It goes in a clear bag with your name on the label.`, { significance: 4, interrupt: 'danger' });
  }
  if (!clearOf(sim, st, 'search', 6 * 365)) return undefined;
  mark(sim, st, 'search');
  st.wary = clamp(st.wary + 5, 0, 100);
  sim.state.player.stress = clamp(sim.state.player.stress + 2, 0, 100);
  log(sim, { kind: 'system', title: 'Stopped and searched', text: `${who}, a wall, your pockets turned out in front of a bus stop. Nothing found, because there was nothing. Nobody says sorry; one says take care.`, significance: 2, eventId: 'street_search' });
  return undefined;
}

/** Found with it: evidence that needs no witness. The arrest itself comes through the usual door. */
function foundWithKnife(sim: Sim): void {
  recordCrimeCase(sim, { crimeType: 'knife_possession', forensicClues: ['the knife, in a search record'] });
  fileIncident(sim, {
    kind: 'weapons', place: { where: sim.state.city, neighbourhood: sim.state.player.neighbourhood, country: sim.state.country }, offenderIds: [sim.state.player.id],
    evidence: [{ kind: 'forensic', strength: 95, heldBy: 'police', note: 'The knife itself, and the officer who found it.' }], severity: 2, summary: 'Found carrying a knife in a street search.',
  }, { actionId: 'street_search' });
  nudge(sim.state.player.paths.crime, { heat: 40 });
}

/** An argument that need not have been anything. */
function row(sim: Sim, st: StreetState): Card | undefined {
  const age = playerAge(sim);
  if (age < 13 || age > 45 || sim.state.queue.length || !clearOf(sim, st, 'row', 400)) return undefined;
  const tie = currentTie(st);
  const rival = worstBeef(sim);
  const holding = carrying(sim);
  const base = violence(sim) * (age <= 25 ? 1 : 0.35) * 0.0012;
  if (!streetRoll(sim, 'row').chance(base + (tie ? 0.006 : 0) + (rival ? 0.014 : 0) + (holding ? 0.012 : 0))) return undefined;
  mark(sim, st, 'row');
  const near = crewsNear(sim, sim.state.player.neighbourhood).filter((c) => isYoungStyle(c) && c.id !== tie?.crewId);
  const them = rival ?? near[0];
  const where = homeCell(sim)?.label ?? sim.state.player.neighbourhood;
  return systemCard(sim, 'path_row', {
    title: rival ? `Three of ${rival.name}` : 'The wrong side of the road',
    body: write(sim, rival ? `${where}, a little after ten. Three of ${rival.name}, and one of you. It is about something that was said by someone else.` : `${where}, dark, a boy with two friends asking where you are from. There is no right answer; there is only leaving.`),
    choices: [
      c3('walk', 'Walk away', 'Give them the last word and whatever is in your pockets.'),
      c3('run', 'Run', 'Undignified and extremely effective.'),
      ...(holding ? [c3('show', 'Show them what you have', 'This is the moment it was supposed to be for. It almost never goes the way you pictured.')] : [c3('stand', 'Stand there', 'Pride is a lot to carry past three people.')]),
    ],
    category: 'path', interrupt: 'danger', roles: {},
    ...(them ? {} : {}),
  });
}

export function resolveRow(sim: Sim, id: string): string {
  const st = sim.state.streets!;
  const p = sim.state.player;
  const rng = streetRoll(sim, 'row_result');
  const holding = carrying(sim);
  const common = commonness(sim);
  st.wary = clamp(st.wary + 12, 0, 100);
  p.stress = clamp(p.stress + 8, 0, 100);
  // Having one makes it worse whichever way they turn: that is the whole of the arithmetic.
  const hurt = id === 'run' ? 0.03 : id === 'walk' ? 0.05 + (holding ? 0.03 : 0) : id === 'stand' ? 0.16 : 0.38;
  if (rng.chance(hurt * (0.6 + common * 2))) return stabbed(sim, st, rng.chance(id === 'show' ? 0.1 : 0.04));
  if (id === 'show' && rng.chance(0.42)) return somebodyElse(sim, st, rng.chance(0.22));
  if (id === 'walk') return `They take your ${yearNow(sim) >= 1995 ? 'phone' : 'watch'} and call you something. You are home in twenty minutes with all your blood in, which is what winning looks like.`;
  if (id === 'run') return 'You are faster than you have ever been. You stop four streets later, laughing, and then not laughing.';
  if (id === 'show') return 'Everybody goes very still. Somebody at a window has seen it. They leave, and so do you, and by the morning people who were not there know exactly what you are carrying.';
  p.health = clamp(p.health - rng.int(2, 6), 1, 100);
  return 'You stand there, and get knocked down for it, and that is all it is: a lip, a coat, a story. You were lucky and you do not know it.';
}

function hospital(sim: Sim): string {
  return byRegion(sim.state.region, { uk: 'A&E', us: 'the ER', de: 'the emergency department' });
}

function stabbed(sim: Sim, st: StreetState, dies: boolean): string {
  const p = sim.state.player;
  setCarrying(sim, false);
  if (dies) {
    st.fatal = 'after a stabbing';
    return `It is over before anyone has decided anything. There are flowers on the railings in ${homeCell(sim)?.label ?? p.neighbourhood} by the morning, and somebody you were at school with cannot stop straightening them.`;
  }
  p.health = clamp(p.health - 28, 4, 100);
  p.stress = clamp(p.stress + 18, 0, 100);
  if (!p.flags.includes('stabbed')) p.flags.push('stabbed');
  const crew = myCrew(sim);
  const rival = worstBeef(sim);
  if (crew && rival) stirBeef(sim, crew, rival, 25);
  pushArea(sim, p.neighbourhood, { violence: 80 });
  const parent = parentOf(sim);
  log(sim, { kind: 'milestone', title: 'Stabbed', text: `${hospital(sim)}, a night that did not end, and a scar that aches in the cold.`, significance: 5, eventId: 'street_stabbed' });
  return `You do not feel it, which everybody says and nobody believes. ${hospital(sim)}, a curtain, a surgeon who has done two already tonight. ${parent ? `${parent.firstName} is in the corridor with your shoes in ${hisOf(parent)} lap.` : 'A nurse asks who to call, and you have to think about it.'}`;
}

/** The player hurts somebody. They were a person before this and they go on being one. */
function somebodyElse(sim: Sim, st: StreetState, dies: boolean): string {
  const s = sim.state;
  const rng = streetRoll(sim, 'victim');
  const rival = worstBeef(sim);
  const age = clamp(playerAge(sim) + rng.int(-3, 3), 14, 50);
  const v = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, age), sex: 'male', context: 'neighbourhood', bond: 'acquaintance', relationship: -60 });
  v.grudge = 16;
  const mother = createNpc(sim, rng, { birthDay: addYears(v.birthDay, -rng.int(20, 34)), sex: 'female', surname: v.surname, context: 'neighbourhood', bond: 'acquaintance', relationship: -70 });
  mother.grudge = dies ? 20 : 12;
  if (dies) { v.deathDay = s.day; v.deathCause = 'after a stabbing'; v.tier = 'frozen'; }
  knifeOf(st).victims.push({ npcId: v.id, day: s.day, died: dies, by: 'player', district: s.player.neighbourhood });
  remember(sim, dies ? mother.id : v.id, dies ? `lost ${v.firstName} the night you were carrying a knife` : 'still has the scar from the night you were carrying a knife', -5, 10);
  if (!dies) remember(sim, mother.id, `sat by ${v.firstName}’s hospital bed because of you`, -4, 7);
  recordCrimeCase(sim, { crimeType: 'knife_attack', perpetratorIds: [s.player.id], forensicClues: ['forensic trace on a coat'], witnessIds: [v.id] });
  fileIncident(sim, {
    kind: 'violence', place: { where: s.city, neighbourhood: s.player.neighbourhood, country: s.country }, offenderIds: [s.player.id], victimIds: [v.id],
    evidence: [{ kind: 'forensic', strength: 60, heldBy: 'police', note: 'Clothing, and a camera over a shop.' }, { kind: 'witness', strength: 45, heldBy: 'police', note: 'Two people who were waiting for a bus.' }],
    severity: 5, summary: `${fullName(v)}, ${age}, was ${dies ? 'killed' : 'badly hurt'} in ${s.player.neighbourhood}.`,
  }, { actionId: 'street_row' });
  setCarrying(sim, false);
  nudge(s.player.paths.crime, { heat: dies ? 80 : 55 });
  const crew = myCrew(sim);
  if (crew && rival) stirBeef(sim, crew, rival, 45);
  pushArea(sim, s.player.neighbourhood, { violence: dies ? 260 : 120 });
  s.player.stress = clamp(s.player.stress + 30, 0, 100);
  s.player.happiness = clamp(s.player.happiness - 25, 0, 100);
  s.crimeWorld!.divergedDay ??= s.day;
  log(sim, { kind: 'milestone', title: v.firstName, text: `${fullName(v)}, ${age}. ${dies ? 'He died before the ambulance reached the hospital.' : 'He lived.'}`, significance: 5, npcIds: [v.id, mother.id], eventId: 'street_victim' });
  return dies
    ? `His name was ${fullName(v)} and he was ${age}. You learn that from the news. His mother, ${mother.firstName}, holds up a school photograph with his collar crooked, and says she had told him to be in by ten.`
    : `His name is ${fullName(v)} and he is ${age}. He lives. You learn it from the news, along with the word they are using for you.`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Everybody else

/** What living near it does to people who have never been in trouble. Rare, and never the player's fault. */
function fear(sim: Sim, st: StreetState): Card | undefined {
  const s = sim.state;
  const v = violence(sim);
  const common = commonness(sim);
  const age = playerAge(sim);
  if (st.wary > 0 && st.month % 6 === 0) st.wary -= 1;
  if (age < 8 || v < 0.3 || !clearOf(sim, st, 'fear', 5 * 365)) return undefined;
  const rng = streetRoll(sim, 'fear');
  if (!rng.chance((v - 0.25) * (0.004 + common * 0.03))) return undefined;
  mark(sim, st, 'fear');
  st.wary = clamp(st.wary + 14, 0, 100);
  s.player.stress = clamp(s.player.stress + 4, 0, 100);
  const where = homeCell(sim)?.label ?? s.player.neighbourhood;
  const say = (title: string, text: string, significance = 3, npcIds?: string[]) => log(sim, { kind: 'system', title, text, significance, npcIds, eventId: 'street_fear' });
  const friend = friendAtRisk(sim, age);
  if (friend && rng.chance(0.35)) {
    const dies = rng.chance(0.2);
    knifeOf(st).victims.push({ npcId: friend.id, day: s.day, died: dies, by: 'other', district: s.player.neighbourhood });
    if (dies) { friend.deathDay = s.day; friend.deathCause = 'after a stabbing'; friend.tier = 'frozen'; } else { friend.health = clamp(friend.health - 30, 5, 100); remember(sim, friend.id, 'was hurt in the street, and you sat with them', 3, 6); }
    s.player.happiness = clamp(s.player.happiness - (dies ? 15 : 6), 0, 100);
    say(dies ? `${friend.firstName}` : `${friend.firstName} is in hospital`, dies ? `${fullName(friend)} was killed in ${where}, on the way home from nothing in particular. There is a mural by the summer. It does not look like ${friend.sex === 'female' ? 'her' : 'him'}.` : `${fullName(friend)} was stabbed in ${where} by somebody who thought ${friend.sex === 'female' ? 'she' : 'he'} was somebody else. ${friend.sex === 'female' ? 'She' : 'He'} is sitting up. ${friend.sex === 'female' ? 'She' : 'He'} would like grapes, and for people to stop bringing grapes.`, dies ? 5 : 4, [friend.id]);
    return undefined;
  }
  const next = districtsNextTo(sim.content, s.city, s.player.neighbourhood)[0];
  if (age < 18) {
    const parent = parentOf(sim);
    if (parent && rng.chance(0.4)) say(`${parent.firstName} wants you in by nine`, `There was police tape across ${where} on Tuesday. ${parent.firstName} has started meeting you at the bus stop, twenty steps behind, pretending to be there for something else.`, 3, [parent.id]);
    else say('Doors locked', `The school keeps everyone in for two hours while something is dealt with at the gates. You do colouring, at an age when nobody has asked you to do colouring for years.`);
  } else if (next && rng.chance(0.5)) say('The long way round', `You have stopped walking home through ${where} after dark. It adds eleven minutes. Nobody has ever told you to; you just notice, one winter, that you do it.`);
  else say('Flowers on the railings', `Another one, in ${where}. You did not know him. You read the cards on the flowers anyway, and one is in a child’s writing, and you are late for work.`);
  return undefined;
}

function friendAtRisk(sim: Sim, age: number): Npc | undefined {
  if (age > 26) return undefined;
  return Object.values(sim.state.npcs).filter((n) => alive(n) && n.bond !== 'family' && (n.context === 'school' || n.context === 'neighbourhood') && n.relationship >= 15).sort((a, b) => b.relationship - a.relationship || a.birthDay - b.birthDay || (fullName(a) < fullName(b) ? -1 : 1))[0];
}

