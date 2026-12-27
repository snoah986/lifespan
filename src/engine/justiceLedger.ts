/** Shared, save-persistent case-file ledger used by crime paths, courts, detectives, and hearings. */
import { yearOfDay } from './calendar';
import { money } from './money';
import type { JusticeCase } from './state';
import type { Sim } from './sim';
import { justiceRulesAt } from '../world/historicalRuntime';
import { isoFromDay } from './calendar';

export interface IncidentInput {
  crimeType: string;
  incidentId?: string;
  perpetratorIds?: string[];
  victimIds?: string[];
  stolenAmount?: bigint;
  forensicClues?: string[];
  witnessIds?: string[];
}

function mergeIds(existing: string[] | undefined, incoming: string[] | undefined): string[] | undefined {
  if (!existing && !incoming) return undefined;
  return [...new Set([...(existing ?? []), ...(incoming ?? [])])];
}

/** One incident can be enriched by crime, witness, victim and case systems without making duplicate files. */
export function recordIncident(sim: Sim, input: IncidentInput): JusticeCase {
  const list = (sim.state.justiceLedger ??= []);
  const caseId = input.incidentId ? undefined : `case_${sim.state.nextId}`;
  const incidentId = input.incidentId ?? caseId!;
  const prior = list.find((item) => item.incidentId === incidentId || item.caseId === incidentId);
  if (prior) {
    prior.perpetratorIds = mergeIds(prior.perpetratorIds, input.perpetratorIds) ?? prior.perpetratorIds;
    prior.victimIds = mergeIds(prior.victimIds, input.victimIds);
    prior.witnessIds = mergeIds(prior.witnessIds, input.witnessIds) ?? prior.witnessIds;
    prior.forensicClues = [...new Set([...prior.forensicClues, ...(input.forensicClues ?? [])])];
    if (input.stolenAmount !== undefined) {
      const amount = money(sim.state.player.money.currency, input.stolenAmount);
      if (amount.units > prior.stolenAmount.units) prior.stolenAmount = amount;
    }
    return prior;
  }
  const c: JusticeCase = { caseId: `case_${sim.state.nextId++}`, incidentId, crimeType: input.crimeType, city: sim.state.city, year: yearOfDay(sim.state.day), perpetratorIds: input.perpetratorIds ?? [sim.state.player.id], ...(input.victimIds?.length ? { victimIds: [...new Set(input.victimIds)] } : {}), stolenAmount: money(sim.state.player.money.currency, input.stolenAmount ?? 0n), forensicClues: [...new Set(input.forensicClues ?? [])], witnessIds: [...new Set(input.witnessIds ?? [])], status: 'unsolved' };
  list.push(c); return c;
}

/** Backwards-compatible name used by existing path systems. */
export const recordCrimeCase = recordIncident;
export function setCaseStatus(sim: Sim, id: string, status: JusticeCase['status'], outcome?: { sentenceYears?: number; recordIds?: string[] }): JusticeCase {
  const c = (sim.state.justiceLedger ?? []).find((x) => x.caseId === id);
  if (!c) throw new Error(`Unknown case ${id}`);
  const previous = c.status;
  c.status = status;
  if (outcome?.sentenceYears !== undefined) {
    const jurisdiction = sim.state.country === 'US' ? 'new_york_state' : 'england_wales';
    const sentencing = justiceRulesAt(sim.content.justice, sim.state.country, isoFromDay(sim.state.day), jurisdiction).filter((rule) => rule.rule === 'sentencing');
    const severityBp = sentencing.reduce((best, rule) => Math.max(best, rule.effects.sentencingSeverityBp ?? 10_000), 10_000);
    const minimumMonths = sentencing.reduce((best, rule) => Math.max(best, rule.effects.mandatoryMinimumMonths ?? 0), 0);
    const policyBp = 10_000 + (sim.state.policyModifiers.sentencingBp ?? 0);
    const months = Math.max(Math.ceil(outcome.sentenceYears * 12 * severityBp / 10_000 * Math.max(0.3, policyBp / 10_000)), minimumMonths);
    c.sentenceYears = Math.ceil(months / 12);
  }
  if (outcome?.recordIds) c.recordIds = outcome.recordIds;
  if (c.perpetratorIds.includes(sim.state.player.id)) {
    if (status === 'convicted') {
      if (!sim.state.player.flags.includes('criminal_record')) sim.state.player.flags.push('criminal_record');
      if (previous !== 'convicted') sim.state.player.paths.crime.convictions = (sim.state.player.paths.crime.convictions ?? 0) + 1;
      if (previous !== 'convicted' && sim.state.player.paths.fame.active) sim.state.player.paths.fame.reputation = Math.max(0, (sim.state.player.paths.fame.reputation ?? 50) - 15);
    }
    if (status === 'paroled' && !sim.state.player.flags.includes('parole_completed')) sim.state.player.flags.push('parole_completed');
  }
  return c;
}
export function openCases(sim: Sim): JusticeCase[] { return (sim.state.justiceLedger ?? []).filter((x) => ['unsolved', 'investigating', 'charged'].includes(x.status)); }
