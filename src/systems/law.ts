/**
 * The legal career: a brisk ladder (trainee → associate → KC/partner → judge) and a case on the desk that is actually
 * worked — evidence to review, a tactic to choose, a witness to handle, leverage to weigh, then a verdict.
 *
 * Case checks use the isolated `legal` stream. Bribes and tampering are real options with real consequences: money now,
 * ethics and exposure later, and a disbarment at the end of it.
 */
import { pace } from '../engine/pace';
import { roomFor } from './week';
import { log } from '../engine/events';
import { addMoney, clamp, newId, playerAge, type Sim } from '../engine/sim';
import { money, neg, type Money } from '../engine/money';
import type { GameState, LawState, LegalCase, LegalCaseKind, LegalTactic } from '../engine/state';
import { givenName, surname as randomSurname } from '../data/names';
import { byRegion, type Region } from '../world/countries';
import { fileIncident, investigateIncident } from './investigation';
import type { IncidentKind } from '../contracts/incidents';

export const LAW_RANKS: Record<Region, readonly string[]> = {
  uk: ['Trainee solicitor', 'Associate', 'KC', 'Judge'],
  us: ['Junior associate', 'Associate', 'Senior partner', 'Judge'],
  de: ['Rechtsreferendar (trainee)', 'Rechtsanwalt', 'Partner', 'Judge'],
};

export const LAW_RANK_HINTS: readonly string[] = [
  'Evidence, filings and the photocopier. Every case is a chance to be noticed.',
  'Your own caseload, your own clients, and the first serious retainers.',
  'The cases with cameras outside. Your name on the door, or after it.',
  'The bench. You no longer argue; you decide, and the arguments follow you home.',
];

export const CASE_KINDS: { id: LegalCaseKind; label: string; hint: string }[] = [
  { id: 'criminal', label: 'Criminal defence', hint: 'Legal aid money, real consequences, and a client who may be lying.' },
  { id: 'civil', label: 'Civil claim', hint: 'A contract, a negligence claim, and a settlement that keeps everyone unhappy.' },
  { id: 'corporate', label: 'Corporate', hint: 'A company with a problem, a retainer with your name on it, and discovery.' },
  { id: 'political', label: 'Political', hint: 'A minister, an adviser, and a case that will be on the front page by Friday.' },
  { id: 'cartel', label: 'Cartel', hint: 'The money is excellent. So is the risk of being seen taking it.' },
];

const CHARGE_BY_KIND: Record<LegalCaseKind, string[]> = {
  criminal: ['assault', 'fraud', 'burglary', 'perverting the course of justice'],
  civil: ['breach of contract', 'professional negligence', 'defamation', 'unfair dismissal'],
  corporate: ['insider trading', 'accounting fraud', 'antitrust', 'environmental liability'],
  political: ['misconduct in public office', 'election fraud', 'leaking classified material', 'perjury'],
  cartel: ['money laundering', 'drug trafficking', 'racketeering', 'conspiracy to supply'],
};

const EVIDENCE_POOL = [
  'a witness statement that changes on the second reading',
  'a bank transfer with no obvious purpose',
  'a chain-of-custody gap',
  'an email that was deleted and then found',
  'a forensic report with a caveat on page nine',
  'a second witness nobody has spoken to',
  'a contract clause that says the opposite of the summary',
  'a timestamp that cannot be right',
];

function weeksMoney(sim: Sim, weeks: number): Money {
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  return money(sim.state.player.money.currency, BigInt(Math.round(Number(awe.units) * weeks)));
}

function spend(sim: Sim, weeks: number): boolean {
  const cost = weeksMoney(sim, weeks);
  if (sim.state.player.money.units < cost.units) return false;
  addMoney(sim, neg(cost));
  return true;
}

export function lawOf(sim: Sim): LawState | undefined {
  return sim.state.law;
}

export function lawView(s: GameState): LawState | undefined {
  return s.law?.active ? s.law : undefined;
}

