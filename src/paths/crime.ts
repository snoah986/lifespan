/**
 * Deep crime (DECISIONS.md #70): operation types, crew, bribed contacts, front businesses, lawyers and pleas,
 * and prison life. Builds on the crime path in paths.ts. Its actions are listed alongside the original ones.
 *
 *  - Operations: shoplifting → fencing → dealing → burglary → car theft → fraud / scams → armed robbery → heist →
 *    protection → smuggling → syndicate. Each unlocks by rank, skills, crew roles or contacts, and has its own odds,
 *    take, heat and danger. Each is playable as a minigame session (sessions.ts) and auto-resolves otherwise.
 *  - Crew (driver, muscle, fixer, lookout, hacker) are real NPCs with loyalty. Disloyal crew talk after an arrest.
 *    You can go solo for bigger shares, or move to another crew.
 *  - Bribed contacts: police (arrests less likely, heat cools faster), court (shorter sentences), customs (smuggling).
 *  - Front businesses make laundering cleaner and bring a little legitimate income; a hot front can be raided.
 *  - Arrest is now two steps: choose a lawyer (duty / good / top), then plead, deal, fight or lean on a witness.
 *    In prison: keep your head down, join a faction, study, appeal; parole is heard halfway through.
 * Pure: no DOM or React. Rolls use the `events` stream, people come from the `npc` stream.
 */
import { addYears, ymdFromDay, yearOfDay } from '../engine/calendar';
import { log } from '../engine/events';
import { add, multiply, money, zero } from '../engine/money';
import { birthDayForAge, clamp, createNpc, write, type Sim } from '../engine/sim';
import { recordCrimeCase } from '../engine/justiceLedger';
import type { AttributeId } from '../engine/attributes';
import type { Card } from '../engine/state';
import { nudge } from './effects';
import { addToStash, awe, card, cash, heatOf, imprison, letter, paths, pay, progress, roll, skill, yieldOf, type ActionDef, type PathPerformance } from './paths';
import type { ContactKind, CrewMember, CrewRole, PathState } from './types';

const MAX_CREW = 5;
const MAX_FRONTS = 3;
const CONTACT_YEARS = 2;

const ROLE_LABEL: Record<CrewRole, string> = { driver: 'driver', muscle: 'muscle', fixer: 'fixer', lookout: 'lookout', hacker: 'hacker' };

export const crewOf = (c: PathState): CrewMember[] => (c.solo ? [] : (c.crew ?? []));
const hasRole = (c: PathState, role: CrewRole) => crewOf(c).some((m) => m.role === role);
const hasContact = (sim: Sim, kind: ContactKind) => (paths(sim).crime.contacts ?? []).some((k) => k.kind === kind && k.until > sim.state.day);

/** Arrests are less likely with a police contact on the payroll (paths.ts tickCrime). */
export function arrestShield(sim: Sim): number {
  return hasContact(sim, 'police') ? 0.5 : 1;
}

// ---------------------------------------------------------------------------------------------------------------------
// Operations

interface OpDef {
  id: string;
  label: (sim: Sim) => string;
  hint: string;
  rank: number;
  /** Requirement beyond rank (crew, contacts, skill); returns why not. */
  needs?: (sim: Sim, c: PathState) => string | undefined;
  odds: number;
  /** Take as a range of weeks of average earnings. */
  take: [number, number];
  heat: number;
  standing: number;
  /** Chance of someone (maybe you) getting hurt. */
  danger?: number;
  attrs: AttributeId[];
}

export const OPERATIONS: readonly OpDef[] = [
  { id: 'shoplift', label: () => 'Shoplifting', hint: 'Department stores, quick hands, a big coat.', rank: 0, odds: 0.8, take: [0.15, 0.5], heat: 3, standing: 8, attrs: ['coordination', 'courage'] },
  { id: 'fence', label: () => 'Fence stolen goods', hint: 'Buy hot, sell warm. Needs a stash to work with.', rank: 0, needs: (_s, c) => ((c.stash?.units ?? 0n) > 0n ? undefined : 'Nothing to fence yet.'), odds: 0.82, take: [0.3, 0.9], heat: 4, standing: 10, attrs: ['charisma', 'networking'] },
  { id: 'deal', label: () => 'Deal on the street', hint: 'Small bags, regular customers, a corner that is yours until it isn’t.', rank: 1, odds: 0.75, take: [0.6, 1.6], heat: 9, standing: 14, danger: 0.04, attrs: ['networking', 'courage'] },
  { id: 'burglary', label: () => 'Burglary', hint: 'Empty houses, open windows, a van round the back.', rank: 1, odds: 0.7, take: [0.8, 2.2], heat: 11, standing: 15, attrs: ['coordination', 'analytical'] },
  { id: 'car_theft', label: () => 'Steal cars to order', hint: 'Needs a driver in the crew, or quick hands of your own.', rank: 1, needs: (sim, c) => (hasRole(c, 'driver') || sim.state.player.attributes.coordination >= 13 ? undefined : 'Needs a driver, or better coordination.'), odds: 0.7, take: [1, 2.6], heat: 11, standing: 15, attrs: ['coordination', 'courage'] },
  { id: 'fraud', label: (sim) => (yearOfDay(sim.state.day) >= 1995 ? 'Run an online scam' : 'Cheque and card fraud'), hint: 'Paper, patience and other people’s trust. Needs a head for detail or a fixer.', rank: 2, needs: (sim, c) => (hasRole(c, 'fixer') || hasRole(c, 'hacker') || sim.state.player.attributes.analytical >= 12 ? undefined : 'Needs a fixer, or a sharper head for figures.'), odds: 0.72, take: [2, 6], heat: 8, standing: 18, attrs: ['analytical', 'manipulation'] },
  { id: 'armed_robbery', label: () => 'Armed robbery', hint: 'A bank, a post office, a security van. Needs muscle and a driver. People get hurt.', rank: 3, needs: (_s, c) => (hasRole(c, 'muscle') && hasRole(c, 'driver') ? undefined : 'Needs muscle and a driver in the crew.'), odds: 0.62, take: [4, 10], heat: 26, standing: 24, danger: 0.12, attrs: ['courage', 'stressTolerance'] },
  { id: 'heist', label: () => 'Plan a heist', hint: 'Months of planning for one night. Needs three in the crew, one of them a fixer.', rank: 3, needs: (_s, c) => (crewOf(c).length >= 3 && hasRole(c, 'fixer') ? undefined : 'Needs a crew of three, including a fixer.'), odds: 0.58, take: [8, 25], heat: 30, standing: 30, danger: 0.06, attrs: ['analytical', 'assertiveness', 'coordination'] },
  { id: 'protection', label: () => 'Run a protection racket', hint: 'Shops pay so nothing happens to their windows. Steady money for a year. Needs muscle.', rank: 3, needs: (_s, c) => (hasRole(c, 'muscle') ? undefined : 'Needs muscle in the crew.'), odds: 0.7, take: [2, 5], heat: 16, standing: 20, danger: 0.05, attrs: ['assertiveness', 'manipulation'] },
  { id: 'smuggling', label: () => 'Smuggle through the docks', hint: 'Containers, lorries, a customs officer looking the other way. Needs a customs contact.', rank: 4, needs: (sim) => (hasContact(sim, 'customs') ? undefined : 'Needs a customs contact on the payroll.'), odds: 0.66, take: [10, 30], heat: 18, standing: 26, attrs: ['networking', 'analytical'] },
  { id: 'syndicate', label: () => 'Syndicate business', hint: 'Other people’s crews, your percentage. The work of a boss.', rank: 5, odds: 0.7, take: [20, 60], heat: 20, standing: 20, attrs: ['assertiveness', 'networking', 'manipulation'] },
];

