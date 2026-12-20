/**
 * White-collar fraud: schemes run alone or with recruited insiders. Partners make a scheme pay more and hide better,
 * but each takes a cut, and a partner who feels short-changed or frightened talks. Every scheme draws regulator
 * heat; enough of it opens a case (paths → Cases tab), and an exposed scheme puts assets on the table.
 *
 * Schemes: shell-company invoicing, an insider trading ring, tax and grant fraud, rigged public tenders, and a crypto
 * fund. Each needs something real behind it — a company, an office, a market, an era.
 *
 * Pure. Monthly checks draw from day-seeded streams (ventures.ts); the player's own moves use the `events` stream.
 */
import { yearOfDay } from '../engine/calendar';
import { log, systemCard } from '../engine/events';
import { add, multiply, neg, zero, type Money } from '../engine/money';
import { minimumAge } from '../engine/ageRules';
import { addMoney, birthDayForAge, clamp, createNpc, playerAge, type Sim } from '../engine/sim';
import type { Card, FraudScheme } from '../engine/state';
import { week } from '../engine/depthState';
import { recordCrimeCase, setCaseStatus } from '../engine/justiceLedger';
import { inPrison, paths } from './paths';
import { currentOffice } from './politics';
import { addInto, bribedJudgeDismisses, cashText, enforcement, ventureRoll, ventureState } from './ventures';
import { byCountry } from '../world/countries';
import { fileIncident } from '../systems/investigation';
import { applyCrimeShock } from '../systems/economy';

export interface SchemeDef {
  kind: string;
  label: string;
  hint: string;
  /** Setup cost and monthly gross, in average weeks. */
  setupWeeks: number;
  monthlyWeeks: number;
  /** Regulator heat per month before partners and caution. */
  heat: number;
  /** Partner roles that make it work better. */
  roles: string[];
  tags: string[];
}

export const SCHEMES: readonly SchemeDef[] = [
  { kind: 'shell_invoicing', label: 'Shell-company invoicing', hint: 'Bills for consulting nobody did, paid by a company you control.', setupWeeks: 60, monthlyWeeks: 12, heat: 2.5, roles: ['a bent accountant', 'a nominee director'], tags: ['Needs a company', 'Steady take', 'Audit risk'] },
  { kind: 'insider_ring', label: 'Insider trading ring', hint: 'A banker hears about the merger; you buy the options.', setupWeeks: 150, monthlyWeeks: 30, heat: 4, roles: ['an M&A banker', 'a broker'], tags: ['Big take', 'Regulator heat', 'Partners talk'] },
  { kind: 'tax_grant', label: 'Tax and grant fraud', hint: 'Phantom employees, invented research, a refund for VAT never paid.', setupWeeks: 40, monthlyWeeks: 9, heat: 2, roles: ['a payroll clerk'], tags: ['Quiet', 'HMRC or IRS heat'] },
  { kind: 'rigged_tender', label: 'Rigged public tenders', hint: 'A procurement officer, a sealed bid opened early.', setupWeeks: 100, monthlyWeeks: 25, heat: 3, roles: ['a procurement officer', 'a councillor'], tags: ['Needs office or a company', 'Corruption case risk'] },
  { kind: 'crypto_fund', label: 'Crypto fund', hint: 'A token, a white paper, a Discord full of believers.', setupWeeks: 80, monthlyWeeks: 40, heat: 6, roles: ['a developer', 'an influencer'], tags: ['Huge take', 'Collapse risk', 'From 2014'] },
];

export const schemeDef = (kind: string): SchemeDef | undefined => SCHEMES.find((s) => s.kind === kind);

const weeks = (sim: Sim, n: number): Money => multiply(week(sim), n);

function hasCompany(sim: Sim): boolean {
  return (sim.state.business?.companies ?? []).some((c) => c.playerManaged && c.status !== 'exited') || (paths(sim).crime.fronts?.length ?? 0) > 0;
}

export function schemeBlocker(sim: Sim, def: SchemeDef): string | undefined {
  const s = sim.state;
  if (playerAge(sim) < minimumAge(sim, 'crimeSyndicate')) return `Over ${minimumAge(sim, 'crimeSyndicate')}s only.`;
  if (inPrison(sim)) return 'Not from a cell.';
  if ((s.schemes ?? []).filter((x) => x.status === 'running').length >= 3) return 'Three schemes is as many as anyone can keep straight.';
  if ((s.schemes ?? []).some((x) => x.kind === def.kind && x.status === 'running')) return 'Already running.';
  if (def.kind === 'shell_invoicing' && !hasCompany(sim)) return 'Needs a company or a front.';
  if (def.kind === 'rigged_tender' && !currentOffice(s) && !s.politics?.regime && !hasCompany(sim)) return 'Needs an office or a company to bid.';
  if (def.kind === 'crypto_fund' && yearOfDay(s.day) < 2014) return 'Opens in 2014.';
  const cost = weeks(sim, def.setupWeeks);
  if (s.player.money.units < cost.units) return `Needs ${cashText(sim, cost)} to set up.`;
  return undefined;
}

