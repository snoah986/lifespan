/**
 * Law screen model (B-WS-02, docs/WORLD_SYSTEMS.md §3): turn the law ladder, the incident pool and the player's own
 * practice into plain-word views for the screen. Pure: no React, no game writes, so every view is tested headlessly.
 * Case rules live in systems/law.ts, systems/lawLadder.ts and systems/investigation.ts; this file only reads them.
 */
import type { CourtCase, Incident } from '../contracts/incidents';
import { formatMoney } from '../engine/money';
import type { GameState, LegalCase, LegalLeverage, LegalTactic, LegalWitness } from '../engine/state';
import type { Sim } from '../engine/sim';
import { lawCaseOffers, lawDefenceChoices, type CaseOffer, type DefenceChoice, type LawSide } from '../systems/lawLadder';
import { lawView } from '../systems/law';
import { benchLimitWeeks, benchOffers, type AppealGrounds, type BenchVerdict } from '../systems/lawBench';

const COURT_WORDS: Record<CourtCase['court'], string> = {
  magistrates: "Magistrates' court",
  crown: 'Crown court',
  high: 'High Court',
  appeal: 'Court of Appeal',
  supreme: 'Supreme Court',
  military: 'Court martial',
  international: 'International court',
};

const STAKE_WORDS: Record<LegalCase['stake'], string> = {
  small: 'Small case',
  major: 'Serious case',
  high: 'High-stakes case',
};

const VERDICT_WORDS: Record<NonNullable<CourtCase['verdict']>, string> = {
  guilty: 'Guilty',
  not_guilty: 'Not guilty',
  dismissed: 'Dismissed',
  settled: 'Settled',
  plea: 'Plea entered',
};

const RESULT_WORDS: Record<NonNullable<LegalCase['result']>, string> = {
  won: 'Won',
  lost: 'Lost',
  settled: 'Settled',
  plea: 'Plea entered',
};

export function courtWord(court: CourtCase['court']): string {
  return COURT_WORDS[court] ?? 'Court';
}

export function sideWord(side: LawSide | undefined): string {
  return side === 'prosecution' ? 'Prosecution' : 'Defence';
}

export function stakeWord(stake: LegalCase['stake']): string {
  return STAKE_WORDS[stake] ?? 'Case';
}

/** Evidence strength in words, not a bare number (words before numbers). */
export function evidenceWord(strength: number): string {
  if (strength >= 3) return 'Strong';
  if (strength === 2) return 'Useful';
  return 'Thin';
}

/** Combined evidence in an incident, in words. */
export function caseEvidenceWord(total: number): string {
  if (total >= 70) return 'Strong evidence';
  if (total >= 40) return 'Some evidence';
  return 'Thin evidence';
}

export function verdictWord(verdict: CourtCase['verdict']): string {
  return verdict ? VERDICT_WORDS[verdict] : 'Not decided';
}

export function resultWord(result: LegalCase['result']): string {
  return result ? RESULT_WORDS[result] : 'Closed';
}

export function personName(s: GameState, id: string): string {
  if (id === s.player.id || id === 'player') return `${s.player.firstName} ${s.player.surname}`;
  const npc = s.npcs[id];
  return npc ? `${npc.firstName} ${npc.surname}` : 'someone not named in the file';
}

export function defendantWords(s: GameState, courtCase: CourtCase): string {
  const names = courtCase.defendantIds.map((id) => personName(s, id));
  if (courtCase.defendantIds.some((id) => id === s.player.id || id === 'player')) {
    return names.length === 1 ? 'You' : `You and ${names.filter((_, i) => courtCase.defendantIds[i] !== s.player.id && courtCase.defendantIds[i] !== 'player').join(', ')}`;
  }
  return names.join(', ') || 'no named defendant';
}

export function witnessWords(s: GameState, incident: Incident | undefined): string[] {
  if (!incident) return [];
  return incident.witnessIds.map((id) => personName(s, id));
}

export function incidentSummary(incident: Incident | undefined): string {
  return incident?.summary ?? 'The case file has no summary of the incident.';
}

