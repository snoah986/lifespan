/**
 * Bases with character. Each base the player can live in (systems/travel.ts) has a small monthly pull and its own
 * kind of trouble:
 *
 * - London: the press is close and the tax office closer. A tabloid at the bins, or an old friend's pitch.
 * - New York / US metros: bigger rooms and federal attention. A subpoena for someone you know.
 * - Dubai: tax-free luxury, gold visas and partners with connections. A royal-adjacent deal.
 * - Marbella: the marina full of familiar faces. An old acquaintance with a favour to ask.
 * - Non-extradition bolt-hole: safety at a price that keeps rising, and long empty afternoons.
 *
 * Pure: rolls use the `events` stream.
 */
import { log, systemCard } from '../engine/events';
import { formatMoney, multiply, neg } from '../engine/money';
import { addMoney, clamp, playerAge, type Sim } from '../engine/sim';
import type { Card, HubId } from '../engine/state';
import { beatRoll, cooled, mark, week } from '../engine/depthState';
import { lifestyleState } from './lifestyle';
import { travelState } from './travel';
import { paths } from '../paths/paths';

/** What living there does, month by month, in tags. */
export const HUB_PERKS: Record<HubId, string[]> = {
  london: ['Full tax', '+Press attention', 'Home turf'],
  new_york: ['Bigger deals', '+Fame clout', 'Federal attention'],
  berlin: ['Heavy tax', 'Cheap rent', 'Registration rules'],
  dubai: ['No income tax', '+Clout', 'Luxury costs'],
  marbella: ['+Underworld contacts', 'Extradition treaty', 'Expat sun'],
  safe_haven: ['No extradition', '-Police heat', '-Happiness'],
};

/** Monthly pull of the base (small, steady, honest). */
export function tickBase(sim: Sim): void {
  if (playerAge(sim) < 18 || !sim.state.travel) return;
  const s = sim.state;
  const hub = travelState(sim).hub;
  const fame = s.player.paths.fame;
  const crime = paths(sim).crime;
  switch (hub) {
    case 'london':
      if (fame.active) fame.heat = clamp(fame.heat + 1, 0, 100);
      break;
    case 'new_york':
      if (fame.active) fame.clout = clamp((fame.clout ?? 0) + 1, 0, 100);
      break;
    case 'dubai':
      lifestyleState(sim).clout = clamp(lifestyleState(sim).clout + 1, 0, 100);
      addMoney(sim, neg(multiply(week(sim), 0.5)));
      break;
    case 'marbella':
      if (crime.active) lifestyleState(sim).blackmail = clamp(lifestyleState(sim).blackmail + 1, 0, 100);
      break;
    case 'safe_haven':
      s.player.happiness = clamp(s.player.happiness - 1, 0, 100);
      crime.heat = clamp(crime.heat - 2, 0, 100);
      break;
  }
}

/** One base-specific event now and then. */
export function baseCard(sim: Sim): Card | undefined {
  if (playerAge(sim) < 21 || !sim.state.travel || !cooled(sim, 'base_event', 365) || !beatRoll(sim, 'base', 0.12)) return undefined;
  const s = sim.state;
  const hub = travelState(sim).hub;
  const fame = s.player.paths.fame;
  const card = (kind: string, title: string, body: string, choices: Card['choices']): Card => {
    mark(sim, 'base_event');
    return systemCard(sim, 'base_event', { title, body, category: 'money', interrupt: 'people', choices, significance: 2 });
  };
  const w = (n: number) => formatMoney(multiply(week(sim), n), { date: s.day });
  switch (hub) {
    case 'london':
      if (fame.active && fame.rank >= 1)
        return card('london', 'A tabloid at the bins', 'A reporter has been through your rubbish and found a letter you would rather they had not.', [
          { id: 'injunction', label: 'Get an injunction', hint: `About ${w(8)} in legal fees.`, tags: ['-Cash', '-Press heat'] },
          { id: 'feed_story', label: 'Give them a better story', hint: 'A small truth to bury a bigger one.', tags: ['+Clout', '-Privacy'] },
          { id: 'ignore', label: 'Ignore it', hint: 'Tomorrow it wraps chips.', tags: ['-Reputation'] },
        ]);
      return card('london', 'An old friend’s pitch', 'A schoolfriend has a business plan, a spreadsheet and your phone number.', [
        { id: 'back_friend', label: 'Put some money in', hint: `${w(5)}. Friendship pricing.`, tags: ['-Cash', '40% doubles', '+Friendship'] },
        { id: 'advise', label: 'Give advice, not money', hint: 'An evening of your time.', tags: ['+Friendship', 'Free'] },
        { id: 'decline', label: 'Decline', hint: 'Kindly.', tags: ['-Friendship'] },
      ]);
    case 'new_york':
      return card('new_york', 'A federal subpoena', 'Someone you have done business with is under investigation, and the prosecutors would like a word.', [
        { id: 'cooperate', label: 'Cooperate', hint: 'Tell them what you know.', tags: ['-Police heat', 'Makes an enemy'] },
        { id: 'lawyer', label: 'Send your lawyer', hint: `${w(6)}, and nothing on the record.`, tags: ['-Cash', 'Safe'] },
        { id: 'stonewall', label: 'Stonewall', hint: 'Plead the Fifth, figuratively.', tags: ['+Police heat', 'Loyalty'] },
      ]);
    case 'dubai':
      return card('dubai', 'A connected partner', 'A man with a royal cousin and a falcon on his sleeve proposes a joint venture over dinner.', [
        { id: 'partner', label: 'Shake on it', hint: `${w(20)} in, on trust.`, tags: ['-Cash', '55% pays 2x', 'Political risk'] },
        { id: 'gift', label: 'Send a generous gift', hint: `${w(4)}. Doors stay open.`, tags: ['-Cash', '+Clout'] },
        { id: 'decline', label: 'Decline gracefully', hint: 'Nothing ventured.', tags: ['Safe'] },
      ]);
    case 'marbella':
      return card('marbella', 'A face from the marina', 'Someone you half-know from the old days needs a car, a flat and no questions for a fortnight.', [
        { id: 'help', label: 'Help them out', hint: 'They will remember.', tags: ['+Leverage', '+Police heat'] },
        { id: 'refuse', label: 'Refuse', hint: 'Not your problem.', tags: ['Safe', 'Grudge risk'] },
        { id: 'tip_off', label: 'Tip off the Guardia Civil', hint: 'A phone call from a payphone.', tags: ['-Police heat', 'Dangerous enemy'] },
      ]);
    case 'safe_haven':
      return card('safe_haven', 'The minister’s fee', 'The man who guarantees nobody signs an extradition request wants more this year.', [
        { id: 'pay', label: 'Pay it', hint: `${w(15)}.`, tags: ['-Cash', 'Stay safe'] },
        { id: 'haggle', label: 'Haggle', hint: 'Everything is negotiable. Almost.', tags: ['Coin flip', 'Heat risk'] },
        { id: 'refuse', label: 'Refuse', hint: 'Call the bluff.', tags: ['+Police heat', 'Saves cash'] },
      ]);
  }
}

