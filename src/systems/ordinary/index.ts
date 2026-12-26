/**
 * Ordinary life: what can happen to anybody with a job and a front door. Every chapter reads and changes the same
 * world as the careers do: the courts, the police files, the family, the boss, the bank.
 */
import type { Card } from '../../engine/state';
import type { Money } from '../../engine/money';
import type { Sim } from '../../engine/sim';
import { registerActionHandler, resolveAction } from '../../engine/actions';
import { inPrison } from '../../paths/paths';
import { adoption } from './adoption';
import { claims, suits } from './claims';
import { cult } from './cult';
import { driving } from './driving';
import { elders } from './elders';
import { hustles } from './hustles';
import { jury } from './jury';
import { ORDINARY_CARD, ordOf, rngOf, shuffled, type Chapter, type Told, type Topic, type TopicId } from './kit';
import { look } from './look';
import { kin } from './kin';
import { emergency } from './emergency';
import { inlaws } from './inlaws';
import { stash } from './stash';
import { lives } from './lives';
import { luck } from './luck';
import { debt, relatives } from './money';
import { protection } from './protection';
import { secrets } from './secrets';
import { talk } from './talk';
import { street } from './street';
import { victim } from './victim';
import type { OrdinaryState } from './types';
import { work } from './work';

export { ORDINARY_CARD, type Deed, type Topic, type TopicId } from './kit';

const CHAPTERS: readonly Chapter[] = [claims, suits, victim, jury, protection, work, hustles, driving, debt, luck, relatives, kin, elders, secrets, adoption, street, look, cult, talk, lives, inlaws, stash, emergency];
const BY_ID = new Map<string, Chapter>(CHAPTERS.map((c) => [c.id, c]));
/** Something out of nowhere at most this often, so a life is not one thing after another. */
const BREATHER = 75;

/** Debts, takings and bonds are in the money of the country you live in, and go with you when you leave it. */
function changeMoney(sim: Sim, o: OrdinaryState): void {
  const cur = sim.state.player.money.currency;
  const at = (m: Money): Money => (m.currency === cur ? m : sim.economy.convert(m, cur, sim.state.day));
  if (o.hustle) { o.hustle.earned = at(o.hustle.earned); o.hustle.hidden = at(o.hustle.hidden); }
  for (const l of o.lent) { l.amount = at(l.amount); l.left = at(l.left); }
  for (const c of o.crimes) c.loss = at(c.loss);
  if (o.shark) o.shark.owed = at(o.shark.owed);
  if (o.cult) o.cult.given = at(o.cult.given);
  if (o.bonds) o.bonds = at(o.bonds);
  if (o.tin) o.tin = at(o.tin);
  if (o.found?.money) o.found.money = at(o.found.money);
}

export function ordinaryMonthly(sim: Sim): Card[] {
  if (sim.state.ended) return [];
  const o = ordOf(sim);
  changeMoney(sim, o);
  o.months++;
  const cards: Card[] = [];
  const locked = inPrison(sim);
  for (const c of CHAPTERS) {
    // Debts, parents and courts do not stop for a prison sentence; Thursdays and market stalls do.
    if (locked && !['claims', 'victim', 'debt', 'cult', 'tattoos'].includes(c.id)) continue;
    const card = c.month?.(sim);
    if (card) cards.push(card);
  }
  const quiet = o.lastChance === undefined || sim.state.day - o.lastChance >= BREATHER;
  if (!locked && quiet && !cards.length && !sim.state.queue.some((q) => q.choices.length && !q.outcome)) {
    for (const c of shuffled(rngOf(sim, 'order'), CHAPTERS.filter((x) => x.chance))) {
      const card = c.chance!(sim);
      if (!card) continue;
      cards.push(card);
      o.lastChance = sim.state.day;
      break;
    }
  }
  o.seen = sim.state.day;
  return cards;
}

const split = (id: string): [string, string, string] => { const [topic = '', what = '', ...rest] = id.split(':'); return [topic, what, rest.join(':')]; };

/** What a page shows. Only looks. */
export const topicOf = (sim: Sim, id: TopicId): Topic | undefined => (sim.state.ended ? undefined : BY_ID.get(id)?.topic(sim));

/** Do something listed on a page. Returns what happened. */
function doOrdinaryDirect(sim: Sim, deedId: string): string {
  const [topic, what, arg] = split(deedId);
  const chapter = BY_ID.get(topic);
  const listed = chapter?.topic(sim)?.deeds.find((d) => d.id === deedId);
  if (!chapter?.act || !listed) return 'Not now.';
  if (listed.reason) return listed.reason;
  return chapter.act(sim, what, arg);
}

registerActionHandler('life', 'ordinary_choice', (sim, request) => {
  const deedId = String(request.inputs.deedId ?? '');
  const [topic] = split(deedId);
  const listed = BY_ID.get(topic)?.topic(sim)?.deeds.find((deed) => deed.id === deedId);
  if (!listed || listed.reason) return { ok: false, outcome: 'blocked', text: listed?.reason ?? 'Not now.' };
  const text = doOrdinaryDirect(sim, deedId);
  return { ok: true, outcome: 'resolved', text, inbox: { title: 'Life choice', text, tone: 'neutral', importance: 2 } };
});

/** Ordinary page choices use the same action record and Inbox as story cards and path decisions. */
export function doOrdinary(sim: Sim, deedId: string): string {
  const result = resolveAction(sim, {
    system: 'life', kind: 'ordinary_choice', actor: { type: 'player' }, origin: 'player_choice',
    inputs: { deedId }, stream: 'events',
  });
  return result.outcome?.text ?? '';
}

export function resolveOrdinary(sim: Sim, card: Card, choiceId: string): Told {
  const [topic, what] = split(card.eventId.slice(ORDINARY_CARD.length));
  return BY_ID.get(topic)?.answer?.(sim, what, choiceId, card) ?? { text: '' };
}