export function feeWords(sim: Sim, offer: CaseOffer): string {
  if (offer.feeWeeks <= 0) return 'No fee';
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  const money = { ...awe, units: BigInt(Math.round(Number(awe.units) * offer.feeWeeks)) };
  return `Fee ${formatMoney(money, { date: sim.state.day, style: 'compact' })} (${offer.feeWeeks} weeks of average pay)`;
}

export interface OfferOptionView {
  id: string;
  side: LawSide;
  mode: CaseOffer['mode'];
  label: string;
  actionWord: string;
  hint: string;
  fee: string;
  reason?: string;
}

export interface OfferGroupView {
  courtCaseId: string;
  incidentId: string;
  charge: string;
  title: string;
  court: string;
  evidence: string;
  defendant: string;
  accusedPlayer: boolean;
  options: OfferOptionView[];
}

function optionWords(offer: CaseOffer): { actionWord: string; hint: string } {
  if (offer.mode === 'self') return { actionWord: 'Defend yourself', hint: 'You are the accused. Say your own side of it.' };
  if (offer.mode === 'hire') return { actionWord: 'Hire counsel', hint: 'A solicitor takes the case for you, at a price.' };
  if (offer.side === 'prosecution') return { actionWord: 'Prosecute', hint: 'Take the brief for the state.' };
  return { actionWord: 'Defend', hint: 'Take the brief for the accused.' };
}

/**
 * Open cases from the incident pool, grouped per case. An accused lawyer sees both choices (defend yourself or hire
 * counsel) with the engine's own lock reasons; counsel sees the side(s) still free.
 */
export function offerGroups(sim: Sim): OfferGroupView[] {
  const s = sim.state;
  const offers = lawCaseOffers(sim);
  const groups: OfferGroupView[] = [];
  const byId = new Map<string, OfferGroupView>();
  const defence = new Map<string, ReturnType<typeof lawDefenceChoices>>();
  for (const offer of offers) {
    const courtCase = s.courtCases?.find((item) => item.id === offer.courtCaseId);
    if (!courtCase) continue;
    let group = byId.get(offer.courtCaseId);
    if (!group) {
      group = {
        courtCaseId: offer.courtCaseId,
        incidentId: offer.incidentId,
        charge: offer.charge,
        title: offer.title,
        court: courtWord(offer.court),
        evidence: caseEvidenceWord(offer.evidenceStrength),
        defendant: defendantWords(s, courtCase),
        accusedPlayer: offer.mode === 'self' || offer.mode === 'hire',
        options: [],
      };
      byId.set(offer.courtCaseId, group);
      groups.push(group);
    }
    const words = optionWords(offer);
    let reason: string | undefined;
    if (offer.mode === 'self' || offer.mode === 'hire') {
      if (!defence.has(offer.courtCaseId)) defence.set(offer.courtCaseId, lawDefenceChoices(sim, offer.courtCaseId));
      const choice = defence.get(offer.courtCaseId)!;
      if (offer.mode === 'self' && !choice.self) reason = choice.reason ?? 'You cannot defend yourself here.';
      if (offer.mode === 'hire' && !choice.hire && !choice.reason) reason = 'You cannot cover the fee this week.';
      if (offer.mode === 'hire' && choice.reason) reason = choice.reason;
    }
    group.options.push({
      id: offer.id,
      side: offer.side,
      mode: offer.mode,
      label: offer.label,
      actionWord: words.actionWord,
      hint: words.hint,
      fee: offer.mode === 'hire' ? `Costs ${offer.feeWeeks} weeks of average pay` : feeWords(sim, offer),
      ...(reason ? { reason } : {}),
    });
  }
  return groups;
}

/** Defend-yourself or hire-counsel choice for one case. */
export function defenceChoice(sim: Sim, courtCaseId: string): { self: boolean; hire: boolean; hireCostWeeks: number; reason?: string } {
  return lawDefenceChoices(sim, courtCaseId);
}

export interface EvidenceView {
  id: string;
  label: string;
  strength: string;
  read: boolean;
  lockedReason?: string;
  hint: string;
}

