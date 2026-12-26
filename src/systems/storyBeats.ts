/**
 * Story beats for the parts of a life that are about people: open case files, partners and marriages, and the
 * decade birthdays. Each is one card with three short, tagged choices whose effects carry on (freedom, reputation,
 * relationships, the estate).
 *
 * - Case files: an open case with the player as a suspect asks for a move every few months: the best lawyer,
 *   leaning on a witness, a settlement, a press campaign, or turning informer.
 * - Love: moving in, proposing (with or without a prenup once there is real money), strain, a spouse's lifestyle
 *   demands, and divorce (a prenup changes what it costs).
 * - Milestones: at 30, 40, 50, 60 and 70, a review: reconnect, double down, reinvent, or give back.
 *
 * Pure: rolls use the `events` stream.
 */
import { offenceWords } from './youthJustice';
import { log, systemCard } from '../engine/events';
import { formatMoney, multiply, neg } from '../engine/money';
import { addMoney, clamp, netWorth, playerAge, type Sim } from '../engine/sim';
import type { Card, JusticeCase, Npc } from '../engine/state';
import { beatRoll, cooled, depthState, inWeeks, mark, week } from '../engine/depthState';
import { setCaseStatus } from '../engine/justiceLedger';
import { inPrison, paths } from '../paths/paths';
import { addCorrespondence } from '../engine/desk';
import { ensureWill } from './estate';
import { createHeirloom } from './heirlooms';

const cash = (sim: Sim, n: number) => formatMoney(multiply(week(sim), n), { date: sim.state.day });
const pay = (sim: Sim, n: number) => {
  const amount = multiply(week(sim), n);
  addMoney(sim, neg(sim.state.player.money.units >= amount.units ? amount : sim.state.player.money));
};

// ---------------------------------------------------------------------------------------------------------------------
// Case files

function myOpenCase(sim: Sim): JusticeCase | undefined {
  const s = sim.state;
  return (s.justiceLedger ?? []).find((c) => c.perpetratorIds.includes(s.player.id) && (c.status === 'investigating' || c.status === 'charged') && cooled(sim, `case:${c.caseId}`, 120));
}

export function caseFileCard(sim: Sim): Card | undefined {
  if (inPrison(sim)) return undefined;
  const c = myOpenCase(sim);
  if (!c || !beatRoll(sim, 'case', 0.5)) return undefined;
  mark(sim, `case:${c.caseId}`);
  const s = sim.state;
  const charged = c.status === 'charged';
  const choices: Card['choices'] = [{ id: 'top_lawyer', label: 'Hire the best lawyer in town', hint: `About ${cash(sim, 12)}.`, tags: ['-Cash', '+Defence', '-Police heat'] }];
  if (!charged && c.witnessIds.length) choices.push({ id: 'lean_on_witness', label: 'Lean on a witness', hint: 'A visit, a word, a reminder of what they have to lose.', tags: ['Witness may drop', 'Obstruction risk', '+Police heat'] });
  if (!charged && c.stolenAmount.units > 0n) choices.push({ id: 'settle', label: 'Pay it back, quietly', hint: `${formatMoney(multiply(c.stolenAmount, 1.2), { date: s.day })}, and the complaint goes away.`, tags: ['-Cash', 'Case closed', 'On the record'] });
  if (charged && s.player.paths.fame.active) choices.push({ id: 'press_campaign', label: 'Take it to the press', hint: 'Win the public, and maybe the jury.', tags: ['Coin flip', '±Reputation'] });
  if (charged) choices.push({ id: 'flip', label: 'Turn informer', hint: 'Give them bigger names for a lighter charge.', tags: ['Lighter charge', 'Crew turns on you', 'Informer'] });
  choices.push({ id: 'say_nothing', label: 'Say nothing', hint: 'Let it run. It might stall.', tags: ['Free', 'Case runs on'] });
  const card = systemCard(sim, 'case_file', {
    title: `Case file: ${offenceWords(c.crimeType)}`,
    body: charged ? `You are charged. ${c.witnessIds.length} witness${c.witnessIds.length === 1 ? '' : 'es'}, ${c.forensicClues.length} piece${c.forensicClues.length === 1 ? '' : 's'} of evidence.` : `Detectives are asking about you. ${c.witnessIds.length} witness${c.witnessIds.length === 1 ? '' : 'es'} so far.`,
    category: 'crime',
    interrupt: 'danger',
    choices: choices.slice(0, 4),
    significance: 3,
  });
  card.roles = { case: c.caseId };
  return card;
}

