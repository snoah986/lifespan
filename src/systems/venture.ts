/**
 * The tech founder: a product, a growth curve, and a cap table that gets smaller every time somebody helps.
 *
 * Funding is a trade, not a reward: cash now, equity and board control later. Bootstrapping keeps the company yours and
 * makes every launch a bet on the month. Outages, antitrust heat and a board that stops returning your calls are the
 * cost of scale. Growth rolls live on the isolated `venture` stream.
 */
import { roomFor } from './week';
import { log } from '../engine/events';
import { addMoney, clamp, playerAge, type Sim } from '../engine/sim';
import { formatMoney, money, neg, type Money } from '../engine/money';
import type { GameState, VentureState } from '../engine/state';

export const VENTURE_STAGES: Record<VentureState['stage'], string> = {
  idea: 'Idea',
  mvp: 'Prototype',
  launched: 'Launched',
  growth: 'Growth',
  scale: 'Scale',
};

export type FundingRound = 'angel' | 'vc' | 'ipo' | 'buyout';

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

export function ventureOf(sim: Sim): VentureState | undefined {
  return sim.state.venture;
}

export function ventureView(s: GameState): VentureState | undefined {
  return s.venture?.active ? s.venture : undefined;
}

export function startVenture(sim: Sim, name: string, product: string, bootstrap: boolean): { ok: boolean; text: string } {
  const s = sim.state;
  if (s.venture?.active) return { ok: false, text: 'You already have a company.' };
  if (playerAge(sim) < 18) return { ok: false, text: 'A company needs an adult on the filings.' };
  const full = roomFor(sim, 'founder');
  if (full) return { ok: false, text: full };
  if (!spend(sim, 2)) return { ok: false, text: 'Incorporation, a laptop and three months of runway cost more than you have.' };
  s.venture = {
    active: true,
    name: name.trim() || `${s.player.surname} Systems`,
    product: product.trim() || 'a product nobody has asked for yet',
    stage: 'idea',
    users: 0,
    mrrWeeks: 0,
    equityPct: 100,
    valuationWeeks: 0,
    boardControl: 100,
    regulatoryHeat: 0,
    outages: 0,
    raisedWeeks: bootstrap ? 0 : 2,
    status: 'operating',
  };
  log(sim, { kind: 'milestone', title: 'A company', text: `${s.venture.name} is incorporated. ${bootstrap ? 'Bootstrapped, which means the money is yours to lose.' : 'A small cheque buys the first few months.'}`, significance: 4, eventId: 'venture_start' });
  return { ok: true, text: `${s.venture.name} exists. The product is ${s.venture.product}.` };
}

export function buildPrototype(sim: Sim): { ok: boolean; text: string; tags: string[] } {
  const v = ventureOf(sim);
  if (!v?.active) return { ok: false, text: 'No company.', tags: [] };
  if (v.stage !== 'idea') return { ok: false, text: 'The prototype is already built.', tags: [] };
  if (!spend(sim, 1.5)) return { ok: false, text: 'The contractors want paying.', tags: [] };
  v.stage = 'mvp';
  v.valuationWeeks = 2;
  log(sim, { kind: 'system', title: 'Prototype', text: 'It is ugly, it is slow, and it is yours.', significance: 2, eventId: 'venture_mvp' });
  return { ok: true, text: 'The prototype works on your machine and nobody else’s.', tags: ['Stage: Prototype', 'Cost 1.5 weeks'] };
}

export function launchProduct(sim: Sim): { ok: boolean; text: string; tags: string[] } {
  const s = sim.state;
  const v = ventureOf(sim);
  if (!v?.active) return { ok: false, text: 'No company.', tags: [] };
  if (v.stage !== 'mvp') return { ok: false, text: 'There is nothing to launch yet.', tags: [] };
  if (!spend(sim, 1)) return { ok: false, text: 'The launch costs money you do not have.', tags: [] };
  const reach = s.player.attributes.creativity * 2 + s.player.attributes.charisma;
  v.stage = 'launched';
  v.users = sim.rng.venture.int(150, 700) + reach * 8;
  v.mrrWeeks = Math.round((v.users / 900) * 10) / 10;
  v.lastLaunchDay = s.day;
  const hit = sim.rng.venture.chance(0.18);
  if (hit) v.users = Math.round(v.users * 2.2);
  log(sim, { kind: 'milestone', title: 'Launched', text: `${v.name} is live with ${v.users} users.`, significance: 3, eventId: 'venture_launch' });
  return { ok: true, text: hit ? 'The launch finds a nerve. The sign-up graph goes vertical for a week.' : 'The launch is quiet. A few hundred people kick the tyres.', tags: [`Users ${v.users}`, hit ? 'Hit launch' : 'Soft launch'] };
}

