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
import { registerActionHandler, resolveAction, type QueuedRequest } from '../engine/actions';
import { recordCrimeCase } from '../engine/justiceLedger';
import type { ActionOutcome } from '../contracts/actions';
import type { SceneResult } from '../contracts/city';
import { createRng } from '../engine/rng';
import { clamp, playerAge, write, type Sim } from '../engine/sim';
import type { Card, Npc } from '../engine/state';

import { fileIncident } from '../systems/investigation';
import { searchChance } from '../systems/localJustice';
import { byRegion } from '../world/countries';
import { crewsNear, eraAt, isYoungStyle } from '../world/crews';
import { currentTie, districtsNextTo, pushArea } from '../world/streets';
import type { KnifeState, StreetState } from '../world/streetState';
import { nudge } from './effects';
import { card, type ActionDef } from './paths';
import { alive, clearOf, fullName, hisOf, homeArea, homeCell, mark, myCrew, parentOf, remember, streetRoll, yearNow } from './streetCore';
import { worstBeef } from './street';
import { injuryFollowUpCard, resolveCaughtLacking, type CaughtLackingResult } from '../systems/injuries';
import { activeMembers, meetPerson } from '../world/crews';
import type { Crew } from '../contracts/crime';

const knifeOf = (st: StreetState): KnifeState => (st.knife ??= { carrying: false, convictions: [], victims: [] });
export const carrying = (sim: Sim): boolean => sim.state.streets?.knife?.carrying ?? false;

/** How common knives are here and now, 0–1. */
function commonness(sim: Sim): number {
  return (eraAt(sim.content, sim.state.city, yearNow(sim))?.knifeCarryBp ?? 0) / 10_000;
}
const violence = (sim: Sim): number => (homeArea(sim)?.violenceBp ?? 0) / 10_000;

/**
 * A modelled New York danger index, not an incidence rate. Its broad shape follows the city's reported shooting
 * trend: very high in the early 1990s, falling through the 2000s and 2010s, then rising around 2020. The numbers are
 * game tuning in basis points, not copied crime statistics. Sources: NYC Council, Report for Int. No. 518-A (2022),
 * https://www.nyc.gov/assets/dcas/downloads/pdf/cityrecord/stated-meetings/2022/stated_meeting_2022_09_14.pdf#page=40;
 * NYPD Crime Statistics, https://www.nyc.gov/site/nypd/stats/crime-statistics/crime-statistics-landing.page.
 */
export function newYorkWeaponRiskBp(year: number): number {
  const between = (year: number, from: number, to: number, start: number, end: number): number =>
    Math.round(start + (end - start) * clamp((year - from) / (to - from), 0, 1));
  if (year < 1980) return 250;
  if (year < 1993) return between(year, 1980, 1993, 250, 3_400);
  if (year < 2000) return between(year, 1993, 2000, 3_400, 1_250);
  if (year < 2019) return between(year, 2000, 2019, 1_250, 500);
  if (year < 2021) return between(year, 2019, 2021, 500, 1_500);
  return between(year, 2021, 2026, 1_500, 850);
}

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
      c3('run', 'Get to a lit place', 'Move towards people and a door that is open.'),
      c3('call', 'Call someone you trust', 'Get help on the line while you keep moving.'),
      c3('drop', holding ? 'Leave what you are carrying and back away' : 'Back away and keep moving', 'Give up what they want. Keep yourself out of reach.'),
    ],
    category: 'path', interrupt: 'danger', roles: {},
    ...(them ? {} : {}),
  });
}

export function resolveRow(sim: Sim, id: string, scene?: SceneResult): string {
  const choice = id === 'walk' || id === 'run' ? 'run' : id === 'show' || id === 'stand' ? 'drop' : id;
  const resolution = resolveAction(sim, {
    system: 'crime', kind: 'caught_lacking_choice', actor: { type: 'player' }, origin: 'story_card',
    inputs: {
      choice,
      ...(scene ? { sceneId: scene.sceneId, sceneArrived: scene.arrived, sceneSeconds: scene.seconds, sceneSkipped: scene.skipped } : {}),
    }, stream: 'events', refs: { places: [sim.state.player.neighbourhood] },
  });
  const injury = sim.state.streets?.lastingInjuries?.at(-1);
  if (injury?.day === sim.state.day && injury.followUp === 'due' && !sim.state.queue.some((queued) => queued.eventId === `path_street_injury_${injury.id}`)) {
    sim.state.queue.splice(1, 0, injuryFollowUpCard(sim, injury));
  }
  return resolution.outcome?.text ?? '';
}

function namedRival(sim: Sim, crew: Crew | undefined): Npc | undefined {
  const member = crew && activeMembers(crew).sort((a, b) => a.rank - b.rank || a.joinedDay - b.joinedDay)[0];
  if (!member) return undefined;
  return sim.state.npcs[member.npcId] ?? meetPerson(sim, member.npcId, { context: 'neighbourhood', relationship: -55 });
}

const firearmRiskBp = (sim: Sim): number => byRegion(sim.state.region, { uk: 0, us: newYorkWeaponRiskBp(yearNow(sim)), de: 0 });