export function resolveBaseChoice(sim: Sim, choiceId: string): string {
  const s = sim.state;
  const rng = sim.rng.events;
  const fame = s.player.paths.fame;
  const crime = paths(sim).crime;
  const life = lifestyleState(sim);
  const pay = (n: number) => addMoney(sim, neg(s.player.money.units >= multiply(week(sim), n).units ? multiply(week(sim), n) : s.player.money));
  switch (choiceId) {
    case 'injunction':
      pay(8);
      fame.heat = clamp(fame.heat - 10, 0, 100);
      return 'A judge in chambers, a gagging order, a story that never runs.';
    case 'feed_story':
      fame.clout = clamp((fame.clout ?? 0) + 4, 0, 100);
      return 'You hand them something small and true. They take it and forget the letter.';
    case 'ignore':
      if (fame.active) fame.reputation = clamp((fame.reputation ?? 50) - 3, 0, 100);
      return 'Page seven, Thursday. It stings for a week.';
    case 'back_friend':
      pay(5);
      if (rng.chance(0.4)) {
        addMoney(sim, multiply(week(sim), 10));
        return 'It works. The café becomes three cafés and your money comes back doubled.';
      }
      return 'It does not work. The friendship survives, mostly.';
    case 'advise':
      s.player.happiness = clamp(s.player.happiness + 2, 0, 100);
      return 'A long dinner and a better spreadsheet. They thank you for years.';
    case 'decline':
      return 'You say no, kindly. Some evenings are quieter after that.';
    case 'cooperate':
      crime.heat = clamp(crime.heat - 10, 0, 100);
      s.player.flags.push('federal_witness');
      return 'Two hours in a room with bad coffee. Your name moves from one list to another.';
    case 'lawyer':
      pay(6);
      return 'Your lawyer attends. You do not. Nothing is said that anyone can use.';
    case 'stonewall':
      crime.heat = clamp(crime.heat + 10, 0, 100);
      return 'You say nothing. The friend is grateful; the prosecutors write your name down.';
    case 'partner':
      pay(20);
      if (rng.chance(0.55)) {
        addMoney(sim, multiply(week(sim), 40));
        log(sim, { kind: 'event', title: 'A Gulf partnership pays', text: 'A joint venture with a connected partner doubled.', significance: 3, eventId: 'base_dubai_partner' });
        return 'The venture wins a government contract. Your money comes back doubled, with a falcon-shaped paperweight.';
      }
      return 'The cousin falls out of favour. So does the venture, and so does your money.';
    case 'gift':
      pay(4);
      life.clout = clamp(life.clout + 5, 0, 100);
      return 'A watch in a velvet box. Invitations follow.';
    case 'help':
      life.blackmail = clamp(life.blackmail + 8, 0, 100);
      crime.heat = clamp(crime.heat + 6, 0, 100);
      return 'A key, a car, a fortnight. They leave a thank-you that is also a threat.';
    case 'refuse':
      if (rng.chance(0.3)) s.player.flags.push('marina_grudge');
      crime.heat = clamp(crime.heat + (s.travel?.hub === 'safe_haven' ? 15 : 0), 0, 100);
      return s.travel?.hub === 'safe_haven' ? 'You refuse. The minister stops returning calls, and a file in another country moves up a pile.' : 'You say no. They shrug in a way you do not like.';
    case 'tip_off':
      crime.heat = clamp(crime.heat - 8, 0, 100);
      s.player.flags.push('marina_informer');
      return 'A payphone, a short call. A week later the marina is very quiet, and someone is asking who talked.';
    case 'pay':
      pay(15);
      return 'You pay. The minister sends a fruit basket.';
    case 'haggle':
      if (rng.chance(0.5)) {
        pay(8);
        return 'Half the fee and a handshake. Everyone saves face.';
      }
      crime.heat = clamp(crime.heat + 8, 0, 100);
      pay(15);
      return 'He takes offence, then the full fee, and leaks your address to someone curious.';
  }
  return '';
}