function runOperation(sim: Sim, op: OpDef, perf?: PathPerformance): Card[] {
  const c = paths(sim).crime;
  c.operations++;
  const done = ((c.expertise ??= {})[op.id] = (c.expertise[op.id] ?? 0) + 1);
  const crewBonus = crewOf(c).length * 0.02 + (hasRole(c, 'lookout') ? 0.04 : 0);
  const degreeBonus = op.id === 'fraud' && sim.state.player.education.level >= 3 ? 0.08 : 0;
  const odds = op.odds + skill(sim, op.attrs) * 0.2 + degreeBonus + Math.min(0.1, done * 0.01) + crewBonus - c.heat / 300 - (c.solo && op.rank >= 3 ? 0.1 : 0);
  const name = op.label(sim);
  if (op.danger && sim.rng.events.chance(op.danger)) {
    const p = sim.state.player;
    p.health = clamp(p.health - 12, 0, 100);
    log(sim, { kind: 'system', title: 'Hurt on a job', text: `${name}: somebody had more fight in them than expected.`, significance: 3, eventId: 'crime_injury' });
  }
  if (roll(sim, odds, perf)) {
    const weeks = op.take[0] + sim.rng.events.next() * (op.take[1] - op.take[0]);
    const take = multiply(awe(sim), weeks * yieldOf(perf) * (c.solo ? 1.3 : 1));
    addToStash(sim, c, take);
    recordCrimeCase(sim, { crimeType: op.id, stolenAmount: take.units, perpetratorIds: [sim.state.player.id, ...crewOf(c).map((m) => m.npcId)], forensicClues: sim.rng.events.chance(0.55) ? ['trace evidence', `${sim.state.city}_scene`] : [], witnessIds: [] });
    c.successes++;
    nudge(c, { standing: progress(c, op.standing), heat: heatOf(op.heat, perf) });
    if (op.id === 'protection') c.racket = { weekly: multiply(awe(sim), 0.3 + c.rank * 0.1), until: addYears(sim.state.day, 1) };
    for (const m of crewOf(c)) m.loyalty = clamp(m.loyalty + 3, 0, 100);
    return [card(sim, 'path_crime', name, `It comes off. Your end is ${cash(sim, take)}, in the stash until it can be cleaned.${op.id === 'protection' ? ' The shops on the parade will be paying every week from now on.' : ''}`, { significance: op.rank >= 3 ? 4 : 2 })];
  }
  c.setbacks++;
  nudge(c, { standing: -Math.round(op.standing / 3), heat: heatOf(op.heat * 1.8, perf) });
  for (const m of crewOf(c)) m.loyalty = clamp(m.loyalty - 5, 0, 100);
  return [card(sim, 'path_crime', `${name}: it went wrong`, 'Someone was early, someone was late, and someone saw your face. You get away with nothing but a description.', { significance: op.rank >= 3 ? 4 : 2 })];
}

// ---------------------------------------------------------------------------------------------------------------------
// Crew, contacts, fronts

function recruitRole(sim: Sim, c: PathState): CrewRole {
  const order: CrewRole[] = ['driver', 'muscle', 'lookout', 'fixer', ...(yearOfDay(sim.state.day) >= 1990 ? (['hacker'] as CrewRole[]) : [])];
  return order.find((r) => !hasRole(c, r)) ?? sim.rng.events.pick(order);
}

function contactToBuy(sim: Sim): ContactKind {
  if (!hasContact(sim, 'police')) return 'police';
  if (!hasContact(sim, 'court')) return 'court';
  return 'customs';
}

const CONTACT_LABEL: Record<ContactKind, (region: 'uk' | 'us') => string> = {
  police: (r) => (r === 'uk' ? 'a detective sergeant' : 'a precinct detective'),
  court: (r) => (r === 'uk' ? 'a clerk at the Crown Court' : 'a court clerk'),
  customs: (r) => (r === 'uk' ? 'a customs officer at Tilbury' : 'a customs inspector at Port Newark'),
};

const FRONT_KINDS = ['launderette', 'minicab office', 'café', 'scrap yard', 'bar', 'car wash'] as const;

function frontCost(sim: Sim) {
  return multiply(awe(sim), 20);
}