export function lawRankName(s: GameState, rank: number): string {
  return LAW_RANKS[s.region][clamp(rank, 0, 3)]!;
}

export function startLawCareer(sim: Sim): { ok: boolean; text: string } {
  const s = sim.state;
  if (s.law?.active) return { ok: false, text: 'You are already in practice.' };
  if (playerAge(sim) < 18) return { ok: false, text: 'Law starts at 18.' };
  if (s.player.flags.includes('disbarred')) return { ok: false, text: 'A disbarred lawyer does not practise again.' };
  const full = roomFor(sim, 'law', { replaces: s.player.job?.careerId === 'lawyer' ? 'job' : undefined });
  if (full) return { ok: false, text: full };
  const firm = byRegion(s.region, { uk: 'Quill Court Chambers', us: 'Hudson & Mercer LLP', de: 'Kanzlei Brandt & Kessler' });
  s.law = { active: true, rank: 0, firm, reputation: 45, ethics: 80, wins: 0, losses: 0, retainerWeeks: 0.6, disbarred: false, bribeExposure: 0 };
  s.player.flags.push('lawyer');
  log(sim, { kind: 'milestone', title: 'Started in the law', text: `You join ${firm} as a ${lawRankName(s, 0)}. The first case is a filing cabinet.`, significance: 3, eventId: 'law_start' });
  return { ok: true, text: `You are a ${lawRankName(s, 0)} at ${firm}.` };
}

function clientFor(sim: Sim, kind: LegalCaseKind): { name: string; npcId?: string } {
  const s = sim.state;
  const living = Object.values(s.npcs).filter((npc) => npc.deathDay === undefined);
  if (kind === 'cartel') {
    const crew = living.find((npc) => npc.bond === 'friend' || npc.bond === 'ex_partner');
    if (crew) return { name: `${crew.firstName} ${crew.surname}`, npcId: crew.id };
  }
  if (kind === 'political') {
    const ally = living.find((npc) => npc.relationship >= 40 && !npc.nemesis);
    if (ally) return { name: `${ally.firstName} ${ally.surname}`, npcId: ally.id };
  }
  const sex = sim.rng.legal.chance(0.5) ? 'female' : 'male';
  const name = `${givenName(s.region, sex, 1970, sim.rng.legal)} ${randomSurname(s.region, sim.rng.legal)}`;
  return { name };
}

const INCIDENT_KIND_BY_LEGAL: Record<LegalCaseKind, IncidentKind> = {
  criminal: 'theft',
  civil: 'negligence',
  corporate: 'business_misconduct',
  political: 'corruption',
  cartel: 'fraud',
};