export interface ActiveCaseView {
  id: string;
  title: string;
  client: string;
  charge: string;
  side: string;
  kindWord: string;
  stake: string;
  fee: string;
  court?: string;
  summary: string;
  witnesses: string[];
  evidence: EvidenceView[];
  reviewed: number;
  tactic?: LegalTactic;
  witness?: LegalWitness;
  leverage?: LegalLeverage;
  canResolve: boolean;
  resolveReason?: string;
  closed: boolean;
  result?: string;
  outcome?: string;
  ruling?: string;
  verdict?: string;
}

const KIND_WORDS: Record<LegalCase['kind'], string> = {
  criminal: 'Criminal',
  civil: 'Civil',
  corporate: 'Corporate',
  political: 'Political',
  cartel: 'Organised crime',
};

/** The case on the desk, with the incident behind it: what the screen shows. */
export function activeCaseView(sim: Sim): ActiveCaseView | undefined {
  const s = sim.state;
  const c = lawView(s)?.activeCase;
  if (!c) return undefined;
  const courtCase = c.courtCaseId ? s.courtCases?.find((item) => item.id === c.courtCaseId) : undefined;
  const incident = c.incidentId
    ? s.incidents?.find((item) => item.id === c.incidentId)
    : courtCase
      ? s.incidents?.find((item) => item.id === courtCase.incidentId)
      : undefined;
  const evidence: EvidenceView[] = c.evidence.map((item) => {
    const read = c.reviewed.includes(item.id);
    return {
      id: item.id,
      label: item.label,
      strength: evidenceWord(item.strength),
      read,
      hint: read ? `Strength: ${evidenceWord(item.strength)}` : 'Read it before the hearing.',
      ...(read
        ? { lockedReason: 'Already read.' }
        : c.reviewed.length >= 3
          ? { lockedReason: 'No time for another file.' }
          : {}),
    };
  });
  const closed = c.stage === 'closed';
  return {
    id: c.id,
    title: c.title,
    client: c.client,
    charge: c.charge,
    side: sideWord(c.side),
    kindWord: KIND_WORDS[c.kind] ?? c.kind,
    stake: stakeWord(c.stake),
    fee: formatMoney(c.fee, { date: s.day }),
    ...(courtCase ? { court: courtWord(courtCase.court) } : {}),
    summary: incidentSummary(incident),
    witnesses: witnessWords(s, incident),
    evidence,
    reviewed: c.reviewed.length,
    ...(c.tactic ? { tactic: c.tactic } : {}),
    ...(c.witness ? { witness: c.witness } : {}),
    ...(c.leverage ? { leverage: c.leverage } : {}),
    canResolve: !closed && Boolean(c.tactic),
    ...(!closed && !c.tactic ? { resolveReason: 'Choose a tactic first.' } : {}),
    closed,
    ...(c.result ? { result: resultWord(c.result) } : {}),
    ...(c.outcome ? { outcome: c.outcome } : {}),
    ...(courtCase?.ruling ? { ruling: courtCase.ruling } : {}),
    ...(courtCase ? { verdict: verdictWord(courtCase.verdict) } : {}),
  };
}

export interface RecentCaseView {
  id: string;
  charge: string;
  court: string;
  defendant: string;
  status: string;
  verdict?: string;
  ruling?: string;
}

/** Court cases from incidents, newest day first, for the case list. */
export function courtCaseList(s: GameState): RecentCaseView[] {
  return [...(s.courtCases ?? [])]
    .sort((a, b) => b.filedDay - a.filedDay)
    .map((courtCase) => ({
      id: courtCase.id,
      charge: courtCase.charges[0] ?? 'A charge',
      court: courtWord(courtCase.court),
      defendant: defendantWords(s, courtCase),
      status: courtCase.status,
      ...(courtCase.verdict ? { verdict: verdictWord(courtCase.verdict) } : {}),
      ...(courtCase.ruling ? { ruling: courtCase.ruling } : {}),
    }));
}