/** Expected numbers for the UI before committing. */
export function schemePreview(sim: Sim, def: SchemeDef, partners: number, playerCut: number) {
  const gross = weeks(sim, def.monthlyWeeks * (1 + partners * 0.35));
  const heat = def.heat * (1 - partners * 0.15) * (1 + enforcement(sim));
  const fair = 1 - playerCut >= partners * 0.15;
  return { setup: cashText(sim, weeks(sim, def.setupWeeks)), monthly: cashText(sim, multiply(gross, playerCut)), heat: Math.round(heat * 10) / 10, snitch: partners === 0 ? 'None' : fair ? 'Low' : 'High' };
}

/** Start a scheme with 0–2 recruited partners; `playerCut` is your share, 0.3–1. */
export function startScheme(sim: Sim, kind: string, partners: number, playerCut: number): string {
  const def = schemeDef(kind);
  if (!def) return 'No such scheme.';
  const why = schemeBlocker(sim, def);
  if (why) return why;
  const n = Math.max(0, Math.min(2, Math.round(partners)));
  const cut = clamp(n === 0 ? 1 : playerCut, 0.3, 1);
  addMoney(sim, neg(weeks(sim, def.setupWeeks)));
  const v = ventureState(sim);
  const each = n ? (1 - cut) / n : 0;
  const fairness = n ? each / 0.15 : 1;
  const scheme: FraudScheme = {
    id: `scheme${v.seq++}`,
    kind,
    started: sim.state.day,
    partners: Array.from({ length: n }, (_, i) => {
      const role = def.roles[i % def.roles.length]!;
      const npc = createNpc(sim, sim.rng.npc, { birthDay: birthDayForAge(sim, sim.rng.npc, 30 + sim.rng.npc.int(0, 20)), context: 'work', bond: 'acquaintance', relationship: 15, occupation: role.replace(/^an? /, '') });
      return { npcId: npc.id, cut: each, loyalty: clamp(40 + fairness * 25, 10, 90), role };
    }),
    playerCut: cut,
    take: zero(sim.state.player.money.currency),
    heat: 0,
    status: 'running',
  };
  (sim.state.schemes ??= []).push(scheme);
  log(sim, { kind: 'event', title: `A scheme begins: ${def.label}`, text: n ? `With ${n} partner${n === 1 ? '' : 's'}, keeping ${Math.round(cut * 100)}%.` : 'Alone.', significance: 3, eventId: 'fraud_start' });
  return n ? `${def.label}, with ${n} insider${n === 1 ? '' : 's'}. You keep ${Math.round(cut * 100)}%.` : `${def.label}, alone. Every pound is yours, and so is every risk.`;
}

export function windDown(sim: Sim, id: string): string {
  const scheme = sim.state.schemes?.find((x) => x.id === id && x.status === 'running');
  if (!scheme) return 'Nothing running.';
  scheme.status = 'wound_down';
  for (const p of scheme.partners) p.loyalty = clamp(p.loyalty - 10, 0, 100);
  return 'Shredders, a new phone, a long holiday. The money stops; the paper trail does not vanish overnight.';
}

/** Pay a partner more to keep them sweet. */
export function sweetenPartners(sim: Sim, id: string): string {
  const scheme = sim.state.schemes?.find((x) => x.id === id && x.status === 'running');
  if (!scheme || !scheme.partners.length) return 'No partners to sweeten.';
  if (scheme.playerCut <= 0.35) return 'You cannot give away more than you keep.';
  scheme.playerCut = clamp(scheme.playerCut - 0.1, 0.3, 1);
  for (const p of scheme.partners) {
    p.cut += 0.1 / scheme.partners.length;
    p.loyalty = clamp(p.loyalty + 15, 0, 100);
  }
  return `You keep ${Math.round(scheme.playerCut * 100)}% now. The partners stop asking questions.`;
}

