/** White-collar crime is a risky, seeded cash sink that feeds the shared Justice case file. */
import { add, formatMoney, money, multiply, zero } from '../engine/money';
import { log } from '../engine/events';
import { addCorrespondence, correspondenceKind } from '../engine/desk';
import { recordCrimeCase, setCaseStatus } from '../engine/justiceLedger';
import { createNpc, playerAge, type Sim } from '../engine/sim';
import type { FraudKind, FraudState } from '../engine/state';

const SCHEMES: Record<FraudKind, { label: string; multiplier: number; heat: number }> = {
  shell_invoices: { label: 'Shell-company invoices', multiplier: 0.18, heat: 5 },
  insider_ring: { label: 'Insider trading ring', multiplier: 0.24, heat: 9 },
  grant_fraud: { label: 'Grant and tax fraud', multiplier: 0.16, heat: 6 },
  rigged_tender: { label: 'Rigged tender', multiplier: 0.2, heat: 8 },
  crypto_fund: { label: 'Crypto fund scheme', multiplier: 0.3, heat: 12 },
};
const week = (sim: Sim) => sim.economy.convert(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), sim.state.player.money.currency, sim.state.day);
const scheme = (sim: Sim): FraudState | undefined => sim.state.fraud;

export function recruitFraudPartner(sim: Sim, occupation = 'accountant'): { id: string; name: string } {
  const npc = createNpc(sim, sim.rng.npc, { birthDay: sim.state.day - 34 * 365, context: 'work', occupation, relationship: 25 });
  const contacts = (sim.state.fraudContacts ??= []);
  if (contacts.length < 4) contacts.push(npc.id);
  return { id: npc.id, name: `${npc.firstName} ${npc.surname}` };
}

export function startFraud(sim: Sim, kind: FraudKind, partnerIds = sim.state.fraudContacts ?? []): FraudState {
  if (playerAge(sim) < 18) throw new Error('This scheme is for adults.');
  if (sim.state.fraud?.active) throw new Error('Close the current scheme before starting another.');
  const capital = multiply(week(sim), 15);
  if (sim.state.player.money.currency !== capital.currency || sim.state.player.money.units < capital.units) throw new Error('You need 15 weeks of clean pay to get this scheme moving.');
  const uniquePartners = [...new Set(partnerIds)].filter((id) => Boolean(sim.state.npcs[id])).slice(0, 4);
  sim.state.player.money = money(capital.currency, sim.state.player.money.units - capital.units);
  const state: FraudState = {
    schemeId: `fraud_${sim.state.nextId++}`, kind, active: true, capital,
    partnerIds: uniquePartners, partnerCuts: uniquePartners.map(() => Math.floor(40 / Math.max(1, uniquePartners.length))),
    auditHeat: SCHEMES[kind].heat, months: 0,
  };
  sim.state.fraud = state;
  sim.state.fraudContacts = [];
  log(sim, { kind: 'milestone', title: 'A money scheme starts', text: `${SCHEMES[kind].label} is under way. The returns could be strong, but every partner and payment leaves a trail.`, significance: 3, eventId: 'fraud_started' });
  return state;
}

export function addFraudPartner(sim: Sim, npcId: string): string {
  const s = scheme(sim);
  if (!s?.active) throw new Error('Start a scheme before bringing in a partner.');
  if (!sim.state.npcs[npcId]) throw new Error('That contact is not available.');
  if (s.partnerIds.length >= 4) throw new Error('The scheme already has four partners.');
  if (s.partnerIds.includes(npcId)) throw new Error('That person is already in the deal.');
  s.partnerIds.push(npcId);
  s.partnerCuts.push(Math.floor(40 / s.partnerIds.length));
  s.auditHeat = Math.min(100, s.auditHeat + 4);
  return `${sim.state.npcs[npcId]!.firstName} joins for a cut. More hands mean more ways the plan can leak.`;
}

export function adjustFraudSplit(sim: Sim, index: number, cutPct: number): void {
  const s = scheme(sim);
  if (!s?.active || index < 0 || index >= s.partnerIds.length) throw new Error('There is no partner at that seat.');
  s.partnerCuts[index] = Math.max(5, Math.min(60, Math.round(cutPct)));
  const total = s.partnerCuts.reduce((sum, cut) => sum + cut, 0);
  if (total > 75) s.partnerCuts[index] -= total - 75;
}

export function closeFraud(sim: Sim, settle = false): string {
  const s = scheme(sim);
  if (!s?.active) return 'No scheme is running.';
  s.active = false;
  if (settle && s.caseId) setCaseStatus(sim, s.caseId, 'settled');
  log(sim, { kind: 'milestone', title: settle ? 'The scheme settles' : 'The scheme closes', text: settle ? 'The case is marked settled. The money trail still exists.' : 'Operations stop. Old records may still bring people back to ask questions.', significance: 3, eventId: 'fraud_closed' });
  return settle ? 'The case is settled. The paper trail remains.' : 'The scheme is closed.';
}