export function crimeDeepActions(): ActionDef[] {
  const active = (sim: Sim) => paths(sim).crime.active;
  const ops: ActionDef[] = OPERATIONS.map((op) => ({
    id: `crime_op_${op.id}`,
    path: 'crime',
    group: 'Jobs',
    label: op.label,
    hint: op.hint,
    show: (sim: Sim) => active(sim) && paths(sim).crime.rank >= Math.max(0, op.rank - 1),
    blocker: (sim: Sim) => (paths(sim).crime.rank < op.rank ? `Needs standing as ${op.rank >= 4 ? 'a lieutenant' : op.rank >= 3 ? 'a fixer' : 'a regular'} first.` : op.needs?.(sim, paths(sim).crime)),
    run: (sim: Sim, perf?: PathPerformance) => runOperation(sim, op, perf),
  }));
  const people: ActionDef[] = [
    {
      id: 'crime_recruit',
      path: 'crime',
      group: 'Crew and contacts',
      free: true,
      label: () => 'Recruit to the crew',
      hint: 'Find someone you need: a driver, muscle, a lookout, a fixer. They want a cut, and loyalty is earned.',
      show: active,
      blocker: (sim) => (paths(sim).crime.solo ? 'You work alone now.' : (paths(sim).crime.crew?.length ?? 0) >= MAX_CREW ? 'The crew is as big as you can trust.' : paths(sim).crime.rank < 1 ? 'Nobody follows someone with no name yet.' : undefined),
      run: (sim) => {
        const c = paths(sim).crime;
        const role = recruitRole(sim, c);
        const rng = sim.rng.npc;
        const npc = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(18, 45)), context: 'other', bond: 'acquaintance', occupation: `crew ${role}`, relationship: 20 });
        (c.crew ??= []).push({ npcId: npc.id, role, loyalty: 50 + Math.round(skill(sim, ['charisma', 'assertiveness']) * 20) });
        log(sim, { kind: 'system', title: 'New face in the crew', text: `${npc.firstName} ${npc.surname} comes in as ${ROLE_LABEL[role]}.`, significance: 2, npcIds: [npc.id], eventId: 'crime_crew' });
        return [card(sim, 'path_crime', 'A new face', `${npc.firstName} ${npc.surname} comes recommended as ${role === 'muscle' ? 'muscle' : `a ${ROLE_LABEL[role]}`}. You buy a drink, ask nothing directly, and shake on it.`, { significance: 2 })];
      },
    },
    {
      id: 'crime_pay_crew',
      path: 'crime',
      group: 'Crew and contacts',
      free: true,
      label: () => 'Pay the crew a bonus',
      hint: 'Money from the stash keeps people loyal. Loyal people do not talk.',
      show: (sim) => active(sim) && crewOf(paths(sim).crime).length > 0,
      blocker: (sim) => ((paths(sim).crime.stash?.units ?? 0n) > 0n ? undefined : 'Nothing in the stash to share.'),
      run: (sim) => {
        const c = paths(sim).crime;
        c.stash = multiply(c.stash!, 0.8);
        for (const m of crewOf(c)) m.loyalty = clamp(m.loyalty + 20, 0, 100);
        nudge(c, { standing: 4 });
        return [card(sim, 'path_crime', 'Looking after your own', 'A fifth of the stash goes round in envelopes. Nobody says thank you. Everybody remembers.', { significance: 2 })];
      },
    },
    {
      id: 'crime_bribe',
      path: 'crime',
      group: 'Crew and contacts',
      free: true,
      label: (sim) => `Put ${CONTACT_LABEL[contactToBuy(sim)](sim.state.region)} on the payroll`,
      hint: 'Police: fewer arrests, heat cools faster. Court: shorter sentences. Customs: opens smuggling. Two years, then it needs renewing.',
      show: (sim) => active(sim) && paths(sim).crime.rank >= 2,
      blocker: (sim) => {
        if (hasContact(sim, 'police') && hasContact(sim, 'court') && (paths(sim).crime.rank < 4 || hasContact(sim, 'customs'))) return 'Everyone worth paying is paid.';
        return sim.state.player.money.units >= multiply(awe(sim), 3 * (paths(sim).crime.rank + 1)).units ? undefined : 'Not enough money to make it worth their while.';
      },
      run: (sim, perf) => {
        const s = sim.state;
        const c = paths(sim).crime;
        const kind = contactToBuy(sim);
        const cost = multiply(awe(sim), 3 * (c.rank + 1));
        pay(sim, multiply(cost, -1));
        const rng = sim.rng.npc;
        const npc = createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(30, 55)), context: 'other', occupation: kind === 'police' ? 'police officer' : kind === 'court' ? 'court clerk' : 'customs officer' });
        if (!roll(sim, 0.8 + skill(sim, ['manipulation', 'charisma']) * 0.15, perf)) {
          nudge(c, { heat: 20 });
          return [card(sim, 'path_crime', 'The wrong person to ask', `${npc.firstName} ${npc.surname} takes the envelope, counts it, and reports it. ${cash(sim, cost)} gone, and a note on a file with your name on it.`, { significance: 3 })];
        }
        (c.contacts ??= []).push({ kind, npcId: npc.id, until: addYears(s.day, CONTACT_YEARS) });
        return [card(sim, 'path_crime', 'An understanding', `${npc.firstName} ${npc.surname} — ${CONTACT_LABEL[kind](s.region)} — agrees to be helpful, for ${cash(sim, cost)} and the promise of more.`, { significance: 3 })];
      },
    },
    {
      id: 'crime_buy_front',
      path: 'crime',
      group: 'Money',
      free: true,
      label: () => 'Buy a front business',
      hint: 'A cash business to pass money through. Laundering keeps more, and it turns a small, honest profit.',
      show: (sim) => active(sim) && paths(sim).crime.rank >= 2,
      blocker: (sim) => ((paths(sim).crime.fronts?.length ?? 0) >= MAX_FRONTS ? 'Three fronts is as many as anyone can keep an eye on.' : sim.state.player.money.units >= frontCost(sim).units ? undefined : `Needs ${cash(sim, frontCost(sim))} in clean money.`),
      run: (sim) => {
        const c = paths(sim).crime;
        const kind = FRONT_KINDS[(c.fronts?.length ?? 0) % FRONT_KINDS.length]!;
        pay(sim, multiply(frontCost(sim), -1));
        (c.fronts ??= []).push({ kind, bought: sim.state.day });
        return [card(sim, 'path_crime', `A ${kind}`, `You buy a ${kind} with clean money and keep the previous owner’s name over the door. It will never be busy, and its books will always be beautiful.`, { significance: 3 })];
      },
    },
    {
      id: 'crime_switch_crew',
      path: 'crime',
      group: 'Crew and contacts',
      label: (sim) => (sim.state.region === 'uk' ? 'Move to another firm' : 'Move to another crew'),
      hint: 'A fresh start with different people. You lose standing; you also lose the people who know too much.',
      show: (sim) => active(sim) && paths(sim).crime.rank >= 1,
      run: (sim) => {
        const c = paths(sim).crime;
        for (const m of c.crew ?? []) {
          const npc = sim.state.npcs[m.npcId];
          if (npc) npc.grudge = clamp((npc.grudge ?? 0) + 2, 0, 10);
        }
        c.crew = [];
        c.solo = false;
        nudge(c, { standing: -15, heat: -10 });
        return [card(sim, 'path_crime', 'New people', 'You let it be known you are working with other people now. The old crew take it badly, in the way that people in your line of work take things badly.', { significance: 3 })];
      },
    },
    {
      id: 'crime_go_solo',
      path: 'crime',
      group: 'Crew and contacts',
      free: true,
      label: (sim) => (paths(sim).crime.solo ? 'Take on a crew again' : 'Go solo'),
      hint: 'Alone: a bigger share and nobody to inform on you, but the big jobs are harder. With a crew: the reverse.',
      show: (sim) => active(sim) && paths(sim).crime.rank >= 1,
      run: (sim) => {
        const c = paths(sim).crime;
        c.solo = !c.solo;
        if (c.solo) c.crew = [];
        return [card(sim, 'path_crime', c.solo ? 'Alone' : 'Company', c.solo ? 'You stop answering certain calls. From now on, every job is yours alone: every penny, and every risk.' : 'You let it be known you are looking for good people again.', { significance: 2 })];
      },
    },
  ];
  const prison: ActionDef[] = [
    {
      id: 'prison_head_down',
      path: 'crime',
      group: 'Prison',
      inPrison: true,
      label: () => 'Keep your head down',
      hint: 'Work in the laundry, stay out of trouble. Good behaviour counts at parole and can bring release forward.',
      show: inPrisonNow,
      run: (sim) => {
        const pr = prisonOf(sim);
        pr.behaviour = clamp(pr.behaviour + 15, 0, 100);
        pr.wingRep = clamp(pr.wingRep + 3, 0, 100);
        pr.safety = clamp(pr.safety + 4, 0, 100);
        const s = sim.state;
        s.player.stress = clamp(s.player.stress - 5, 0, 100);
        const c = paths(sim).crime;
        if (pr.behaviour >= 80 && c.busyUntil && pr.sentenceMonths > pr.monthsServed + 1) {
          c.busyUntil = Math.max(s.day + 30, c.busyUntil - 30);
          pr.sentenceMonths = Math.max(pr.monthsServed + 1, pr.sentenceMonths - 1);
        }
        return [card(sim, 'path_prison', 'A steady month', 'You keep your head down, take the work on offer and give the officers nothing to write up. It is dull. Dull is useful here.', { significance: 1 })];
      },
    },
    ...(['workshop', 'kitchen', 'library'] as const).map((job): ActionDef => ({
      id: `prison_work_${job}`,
      path: 'crime',
      group: 'Routine & rehabilitation',
      inPrison: true,
      label: () => `Work in the ${job}`,
      hint: 'A prison job pays a small amount into your commissary and helps establish a good conduct record.',
      show: inPrisonNow,
      run: (sim) => {
        const pr = prisonOf(sim);
        const payRate = job === 'workshop' ? 0.16 : job === 'kitchen' ? 0.13 : 0.09;
        const pay = multiply(awe(sim), payRate);
        pr.commissary = add(pr.commissary ?? zero(pay.currency), pay);
        pr.prisonJob = job;
        pr.behaviour = clamp(pr.behaviour + 5, 0, 100);
        pr.wingRep = clamp(pr.wingRep + 2, 0, 100);
        pr.safety = clamp(pr.safety + 1, 0, 100);
        if (job === 'library') pr.educationCredits = (pr.educationCredits ?? 0) + 10;
        return [card(sim, 'path_prison', `A place on the ${job}`, `A small wage goes to your canteen account. The workday has a shape to it now, and the record says you turned up.`, { significance: 1 })];
      },
    })),
    {
      id: 'prison_course', path: 'crime', group: 'Routine & rehabilitation', inPrison: true,
      label: () => 'Take a vocational course',
      hint: 'Build credits towards a recognised workshop, literacy or Open University certificate.', show: inPrisonNow,
      run: (sim) => {
        const pr = prisonOf(sim); pr.educationCredits = (pr.educationCredits ?? 0) + 35;
        pr.behaviour = clamp(pr.behaviour + 5, 0, 100);
        const completed = (pr.educationCredits ?? 0) >= 100;
        if (completed) {
          pr.educationCredits = (pr.educationCredits ?? 0) - 100;
          const certificate = sim.state.region === 'uk' ? 'Prison vocational certificate' : 'Prison education certificate';
          (pr.certificates ??= []).push(certificate);
          sim.state.player.attributes.intelligence = clamp(sim.state.player.attributes.intelligence + 1, 1, 20);
        }
        return [card(sim, 'path_prison', completed ? 'A certificate earned' : 'The education block', completed ? 'You pass the course and a certificate goes into your file. The qualification is modest; finishing it is not.' : 'Lessons twice a week, a workbook that has already been through three wings, and a tutor who expects you back next Thursday.', { significance: completed ? 2 : 1 })];
      },
    },
    {
      id: 'prison_gym', path: 'crime', group: 'Routine & rehabilitation', inPrison: true,
      label: () => 'Train in the gym and yard', hint: 'Build fitness and release stress; overtraining carries an injury risk.', show: inPrisonNow,
      run: (sim) => {
        const p = sim.state.player; const pr = prisonOf(sim);
        p.attributes.fitness = clamp(p.attributes.fitness + 1, 1, 20);
        p.attributes.stamina = clamp(p.attributes.stamina + 1, 1, 20);
        p.health = clamp(p.health + 2, 0, 100); p.stress = clamp(p.stress - 4, 0, 100);
        if (sim.rng.health.chance(0.035)) { p.health = clamp(p.health - 7, 0, 100); pr.safety = clamp(pr.safety - 4, 0, 100); }
        return [card(sim, 'path_prison', 'Yard time', 'The yard is cold, the weights are uneven and the laps are honest. For half an hour, the walls are only walls.', { significance: 1 })];
      },
    },
    {
      id: 'prison_rehab', path: 'crime', group: 'Routine & rehabilitation', inPrison: true,
      label: () => 'Attend therapy or rehabilitation', hint: 'A programme takes time and asks you to be plain about what brought you here. It helps at parole.', show: inPrisonNow,
      run: (sim) => {
        const pr = prisonOf(sim); const p = sim.state.player;
        if (!(pr.rehabPrograms ??= []).includes('rehabilitation')) pr.rehabPrograms.push('rehabilitation');
        pr.behaviour = clamp(pr.behaviour + 8, 0, 100); pr.wingRep = clamp(pr.wingRep + 1, 0, 100);
        p.stress = clamp(p.stress - 8, 0, 100); p.happiness = clamp(p.happiness + 2, 0, 100);
        return [card(sim, 'path_prison', 'A programme kept', 'You sit in a circle of plastic chairs and say the thing you have spent years avoiding. It does not make the sentence shorter by itself. It changes what the board can see.', { significance: 2 })];
      },
    },
    {
      id: 'prison_alliance',
      path: 'crime',
      group: 'Prison',
      inPrison: true,
      label: () => 'Fall in with a yard faction',
      hint: 'Protection inside, and contacts for when you get out. The governor notices who you stand with.',
      show: (sim) => inPrisonNow(sim) && prisonOf(sim).alliance !== 'faction',
      run: (sim) => {
        const pr = prisonOf(sim);
        pr.alliance = 'faction';
        pr.behaviour = clamp(pr.behaviour - 15, 0, 100);
        pr.wingRep = clamp(pr.wingRep + 12, 0, 100); pr.prisonHeat = clamp(pr.prisonHeat + 8, 0, 100);
        nudge(paths(sim).crime, { standing: 12 });
        return [card(sim, 'path_prison', 'Friends inside', 'You sit at a particular table now. Nobody bothers you. Several people want favours, later.', { significance: 2 })];
      },
    },
    {
      id: 'prison_hustle', path: 'crime', group: 'Yard politics & hustles', inPrison: true,
      label: () => 'Move contraband', hint: 'Trade favours for a little canteen credit. Extra prison heat makes searches and trouble more likely.', show: inPrisonNow,
      run: (sim) => {
        const pr = prisonOf(sim); pr.contraband = clamp(pr.contraband + 1, 0, 5); pr.prisonHeat = clamp(pr.prisonHeat + 18, 0, 100);
        pr.wingRep = clamp(pr.wingRep + 4, 0, 100);
        const pay = multiply(awe(sim), 0.2); pr.commissary = add(pr.commissary ?? zero(pay.currency), pay);
        return [card(sim, 'path_prison', 'A quiet trade', 'A packet changes hands beneath a folded towel. The canteen account improves; so does the chance that somebody searches your cell.', { significance: 2 })];
      },
    },
    {
      id: 'prison_protection', path: 'crime', group: 'Yard politics & hustles', inPrison: true,
      label: () => 'Collect protection money', hint: 'A risky racket earns commissary credit and increases heat, resentment and the chance of a confrontation.', show: (sim) => inPrisonNow(sim) && (prisonOf(sim).alliance === 'faction' || paths(sim).crime.rank >= 2),
      run: (sim) => {
        const pr = prisonOf(sim); const pay = multiply(awe(sim), 0.35);
        pr.commissary = add(pr.commissary ?? zero(pay.currency), pay); pr.prisonHeat = clamp(pr.prisonHeat + 22, 0, 100);
        pr.safety = clamp(pr.safety - 5, 0, 100); pr.behaviour = clamp(pr.behaviour - 5, 0, 100);
        return [card(sim, 'path_prison', 'A debt called in', 'The money arrives in small denominations. One of the people who paid watches you leave. It will not end there.', { significance: 3, interrupt: 'danger' })];
      },
    },
    {
      id: 'prison_confrontation', path: 'crime', group: 'Yard politics & hustles', inPrison: true,
      label: () => 'Answer a yard challenge', hint: 'Stand your ground or let it pass. A poor outcome can mean injury, solitary and more time.', show: inPrisonNow,
      run: (sim, perf) => {
        const pr = prisonOf(sim); const success = roll(sim, 0.42 + skill(sim, ['courage', 'assertiveness']) * 0.18 + pr.safety / 500, perf);
        pr.prisonHeat = clamp(pr.prisonHeat + 12, 0, 100);
        if (success) { pr.wingRep = clamp(pr.wingRep + 10, 0, 100); pr.safety = clamp(pr.safety - 4, 0, 100); return [card(sim, 'path_prison', 'The challenge passes', 'You answer without making a spectacle of it. People know where you stand. The wing gets quieter around you.', { significance: 3 })]; }
        sim.state.player.health = clamp(sim.state.player.health - 12, 0, 100); pr.safety = clamp(pr.safety - 15, 0, 100);
        pr.behaviourRecord.infractions++; pr.behaviour = clamp(pr.behaviour - 12, 0, 100); pr.behaviourRecord.solitaryDays += 7;
        extendSentence(sim, 1);
        return [card(sim, 'path_prison', 'The landing turns rough', 'The fight is over quickly. You spend a week in segregation, and the governor adds a month to the warrant.', { significance: 4, interrupt: 'danger' })];
      },
    },
    {
      id: 'prison_letter', path: 'crime', group: 'People & correspondence', inPrison: true,
      label: () => 'Write to someone outside', hint: 'Keep a family or partner relationship alive with a letter from the wing.', show: inPrisonNow,
      run: (sim) => {
        const pr = prisonOf(sim); const candidates = closeContacts(sim);
        const recipient = candidates.sort((a, b) => b.relationship - a.relationship)[0];
        if (recipient) {
          recipient.relationship = clamp(recipient.relationship + 3, -100, 100);
          pr.lastContactByNpc![recipient.id] = sim.state.day; pr.lettersSent = (pr.lettersSent ?? 0) + 1;
          letter(sim, `${recipient.firstName} ${recipient.surname}`, 'A letter from inside', 'The paper is thin and the words careful. They keep it on the mantelpiece for a while.');
        }
        sim.state.player.stress = clamp(sim.state.player.stress - 3, 0, 100);
        return [card(sim, 'path_prison', recipient ? 'A letter sent' : 'No address to write to', recipient ? `You write to ${recipient.firstName}. The envelope takes three days to leave the prison.` : 'There is nobody close enough to send a letter to just now.', { significance: 1 })];
      },
    },
    {
      id: 'prison_business_remote', path: 'crime', group: 'People & correspondence', inPrison: true,
      label: () => 'Set up remote business oversight', hint: 'Put an accountant or director in charge. The business runs below normal margins, but neglect and skimming risk fall.',
      show: (sim) => inPrisonNow(sim) && (sim.state.business?.companies ?? []).some((company) => company.playerManaged && company.status !== 'exited' && company.custodyOversight !== 'remote'),
      run: (sim) => {
        for (const company of sim.state.business?.companies ?? []) if (company.playerManaged && company.status !== 'exited') { company.custodyOversight = 'remote'; company.custodyManagerId = undefined; }
        return [card(sim, 'path_prison', 'Authority delegated', 'An accountant receives limited signing authority and weekly instructions. Every decision now takes longer, but someone is watching the books.', { significance: 2 })];
      },
    },
    {
      id: 'prison_business_manager', path: 'crime', group: 'People & correspondence', inPrison: true,
      label: () => 'Delegate to a company director', hint: 'An existing executive takes the running of your businesses. Their competence and loyalty determine how well they do.',
      show: (sim) => inPrisonNow(sim) && (sim.state.business?.companies ?? []).some((company) => company.playerManaged && company.status !== 'exited' && company.executives.length > 0 && company.custodyOversight !== 'manager'),
      run: (sim) => {
        for (const company of sim.state.business?.companies ?? []) {
          if (!company.playerManaged || company.status === 'exited' || company.executives.length === 0) continue;
          const manager = [...company.executives].sort((a, b) => (b.competence + b.loyalty) - (a.competence + a.loyalty))[0]!;
          company.custodyOversight = 'manager'; company.custodyManagerId = manager.npcId;
        }
        return [card(sim, 'path_prison', 'A director takes charge', 'A trusted director accepts day-to-day authority. The board is nervous; the staff have someone to ask.', { significance: 2 })];
      },
    },
    {
      id: 'prison_study',
      path: 'crime',
      group: 'Prison',
      inPrison: true,
      label: () => 'Take classes inside',
      hint: 'The prison education block: qualifications, reading, a trade. Counts at parole; helps on the outside.',
      show: inPrisonNow,
      run: (sim) => {
        const pr = prisonOf(sim);
        pr.behaviour = clamp(pr.behaviour + 10, 0, 100);
        const a = sim.state.player.attributes;
        for (const id of ['intelligence', 'resilience', 'languageAptitude'] as const) if (sim.rng.events.chance(0.4)) a[id] = clamp(a[id] + 1, 1, 20);
        return [card(sim, 'path_prison', 'The education block', 'A teacher who volunteers on Tuesdays, a shelf of donated books, and two hours a week when the place feels like somewhere else.', { significance: 1 })];
      },
    },
    {
      id: 'prison_appeal',
      path: 'crime',
      group: 'Prison',
      inPrison: true,
      label: () => 'Appeal the conviction',
      hint: 'Once per sentence. A lawyer costs money; a good one might find something.',
      show: (sim) => inPrisonNow(sim) && !prisonOf(sim).appealed,
      blocker: (sim) => (sim.state.player.money.units >= multiply(awe(sim), 6).units ? undefined : 'You cannot afford a lawyer for an appeal.'),
      run: (sim, perf) => {
        const s = sim.state;
        const c = paths(sim).crime;
        const pr = prisonOf(sim);
        pr.appealed = true;
        const cost = multiply(awe(sim), 6);
        pay(sim, multiply(cost, -1));
        if (roll(sim, 0.18 + skill(sim, ['intelligence', 'publicSpeaking']) * 0.15, perf)) {
          c.busyUntil = s.day;
          c.convictions = Math.max(0, (c.convictions ?? 1) - 1);
          log(sim, { kind: 'milestone', title: 'Conviction quashed', text: 'The Court of Appeal found the conviction unsafe.', significance: 4, eventId: 'crime_appeal' });
          return [card(sim, 'path_prison', 'Unsafe', `Three judges, two hours, and the word “unsafe”. The conviction is quashed. ${cash(sim, cost)} well spent.`, { significance: 4 })];
        }
        return [card(sim, 'path_prison', 'Appeal dismissed', `The appeal is dismissed in a paragraph. ${cash(sim, cost)} gone, and the same ceiling to look at.`, { significance: 2 })];
      },
    },
    {
      id: 'prison_parole_prepare', path: 'crime', group: 'Legal & escape routes', inPrison: true,
      label: () => 'Prepare for the parole board', hint: 'Practise your account, gather certificates and show a sustained record of change.', show: inPrisonNow,
      run: (sim) => {
        const pr = prisonOf(sim); pr.parolePreparation = (pr.parolePreparation ?? 0) + 1;
        pr.behaviour = clamp(pr.behaviour + 4, 0, 100); sim.state.player.stress = clamp(sim.state.player.stress - 2, 0, 100);
        return [card(sim, 'path_prison', 'The file takes shape', 'You go over the dates, the course certificates and the things you should have said sooner. The board will have a fuller file now.', { significance: 2 })];
      },
    },
    {
      id: 'prison_escape', path: 'crime', group: 'Legal & escape routes', inPrison: true,
      label: () => 'Plan an escape', hint: 'A high-stakes attempt: failure adds time and heat; success makes you a fugitive with a warrant.', show: inPrisonNow,
      run: (sim, perf) => {
        const pr = prisonOf(sim); pr.escapeAttempts = (pr.escapeAttempts ?? 0) + 1;
        const success = roll(sim, 0.08 + skill(sim, ['analytical', 'coordination', 'courage']) * 0.12 - pr.prisonHeat / 300, perf);
        pr.prisonHeat = clamp(pr.prisonHeat + 25, 0, 100);
        if (success) {
          const crime = paths(sim).crime; crime.busy = undefined; crime.busyUntil = undefined; crime.heat = 100;
          if (!sim.state.player.flags.includes('fugitive')) sim.state.player.flags.push('fugitive');
          log(sim, { kind: 'milestone', title: 'Escape from custody', text: 'You are outside the walls, but the warrant is already circulating.', significance: 5, eventId: 'prison_escape' });
          return [card(sim, 'path_prison', 'Beyond the wall', 'For one hour there is only open air. Then the sirens start. You are out, but you are not free.', { significance: 5, interrupt: 'danger' })];
        }
        sim.state.player.health = clamp(sim.state.player.health - 8, 0, 100); pr.safety = clamp(pr.safety - 15, 0, 100);
        pr.behaviourRecord.infractions++; pr.behaviour = clamp(pr.behaviour - 15, 0, 100); pr.behaviourRecord.solitaryDays += 30;
        extendSentence(sim, 6);
        return [card(sim, 'path_prison', 'The plan is found', 'The bolt is where you left it. The door opens to officers. Thirty days in segregation, and six months added to the sentence.', { significance: 5, interrupt: 'danger' })];
      },
    },
    {
      id: 'licence_check_in', path: 'crime', group: 'Licence conditions', free: true,
      label: () => 'Check in with your supervising officer', hint: 'Confirm your address and report as required. Skipped appointments can become a licence breach.',
      show: (sim) => Boolean(paths(sim).crime.licence && paths(sim).crime.licence!.monthsRemaining > 0 && monthOrdinal(sim.state.day) > paths(sim).crime.licence!.lastCheckInMonth),
      run: (sim) => {
        const c = paths(sim).crime; const licence = c.licence!;
        licence.lastCheckInMonth = monthOrdinal(sim.state.day);
        licence.violations = Math.max(0, licence.violations - 1);
        nudge(c, { heat: -3 });
        licence.monthsRemaining = Math.max(0, licence.monthsRemaining - 1);
        if (licence.monthsRemaining === 0) {
          c.licence = undefined;
          if (!sim.state.player.flags.includes('licence_completed')) sim.state.player.flags.push('licence_completed');
          letter(sim, sim.state.region === 'uk' ? 'Probation Service' : 'Division of Parole', 'Licence completed', 'Your supervision period is complete. Keep this notice with your release papers.');
          return [card(sim, 'path_prison', 'Licence completed', 'The final appointment is shorter than the others. You leave with the conditions discharged and a copy of the record.', { significance: 3 })];
        }
        letter(sim, sim.state.region === 'uk' ? 'Probation Service' : 'Division of Parole', 'Check-in recorded', 'Your address and attendance were recorded. Keep to the curfew and report again next month.');
        return [card(sim, 'path_prison', 'Check-in recorded', 'The officer checks the address, asks the same question about work and makes a note of the answer. The appointment is over.', { significance: 1 })];
      },
    },
  ];
  return [...ops, ...people, ...prison];
}

