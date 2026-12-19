/**
 * What happens after the party. A night out leaves a named guest with a request, and the choice carries on: a
 * favour owed, dirt banked, a grudge, or a recording that surfaces months later. A heavy washing habit brings the
 * tax inspectors. Each beat is one card, with short honest tags.
 *
 * Pure: rolls use the `events` stream.
 */
import { log, systemCard } from '../engine/events';
import { formatMoney, multiply, neg } from '../engine/money';
import { addMoney, clamp, type Sim } from '../engine/sim';
import type { Card } from '../engine/state';
import { cooled, depthState, mark, week } from '../engine/depthState';
import { lifestyleState } from './lifestyle';
import { paths } from '../paths/paths';
import { byRegion } from '../world/countries';

const cash = (sim: Sim, m: ReturnType<typeof week>) => formatMoney(m, { date: sim.state.day });

/** The guest's follow-up, once, the step after the party. */
export function partyGuestCard(sim: Sim): Card | undefined {
  const d = depthState(sim);
  const pending = d.pendingGuest;
  if (!pending) return undefined;
  d.pendingGuest = undefined;
  const npc = sim.state.npcs[pending.npcId];
  if (!npc) return undefined;
  const who = `${npc.firstName} ${npc.surname}${npc.occupation ? `, ${npc.occupation}` : ''}`;
  const card = (title: string, body: string, choices: Card['choices']) => {
    const c = systemCard(sim, 'party_guest', { title, body, category: 'leisure', interrupt: 'people', choices, significance: 2 });
    c.roles = { guest: npc.id, kind: `${pending.kind}:${pending.tier}` };
    return c;
  };
  if (pending.kind === 'attended') {
    return card('A word at the bar', `${who} corners you near the coats. They need something, and they are not subtle about it.`, [
      { id: 'do_favour', label: 'Promise a favour', hint: 'Make a call for them. They will owe you.', tags: ['+Favour owed', '+Clout', '-1 week cash'] },
      { id: 'collect_dirt', label: 'Remember every word', hint: 'They said too much. That is worth something.', tags: ['+Leverage', 'Grudge risk'] },
      { id: 'let_loose', label: 'Stay till sunrise', hint: 'The best night in years, and phones everywhere.', tags: ['+Happiness', '+Clout', 'Leak risk'] },
    ]);
  }
  if (pending.tier === 'underworld') {
    return card('Two crews, one bar', `${who} and a face from a rival firm are at opposite ends of your bar. The music is not loud enough.`, [
      { id: 'broker_peace', label: 'Broker a truce', hint: 'Two drinks, one handshake, everyone owes you.', tags: ['+Favour owed', '+Leverage', '+Police heat'] },
      { id: 'pick_side', label: 'Pick a side', hint: 'Back your guest in front of everyone.', tags: ['++Favour owed', 'Makes an enemy'] },
      { id: 'throw_out', label: 'Clear the room', hint: 'Lights up. Party over. Nobody bleeds.', tags: ['-Clout', '-Police heat'] },
    ]);
  }
  if (pending.tier === 'power') {
    return card('A quiet room', `${who} asks whether there is somewhere private, and who else might be in it.`, [
      { id: 'arrange', label: 'Arrange it', hint: 'Discreetly. Very discreetly.', tags: ['+Favour owed', '+Leverage', 'Leak risk'] },
      { id: 'refuse', label: 'Politely refuse', hint: 'It is your house. They will not forget the no.', tags: ['Safe', 'Grudge'] },
      { id: 'film', label: 'Arrange it, and keep a camera running', hint: 'Insurance. Also a crime.', tags: ['++Leverage', 'High leak risk'] },
    ]);
  }
  return card('Someone is filming', `${who} has a phone up, and the room has noticed.`, [
    { id: 'confiscate', label: 'Take the phone', hint: 'Awkward. Effective.', tags: ['-Clout', 'Safe'] },
    { id: 'pose', label: 'Give them a show', hint: 'If it is going online, make it good.', tags: ['+Clout', 'Leak risk'] },
    { id: 'ignore', label: 'Let it go', hint: 'Probably nothing.', tags: ['High leak risk'] },
  ]);
}

const LEAK_ODDS: Record<string, number> = { let_loose: 0.35, arrange: 0.25, film: 0.5, pose: 0.3, ignore: 0.5 };