/** Take a defence brief derived from a modelled incident; if the pool has none of this kind, model one first. */
export function takeLawCase(sim: Sim, kind: LegalCaseKind): { ok: boolean; text: string } {
  const s = sim.state;
  const law = lawOf(sim);
  if (!law) return { ok: false, text: 'You are not in practice.' };
  if (law.activeCase) return { ok: false, text: 'Finish the case on your desk first.' };
  if (law.rank >= 3) return { ok: false, text: 'A judge does not appear as counsel.' };
  const soon = pace(sim, 'law_case');
  if (soon) return { ok: false, text: soon };
  const kindOf = (incidentKind: IncidentKind): LegalCaseKind =>
    incidentKind === 'business_misconduct'
      ? 'corporate'
      : incidentKind === 'negligence'
        ? 'civil'
        : incidentKind === 'corruption' || incidentKind === 'electoral_fraud' || incidentKind === 'abuse_of_power'
          ? 'political'
          : incidentKind === 'fraud' && kind === 'cartel'
            ? 'cartel'
            : 'criminal';
  let courtCase = (s.courtCases ?? []).find((item) => {
    if (item.defenceId || item.defendantIds.some((id) => id === s.player.id || id === 'player')) return false;
    if (item.status !== 'filed' && item.status !== 'pre_trial') return false;
    const incident = s.incidents?.find((entry) => entry.id === item.incidentId);
    return Boolean(incident && kindOf(incident.kind) === kind);
  });
  if (!courtCase) {
    const incidentDraft = fileIncident(
      sim,
      {
        kind: INCIDENT_KIND_BY_LEGAL[kind],
        place: { where: s.city, neighbourhood: s.player.neighbourhood, country: s.country },
        offenderIds: [newId(sim, 'npc')],
        evidence: [
          { kind: 'witness', strength: 50, heldBy: 'police', note: 'A witness statement taken at the scene.' },
          { kind: 'document', strength: 35, heldBy: 'police', note: 'Paperwork gathered by the investigators.' },
        ],
        severity: kind === 'cartel' || kind === 'political' ? 4 : 2,
        summary: `A reported ${kind} matter referred for investigation.`,
        jurisdiction: 'police',
      },
      { actionId: 'law_case_offer' },
    );
    investigateIncident(sim, incidentDraft.id);
    courtCase = (s.courtCases ?? []).find((item) => item.incidentId === incidentDraft.id);
  }
  if (!courtCase) return { ok: false, text: 'No case could be offered from the incident pool.' };
  const incident = s.incidents!.find((entry) => entry.id === courtCase!.incidentId)!;
  const charge = courtCase.charges[0] ?? incident.kind.replace(/_/g, ' ');
  const stake: LegalCase['stake'] = courtCase.court === 'magistrates' ? 'small' : courtCase.court === 'crown' ? 'major' : 'high';
  const feeWeeks = stake === 'high' ? 16 : stake === 'major' ? 7 : 2.5;
  const evidence = incident.evidence.slice(0, 4).map((entry) => ({
    id: entry.id,
    label: entry.note || `${entry.kind} evidence`,
    strength: clamp(Math.round(entry.strength / 30), 1, 3),
    found: false,
  }));
  const fillers = ['The charge sheet', 'The defence statement', 'The court file'];
  for (const label of fillers) {
    if (evidence.length >= 4) break;
    evidence.push({ id: newId(sim, 'lev'), label, strength: 1, found: false });
  }
  const defendantId = courtCase.defendantIds[0] ?? '';
  const legalCase: LegalCase = {
    id: newId(sim, 'casefile'),
    title: `${charge.replace(/^./, (ch) => ch.toUpperCase())}: the file`,
    client: personNameFor(s, defendantId),
    ...(defendantId && defendantId !== s.player.id ? { clientNpcId: defendantId } : {}),
    kind,
    charge,
    stake,
    evidence,
    reviewed: [],
    fee: weeksMoney(sim, feeWeeks),
    stage: 'review',
    openedDay: s.day,
    side: 'defence',
    courtCaseId: courtCase.id,
    incidentId: incident.id,
  };
  courtCase.defenceId = s.player.id;
  if (courtCase.status === 'filed') courtCase.status = 'pre_trial';
  law.activeCase = legalCase;
  log(sim, { kind: 'milestone', title: 'A new brief', text: `${legalCase.title}. The client is ${legalCase.client}; the charge is ${charge}.`, significance: 3, eventId: 'law_case' });
  return { ok: true, text: `${legalCase.title} lands on your desk. ${stake === 'high' ? 'The press already has the charge sheet.' : 'The papers are thin, for now.'}` };
}

function personNameFor(s: GameState, id: string): string {
  if (id === s.player.id || id === 'player') return `${s.player.firstName} ${s.player.surname}`;
  const npc = s.npcs[id];
  return npc ? `${npc.firstName} ${npc.surname}` : 'a client';
}

