/**
 * Lasting harm from street violence. This is a small extension of the ordinary health system: it
 * records serious injuries without trying to recreate a hospital or describe violence graphically.
 * Older saves have no `streets.lastingInjuries` field and continue to load as before.
 */
import type { ActionOutcome } from '../contracts/actions';
import { registerActionHandler, resolveAction, type QueuedRequest } from '../engine/actions';
import { createRng } from '../engine/rng';
import { clamp, type Sim } from '../engine/sim';
import { systemCard } from '../engine/events';
import type { Card } from '../engine/state';
import type { LastingStreetInjury } from '../world/streetState';
import { byRegion } from '../world/countries';
import { ensureStreets } from '../world/streets';

export type CaughtLackingResult = 'clear' | 'hurt' | 'badly_hurt';

/** The one consequence entry point used by the abstract resolver and the future playable scene. */
export function resolveCaughtLacking(sim: Sim, result: CaughtLackingResult): string {
  const state = sim.state;
  const player = state.player;
  const street = ensureStreets(sim)?.st;
  if (result === 'clear') {
    if (street) street.wary = clamp(street.wary + 2, 0, 100);
    return 'You get clear and reach a lit shop. Your hands stop shaking before the person behind the counter asks if you want anything.';
  }

  player.health = clamp(player.health - (result === 'hurt' ? 12 : 31), 1, 100);
  player.stress = clamp(player.stress + (result === 'hurt' ? 8 : 20), 0, 100);
  if (result === 'hurt') {
    return 'You make it home sore and shaken. The walk is slower than usual, and you sleep badly.';
  }

  if (!street) return 'The hospital keeps you in overnight. There is a follow-up appointment, and for a while the stairs are enough.';
  street.lastingInjuries ??= [];
  // Use a separate saved-seed roll. A text change or another system's roll cannot change this outcome.
  const sequence = street.lastingInjuries.length + 1;
  const rng = createRng(`${state.seed}:street-injury:${state.day}:${sequence}`, 'health');
  const roll = rng.int(1, 100);
  // A stoma is intentionally rare: a one-in-a-hundred modelled outcome of serious harm, not an incidence claim.
  const kind: LastingStreetInjury['kind'] = roll === 1
    ? 'stoma'
    : roll <= byRegion(state.region, { uk: 34, us: 42, de: 34 })
      ? 'limited_breathing'
      : 'ongoing_pain';
  const injury: LastingStreetInjury = {
    id: `street_injury_${sequence}`,
    kind,
    day: state.day,
    recoveryUntilDay: state.day + 84,
    followUp: 'due',
  };
  street.lastingInjuries.push(injury);
  if (!player.flags.includes(`street_injury:${injury.id}`)) player.flags.push(`street_injury:${injury.id}`);
  return kind === 'stoma'
    ? 'You spend a long time in hospital. Your body needs a different kind of care now, and the nurse explains it plainly. Work and sport are off for a while.'
    : kind === 'limited_breathing'
      ? 'You spend a long time in hospital. The injury has left your breathing weaker than it was. Work and sport are off while you recover.'
      : 'You spend a long time in hospital. The wound closes, but the pain may stay. Work and sport are off while you recover.';
}

export function lastingStreetInjuries(sim: Pick<Sim, 'state'>): LastingStreetInjury[] {
  return sim.state.streets?.lastingInjuries ?? [];
}

/** Remaining days when a serious injury still rules out work and sport. */
export function streetRecoveryDays(sim: Pick<Sim, 'state'>): number {
  const day = sim.state.day;
  return Math.max(0, ...(sim.state.streets?.lastingInjuries ?? []).map((injury) => injury.recoveryUntilDay - day));
}

export const streetInjuryStopsWork = (sim: Pick<Sim, 'state'>): boolean => streetRecoveryDays(sim) > 0;
export const streetInjuryStopsSport = streetInjuryStopsWork;

export function injuryFollowUpCard(sim: Sim, injury: LastingStreetInjury): Card {
  const body = injury.kind === 'stoma'
    ? 'The clinic wants to check how you are getting on. They can answer practical questions, or you can put it off.'
    : injury.kind === 'limited_breathing'
      ? 'The clinic wants to check your breathing and recovery. You can keep the appointment or put it off.'
      : 'The clinic wants to check the pain and how the wound is healing. You can keep the appointment or put it off.';
  const card = systemCard(sim, 'path_street_injury_followup', {
    title: 'A follow-up appointment',
    body,
    category: 'health',
    interrupt: 'people',
    significance: 3,
    choices: [
      { id: 'attend', label: 'Keep the appointment', hint: 'Get advice and a proper check.' },
      { id: 'delay', label: 'Put it off', hint: 'You are busy. The recovery may take longer.' },
    ],
  });
  card.eventId = `path_street_injury_${injury.id}`;
  return card;
}

function followUpHandler(sim: Sim, request: QueuedRequest): ActionOutcome {
  const injury = lastingStreetInjuries(sim).find((item) => item.id === String(request.inputs.injuryId ?? ''));
  const choice = String(request.inputs.choice ?? '');
  if (!injury || (choice !== 'attend' && choice !== 'delay')) {
    return { ok: false, outcome: 'injury_followup_missing', text: 'That appointment is no longer on the calendar.' };
  }
  if (injury.followUp !== 'due') {
    return { ok: false, outcome: 'injury_followup_already_resolved', text: 'That appointment has already been dealt with.' };
  }
  if (choice === 'attend') {
    injury.followUp = 'kept';
    injury.lastCheckDay = sim.state.day;
    sim.state.player.health = clamp(sim.state.player.health + 4, 1, 100);
    sim.state.player.stress = clamp(sim.state.player.stress - 3, 0, 100);
    return {
      ok: true,
      outcome: 'injury_followup_attended',
      text: 'The nurse checks the wound, answers your questions and gives you a sensible plan for getting back on your feet.',
      inbox: { title: 'Follow-up done', text: 'The clinic has checked the injury and given you a recovery plan.', tone: 'good', importance: 2 },
      tags: ['health', 'street_injury'],
    };
  }
  injury.followUp = 'missed';
  injury.recoveryUntilDay += 28;
  return {
    ok: true,
    outcome: 'injury_followup_delayed',
    text: 'You put it off. The pain is still there, and getting back to normal takes longer.',
    inbox: { title: 'Appointment missed', text: 'The clinic has not checked the injury. Your recovery window is longer.', tone: 'warning', importance: 2 },
    tags: ['health', 'street_injury'],
  };
}

registerActionHandler('crime', 'street_injury_followup', followUpHandler);

export function resolveStreetInjuryChoice(sim: Sim, card: Card, choiceId: string): string | undefined {
  const prefix = 'path_street_injury_';
  if (!card.eventId.startsWith(prefix)) return undefined;
  const injuryId = card.eventId.slice(prefix.length);
  return resolveAction(sim, {
    system: 'crime', kind: 'street_injury_followup', actor: { type: 'player' }, origin: 'story_card',
    inputs: { injuryId, choice: choiceId }, stream: 'health',
    refs: { places: [sim.state.player.neighbourhood] },
  }).outcome?.text ?? '';
}