export function resolvePartyGuest(sim: Sim, card: Card, choiceId: string): string {
  const s = sim.state;
  const npc = s.npcs[card.roles.guest ?? ''];
  const life = lifestyleState(sim);
  const d = depthState(sim);
  const rng = sim.rng.events;
  const owe = (n: number) => npc && (npc.favour = clamp(npc.favour + n, 0, 20));
  const resent = (n: number) => npc && (npc.grudge = clamp(npc.grudge + n, 0, 20));
  if (LEAK_ODDS[choiceId] !== undefined && rng.chance(LEAK_ODDS[choiceId]!)) d.pendingLeak = s.day + rng.int(45, 150);
  const name = npc?.firstName ?? 'They';
  switch (choiceId) {
    case 'do_favour':
      addMoney(sim, neg(week(sim)));
      owe(5);
      life.clout = clamp(life.clout + 2, 0, 100);
      return `You make the call. ${name} sends a case of something expensive and the words "I owe you".`;
    case 'collect_dirt':
      life.blackmail = clamp(life.blackmail + 8, 0, 100);
      if (rng.chance(0.2)) {
        resent(4);
        return `You bank every word. ${name} works out what you are doing, and goes cold.`;
      }
      return 'You bank every word. Some of it will be useful.';
    case 'let_loose':
      s.player.happiness = clamp(s.player.happiness + 5, 0, 100);
      life.clout = clamp(life.clout + 4, 0, 100);
      return 'Sunrise over the river and somebody’s shoes in the fountain. You do not remember the photographs.';
    case 'broker_peace':
      owe(6);
      life.blackmail = clamp(life.blackmail + 5, 0, 100);
      paths(sim).crime.heat = clamp(paths(sim).crime.heat + 3, 0, 100);
      return 'A handshake in the kitchen. Two firms owe you, and the police hear about the meeting.';
    case 'pick_side':
      owe(10);
      s.player.flags.push('party_enemy');
      return `You stand with ${name}. The other man finishes his drink slowly and leaves without a word.`;
    case 'throw_out':
      life.clout = clamp(life.clout - 2, 0, 100);
      paths(sim).crime.heat = clamp(paths(sim).crime.heat - 5, 0, 100);
      return 'Lights up at one. The talk is that you lost your nerve; the police talk about nothing.';
    case 'arrange':
      owe(8);
      life.blackmail = clamp(life.blackmail + 10, 0, 100);
      return `A key, a corridor, a closed door. ${name} owes you more than they can say in public.`;
    case 'refuse':
      resent(3);
      return `${name} smiles the smile of someone keeping a list.`;
    case 'film':
      owe(6);
      life.blackmail = clamp(life.blackmail + 20, 0, 100);
      return 'The camera runs all night. You now own a very dangerous memory card.';
    case 'confiscate':
      life.clout = clamp(life.clout - 1, 0, 100);
      return 'You hold out your hand. The phone goes in the bowl, the room exhales.';
    case 'pose':
      life.clout = clamp(life.clout + 4, 0, 100);
      if (s.player.paths.fame.active) s.player.paths.fame.clout = clamp((s.player.paths.fame.clout ?? 0) + 3, 0, 100);
      return 'You give them the best thirty seconds of the night.';
    default:
      return 'You let it go.';
  }
}

/** A recording from a past party surfaces. */
export function partyLeakCard(sim: Sim): Card | undefined {
  const d = sim.state.depth;
  if (d?.pendingLeak === undefined || sim.state.day < d.pendingLeak) return undefined;
  d.pendingLeak = undefined;
  const price = multiply(week(sim), 10);
  return systemCard(sim, 'party_leak', {
    title: 'The tape from that night',
    body: 'A gossip site has footage from one of your parties and wants a comment by six.',
    category: 'leisure',
    interrupt: 'danger',
    significance: 3,
    choices: [
      { id: 'pay_off', label: 'Buy it back', hint: `About ${cash(sim, price)}, and a favour called in.`, tags: ['-Cash', '-Leverage', 'Buried'] },
      { id: 'get_ahead', label: 'Get ahead of it', hint: 'Post it yourself with a joke.', tags: ['-Reputation', '+Clout'] },
      { id: 'deny', label: 'Deny everything', hint: 'It might be someone else. Might.', tags: ['Coin flip', 'Big fall if caught'] },
    ],
  });
}

