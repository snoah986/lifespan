/** Shared injury, admission and recovery records for player incidents and named NPCs. */
import { addCorrespondence, correspondenceKind } from '../engine/desk';
import { log } from '../engine/events';
import { addMoney, clamp, type Sim } from '../engine/sim';
import { formatMoney, multiply, neg, money } from '../engine/money';
import type { MedicalEpisode, MedicalState } from '../engine/state';

function stateOf(sim: Sim): MedicalState {
  return (sim.state.medical ??= { episodes: [] });
}

/** Records an injury once, applies its immediate health effect, and admits severe cases. */
export function recordInjury(
  sim: Sim,
  personId: string,
  label: string,
  severity: 1 | 2 | 3,
  days = 30 * severity,
  sourceCaseId?: string,
): MedicalEpisode {
  const person = personId === sim.state.player.id ? sim.state.player : sim.state.npcs[personId];
  if (!person) throw new Error(`Cannot record an injury for unknown person ${personId}`);
  const id = `medical-${sim.state.nextId++}`;
  const untilDay = sim.state.day + Math.max(1, days);
  const episode: MedicalEpisode = {
    id,
    personId,
    label,
    severity,
    openedDay: sim.state.day,
    untilDay,
    status: severity === 3 ? 'admitted' : 'recovering',
    ...(severity === 3 ? { dischargeDay: sim.state.day + 3 } : {}),
    ...(sourceCaseId ? { sourceCaseId } : {}),
  };
  stateOf(sim).episodes.push(episode);
  person.health = clamp(person.health - severity * 8, 0, 100);

  if (personId === sim.state.player.id) {
    const vice = (sim.state.vice ??= { addiction: 0, paranoia: 0, injuries: [], failedTests: 0, rehabLeaks: 0 });
    vice.injuries.push({ id: `injury-${sim.state.nextId++}`, medicalId: id, label, untilDay, severity });
  }

  if (severity === 3 && personId === sim.state.player.id) {
    log(sim, { kind: 'system', title: 'Taken to hospital', text: `${sim.state.player.firstName} is admitted after ${label.toLowerCase()}. The ward expects a short stay before recovery at home.`, significance: 3, eventId: 'medical_admission' });
    addCorrespondence(sim, {
      kind: correspondenceKind(sim, 'letter'),
      sender: 'Hospital admissions',
      subject: 'A stay in hospital',
      body: `${sim.state.player.firstName} was admitted after ${label.toLowerCase()}. Discharge is expected after a few days, with recovery continuing at home.`,
    });
  }
  return episode;
}

export function medicalEpisodes(sim: Sim): MedicalEpisode[] {
  return sim.state.medical?.episodes ?? [];
}

export function resolveMedicalEpisode(sim: Sim, id: string | undefined): void {
  if (!id) return;
  const episode = stateOf(sim).episodes.find((item) => item.id === id);
  if (episode) episode.status = 'resolved';
}

export function activeMedicalEpisodes(sim: Sim, personId = sim.state.player.id): MedicalEpisode[] {
  return (sim.state.medical?.episodes ?? []).filter((episode) => episode.personId === personId && episode.status !== 'resolved');
}

/** Remaining days of an injury serious enough to keep someone off a shift or a fixture. */
export function disablingInjuryDays(sim: Sim, personId = sim.state.player.id): number {
  if (personId !== sim.state.player.id) {
    return Math.max(0, ...(sim.state.medical?.episodes ?? []).filter((episode) => episode.personId === personId && episode.status !== 'resolved' && episode.severity >= 2).map((episode) => episode.untilDay - sim.state.day));
  }
  return Math.max(0, ...(sim.state.vice?.injuries ?? [])
    .filter((injury) => injury.severity >= 2 && injury.untilDay > sim.state.day)
    .map((injury) => injury.untilDay - sim.state.day));
}