// ---------------------------------------------------------------------------------------------------------------------
// Prison

function inPrisonNow(sim: Sim): boolean {
  return paths(sim).crime.busy === 'prison' && (paths(sim).crime.busyUntil ?? 0) > sim.state.day;
}

function monthOrdinal(day: number): number { const { year, month } = ymdFromDay(day); return year * 12 + month - 1; }

function prisonOf(sim: Sim): NonNullable<PathState['prison']> {
  const c = paths(sim).crime;
  if (!c.prison) startPrison(sim);
  return c.prison!;
}

/** Called when a prison sentence starts (resolveTrial). */
export function startPrison(sim: Sim): void {
  const c = paths(sim).crime;
  const sentenceDays = Math.max(30, (c.busyUntil ?? sim.state.day) - sim.state.day);
  const sentenceMonths = Math.max(1, Math.round(sentenceDays / 30.4));
  const facilityCategory = sentenceMonths >= 60 ? 'high_security' : sentenceMonths >= 18 ? 'regional' : 'local';
  const securityTier = sentenceMonths >= 60 ? 4 : sentenceMonths >= 36 ? 3 : sentenceMonths >= 18 ? 2 : 1;
  c.prison = {
    facilityCategory, securityTier, sentenceMonths, monthsServed: 0, paroleEligibleMonth: sentenceMonths >= 6 ? Math.max(6, Math.floor(sentenceMonths / 2)) : sentenceMonths,
    wingRep: 50, prisonHeat: 10, safety: 70, behaviour: 50, behaviourRecord: { goodMonths: 0, infractions: 0, solitaryDays: 0 }, contraband: 0,
    licenceMonths: Math.max(6, Math.min(24, Math.ceil(sentenceMonths / 3))), startDay: sim.state.day, sentenceDays, alliance: 'none', commissary: zero(sim.state.player.money.currency),
    educationCredits: 0, certificates: [], rehabPrograms: [], visitors: [], visitorCount: 0, lettersSent: 0, lettersReceived: 0, lastContactByNpc: {}, escapeAttempts: 0, parolePreparation: 0, paroleApproved: false,
  };
  for (const company of sim.state.business?.companies ?? []) if (company.playerManaged && company.status !== 'exited') {
    const manager = [...company.executives].sort((a, b) => (b.competence + b.loyalty) - (a.competence + a.loyalty))[0];
    if (manager && manager.loyalty >= 65) { company.custodyOversight = 'manager'; company.custodyManagerId = manager.npcId; }
    else { company.custodyOversight = 'unmanaged'; company.custodyManagerId = undefined; }
  }
}