export function reviewEvidence(sim: Sim, evidenceId: string): { ok: boolean; text: string; strength?: number } {
  const law = lawOf(sim);
  const c = law?.activeCase;
  if (!law || !c || c.stage !== 'review') return { ok: false, text: 'There is no case to review.' };
  const item = c.evidence.find((entry) => entry.id === evidenceId);
  if (!item) return { ok: false, text: 'No such evidence.' };
  if (c.reviewed.includes(evidenceId)) return { ok: false, text: 'You have already been through that one.' };
  if (c.reviewed.length >= 3) return { ok: false, text: 'There is no time to read another file before the hearing.' };
  if (!spend(sim, 0.15)) return { ok: false, text: 'The copying and the investigator cost money you do not have.' };
  item.found = true;
  c.reviewed.push(evidenceId);
  law.reputation = clamp(law.reputation + 1, 0, 100);
  law.ethics = clamp(law.ethics + (item.strength >= 3 ? 1 : 0), 0, 100);
  const text = item.strength >= 3 ? `${item.label}. It is as good as it looked in the index.` : item.strength === 2 ? `${item.label}. Useful, if you can put it in front of the right person.` : `${item.label}. Thin, and getting thinner.`;
  return { ok: true, text, strength: item.strength };
}

export function chooseTactic(sim: Sim, tactic: LegalTactic): { ok: boolean; text: string } {
  const law = lawOf(sim);
  const c = law?.activeCase;
  if (!law || !c) return { ok: false, text: 'There is no case.' };
  if (tactic === 'plea' && c.kind !== 'criminal' && c.kind !== 'cartel') return { ok: false, text: 'There is no plea to enter in a civil matter.' };
  c.tactic = tactic;
  if (tactic === 'settle') return { ok: true, text: 'You open a settlement conversation. The other side pretends to be surprised.' };
  if (tactic === 'plea') return { ok: true, text: 'You advise a plea. The client wants to know what it costs, and the answer is not only money.' };
  return { ok: true, text: 'You set the case down for trial. The diary fills with the date.' };
}

export function handleWitness(sim: Sim, approach: 'call' | 'discredit' | 'skip'): { ok: boolean; text: string; tags: string[] } {
  const law = lawOf(sim);
  const c = law?.activeCase;
  if (!law || !c) return { ok: false, text: 'There is no case.', tags: [] };
  c.witness = approach;
  if (approach === 'call') {
    law.reputation = clamp(law.reputation + 2, 0, 100);
    return { ok: true, text: 'You put the witness in the box and let them talk. It is a gamble with a transcript.', tags: ['Score +', 'Reputation +2'] };
  }
  if (approach === 'discredit') {
    law.ethics = clamp(law.ethics - 4, 0, 100);
    law.reputation = clamp(law.reputation + 1, 0, 100);
    return { ok: true, text: 'You go after the witness’s character. It may work; it will be remembered.', tags: ['Score ++', 'Ethics −4'] };
  }
  return { ok: true, text: 'You leave the witness alone. Quiet, safe and sometimes the right answer.', tags: ['No risk'] };
}

export function useLeverage(sim: Sim, leverage: 'legal' | 'aggressive' | 'bribe'): { ok: boolean; text: string; tags: string[] } {
  const s = sim.state;
  const law = lawOf(sim);
  const c = law?.activeCase;
  if (!law || !c) return { ok: false, text: 'There is no case.', tags: [] };
  if (leverage === 'legal') {
    if (!spend(sim, 0.6)) return { ok: false, text: 'The specialist opinion costs money you do not have.', tags: [] };
    c.leverage = 'legal';
    law.reputation = clamp(law.reputation + 1, 0, 100);
    return { ok: true, text: 'You buy the expert opinion. It says what you need it to say, within the law.', tags: ['Score +', 'Cost 0.6 weeks'] };
  }
  if (leverage === 'aggressive') {
    c.leverage = 'aggressive';
    law.ethics = clamp(law.ethics - 3, 0, 100);
    s.player.paths.crime.heat = clamp(s.player.paths.crime.heat + 3, 0, 100);
    return { ok: true, text: 'You lean on the other side’s timetable. It works, and somebody makes a note.', tags: ['Score ++', 'Heat +3'] };
  }
  if (!spend(sim, 1.5)) return { ok: false, text: 'The envelope is heavier than your cash this week.', tags: [] };
  c.leverage = 'bribe';
  law.bribeExposure = clamp(law.bribeExposure + 12, 0, 100);
  law.ethics = clamp(law.ethics - 10, 0, 100);
  s.player.paths.crime.heat = clamp(s.player.paths.crime.heat + 6, 0, 100);
  return { ok: true, text: 'Money changes hands in a way that leaves no receipt and one witness.', tags: ['Score +++', 'Ethics −10', 'Exposure +12'] };
}