export function resolvePartyLeak(sim: Sim, choiceId: string): string {
  const s = sim.state;
  const life = lifestyleState(sim);
  const fame = s.player.paths.fame;
  if (choiceId === 'pay_off') {
    const price = multiply(week(sim), 10);
    addMoney(sim, neg(s.player.money.units >= price.units ? price : s.player.money));
    life.blackmail = clamp(life.blackmail - 10, 0, 100);
    return 'Money changes hands in a car park. The footage is "lost in a server migration".';
  }
  if (choiceId === 'get_ahead') {
    if (fame.active) {
      fame.reputation = clamp((fame.reputation ?? 50) - 3, 0, 100);
      fame.clout = clamp((fame.clout ?? 0) + 5, 0, 100);
    } else s.player.happiness = clamp(s.player.happiness - 3, 0, 100);
    return 'You post it first, with a caption. It is a story for a day instead of a week.';
  }
  if (sim.rng.events.chance(0.5)) return 'You deny it. The site cannot stand the story up, and it dies.';
  s.player.flags.push('leaked_tape');
  if (fame.active) fame.reputation = clamp((fame.reputation ?? 50) - 8, 0, 100);
  s.player.happiness = clamp(s.player.happiness - 5, 0, 100);
  log(sim, { kind: 'event', title: 'Caught lying about a tape', text: 'Denied the party footage; a second angle surfaced.', significance: 3, eventId: 'party_leak_denied' });
  return 'You deny it. A second angle appears by morning. Now the story is the lie.';
}

/** Heavy washing brings the tax office. */
export function auditCard(sim: Sim): Card | undefined {
  const life = sim.state.lifestyle;
  if (!life || (life.scrutiny ?? 0) < 60 || !cooled(sim, 'stash_audit', 180)) return undefined;
  mark(sim, 'stash_audit');
  const taxman = byRegion(sim.state.region, { us: 'The IRS', uk: 'HMRC', de: 'The Finanzamt' });
  const bill = multiply(week(sim), Math.round((life.scrutiny ?? 60) / 2));
  return systemCard(sim, 'stash_audit', {
    title: `${taxman} want the books`,
    body: `A letter, then a phone call. They have questions about where your money came from. Scrutiny ${Math.round(life.scrutiny ?? 0)}/100.`,
    category: 'money',
    interrupt: 'money',
    significance: 3,
    choices: [
      { id: 'settle', label: 'Settle quietly', hint: `Pay about ${cash(sim, bill)} and make it go away.`, tags: ['-Cash', '--Scrutiny'] },
      { id: 'lawyer_up', label: 'Lawyer up', hint: 'A tax barrister and a long letter. Usually works.', tags: ['-Cash', '60% clear', 'Else +Police heat'] },
      { id: 'move_offshore', label: 'Move it offshore', hint: 'Out of reach before they look harder.', tags: ['-Scrutiny', '+Police heat', 'Leak risk'] },
    ],
  });
}

export function resolveAudit(sim: Sim, choiceId: string): string {
  const s = sim.state;
  const life = lifestyleState(sim);
  const crime = paths(sim).crime;
  const scrutiny = life.scrutiny ?? 0;
  if (choiceId === 'settle') {
    const bill = multiply(week(sim), Math.round(scrutiny / 2));
    addMoney(sim, neg(s.player.money.units >= bill.units ? bill : s.player.money));
    life.scrutiny = Math.max(0, scrutiny - 45);
    return `You settle. ${cash(sim, bill)} and a signature, and the file is closed.`;
  }
  if (choiceId === 'lawyer_up') {
    addMoney(sim, neg(multiply(week(sim), 6)));
    if (sim.rng.events.chance(0.6)) {
      life.scrutiny = Math.max(0, scrutiny - 30);
      return 'Forty pages on the meaning of "income". They withdraw.';
    }
    crime.heat = clamp(crime.heat + 15, 0, 100);
    return 'The barrister is brilliant and the facts are not. The file goes to the fraud team.';
  }
  life.scrutiny = Math.max(0, scrutiny - 20);
  crime.heat = clamp(crime.heat + 5, 0, 100);
  if (sim.rng.events.chance(0.2)) depthState(sim).pendingLeak = s.day + 60;
  return 'A wire to a bank with a brass plate. Out of reach, and on somebody’s list.';
}