/** Modelled chance (basis points) of being hurt while trying to get out of a confrontation. */
export function caughtLackingRiskBp(sim: Sim, choice: 'run' | 'call' | 'drop'): number {
  const age = playerAge(sim);
  const tie = currentTie(sim.state.streets);
  const rival = worstBeef(sim);
  const localViolenceBp = Math.round(violence(sim) * 10_000);
  const firearmBp = firearmRiskBp(sim);
  // These are tuning values, not reported real-world probabilities. Weapons increase danger to everyone nearby.
  let riskBp = 90 + Math.round(localViolenceBp * (age <= 25 ? 0.11 : 0.04)) + (tie ? 150 : 0) + (rival ? 330 : 0) + (carrying(sim) ? 210 : 0) + Math.round(firearmBp * 0.16);
  riskBp += choice === 'run' ? 80 : choice === 'call' ? -80 : -220;
  return clamp(riskBp, 40, 1_350);
}

/** An optional played dash can change danger, but never writes injury, money, evidence or people itself. */
export function caughtLackingSceneRiskBp(sim: Sim, choice: 'run' | 'call' | 'drop', scene: SceneResult): number {
  let risk = caughtLackingRiskBp(sim, choice);
  if (scene.skipped) return risk;
  risk += scene.arrived ? -180 : 260;
  risk += Math.min(140, Math.max(0, scene.seconds - 45) * 2);
  return clamp(risk, 40, 1_350);
}

function caughtLackingHandler(sim: Sim, request: QueuedRequest, _rng: import('../engine/rng').RandomStream): ActionOutcome {
  const choice = String(request.inputs.choice ?? '');
  if (choice !== 'run' && choice !== 'call' && choice !== 'drop') return { ok: false, outcome: 'choice_unknown', text: '' };
  const rival = worstBeef(sim);
  const firearmBp = firearmRiskBp(sim);
  // Include the saved street tick so repeated simulations with one seed still get distinct, replayable outcomes.
  const streetTick = sim.state.streets?.ticks ?? 0;
  const privateRoll = createRng(`${sim.state.seed}:caught-lacking:${sim.state.day}:${streetTick}:${request.id}`, 'health');
  const roll = privateRoll.int(0, 9_999);
  const hasSceneResult = typeof request.inputs.sceneArrived === 'boolean' && typeof request.inputs.sceneSeconds === 'number';
  const riskBp = hasSceneResult
    ? caughtLackingSceneRiskBp(sim, choice, {
      sceneId: String(request.inputs.sceneId ?? request.id),
      arrived: request.inputs.sceneArrived === true,
      seconds: Number(request.inputs.sceneSeconds),
      bumps: 0,
      skipped: request.inputs.sceneSkipped === true,
    })
    : caughtLackingRiskBp(sim, choice);
  const result: CaughtLackingResult = roll < riskBp * 0.18 ? 'badly_hurt' : roll < riskBp ? 'hurt' : 'clear';
  const leftKnife = choice === 'drop' && carrying(sim);
  if (leftKnife) setCarrying(sim, false);
  const helper = choice === 'call'
    ? Object.values(sim.state.npcs).filter((person) => alive(person) && person.relationship >= 15)
      .sort((a, b) => b.relationship - a.relationship || a.birthDay - b.birthDay)[0]
    : undefined;
  if (helper) {
    helper.relationship = clamp(helper.relationship + 2, -100, 100);
    remember(sim, helper.id, 'answered when you called from the street', 1, 3);
  }
  const text = `${resolveCaughtLacking(sim, result)}${leftKnife ? ' You leave the knife behind and get away.' : ''}${helper ? ` ${helper.firstName} stays on the phone while you reach a safer place.` : ''}`;
  const incident = result === 'clear' ? undefined : (() => {
    const offender = namedRival(sim, rival);
    // A report without an identified person stays below charge strength. That prevents an unknown attacker from
    // being silently treated as the victim in the shared court resolver.
    const identified = Boolean(offender);
    const evidenceStrength = identified ? (choice === 'call' ? 32 : 23) : 10;
    const weapon = firearmBp >= 1_000;
    return {
      kind: 'violence' as const,
      place: { where: sim.state.city, neighbourhood: sim.state.player.neighbourhood, country: sim.state.country },
      offenderIds: offender ? [offender.id] : [],
      victimIds: [sim.state.player.id],
      evidence: [{
        kind: choice === 'call' && yearNow(sim) >= 2006 ? 'recording' as const : 'witness' as const,
        strength: evidenceStrength,
        heldBy: 'police',
        note: identified
          ? (weapon ? 'A witness recognised somebody from the rival group; the report says a firearm may have been present.' : 'A witness recognised somebody from the rival group.')
          : 'A witness reported an assault but could not identify anyone.',
      }],
      severity: result === 'badly_hurt' ? 4 : 2,
      summary: `A confrontation in ${sim.state.player.neighbourhood} left ${sim.state.player.firstName} hurt.`,
      jurisdiction: byRegion(sim.state.region, { uk: 'police', us: 'new_york_state', de: 'police' }),
    };
  })();
  return {
    ok: true,
    outcome: result,
    text,
    ...(incident ? { incidents: [incident] } : {}),
    ...(helper ? { refs: { npcIds: [helper.id] } } : {}),
    inbox: {
      title: result === 'clear' ? 'You got clear' : result === 'hurt' ? 'A rough night' : 'Hospital and recovery',
      text: result === 'clear' ? 'You reached somewhere safe.' : result === 'hurt' ? 'You got home sore. Take it easy for a while.' : 'You were hurt badly and need time to recover.',
      tone: result === 'clear' ? 'good' : result === 'hurt' ? 'warning' : 'warning',
      importance: result === 'badly_hurt' ? 4 : result === 'hurt' ? 2 : 1,
    },
    tags: ['crime', 'street', ...(result === 'clear' ? [] : ['health', 'justice'])],
  };
}

registerActionHandler('crime', 'caught_lacking_choice', caughtLackingHandler);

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