function fileFraudIncident(sim: Sim, scheme: FraudScheme, def: SchemeDef, turncoat?: FraudScheme['partners'][number]): void {
  const evidence: { kind: 'witness' | 'financial' | 'document'; strength: number; heldBy: string; note: string }[] = [
    { kind: 'financial', strength: 55, heldBy: 'police', note: 'Transaction records from the scheme.' },
    { kind: 'document', strength: 40, heldBy: 'police', note: 'Emails and paperwork from the scheme.' },
  ];
  if (turncoat) evidence.unshift({ kind: 'witness', strength: 60, heldBy: 'police', note: `${turncoat.role} gave a statement to the regulator.` });
  fileIncident(
    sim,
    {
      kind: 'fraud',
      place: { where: sim.state.city, neighbourhood: sim.state.player.neighbourhood, country: sim.state.country },
      offenderIds: [sim.state.player.id, ...scheme.partners.map((partner) => partner.npcId)],
      witnessIds: turncoat ? [turncoat.npcId] : [],
      evidence,
      severity: 4,
      summary: turncoat
        ? `${def.label}: a partner went to the regulator and described how the scheme worked.`
        : `${def.label}: regulators opened an inquiry into the scheme's records.`,
      jurisdiction: 'regulator',
    },
    { actionId: `fraud_scheme_${scheme.id}` },
  );
  applyCrimeShock(sim, 'fraud', {
    actor: { type: 'system', name: 'financial regulators' },
    origin: 'npc_decision',
    label: `${def.label} inquiry`,
  });
}

export function tickFraud(sim: Sim): Card | undefined {
  const schemes = sim.state.schemes;
  if (!schemes?.length) return undefined;
  const enf = enforcement(sim);
  let card: Card | undefined;
  for (const scheme of schemes) {
    const def = schemeDef(scheme.kind)!;
    const rng = ventureRoll(sim, `fraud:${scheme.id}`);
    if (scheme.status !== 'running') {
      scheme.heat = clamp(scheme.heat - 3, 0, 100);
      continue;
    }
    if (inPrison(sim)) continue;
    const gross = weeks(sim, def.monthlyWeeks * (1 + scheme.partners.length * 0.35) * (0.8 + rng.next() * 0.4));
    const mine = multiply(gross, scheme.playerCut);
    addMoney(sim, mine);
    scheme.take = addInto(sim, scheme.take, mine);
    scheme.heat = clamp(scheme.heat + def.heat * (1 - scheme.partners.length * 0.15) * (1 + enf) + rng.next(), 0, 100);
    for (const p of scheme.partners) p.loyalty = clamp(p.loyalty + (p.cut >= 0.15 ? 0.5 : -1.5) - scheme.heat / 60, 0, 100);
    // Crypto funds collapse.
    if (def.kind === 'crypto_fund' && rng.chance(0.03 + scheme.heat / 1000)) scheme.heat = clamp(scheme.heat + 40, 0, 100);
    if (card) continue;
    // A partner turns: a case with a witness.
    const turncoat = scheme.partners.find((p) => p.loyalty < 25);
    if (turncoat && rng.chance(0.25)) {
      const c = recordCrimeCase(sim, { crimeType: 'fraud', stolenAmount: scheme.take.units, forensicClues: ['a partner’s testimony', 'emails'], witnessIds: [turncoat.npcId] });
      c.status = 'investigating';
      fileFraudIncident(sim, scheme, def, turncoat);
      scheme.caseId = c.caseId;
      scheme.heat = clamp(scheme.heat + 25, 0, 100);
      const npc = sim.state.npcs[turncoat.npcId];
      if (npc) npc.grudge = clamp(npc.grudge + 8, 0, 20);
      card = systemCard(sim, 'fraud_betrayal', {
        title: `${npc?.firstName ?? 'A partner'} has been to the regulator`,
        body: `${def.label}: ${turncoat.role} is cooperating. There is a case file with your name in it.`,
        interrupt: 'danger',
        category: 'crime',
        significance: 4,
        choices: [
          { id: 'pay_silence', label: 'Pay for silence', hint: 'A large sum and a new life abroad.', tags: ['-Cash', 'Witness may recant'] },
          { id: 'threaten', label: 'Lean on them', hint: 'A reminder of what they stand to lose.', tags: ['Witness may drop', 'Intimidation charge risk'] },
          { id: 'self_report', label: 'Self-report', hint: 'Walk in with a lawyer and a confession.', tags: ['Settlement', 'Assets seized', 'No prison'] },
        ],
      });
      card.roles = { scheme: scheme.id, partner: turncoat.npcId };
      continue;
    }
    // Enough heat opens an investigation.
    if (scheme.heat >= 80 && !scheme.caseId) {
      const c = recordCrimeCase(sim, { crimeType: 'fraud', stolenAmount: scheme.take.units, forensicClues: ['transaction records'] });
      c.status = 'investigating';
      fileFraudIncident(sim, scheme, def);
      scheme.caseId = c.caseId;
      card = systemCard(sim, 'fraud_regulator', {
        title: byCountry(sim.state.country, { UK: 'The Serious Fraud Office calls', US: 'The SEC opens an inquiry', DE: 'The Staatsanwaltschaft opens an inquiry' }),
        body: `${def.label}: regulator heat ${Math.round(scheme.heat)}. They want documents by Friday.`,
        interrupt: 'danger',
        category: 'crime',
        significance: 4,
        choices: [
          { id: 'shred', label: 'Shred and stall', hint: 'Lose the paper, find a new server.', tags: ['Obstruction risk', '-Heat if it works'] },
          { id: 'lawyer_up', label: 'Lawyer up', hint: 'A white-collar firm at a thousand an hour, and a bought judge if you have one.', tags: ['-Cash', 'Case may stall', 'Bought judge dismisses'] },
          { id: 'self_report', label: 'Self-report', hint: 'A deal now beats a trial later.', tags: ['Settlement', 'Assets seized', 'No prison'] },
        ],
      });
      card.roles = { scheme: scheme.id };
    }
  }
  return card;
}