/** Try the case, settle it, or enter a plea. The roll is on the legal stream. */
export function resolveLawCase(sim: Sim): { ok: boolean; text: string; tags: string[] } {
  const s = sim.state;
  const law = lawOf(sim);
  const c = law?.activeCase;
  if (!law || !c) return { ok: false, text: 'There is no case to resolve.', tags: [] };
  if (!c.tactic) return { ok: false, text: 'Choose a tactic before the hearing.', tags: [] };
  const evidence = c.evidence.filter((entry) => entry.found).reduce((sum, entry) => sum + entry.strength, 0);
  const skills = (s.player.attributes.analytical + s.player.attributes.charisma + s.player.attributes.assertiveness) / 3;
  let score = 0.28 + evidence * 0.055 + skills * 0.022 + law.reputation / 400;
  if (c.tactic === 'trial') score += 0.1;
  if (c.tactic === 'plea') score += 0.08;
  if (c.witness === 'call') score += 0.06;
  if (c.witness === 'discredit') score += 0.11;
  if (c.leverage === 'legal') score += 0.09;
  if (c.leverage === 'aggressive') score += 0.12;
  if (c.leverage === 'bribe') score += 0.24;
  score = clamp(score, 0.05, 0.95);
  const stakeBp = c.stake === 'high' ? 12 : c.stake === 'major' ? 8 : 5;
  const roll = sim.rng.legal.next();
  const won = c.tactic === 'settle' ? roll < score + 0.08 : roll < score;
  let result: NonNullable<LegalCase['result']> = won ? 'won' : 'lost';
  if (c.tactic === 'settle') result = 'settled';
  if (c.tactic === 'plea') result = 'plea';

  law.reputation = clamp(law.reputation + (won ? stakeBp / 2 : -stakeBp), 0, 100);
  law.ethics = clamp(law.ethics + (c.leverage === 'bribe' ? -8 : 0) + (c.tactic === 'plea' ? -2 : 0), 0, 100);
  if (won) law.wins += 1;
  else law.losses += 1;

  const fee = c.tactic === 'settle' ? money(c.fee.currency, c.fee.units / 2n) : c.tactic === 'plea' ? money(c.fee.currency, (c.fee.units * 3n) / 5n) : won ? c.fee : money(c.fee.currency, c.fee.units / 4n);
  addMoney(sim, fee);

  let exposure = false;
  if (c.leverage === 'bribe') {
    exposure = sim.rng.legal.chance(0.28 + law.bribeExposure / 400);
    if (exposure) {
      law.ethics = clamp(law.ethics - 20, 0, 100);
      law.reputation = clamp(law.reputation - 15, 0, 100);
      s.player.paths.crime.heat = clamp(s.player.paths.crime.heat + 12, 0, 100);
      law.bribeExposure = clamp(law.bribeExposure + 15, 0, 100);
      if (law.bribeExposure >= 40 && sim.rng.legal.chance(0.45)) {
        law.disbarred = true;
        law.active = false;
        s.player.flags.push('disbarred');
        headline(sim, 'Struck off', `${s.player.firstName} ${s.player.surname} is struck off the roll after a tribunal into the handling of a case.`);
      }
    }
  }

  const outcome =
    result === 'plea'
      ? `A plea on reduced terms. The client gets a shorter sentence and a longer memory.`
      : result === 'settled'
        ? `A settlement, signed in a room without windows. Nobody wins, which is what a settlement is.`
        : won
          ? `The verdict comes back your way. The fee clears; the client shakes your hand.`
          : `The verdict goes against you. The fee is reduced and the loss goes in the file with your name on it.`;
  const tags = [`Fee ${won ? 'paid' : 'part-paid'}`, `Reputation ${won ? '+' : '−'}${stakeBp / 2}`];
  if (exposure) tags.push('Bribe exposed');
  if (law.disbarred) tags.push('Disbarred');

  c.stage = 'closed';
  c.result = result;
  c.outcome = outcome;
  law.lastCaseDay = s.day;
  headline(sim, law.disbarred ? 'A career ends' : `${c.title}: ${result}`, outcome);
  log(sim, { kind: 'milestone', title: `${c.title}: ${result}`, text: outcome, significance: c.stake === 'high' ? 5 : 3, eventId: 'law_verdict' });
  if (law.disbarred) law.activeCase = undefined;
  return { ok: true, text: outcome, tags };
}