/** Monthly while inside: yard danger, and a parole hearing once halfway through. Returns a card if one is due. */
export function tickPrison(sim: Sim): Card | undefined {
  const s = sim.state;
  if (!inPrisonNow(sim)) return undefined;
  const pr = prisonOf(sim);
  const { year, month } = ymdFromDay(s.day); const monthIndex = year * 12 + month - 1;
  if (pr.lastTickMonth === monthIndex) return undefined;
  pr.lastTickMonth = monthIndex;
  const start = ymdFromDay(pr.startDay); pr.monthsServed = clamp((year - start.year) * 12 + month - start.month, 0, pr.sentenceMonths);
  if (pr.behaviour >= 60) pr.behaviourRecord.goodMonths++;
  pr.prisonHeat = clamp(pr.prisonHeat - 2, 0, 100);
  pr.safety = clamp(pr.safety + (pr.behaviour >= 65 ? 1 : -1), 0, 100);
  tickPrisonRelationships(sim, pr);
  if (pr.contraband > 0 && sim.rng.events.chance(0.06 + pr.prisonHeat / 500)) {
    pr.contraband = Math.max(0, pr.contraband - 1); pr.prisonHeat = clamp(pr.prisonHeat + 12, 0, 100);
    pr.behaviourRecord.infractions++; pr.behaviour = clamp(pr.behaviour - 7, 0, 100); pr.behaviourRecord.solitaryDays += 3;
    log(sim, { kind: 'system', title: 'A cell search', text: 'Officers find something you should not have had. The canteen account is untouched; the conduct record is not.', significance: 3, eventId: 'prison_search' });
    return card(sim, 'path_prison', 'A cell search', 'The mattress comes off the frame. The contraband is gone, and three days of association are gone with it.', { significance: 3, interrupt: 'danger' });
  }
  const danger = clamp(0.015 + pr.prisonHeat / 350 + (70 - pr.safety) / 500 - pr.wingRep / 1000, 0.01, 0.3);
  if (sim.rng.events.chance(danger)) {
    s.player.health = clamp(s.player.health - 9, 0, 100); pr.safety = clamp(pr.safety - 12, 0, 100);
    pr.behaviourRecord.infractions++; pr.behaviour = clamp(pr.behaviour - 8, 0, 100); pr.behaviourRecord.solitaryDays += 7;
    extendSentence(sim, 1);
    log(sim, { kind: 'system', title: 'Trouble on the landing', text: 'Caught alone on the landing.', significance: 3, eventId: 'prison_fight' });
    return card(sim, 'path_prison', 'On the landing', 'Somebody decides you have been looking at them. The landing turns loud, then quiet. You spend a week in segregation and the warrant grows by a month.', { significance: 4, interrupt: 'danger' });
  }
  const hearings = pr.paroleHearings ?? 0;
  if (pr.sentenceMonths >= 6 && pr.monthsServed >= pr.paroleEligibleMonth + hearings * 6 && pr.monthsServed < pr.sentenceMonths) {
    pr.paroleHeard = true;
    pr.lastParoleMonth = pr.monthsServed;
    return {
      ...card(sim, 'path_parole', 'Parole board', write(sim, 'Three people behind a table, your file in front of them, and twenty minutes to persuade them you are not the person in it.'), { significance: 4, interrupt: 'danger' }),
      choices: [
        { id: 'remorse', label: 'Show remorse', hint: 'Say what they need to hear. It counts for more with a good record inside.' },
        { id: 'silent', label: 'Say as little as possible', hint: 'Let the record speak for you.' },
      ],
    };
  }
  return undefined;
}