export function bootstrapPush(sim: Sim): { ok: boolean; text: string; tags: string[] } {
  const v = ventureOf(sim);
  if (!v?.active) return { ok: false, text: 'No company.', tags: [] };
  if (v.stage === 'idea') return { ok: false, text: 'Sell something first.', tags: [] };
  if (!spend(sim, 1)) return { ok: false, text: 'Marketing costs money.', tags: [] };
  const growth = 0.12 + sim.rng.venture.next() * 0.18;
  v.users = Math.round(v.users * (1 + growth));
  v.mrrWeeks = Math.round((v.mrrWeeks + v.users / 4000) * 10) / 10;
  v.valuationWeeks = Math.round(v.mrrWeeks * 20);
  return { ok: true, text: 'You do the sales calls yourself. It is slower than a funding round and nobody owns a piece of you.', tags: [`Users +${Math.round(growth * 100)}%`, 'No dilution'] };
}

const ROUNDS: Record<Exclude<FundingRound, 'buyout'>, { dilution: number; cashWeeks: number; board: number; label: string; minUsers: number; minMrr: number }> = {
  angel: { dilution: 8, cashWeeks: 20, board: 4, label: 'Angel round', minUsers: 100, minMrr: 0.2 },
  vc: { dilution: 16, cashWeeks: 65, board: 16, label: 'Series A', minUsers: 1500, minMrr: 1.5 },
  ipo: { dilution: 12, cashWeeks: 220, board: 10, label: 'IPO', minUsers: 25_000, minMrr: 8 },
};

export function raiseRound(sim: Sim, round: Exclude<FundingRound, 'buyout'>): { ok: boolean; text: string; tags: string[] } {
  const s = sim.state;
  const v = ventureOf(sim);
  if (!v?.active) return { ok: false, text: 'No company.', tags: [] };
  const spec = ROUNDS[round];
  if (v.users < spec.minUsers || v.mrrWeeks < spec.minMrr) return { ok: false, text: `${spec.label} needs ${spec.minUsers} users and ${spec.minMrr} weeks of monthly revenue.`, tags: [] };
  if (v.equityPct <= spec.dilution) return { ok: false, text: 'There is not enough of the company left to sell.', tags: [] };
  v.equityPct = Math.round((v.equityPct - spec.dilution) * 10) / 10;
  v.boardControl = clamp(v.boardControl - spec.board, 0, 100);
  v.raisedWeeks += spec.cashWeeks;
  addMoney(sim, weeksMoney(sim, spec.cashWeeks));
  v.valuationWeeks = Math.max(v.valuationWeeks, Math.round(v.mrrWeeks * 24 + spec.cashWeeks * 2));
  if (round === 'vc') v.stage = 'growth';
  if (round === 'ipo') {
    v.stage = 'scale';
    v.regulatoryHeat = clamp(v.regulatoryHeat + 15, 0, 100);
    s.headlines ??= [];
    s.headlines.push({ day: s.day, kind: 'divergence', title: `${v.name} sells its first shares to the public`, text: `The company ${s.player.firstName} ${s.player.surname} started has a share price now, and strangers with opinions about it.` });
  }
  log(sim, { kind: 'milestone', title: spec.label, text: `${v.name} raises ${formatMoney(weeksMoney(sim, spec.cashWeeks), { date: s.day })}. You keep ${v.equityPct}% of it.`, significance: 4, eventId: 'venture_raise' });
  return { ok: true, text: `${spec.label} closed. You keep ${v.equityPct}% and the board keeps a vote.`, tags: [`Dilution −${spec.dilution}%`, `Cash +${spec.cashWeeks} weeks`, `Board ${v.boardControl}`] };
}