/** Seize a share of everything: cash, and the scheme's take. */
function seize(sim: Sim, share: number): Money {
  const lost = multiply(sim.state.player.money.units > 0n ? sim.state.player.money : zero(sim.state.player.money.currency), share);
  addMoney(sim, neg(lost));
  return lost;
}

export function resolveFraudCard(sim: Sim, card: Card, choiceId: string): string {
  const scheme = sim.state.schemes?.find((x) => x.id === card.roles.scheme);
  if (!scheme) return '';
  const rng = sim.rng.events;
  const caseFile = (sim.state.justiceLedger ?? []).find((c) => c.caseId === scheme.caseId);
  const close = (status: 'settled' | 'charged' | 'unsolved') => caseFile && setCaseStatus(sim, caseFile.caseId, status);
  switch (choiceId) {
    case 'pay_silence': {
      const price = weeks(sim, 200);
      addMoney(sim, neg(sim.state.player.money.units >= price.units ? price : sim.state.player.money));
      if (rng.chance(0.6)) {
        close('unsolved');
        scheme.partners = scheme.partners.filter((p) => p.npcId !== card.roles.partner);
        return `${cashText(sim, price)} and a flat in Lisbon. The witness remembers nothing.`;
      }
      return 'They take the money and keep talking. Now there is a payment on the record too.';
    }
    case 'threaten':
      if (rng.chance(0.5)) {
        close('unsolved');
        return 'A visit, a quiet word. The statement is withdrawn.';
      }
      paths(sim).crime.heat = clamp(paths(sim).crime.heat + 15, 0, 100);
      close('charged');
      return 'The visit is on camera. Now it is fraud and witness intimidation.';
    case 'shred':
      if (rng.chance(0.45)) {
        scheme.heat = clamp(scheme.heat - 30, 0, 100);
        return 'The server is wiped, the paper is pulp. The inquiry stalls for lack of anything to read.';
      }
      scheme.status = 'exposed';
      close('charged');
      return 'A junior forgets to shred one box. It is the box.';
    case 'lawyer_up': {
      const fee = weeks(sim, 60);
      addMoney(sim, neg(sim.state.player.money.units >= fee.units ? fee : sim.state.player.money));
      if (bribedJudgeDismisses(sim)) {
        scheme.heat = clamp(scheme.heat - 45, 0, 100);
        close('unsolved');
        return 'The judge rules the search warrant unlawful and the evidence inadmissible. Everyone in the room knows why.';
      }
      scheme.heat = clamp(scheme.heat - 20, 0, 100);
      return 'Letters, motions, privilege claims. The inquiry slows to a crawl.';
    }
    default: {
      scheme.status = 'exposed';
      const lost = seize(sim, 0.4);
      close('settled');
      if (caseFile) caseFile.settlement = lost;
      log(sim, { kind: 'milestone', title: 'Fraud settled', text: `Self-reported; ${cashText(sim, lost)} seized and repaid.`, significance: 4, eventId: 'fraud_settled' });
      return `A deferred prosecution agreement. ${cashText(sim, lost)} goes back, your name goes in the papers, and you stay out of prison.`;
    }
  }
}

export function schemesView(sim: Sim) {
  return (sim.state.schemes ?? []).map((x) => {
    const def = schemeDef(x.kind)!;
    return {
      id: x.id,
      label: def.label,
      status: x.status,
      heat: Math.round(x.heat),
      take: cashText(sim, x.take),
      cut: Math.round(x.playerCut * 100),
      partners: x.partners.map((p) => ({ role: p.role, name: sim.state.npcs[p.npcId]?.firstName ?? 'Someone', loyalty: Math.round(p.loyalty) })),
    };
  });
}