function extendSentence(sim: Sim, months: number): void {
  const c = paths(sim).crime; const pr = prisonOf(sim);
  pr.sentenceMonths += months; pr.sentenceDays += months * 30.4;
  c.busyUntil = (c.busyUntil ?? sim.state.day) + months * 30.4;
}

function closeContacts(sim: Sim) {
  return Object.values(sim.state.npcs).filter((npc) => npc.deathDay === undefined && npc.relationship >= 20 && (npc.relation !== undefined || npc.bond === 'partner' || npc.bond === 'spouse' || npc.bond === 'family'));
}

function tickPrisonRelationships(sim: Sim, pr: NonNullable<PathState['prison']>): void {
  const candidates = closeContacts(sim);
  pr.visitors = [];
  if (candidates.length === 0) return;
  const visitor = candidates.find((npc) => sim.rng.events.chance(clamp(0.08 + npc.relationship / 220, 0.08, 0.55)));
  if (visitor) {
    pr.visitors.push(visitor.id); pr.visitorCount = (pr.visitorCount ?? 0) + 1;
    visitor.relationship = clamp(visitor.relationship + 2, -100, 100); visitor.favour = clamp(visitor.favour + 1, 0, 20);
    (pr.lastContactByNpc ??= {})[visitor.id] = sim.state.day; pr.lettersReceived = (pr.lettersReceived ?? 0) + 1;
    letter(sim, `${visitor.firstName} ${visitor.surname}`, 'A visit booked', `${visitor.firstName} has arranged a visit. The prison officer says to arrive early and bring identification.`);
  }
  if (pr.monthsServed > 0 && pr.monthsServed % 6 === 0) {
    for (const npc of candidates) if (sim.state.day - (pr.lastContactByNpc?.[npc.id] ?? pr.startDay) >= 180) npc.relationship = clamp(npc.relationship - 2, -100, 100);
  }
}