/** Plain words for the defend-yourself or hire-counsel buttons. */
export function defenceOptionWords(choice: DefenceChoice, hireCostWeeks: number): { label: string; hint: string } {
  if (choice === 'self') return { label: 'Defend yourself', hint: 'You are the accused, so you put your own case.' };
  return { label: 'Hire counsel', hint: `A solicitor acts for you. Costs ${hireCostWeeks} weeks of average pay.` };
}

export const BENCH_VERDICTS: readonly { id: BenchVerdict; label: string; hint: string }[] = [
  { id: 'guilty', label: 'Guilty', hint: "Convict and sentence. The sentence must fit this court's limit." },
  { id: 'not_guilty', label: 'Not guilty', hint: 'Acquit the defendant and discharge them.' },
  { id: 'dismissed', label: 'Dismiss the case', hint: 'The charge does not stand. No conviction on the record.' },
  { id: 'settled', label: 'Settled', hint: 'The parties settle before the court.' },
];

/** Weeks in plain words: short sentences in weeks, long ones in years. */
export function sentenceWords(weeks: number): string {
  if (weeks < 52) return `${weeks} week${weeks === 1 ? '' : 's'}`;
  const years = weeks / 52;
  const shown = Number.isInteger(years) ? String(years) : years.toFixed(1);
  return `${shown} year${shown === '1' ? '' : 's'}`;
}

export interface BenchCaseView {
  id: string;
  charge: string;
  court: string;
  defendant: string;
  summary: string;
  evidence: string;
  sentenceLimitWeeks: number;
  sentenceLimitWords: string;
}

/** Open cases waiting for the player on the bench, with the court's sentence limit in words. */
export function benchView(sim: Sim): BenchCaseView[] {
  const s = sim.state;
  return benchOffers(sim).map((courtCase) => {
    const incident = s.incidents?.find((item) => item.id === courtCase.incidentId);
    const limit = benchLimitWeeks(sim, courtCase.court);
    return {
      id: courtCase.id,
      charge: courtCase.charges[0] ?? 'A charge',
      court: courtWord(courtCase.court),
      defendant: defendantWords(s, courtCase),
      summary: incidentSummary(incident),
      evidence: caseEvidenceWord(incident ? incident.evidence.reduce((sum, entry) => sum + entry.strength, 0) : 0),
      sentenceLimitWeeks: limit,
      sentenceLimitWords: sentenceWords(limit),
    };
  });
}

export interface AppealGroundsView {
  id: AppealGrounds;
  label: string;
  hint: string;
}

/** Appeal grounds in plain words. A sentence can only be challenged after a conviction. */
export function appealGrounds(verdict: CourtCase['verdict']): AppealGroundsView[] {
  const all: AppealGroundsView[] = [
    { id: 'conviction', label: 'Appeal the conviction', hint: 'Ask a higher court to look at the verdict.' },
    { id: 'sentence', label: 'Appeal the sentence', hint: 'Ask for a shorter sentence.' },
    { id: 'procedure', label: 'Appeal the procedure', hint: 'Argue the hearing itself was unfair.' },
  ];
  return verdict === 'guilty' ? all : all.filter((ground) => ground.id !== 'sentence');
}

export interface AppealCaseView {
  id: string;
  charge: string;
  court: string;
  defendant: string;
  verdict: string;
  ruling?: string;
  canAppeal: boolean;
  reason?: string;
  grounds: AppealGroundsView[];
}

/** Rulings that have not become final: each can be appealed once. */
export function appealView(s: GameState): AppealCaseView[] {
  return [...(s.courtCases ?? [])]
    .filter((courtCase) => courtCase.status === 'verdict' && Boolean(courtCase.verdict))
    .map((courtCase) => {
      const canAppeal = courtCase.court !== 'supreme';
      return {
        id: courtCase.id,
        charge: courtCase.charges[0] ?? 'A charge',
        court: courtWord(courtCase.court),
        defendant: defendantWords(s, courtCase),
        verdict: verdictWord(courtCase.verdict),
        ...(courtCase.ruling ? { ruling: courtCase.ruling } : {}),
        canAppeal,
        ...(canAppeal ? {} : { reason: 'There is no further appeal from the supreme court.' }),
        grounds: appealGrounds(courtCase.verdict),
      };
    });
}
