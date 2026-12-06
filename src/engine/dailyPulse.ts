/**
 * The daily pulse: small modern-life beats (a cancelled train, a refund, a text at 2am) that fire on every
 * monthly tick, separate from the main event scheduler.
 *
 * - Only `category: daily` events fire here, and the main scheduler never picks them (events.ts).
 * - Every roll, role cast and text pick runs on a fresh RNG set seeded from the save seed and the month, so the
 *   pulse can never shift a gameplay roll on the core streams. Two lives with the same seed, one with the pulse and
 *   one without, roll identically everywhere else.
 * - Choice-less beats go straight to the activity log. At most one beat a month becomes a small choice card, and only
 *   when the queue is quiet, so dilemmas never bury crisis cards.
 */
import { createRngSet } from './rng';
import { castRoles, cardFromEvent, isEligible } from './events';
import type { EventDef } from './eventTypes';
import type { Card } from './state';
import type { Sim } from './sim';

/** Flavour beats per month: 1–3. */
const MIN_BEATS = 1;
const EXTRA_BEATS = 2;
/** Chance a month also offers a micro-dilemma card. */
const DILEMMA_CHANCE = 0.3;
/** No dilemma card while this many cards already wait. */
const QUIET_QUEUE = 2;

/** A view of the sim whose RNG streams are private to one pulse key. Same state, content and economy. */
export function pulseSim(sim: Sim, key: string): Sim {
  return { ...sim, rng: createRngSet(`${sim.state.seed}:pulse:${key}`) };
}

export function dailyEvents(sim: Sim): EventDef[] {
  return [...sim.content.events.values()].filter((ev) => ev.category === 'daily');
}

/** One month of the pulse. `month` is the absolute month index (year * 12 + month). Returns at most one card. */
export function tickDailyPulse(sim: Sim, month: number): Card[] {
  const all = dailyEvents(sim);
  if (!all.length || sim.state.ended) return [];
  const ps = pulseSim(sim, String(month));
  const r = ps.rng.events;
  const eligible = all.filter((ev) => isEligible(sim, ev));
  const flavour = eligible.filter((ev) => ev.choices.length === 0);
  const dilemmas = eligible.filter((ev) => ev.choices.length > 0);

  const beats = MIN_BEATS + r.int(0, EXTRA_BEATS);
  for (let i = 0; i < beats && flavour.length; i++) {
    const ev = r.weighted(flavour.map((e) => ({ item: e, weight: e.weight })));
    flavour.splice(flavour.indexOf(ev), 1);
    const roles = castRoles(ps, ev);
    if (roles) cardFromEvent(ps, ev, roles); // logged, not queued
  }

  const cards: Card[] = [];
  if (dilemmas.length && r.chance(DILEMMA_CHANCE) && sim.state.queue.length < QUIET_QUEUE) {
    for (let attempt = 0; attempt < 3 && dilemmas.length; attempt++) {
      const ev = r.weighted(dilemmas.map((e) => ({ item: e, weight: e.weight })));
      dilemmas.splice(dilemmas.indexOf(ev), 1);
      const roles = castRoles(ps, ev);
      if (!roles) continue;
      const card = cardFromEvent(ps, ev, roles);
      if (card.choices.length) cards.push({ ...card, interrupt: 'none' });
      break;
    }
  }
  return cards;
}
