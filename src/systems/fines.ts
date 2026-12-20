/**
 * Court fines with a due date that actually resolves (playtest A-PT-03): one payment window, then paid,
 * or missed with a consequence. Saves without `fines` load with an empty list (engine/state.ts migration).
 */
import { yearOfDay } from '../engine/calendar';
import { log, systemCard } from '../engine/events';
import { sub, money, type Money } from '../engine/money';
import { clamp, type Sim } from '../engine/sim';
import type { Card, FineRecord } from '../engine/state';

export const FINE_DAYS = 28;

/** Add a fine to the player's ledger. Returns the record. */
export function addFine(sim: Sim, amount: Money, opts: { reason: string; days?: number; youth?: boolean } = { reason: 'Fine' }): FineRecord {
  const s = sim.state;
  const list = (s.fines ??= []);
  const record: FineRecord = {
    id: `fine_${s.nextId++}`,
    amount,
    dueDay: s.day + (opts.days ?? FINE_DAYS),
    reason: opts.reason,
    status: 'due',
    ...(opts.youth ? { youth: true } : {}),
  };
  list.push(record);
  return record;
}

export function openFines(sim: Sim): FineRecord[] {
  return (sim.state.fines ?? []).filter((f) => f.status === 'due');
}

/** Resolve fines whose due day has come: pay in full if the money is there, otherwise missed with costs and heat. */
export function tickFines(sim: Sim): Card[] {
  const s = sim.state;
  const cards: Card[] = [];
  for (const fine of s.fines ?? []) {
    if (fine.status !== 'due' || s.day < fine.dueDay) continue;
    if (s.player.money.units >= fine.amount.units) {
      s.player.money = sub(s.player.money, fine.amount);
      fine.status = 'paid';
      fine.resolvedDay = s.day;
      log(sim, { kind: 'system', title: 'Fine paid', text: `${fine.reason}: ${fine.amount.units} in the smallest unit paid on the due date.`, significance: 1, eventId: 'fine_paid' });
      continue;
    }
    fine.status = 'missed';
    fine.resolvedDay = s.day;
    // A missed fine adds costs and brings the court's attention back.
    const costs = money(fine.amount.currency, fine.amount.units / 4n + 1n);
    fine.amount = { currency: fine.amount.currency, units: fine.amount.units + costs.units };
    const crime = s.player.paths.crime;
    crime.heat = clamp((crime.heat ?? 0) + 10, 0, 100);
    s.player.stress = clamp(s.player.stress + 6, 0, 100);
    log(sim, { kind: 'system', title: 'Fine missed', text: `${fine.reason} was not paid by the due date. Costs are added and the court is told.`, significance: 3, eventId: 'fine_missed' });
    cards.push(systemCard(sim, 'fine_missed', {
      title: 'A fine goes unpaid',
      body: `The ${fine.reason.toLowerCase()} was due ${yearOfDay(s.day)} and the money was not there. The court adds costs, the total rises, and a note goes to the police file.`,
      category: 'money',
      interrupt: 'money',
      significance: 3,
    }));
  }
  return cards;
}