export function acceptBuyout(sim: Sim): { ok: boolean; text: string; tags: string[] } {
  const s = sim.state;
  const v = ventureOf(sim);
  if (!v?.active) return { ok: false, text: 'No company to sell.', tags: [] };
  if (v.stage === 'idea') return { ok: false, text: 'Nobody buys an idea with no product.', tags: [] };
  const offerWeeks = Math.max(4, Math.round(v.valuationWeeks * (v.equityPct / 100) * 0.7));
  v.status = 'exited';
  v.active = false;
  addMoney(sim, weeksMoney(sim, offerWeeks));
  s.player.flags.push('sold_company');
  log(sim, { kind: 'milestone', title: 'Acquired', text: `${v.name} is sold. The earn-out is somebody else’s problem.`, significance: 5, eventId: 'venture_exit' });
  return { ok: true, text: `You sign. The company is somebody else’s; the ${formatMoney(weeksMoney(sim, offerWeeks), { date: s.day })} is yours.`, tags: [`Exit +${offerWeeks} weeks`] };
}

export function fightBoard(sim: Sim): { ok: boolean; text: string; tags: string[] } {
  const v = ventureOf(sim);
  if (!v?.active) return { ok: false, text: 'No company.', tags: [] };
  if (v.boardControl >= 55) return { ok: false, text: 'You still control the board. There is nothing to fight.', tags: [] };
  if (!spend(sim, 2)) return { ok: false, text: 'A proxy fight costs money.', tags: [] };
  if (sim.rng.venture.chance(0.45 + v.boardControl / 200)) {
    v.boardControl = clamp(v.boardControl + 18, 0, 100);
    return { ok: true, text: 'You win the vote. The lead investor learns your name is on the door for a reason.', tags: ['Board +18'] };
  }
  v.boardControl = clamp(v.boardControl - 8, 0, 100);
  v.regulatoryHeat = clamp(v.regulatoryHeat + 4, 0, 100);
  return { ok: true, text: 'You lose the vote. The board now has a subcommittee for people like you.', tags: ['Board −8'] };
}

/** A month of company life: growth, outages, heat and the board. */
export function ventureMonthly(sim: Sim): string[] {
  const s = sim.state;
  const v = ventureOf(sim);
  if (!v?.active || v.stage === 'idea' || v.stage === 'mvp') return [];
  const notes: string[] = [];
  const confidence = s.world?.economy?.confidence ?? 60;
  const growth = v.stage === 'scale' ? 0.035 : v.stage === 'growth' ? 0.055 : 0.075;
  v.users = Math.max(0, Math.round(v.users * (1 + growth * (0.6 + confidence / 150) + sim.rng.venture.next() * 0.03 - 0.015)));
  v.mrrWeeks = Math.round((v.users / 950 + (v.stage === 'scale' ? 2 : 0)) * 10) / 10;
  v.valuationWeeks = Math.round(v.mrrWeeks * (18 + confidence / 6));
  v.regulatoryHeat = clamp(v.regulatoryHeat + (v.stage === 'scale' ? 0.8 : 0.3) - 0.2, 0, 100);
  if (v.users > 8000 && v.stage === 'launched') v.stage = 'growth';
  if (sim.rng.venture.chance(0.035)) {
    v.outages += 1;
    v.users = Math.round(v.users * 0.94);
    notes.push('An outage takes the service down for six hours. The status page becomes the most-read page you own.');
  }
  if (v.regulatoryHeat > 65 && sim.rng.venture.chance(0.08)) {
    v.regulatoryHeat = clamp(v.regulatoryHeat - 8, 0, 100);
    notes.push('A regulator opens a file. The lawyers are delighted; the board is not.');
  }
  if (v.boardControl < 40 && sim.rng.venture.chance(0.06)) {
    v.boardControl = clamp(v.boardControl + 5, 0, 100);
    notes.push('The board meets without you on the agenda. You find out on the way in.');
  }
  if (v.regulatoryHeat > 90 && sim.rng.venture.chance(0.1)) {
    v.users = Math.round(v.users * 0.85);
    notes.push('Antitrust action freezes a product line. Growth stalls for the quarter.');
  }
  for (const note of notes) log(sim, { kind: 'system', title: v.name, text: note, significance: 2, eventId: 'venture_month' });
  return notes;
}

export function ventureSummary(s: GameState): { name: string; stage: string; users: number; mrr: number; equity: number; board: number; heat: number } | undefined {
  const v = ventureView(s);
  if (!v) return undefined;
  return { name: v.name, stage: VENTURE_STAGES[v.stage], users: v.users, mrr: v.mrrWeeks, equity: v.equityPct, board: v.boardControl, heat: v.regulatoryHeat };
}