export function resolveCaseFile(sim: Sim, card: Card, choiceId: string): string {
  const s = sim.state;
  const c = (s.justiceLedger ?? []).find((x) => x.caseId === card.roles.case);
  const crime = paths(sim).crime;
  const spouse = partner(sim);
  if (spouse) spouse.relationship = clamp(spouse.relationship - 3, -100, 100);
  if (!c) return 'The file has moved on without you.';
  switch (choiceId) {
    case 'top_lawyer':
      pay(sim, 12);
      crime.defence = 2;
      crime.heat = clamp(crime.heat - 8, 0, 100);
      return 'A silk with a reputation. The detectives start returning your lawyer’s calls instead of the other way round.';
    case 'lean_on_witness': {
      const id = c.witnessIds[0]!;
      const witness = s.npcs[id];
      if (sim.rng.events.chance(0.45)) {
        c.witnessIds = c.witnessIds.filter((w) => w !== id);
        if (witness) witness.grudge = clamp(witness.grudge + 6, 0, 20);
        return `${witness ? witness.firstName : 'The witness'} withdraws the statement. They will not look at you in the street.`;
      }
      crime.heat = clamp(crime.heat + 20, 0, 100);
      s.player.flags.push('obstruction');
      return 'The witness tells the police about the visit. Now there are two charges to worry about.';
    }
    case 'settle': {
      // A case filed in one city's currency can be settled after the player has emigrated.
      const amount = sim.economy.convert(multiply(c.stolenAmount, 1.2), s.player.money.currency, s.day);
      addMoney(sim, neg(s.player.money.units >= amount.units ? amount : s.player.money));
      setCaseStatus(sim, c.caseId, 'settled');
      c.settlement = amount;
      crime.heat = clamp(crime.heat - 10, 0, 100);
      return 'The money goes back with interest. The complaint is withdrawn; the file says "settled", which is not the same as innocent.';
    }
    case 'press_campaign': {
      const fame = s.player.paths.fame;
      if (sim.rng.events.chance(0.5)) {
        fame.reputation = clamp((fame.reputation ?? 50) + 5, 0, 100);
        crime.heat = clamp(crime.heat - 10, 0, 100);
        return 'A sit-down interview, a tear at the right moment. The public is on your side; the jury reads the papers too.';
      }
      fame.reputation = clamp((fame.reputation ?? 50) - 6, 0, 100);
      return 'The interview goes badly. The clip of you losing your temper runs on every channel.';
    }
    case 'flip': {
      crime.charge = Math.round((crime.charge ?? 0) * 0.4);
      crime.heat = clamp(crime.heat - 15, 0, 100);
      for (const m of crime.crew ?? []) m.loyalty = clamp(m.loyalty - 20, 0, 100);
      if (!s.player.flags.includes('informer')) s.player.flags.push('informer');
      log(sim, { kind: 'milestone', title: 'Turned informer', text: 'Gave the police bigger names for a lighter charge.', significance: 4, eventId: 'case_informer' });
      return 'A long afternoon in an interview room. The charge shrinks. Somewhere, a name you gave them is being read out loud.';
    }
    default:
      crime.heat = clamp(crime.heat + 2, 0, 100);
      return 'You say nothing. The file sits on a desk and grows.';
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Love

function partner(sim: Sim): Npc | undefined {
  return Object.values(sim.state.npcs).find((n) => (n.bond === 'spouse' || n.bond === 'partner') && n.deathDay === undefined);
}

export function loveCard(sim: Sim): Card | undefined {
  if (playerAge(sim) < 18 || inPrison(sim) || !cooled(sim, 'love_beat', 200) || !beatRoll(sim, 'love', 0.35)) return undefined;
  const p = partner(sim);
  if (!p) return undefined;
  const s = sim.state;
  const worth = inWeeks(sim, netWorth(s.player));
  const name = p.firstName;
  const card = (title: string, body: string, choices: Card['choices']): Card => {
    mark(sim, 'love_beat');
    const c = systemCard(sim, 'love_beat', { title, body, category: 'relationships', interrupt: 'people', choices, significance: 3 });
    c.roles = { partner: p.id };
    return c;
  };
  if (p.bond === 'spouse' && p.relationship < 10) {
    return card('It is over', `${name} has seen a solicitor.${depthState(sim).prenup ? ' There is a prenup.' : ' There is no prenup.'}`, [
      { id: 'settle_divorce', label: 'Settle', hint: depthState(sim).prenup ? 'The prenup holds: a fraction of what it might be.' : 'Half of the cash in the bank.', tags: depthState(sim).prenup ? ['-15% cash', 'Clean break'] : ['-50% cash', 'Clean break'] },
      { id: 'fight', label: 'Fight it in court', hint: `${cash(sim, 10)} in fees, and a judge decides.`, tags: ['-Cash', 'Coin flip', 'Bitter'] },
      { id: 'reconcile', label: 'Ask for one more chance', hint: 'Counselling, flowers, honesty.', tags: ['40% saved', 'Else divorce'] },
    ]);
  }
  if (p.bond === 'spouse' && (p.relationship < 40 || s.player.stress >= 65)) {
    return card('Strain at home', `${name} says you are never really there, even when you are.`, [
      { id: 'counselling', label: 'Try counselling', hint: `${cash(sim, 2)} and some hard Tuesday evenings.`, tags: ['+Relationship', '-Cash'] },
      { id: 'holiday', label: 'Take a proper holiday', hint: `${cash(sim, 6)}. Phones off.`, tags: ['++Relationship', '-Stress', '-Cash'] },
      { id: 'work_first', label: 'Put work first', hint: 'It is only for now. It is always only for now.', tags: ['-Relationship', '+Career'] },
    ]);
  }
  if (p.bond === 'spouse' && worth >= 500) {
    return card('The house in the country', `${name} has found a place with a long drive and a longer price.`, [
      { id: 'buy_house', label: 'Buy it', hint: `${cash(sim, 50)}.`, tags: ['-Cash', '++Relationship'] },
      { id: 'compromise', label: 'Find something smaller', hint: `${cash(sim, 12)}.`, tags: ['-Cash', '+Relationship'] },
      { id: 'refuse_house', label: 'Say no', hint: 'You did not get rich buying drives.', tags: ['-Relationship'] },
    ]);
  }
  if (p.bond === 'partner' && p.relationship >= 75 && s.player.flags.includes('living_together')) {
    return card('The question', `You have been together a while. ${name} has started looking at rings in shop windows, not subtly.`, [
      { id: 'propose', label: 'Propose', hint: `A ring worth about ${cash(sim, 1.5)}.`, tags: ['Marriage', '+Relationship'] },
      ...(worth >= 100 ? [{ id: 'propose_prenup', label: 'Propose, with a prenup', hint: 'Protect what you have built. It will be noticed.', tags: ['Marriage', 'Assets protected', '-Relationship'] }] : []),
      { id: 'wait', label: 'Not yet', hint: 'There is no rush. Is there?', tags: ['-Relationship'] },
    ]);
  }
  if (p.bond === 'partner' && p.relationship >= 55 && !s.player.flags.includes('living_together')) {
    return card('Moving in?', `${name} leaves a toothbrush, then a drawer of clothes, then asks the question.`, [
      { id: 'move_in', label: 'Move in together', hint: 'One rent, one sofa, one set of opinions about the thermostat.', tags: ['+Relationship', 'Shared costs'] },
      { id: 'not_yet', label: 'Not yet', hint: 'You like your own place.', tags: ['-Relationship'] },
    ]);
  }
  return undefined;
}

function marry(sim: Sim, p: Npc, prenup: boolean): string {
  const s = sim.state;
  pay(sim, 1.5);
  p.bond = 'spouse';
  p.relationship = clamp(p.relationship + (prenup ? -8 : 10), -100, 100);
  s.player.happiness = clamp(s.player.happiness + 10, 0, 100);
  if (prenup) depthState(sim).prenup = true;
  createHeirloom(sim, {
    name: 'Wedding ring',
    kind: 'ring',
    value: multiply(week(sim), 0.5),
    how: 'bought',
    note: 'wedding',
  });
  ensureWill(sim, 'marriage');
  log(sim, { kind: 'milestone', title: 'Married', text: `Married ${p.firstName} ${p.surname}${prenup ? ', with a prenuptial agreement' : ''}.`, significance: 5, npcIds: [p.id], eventId: 'married' });
  addCorrespondence(sim, { kind: 'letter', sender: 'The register office', subject: 'Marriage certificate', body: 'The marriage has been recorded. Keep this certificate somewhere sensible.' });
  return prenup ? `${p.firstName} reads the prenup twice, signs it, and says yes in a voice that is slightly smaller than it might have been.` : `${p.firstName} says yes before you finish the question.`;
}

export function resolveLove(sim: Sim, card: Card, choiceId: string): string {
  const s = sim.state;
  const p = s.npcs[card.roles.partner ?? ''];
  if (!p) return 'They are gone.';
  const rel = (n: number) => (p.relationship = clamp(p.relationship + n, -100, 100));
  switch (choiceId) {
    case 'move_in':
      rel(10);
      s.player.flags.push('living_together');
      s.player.happiness = clamp(s.player.happiness + 4, 0, 100);
      return 'Two flats become one. The arguments are about shelves, which is a good sign.';
    case 'not_yet':
      rel(-6);
      return `${p.firstName} says that is fine, in the voice people use when it is not.`;
    case 'propose':
      return marry(sim, p, false);
    case 'propose_prenup':
      return marry(sim, p, true);
    case 'wait':
      rel(-5);
      return 'You change the subject. The rings stay in the shop window.';
    case 'counselling':
      pay(sim, 2);
      rel(12);
      return 'A small room, a box of tissues, the first honest conversation in a year.';
    case 'holiday':
      pay(sim, 6);
      rel(18);
      s.player.stress = clamp(s.player.stress - 10, 0, 100);
      return 'Two weeks, one island, no signal. You remember why.';
    case 'work_first': {
      rel(-10);
      const job = s.player.job;
      if (job) job.performance = clamp(job.performance + 0.05, 0, 1);
      return 'You stay late. The work goes well. Home goes quiet.';
    }
    case 'buy_house':
      pay(sim, 50);
      rel(15);
      return 'Long drive, wisteria, a dog within the month. Very happy, very expensive.';
    case 'compromise':
      pay(sim, 12);
      rel(5);
      return 'Something smaller, with a garden. Everyone pretends it was the plan.';
    case 'refuse_house':
      rel(-8);
      return 'You say no. The brochure stays on the kitchen table for a long time.';
    case 'settle_divorce':
      return divorce(sim, p, depthState(sim).prenup ? 0.15 : 0.5);
    case 'fight': {
      pay(sim, 10);
      const won = sim.rng.events.chance(0.5);
      return divorce(sim, p, depthState(sim).prenup ? 0.1 : won ? 0.25 : 0.6);
    }
    case 'reconcile':
      if (sim.rng.events.chance(0.4)) {
        p.relationship = 40;
        return 'Six months of counselling and a lot of honesty. You stay together, carefully.';
      }
      return divorce(sim, p, depthState(sim).prenup ? 0.15 : 0.5);
  }
  return '';
}

function divorce(sim: Sim, p: Npc, share: number): string {
  const s = sim.state;
  const lost = multiply(s.player.money, share);
  if (lost.units > 0n) addMoney(sim, neg(lost));
  p.bond = 'ex_partner';
  p.relationship = clamp(p.relationship - 20, -100, 100);
  s.player.flags = s.player.flags.filter((f) => f !== 'living_together');
  depthState(sim).prenup = undefined;
  s.player.happiness = clamp(s.player.happiness - 12, 0, 100);
  log(sim, { kind: 'milestone', title: 'Divorced', text: `Divorced ${p.firstName} ${p.surname}. ${formatMoney(lost, { date: s.day })} went with them.`, significance: 4, npcIds: [p.id], eventId: 'divorced' });
  return `Divorced. ${formatMoney(lost, { date: s.day })} goes with ${p.firstName}, and so do the friends who were always really theirs.`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Milestones

export const MILESTONE_AGES = [30, 40, 50, 60, 70] as const;

/** At a decade birthday: a review with ripples. */
export function milestoneCard(sim: Sim): Card | undefined {
  const age = playerAge(sim);
  if (!(MILESTONE_AGES as readonly number[]).includes(age) || inPrison(sim) || depthState(sim).reviews?.[age]) return undefined;
  const s = sim.state;
  const lost = estranged(sim);
  const choices: Card['choices'] = [
    { id: 'reconnect', label: lost ? `Call ${lost.firstName}` : 'Reconnect with old friends', hint: lost ? 'It has been too long, and you both know why.' : 'A reunion, a long lunch.', tags: ['+Old bond', '+Happiness'] },
    { id: 'double_down', label: 'Double down', hint: 'This is the decade you go all in.', tags: ['+Career', '+Stress'] },
    { id: 'reinvent', label: 'Reinvent yourself', hint: `A sabbatical, a new city, a new hobby: ${cash(sim, 4)}.`, tags: ['-Stress', '+Happiness', '-Cash'] },
  ];
  if (age >= 50) choices.push({ id: 'give_back', label: 'Give something back', hint: 'A foundation, a scholarship, your name on a wing.', tags: ['+Legacy', '+Reputation', '-Cash'] });
  const card = systemCard(sim, 'milestone_review', { title: `${age}`, body: `${s.player.firstName} turns ${age}. A good moment to decide what the next ten years are for.`, category: 'milestone', interrupt: 'people', choices, significance: 4 });
  card.roles = lost ? { lost: lost.id } : {};
  return card;
}

function estranged(sim: Sim): Npc | undefined {
  return Object.values(sim.state.npcs)
    .filter((n) => n.deathDay === undefined && (n.bond === 'family' || n.bond === 'friend'))
    .sort((a, b) => a.relationship - b.relationship)[0];
}

export function resolveMilestone(sim: Sim, card: Card, choiceId: string): string {
  const s = sim.state;
  const age = playerAge(sim);
  (depthState(sim).reviews ??= {})[age] = choiceId;
  const lost = s.npcs[card.roles.lost ?? ''];
  let text: string;
  switch (choiceId) {
    case 'reconnect':
      if (lost) lost.relationship = clamp(lost.relationship + 25, -100, 100);
      s.player.happiness = clamp(s.player.happiness + 4, 0, 100);
      text = lost ? `You ring ${lost.firstName}. The first minute is awful; the next two hours are not.` : 'A long lunch that turns into dinner. Old jokes still work.';
      break;
    case 'double_down': {
      s.player.stress = clamp(s.player.stress + 8, 0, 100);
      const job = s.player.job;
      if (job) job.performance = clamp(job.performance + 0.1, 0, 1);
      const p = s.player.paths;
      for (const path of [p.fame, p.crime]) if (path.active) path.standing = clamp(path.standing + 10, 0, 100);
      text = 'Earlier mornings, bigger bets. The decade starts at a run.';
      break;
    }
    case 'reinvent':
      pay(sim, 4);
      s.player.stress = clamp(s.player.stress - 12, 0, 100);
      s.player.happiness = clamp(s.player.happiness + 6, 0, 100);
      text = 'Three months somewhere new, a skill you always meant to learn. You come back a slightly different person.';
      break;
    default: {
      const gift = multiply(s.player.money, 0.03);
      const floor = multiply(week(sim), 5);
      const amount = gift.units > floor.units ? gift : floor;
      addMoney(sim, neg(s.player.money.units >= amount.units ? amount : s.player.money));
      if (s.player.paths.fame.active) s.player.paths.fame.reputation = clamp((s.player.paths.fame.reputation ?? 50) + 4, 0, 100);
      s.player.happiness = clamp(s.player.happiness + 5, 0, 100);
      if (!s.player.flags.includes('philanthropist')) s.player.flags.push('philanthropist');
      text = `${formatMoney(amount, { date: s.day })} into a foundation with your name on it. A plaque, a gala, and something that will outlast you.`;
    }
  }
  log(sim, { kind: 'milestone', title: `At ${age}: ${choiceId === 'reconnect' ? 'reconnected' : choiceId === 'double_down' ? 'went all in' : choiceId === 'reinvent' ? 'reinvented' : 'gave back'}`, text, significance: 3, eventId: `milestone_${choiceId}` });
  return text;
}