export function tickFraud(sim: Sim): void {
  const s = sim.state.fraud;
  if (!s?.active) return;
  const month = Math.floor(sim.state.day / 30);
  if (s.lastMonth === month) return;
  s.lastMonth = month;
  s.months += 1;
  const kind = SCHEMES[s.kind];
  const gross = multiply(s.capital, kind.multiplier);
  const partnerPct = Math.min(75, s.partnerCuts.reduce((sum, n) => sum + n, 0));
  const take = multiply(gross, (100 - partnerPct) / 100);
  const crime = sim.state.player.paths.crime;
  const dirty = crime.stash;
  const dirtyTake = dirty && dirty.currency !== take.currency ? sim.economy.convert(take, dirty.currency, sim.state.day) : take;
  crime.stash = add(dirty ?? zero(dirtyTake.currency), dirtyTake);
  s.auditHeat = Math.min(100, s.auditHeat + 1 + (s.partnerIds.length ? 1 : 0));

  for (const id of s.partnerIds) {
    const npc = sim.state.npcs[id];
    if (!npc) continue;
    const betrayalOdds = Math.min(0.25, (100 - npc.relationship) / 600 + s.auditHeat / 1200);
    if (sim.rng.legal.chance(betrayalOdds)) {
      npc.relationship = Math.max(0, npc.relationship - 12);
      s.auditHeat = Math.min(100, s.auditHeat + 10);
      const caseValue = sim.economy.convert(take, sim.state.player.money.currency, sim.state.day);
      const c = recordCrimeCase(sim, { crimeType: `fraud partner leak: ${kind.label}`, perpetratorIds: [], stolenAmount: caseValue.units, forensicClues: ['invoice trail', 'partner messages'], witnessIds: [id] });
      c.status = 'investigating';
      s.caseId = c.caseId;
      addCorrespondence(sim, { kind: correspondenceKind(sim), sender: 'Case desk', subject: 'A fraud file has opened', body: 'A partner has taken records to investigators. The case now tracks the money, the people and the paper trail.' });
      log(sim, { kind: 'milestone', title: 'A partner gives evidence', text: `${npc.firstName} has turned over records. The Justice ledger now has a live fraud case.`, significance: 4, eventId: 'fraud_partner_betrayal' });
      break;
    }
  }

  const auditOdds = Math.min(0.5, 0.018 + s.auditHeat / 500 + s.partnerIds.length * 0.012);
  if (!s.caseId && sim.rng.legal.chance(auditOdds)) {
    const caseValue = sim.economy.convert(multiply(take, s.months), sim.state.player.money.currency, sim.state.day);
    const c = recordCrimeCase(sim, { crimeType: kind.label, perpetratorIds: [sim.state.player.id, ...s.partnerIds], stolenAmount: caseValue.units, forensicClues: ['bank transfers', 'company records'], witnessIds: s.partnerIds });
    c.status = 'investigating';
    s.caseId = c.caseId;
    addCorrespondence(sim, { kind: correspondenceKind(sim), sender: 'Revenue and investigations desk', subject: 'Your accounts are under review', body: 'A case file has been opened around the scheme. More transfers could bring a seizure or a charge.' });
    log(sim, { kind: 'milestone', title: 'An audit opens a case', text: `${kind.label} is under investigation. Keep going and the evidence may get worse.`, significance: 4, eventId: 'fraud_audit' });
  }
  if (s.caseId && sim.rng.legal.chance(Math.min(0.25, s.auditHeat / 700))) {
    const seized = multiply(take, 1.5);
    const seizedInStash = crime.stash && crime.stash.currency !== seized.currency ? sim.economy.convert(seized, crime.stash.currency, sim.state.day) : seized;
    const fromStash = crime.stash && crime.stash.units < seizedInStash.units ? crime.stash.units : seizedInStash.units;
    if (crime.stash) crime.stash = money(crime.stash.currency, crime.stash.units - fromStash);
    const lost = crime.stash ? money(crime.stash.currency, fromStash) : money(seizedInStash.currency, fromStash);
    const seizedValue = s.seized && s.seized.currency !== lost.currency ? sim.economy.convert(lost, s.seized.currency, sim.state.day) : lost;
    s.seized = add(s.seized ?? zero(seizedValue.currency), seizedValue);
    s.auditHeat = Math.min(100, s.auditHeat + 8);
    log(sim, { kind: 'milestone', title: 'Funds frozen', text: `${formatMoney(lost, { date: sim.state.day })} is seized from the dirty stash while the case moves forward.`, significance: 4, eventId: 'fraud_seizure' });
  }
}
