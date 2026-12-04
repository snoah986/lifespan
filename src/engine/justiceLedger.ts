/** Shared, save-persistent case-file ledger used by crime paths, courts, detectives, and hearings. */
import { yearOfDay } from './calendar';
import { money } from './money';
import type { JusticeCase } from './state';
import type { Sim } from './sim';

export function recordCrimeCase(sim: Sim, input: { crimeType: string; perpetratorIds?: string[]; stolenAmount?: bigint; forensicClues?: string[]; witnessIds?: string[] }): JusticeCase {
  const list = (sim.state.justiceLedger ??= []);
  const c: JusticeCase = { caseId: `case_${sim.state.nextId++}`, crimeType: input.crimeType, city: sim.state.city, year: yearOfDay(sim.state.day), perpetratorIds: input.perpetratorIds ?? [sim.state.player.id], stolenAmount: money(sim.state.player.money.currency, input.stolenAmount ?? 0n), forensicClues: input.forensicClues ?? [], witnessIds: input.witnessIds ?? [], status: 'unsolved' };
  list.push(c); return c;
}
export function setCaseStatus(sim: Sim, id: string, status: JusticeCase['status'], outcome?: { sentenceYears?: number; recordIds?: string[] }): JusticeCase { const c = (sim.state.justiceLedger ?? []).find((x) => x.caseId === id); if (!c) throw new Error(`Unknown case ${id}`); c.status = status; if (outcome?.sentenceYears !== undefined) c.sentenceYears = outcome.sentenceYears; if (outcome?.recordIds) c.recordIds = outcome.recordIds; if (c.perpetratorIds.includes(sim.state.player.id)) { if (status === 'convicted' && !sim.state.player.flags.includes('criminal_record')) sim.state.player.flags.push('criminal_record'); if (status === 'paroled') sim.state.player.flags.push('parole_completed'); if (status === 'convicted' && sim.state.player.paths.fame.active) sim.state.player.paths.fame.reputation = Math.max(0, (sim.state.player.paths.fame.reputation ?? 50) - 15); } return c; }
export function openCases(sim: Sim): JusticeCase[] { return (sim.state.justiceLedger ?? []).filter((x) => ['unsolved', 'investigating', 'charged'].includes(x.status)); }