export function startLicence(sim: Sim): void {
  const c = paths(sim).crime; const pr = c.prison;
  if (!pr) return;
  // Make the first report available immediately; later reports become available at each new month.
  c.licence = { monthsRemaining: Math.max(1, pr.licenceMonths), startDay: sim.state.day, violations: 0, lastCheckInMonth: monthOrdinal(sim.state.day) - 1 };
}

/**
 * Complete the custody-to-licence transition in one step. A granted hearing or a warrant expiry must never leave the
 * player shown as still locked up (or still "refused") until some later monthly tick: release clears custody now.
 */
export function releaseOnLicence(sim: Sim, paroleApproved: boolean): void {
  const s = sim.state;
  const c = paths(sim).crime;
  if (c.prison) c.prison.paroleApproved = paroleApproved;
  c.busy = undefined;
  c.busyUntil = undefined;
  c.defence = undefined;
  s.player.happiness = clamp(s.player.happiness + 10, 0, 100);
  startLicence(sim);
  const months = c.licence?.monthsRemaining ?? 0;
  letter(sim, s.region === 'uk' ? 'Probation Service' : 'Division of Parole', 'Conditions of release', `You are released on licence for ${months} months. Report to your supervising officer monthly, observe the 10 pm curfew, and notify us before changing address.`);
  log(sim, { kind: 'milestone', title: 'Released on licence', text: `Custody ended after ${c.prison?.monthsServed ?? 0} months. ${months} months of supervision remain.`, significance: 4, eventId: 'prison_release' });
}

/** A parole hearing played as a courtroom_trial (prison_parole) session: the board's decision comes from the module. */
export function resolveParoleSession(sim: Sim, granted: boolean): string {
  const s = sim.state;
  const c = paths(sim).crime;
  const pr = prisonOf(sim);
  pr.paroleHeard = true;
  pr.paroleHearings = (pr.paroleHearings ?? 0) + 1;
  if (!granted) {
    pr.paroleApproved = false;
    return 'Parole refused. You made your case and the panel wrote it all down; it was not, they say, quite enough. You may apply again in six months.';
  }
  releaseOnLicence(sim, true);
  letter(sim, s.region === 'uk' ? 'Parole Board' : 'State Board of Parole', 'Decision', 'The panel directs your release on licence. Your supervision conditions start today.');
  return 'Parole granted. You answered every question the panel put to you, and they believed most of it. You are out today, on licence.';
}