export function clearLawCase(sim: Sim): void {
  const law = lawOf(sim);
  if (law) law.activeCase = undefined;
}

export function promotionReady(s: GameState): { ready: boolean; next: string; needs: string[] } {
  const law = s.law;
  if (!law) return { ready: false, next: '', needs: ['Join the profession'] };
  const nextRank = Math.min(3, law.rank + 1);
  const needs: string[] = [];
  const winBar = nextRank === 1 ? 2 : nextRank === 2 ? 6 : 12;
  const repBar = nextRank === 1 ? 48 : nextRank === 2 ? 60 : 70;
  if (law.wins < winBar) needs.push(`${winBar - law.wins} more wins`);
  if (law.reputation < repBar) needs.push(`Reputation ${repBar}`);
  if (law.ethics < 35) needs.push('Ethics 35');
  return { ready: needs.length === 0 && law.rank < 3, next: lawRankName(s, nextRank), needs };
}

export function promoteLawyer(sim: Sim): { ok: boolean; text: string } {
  const s = sim.state;
  const law = lawOf(sim);
  if (!law) return { ok: false, text: 'You are not in practice.' };
  const check = promotionReady(s);
  if (!check.ready) return { ok: false, text: check.needs.join(', ') };
  law.rank = Math.min(3, law.rank + 1);
  law.retainerWeeks = law.rank === 3 ? 2.4 : law.rank === 2 ? 1.6 : 1;
  s.player.flags.push(`law_rank_${law.rank}`);
  log(sim, { kind: 'milestone', title: `Made ${lawRankName(s, law.rank)}`, text: `The rank is real, the door has your name on it, and the work gets harder.`, significance: 4, eventId: 'law_promotion' });
  return { ok: true, text: `You are now ${lawRankName(s, law.rank)}.` };
}

export function lawTick(sim: Sim): string[] {
  const s = sim.state;
  const law = lawOf(sim);
  if (!law) return [];
  const income = weeksMoney(sim, law.retainerWeeks);
  addMoney(sim, income);
  law.reputation = clamp(law.reputation + (law.wins > law.losses ? 1 : 0), 0, 100);
  return [`Retainer paid: ${law.retainerWeeks.toFixed(1)} weeks.`];
}

function headline(sim: Sim, title: string, text: string): void {
  sim.state.headlines ??= [];
  sim.state.headlines.push({ day: sim.state.day, kind: 'divergence', title, text });
}

/** A compact status for the tab header. */
export function lawSummary(s: GameState): { rank: string; reputation: number; ethics: number; wins: number; losses: number; disbarred: boolean } | undefined {
  const law = lawView(s);
  if (!law) return undefined;
  return { rank: lawRankName(s, law.rank), reputation: law.reputation, ethics: law.ethics, wins: law.wins, losses: law.losses, disbarred: law.disbarred };
}

