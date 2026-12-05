/**
 * The Crime tab's "current state and next step": one glance at the cash split, police heat and raid risk, how many
 * moves are open right now, and a single plain next step. Also sorts a list of moves into ready / not now, so the
 * panel never makes the player scroll past a column of "already acted this month".
 *
 * Pure: reads state only.
 */
import { formatDate, type Day } from '../engine/calendar';
import { syndicateMoves, syndicateRaidRisk } from './syndicate';
import type { Money } from '../engine/money';
import { playerAge, type Sim } from '../engine/sim';
import { HOT_HEAT, streetRecord, type StreetRecord } from '../engine/earlyLife';
import { crimeStatus } from './crime';
import { ACTION_COOLDOWN_DAYS, inPrison, listPathActions, type PathActionView } from './paths';

export const COOLDOWN_REASON = 'Already acted on this path this month.';

export interface CrimeBrief {
  active: boolean;
  clean: Money;
  dirty: Money;
  heat: number;
  heatLabel: string;
  heatStage: number;
  raidRisk: number;
  taskforce: boolean;
  /** Moves you can make right now, out of those shown. */
  ready: number;
  total: number;
  /** The month's move is spent: the date it comes back. */
  nextMoveDay?: Day;
  /** One line: what to do now. */
  nextStep: string;
  /** Teenage street record (risky school hustles, cautions), before the trade proper. */
  street?: StreetRecord;
}

/** Split moves into those open now and those that aren't, keeping the month-used ones out of the way. */
export function sortMoves(actions: readonly PathActionView[]): { ready: PathActionView[]; notNow: PathActionView[]; monthUsed: boolean } {
  const ready = actions.filter((a) => a.available);
  const notNow = actions.filter((a) => !a.available);
  return { ready, notNow, monthUsed: notNow.length > 0 && notNow.every((a) => a.reason === COOLDOWN_REASON) };
}

export function crimeBrief(sim: Sim): CrimeBrief {
  const s = sim.state;
  const c = s.player.paths.crime;
  const status = crimeStatus(sim);
  const moves = listPathActions(sim).filter((a) => a.path === 'crime');
  const ready = moves.filter((a) => a.available);
  const cooling = c.lastActionDay !== undefined && s.day - c.lastActionDay < ACTION_COOLDOWN_DAYS;
  const nextMoveDay = cooling ? c.lastActionDay! + ACTION_COOLDOWN_DAYS : undefined;
  const street = streetRecord(sim);
  const base = {
    active: c.active,
    clean: status.clean,
    dirty: status.dirty,
    heat: Math.round(c.heat),
    heatLabel: c.heat <= 0 ? 'Clean' : status.stage.label,
    heatStage: c.heat <= 0 ? -1 : status.stage.index,
    // A syndicate's own raid odds count too: the brief shows whichever threat is larger.
    raidRisk: Math.max(status.raidRisk, syndicateRaidRisk(sim)),
    taskforce: status.taskforce,
    ready: ready.length,
    total: moves.length,
    ...(nextMoveDay !== undefined ? { nextMoveDay } : {}),
    ...(street ? { street } : {}),
  };
  return { ...base, nextStep: nextStep(sim, base, ready) };
}

function nextStep(sim: Sim, b: Omit<CrimeBrief, 'nextStep'>, ready: PathActionView[]): string {
  const s = sim.state;
  const c = s.player.paths.crime;
  const can = (id: string) => ready.some((a) => a.id === id);
  if (inPrison(sim)) return 'Inside. Your moves are in the Custody tab.';
  if (c.busy) return 'Away for now. The trade waits.';
  if (c.pendingScore) return 'A score is waiting on your call: answer the card.';
  if (!b.active) {
    if (playerAge(sim) < 16 && b.heat >= HOT_HEAT) return 'Too hot. Lie low, keep to school, let it cool.';
    if (b.street?.cautions) return 'One caution already. Another job risks a charge, not a warning.';
    return can('crime_join') ? 'Not in the life. One small job starts it, and starts the heat.' : 'Not in the life.';
  }
  if (b.heatStage >= 2 || b.taskforce) return can('crime_lie_low') ? 'Raids are coming. Lie low before anything else.' : 'Raids are coming. Keep the stash small and the phones clean.';
  if (b.nextMoveDay !== undefined) return `Month used. Next move ${formatDate(b.nextMoveDay, s.region)}.`;
  if (b.dirty.units > 0n && b.dirty.units > b.clean.units && can('crime_launder')) return 'Too much dirty cash. Wash some before a raid takes it.';
  if (b.dirty.units > 0n && b.dirty.units > b.clean.units && can('crime_buy_front')) return 'Dirty cash is piling up. Buy a front to wash it.';
  if (can('crime_big_score') && (c.prep ? Object.values(c.prep).reduce((n, v) => n + (v ?? 0), 0) : 0) >= 6) return 'Prep is in place. Run the big score.';
  const syn = s.syndicate;
  if (syn) {
    const orders = syndicateMoves(sim);
    const open = (id: string) => orders.some((m) => m.id === id && !m.reason);
    if (syn.informants > 0 && open('hunt')) return 'Someone inside your syndicate is talking. Find the informant before the raid.';
    if (orders.some((m) => !m.reason)) return `${syn.name.replace(/^the /, 'The ')} has orders open this month: see the syndicate below the rooms.`;
  }
  const first = ready.find((a) => a.group === undefined || a.group === '') ?? ready[0];
  return first ? `${ready.length} move${ready.length === 1 ? '' : 's'} open. Start with: ${first.label}.` : 'Nothing open right now.';
}