/** A simple, explicit care choice: local care is available immediately; private treatment costs more and speeds recovery. */
export function seekInjuryCare(sim: Sim, injuryId: string, route: 'local' | 'private'): { ok: boolean; text: string } {
  const injury = sim.state.vice?.injuries.find((item) => item.id === injuryId);
  const episode = injury?.medicalId ? stateOf(sim).episodes.find((item) => item.id === injury.medicalId) : undefined;
  if (!injury || !episode || episode.status === 'resolved') return { ok: false, text: 'That injury is no longer active.' };
  if (episode.status === 'admitted') return { ok: false, text: 'The hospital is already treating this injury.' };
  if (episode.care) return { ok: false, text: 'A care plan is already in place.' };

  const average = sim.economy.convert(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), sim.state.player.money.currency, sim.state.day);
  const cost = route === 'private' ? multiply(average, 2 * episode.severity) : money(average.currency, 0n);
  if (sim.state.player.money.units < cost.units) return { ok: false, text: `Private treatment costs ${formatMoney(cost, { date: sim.state.day })}. There is not enough cash.` };
  if (cost.units > 0n) addMoney(sim, neg(cost));

  const remaining = Math.max(1, episode.untilDay - sim.state.day);
  const recoveryBp = route === 'private' ? 5_500 : 8_000;
  const newUntil = sim.state.day + Math.max(1, Math.ceil(remaining * recoveryBp / 10_000));
  episode.untilDay = newUntil;
  injury.untilDay = newUntil;
  episode.care = route;
  episode.status = 'recovering';
  sim.state.player.health = clamp(sim.state.player.health + (route === 'private' ? 8 : 3) * episode.severity, 0, 100);
  const text = route === 'private'
    ? `A private specialist takes ${episode.label.toLowerCase()} in hand. Recovery should be quicker; the bill is ${formatMoney(cost, { date: sim.state.day })}.`
    : `The local clinic checks ${episode.label.toLowerCase()} and gives a recovery plan. The injury should settle sooner.`;
  log(sim, { kind: 'system', title: route === 'private' ? 'Private treatment' : 'Care plan agreed', text, significance: 2, eventId: 'medical_care' });
  return { ok: true, text };
}

/** Discharge admissions and close resolved episodes without deleting their history. */
export function tickMedical(sim: Sim): void {
  const legacyInjuries = sim.state.vice?.injuries ?? [];
  const state = sim.state.medical ?? (legacyInjuries.length ? stateOf(sim) : undefined);
  if (!state) return;
  // Earlier saves stored injury dates in `vice.injuries` only. Attach a record without applying damage twice.
  for (const injury of legacyInjuries) {
    if (injury.medicalId) continue;
    const id = `medical-${sim.state.nextId++}`;
    injury.medicalId = id;
    state.episodes.push({
      id,
      personId: sim.state.player.id,
      label: injury.label,
      severity: injury.severity,
      openedDay: Math.max(0, injury.untilDay - 30 * injury.severity),
      untilDay: injury.untilDay,
      status: injury.untilDay <= sim.state.day ? 'resolved' : 'recovering',
    });
  }
  for (const episode of state.episodes) {
    if (episode.status === 'admitted' && episode.dischargeDay !== undefined && sim.state.day >= episode.dischargeDay) episode.status = 'recovering';
    if (episode.status !== 'resolved' && sim.state.day >= episode.untilDay) episode.status = 'resolved';
  }
}

/** Apply the same injuries to ledger victims without inventing a separate NPC health model. */
export function attachCaseVictimCare(sim: Sim, caseId: string, victimIds: readonly string[], label: string, severity: 1 | 2 | 3): MedicalEpisode[] {
  const already = new Set(stateOf(sim).episodes.filter((episode) => episode.sourceCaseId === caseId).map((episode) => episode.personId));
  return victimIds.filter((id) => !already.has(id)).map((id) => recordInjury(sim, id, label, severity, 30 * severity, caseId));
}

/** Keep money display in the same integer format as the rest of the game. */
export function injuryCareCost(sim: Sim, episode: MedicalEpisode): string {
  const average = sim.economy.convert(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), sim.state.player.money.currency, sim.state.day);
  const cost = multiply(average, 2 * episode.severity);
  return formatMoney(cost, { date: sim.state.day });
}