export function resolveParole(sim: Sim, choiceId: string): string {
  const s = sim.state;
  const pr = prisonOf(sim);
  const odds = 0.12 + pr.behaviour / 200 + pr.behaviourRecord.goodMonths * 0.01 + (pr.certificates?.length ?? 0) * 0.04 + (pr.parolePreparation ?? 0) * 0.05 + (choiceId === 'remorse' ? 0.15 : 0) + (pr.alliance === 'faction' ? -0.1 : 0) - pr.prisonHeat / 400;
  pr.paroleHeard = true;
  if (sim.rng.events.chance(clamp(odds, 0.05, 0.9))) {
    pr.paroleHearings = (pr.paroleHearings ?? 0) + 1;
    releaseOnLicence(sim, true);
    letter(sim, s.region === 'uk' ? 'Parole Board' : 'State Board of Parole', 'Decision', 'The panel directs your release on licence. Conditions apply.');
    return 'Parole granted. You are out today, on licence, with conditions you will be reminded of often.';
  }
  pr.paroleApproved = false;
  pr.paroleHearings = (pr.paroleHearings ?? 0) + 1;
  return 'Parole refused. The panel is not satisfied that the risk you pose has reduced. Next time, perhaps.';
}

// ---------------------------------------------------------------------------------------------------------------------
// Arrest: lawyer first, then the plea

export function arrestCard(sim: Sim): Card {
  const s = sim.state;
  const c = paths(sim).crime;
  const good = multiply(awe(sim), 4);
  const top = multiply(awe(sim), 15);
  const can = (m: ReturnType<typeof awe>) => s.player.money.units >= m.units;
  return {
    ...card(sim, 'path_arrest', 'Arrested', write(sim, `A knock at six in the morning: two detectives, a warrant and a {{uk:Black Maria|us:squad car}} at the kerb. After a long day in an interview room you are charged.${c.rank >= 2 ? ' They know more about your business than you would like.' : ''} First, who is going to defend you?`), { significance: 4, interrupt: 'danger' }),
    choices: [
      { id: 'duty', label: s.region === 'uk' ? 'The duty solicitor' : 'The public defender', hint: 'Free, overworked, and meeting you for the first time this morning.' },
      ...(can(good) ? [{ id: 'brief', label: `A good ${s.region === 'uk' ? 'brief' : 'lawyer'} (${cash(sim, good)})`, hint: 'Better odds in court and a better deal on a plea.' }] : []),
      ...(can(top) ? [{ id: 'silk', label: `${s.region === 'uk' ? 'A top silk' : 'A white-shoe defense team'} (${cash(sim, top)})`, hint: 'The best money can buy. Juries like them; prosecutors dread them.' }] : []),
    ],
  };
}

export function trialCard(sim: Sim): Card {
  const c = paths(sim).crime;
  const choices: Card['choices'] = [
    { id: 'plead_guilty', label: 'Plead guilty', hint: 'A lighter sentence, and it is over sooner.' },
    { id: 'fight', label: 'Fight it in court', hint: 'Walk free, or go down for longer. A good lawyer helps.' },
  ];
  if (c.rank >= 2 || crewOf(c).length > 0) choices.push({ id: 'deal', label: 'Give them a name', hint: 'A much lighter sentence for information. The person you name will not forget.' });
  if (c.rank >= 3 || hasRole(c, 'muscle')) choices.push({ id: 'lean', label: 'Have a word with a witness', hint: 'People can be persuaded. It is noticed when they are.' });
  return { ...card(sim, 'path_trial', 'The case against you', 'The papers are served. Your lawyer reads them twice and asks how you would like to play it.', { significance: 4, interrupt: 'danger' }), choices };
}

/** Lawyer chosen: pay, record it, and the disloyal talk. Returns text; the trial card follows (paths.ts queues it). */
export function resolveArrest(sim: Sim, choiceId: string): string {
  const s = sim.state;
  const c = paths(sim).crime;
  const level: 0 | 1 | 2 = choiceId === 'silk' ? 2 : choiceId === 'brief' ? 1 : 0;
  if (level) pay(sim, multiply(awe(sim), level === 2 ? -15 : -4));
  c.defence = level;
  // Crew with little loyalty make statements: the charge gets heavier.
  const talkers = crewOf(c).filter((m) => m.loyalty < 35);
  if (talkers.length) {
    c.charge = (c.charge ?? c.heat) + 10 * talkers.length;
    for (const m of talkers) {
      const npc = s.npcs[m.npcId];
      if (npc) npc.grudge = clamp((npc.grudge ?? 0) + 3, 0, 10);
    }
    c.crew = crewOf(c).filter((m) => m.loyalty >= 35);
  }
  const who = level === 2 ? 'the best defence money can buy' : level === 1 ? 'a lawyer who returns your calls' : s.region === 'uk' ? 'the duty solicitor' : 'the public defender';
  return `You go with ${who}.${talkers.length ? ` Worse: ${talkers.length === 1 ? 'someone in the crew has' : `${talkers.length} of the crew have`} made a statement.` : ''}`;
}

/** Monthly deep-crime upkeep: racket money, contacts lapsing, front income and raids, crew drift. */
export function tickCrimeDepth(sim: Sim): Card | undefined {
  const s = sim.state;
  const c = paths(sim).crime;
  if (c.busy === 'prison') return undefined;
  if (c.racket) {
    if (c.racket.until <= s.day || !c.active) c.racket = undefined;
    else addToStash(sim, c, multiply(c.racket.weekly, 4.3));
  }
  if (c.contacts?.length) c.contacts = c.contacts.filter((k) => k.until > s.day);
  for (const m of crewOf(c)) m.loyalty = clamp(m.loyalty - 1, 0, 100);
  if (c.fronts?.length) {
    pay(sim, multiply(awe(sim), 0.25 * c.fronts.length));
    if (c.heat >= 60 && sim.rng.events.chance(0.04)) {
      const lost = c.fronts.shift()!;
      nudge(c, { heat: 10 });
      return card(sim, 'path_crime', 'Raided', `Uniforms at the ${lost.kind}, boxes of paperwork carried out to a van. Nothing leads back to you, quite, but the ${lost.kind} is finished.`, { significance: 3, interrupt: 'danger' });
    }
  }
  return undefined;
}

/** Laundering keeps more with fronts (paths.ts crime_launder). */
export function frontBonus(c: PathState): number {
  return Math.min(0.15, (c.fronts?.length ?? 0) * 0.05);
}

/** Court contact and lawyer shorten sentences; a lawyer improves acquittal odds (paths.ts resolveTrial). */
export function trialModifiers(sim: Sim): { acquittal: number; sentence: number } {
  const c = paths(sim).crime;
  const d = c.defence ?? 0;
  return { acquittal: d * 0.12, sentence: (1 - d * 0.1) * (hasContact(sim, 'court') ? 0.75 : 1) };
}

/** A name given to the police: the crew member (or a stranger) becomes an enemy. */
export function informOn(sim: Sim): string {
  const c = paths(sim).crime;
  const crew = crewOf(c);
  const target = crew.length ? crew[0]! : undefined;
  if (target) {
    const npc = sim.state.npcs[target.npcId];
    if (npc) npc.grudge = 10;
    c.crew = crew.slice(1);
    return npc ? `${npc.firstName} ${npc.surname}` : 'a former associate';
  }
  return 'someone higher up';
}
