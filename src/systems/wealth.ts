/**
 * Late-game wealth: stakes proportional to the bankroll. Once a life is worth millions, the presets of ordinary
 * investing stop meaning anything, so big plays are sized as a share of liquid cash and carry real volatility:
 *
 * - Ventures (locked for three years, ten-times-or-nothing), property funds (cashflow), football club stakes
 *   (fame and fan pressure, a monthly drain), leveraged buyouts (borrowed money, interest, margin calls),
 *   sovereign co-investments and buying a newspaper (press heat falls while you own it).
 * - Each month every position moves; leveraged ones pay interest from cash. A buyout that falls through its debt
 *   brings a margin call; a weak operator brings a boardroom fight; a club in a bad run brings the fans.
 * - One big play a month, and only one beat card a month, so it reads as decisions, not admin.
 *
 * Pure: rolls use the `events` stream.
 */
import { log, systemCard } from '../engine/events';
import { add, formatMoney, max, multiply, neg, sub, zero, type Money } from '../engine/money';
import { addMoney, clamp, netWorth, playerAge, type Sim } from '../engine/sim';
import type { Card, WealthPosition } from '../engine/state';
import { cooled, depthState, inWeeks, mark, week } from '../engine/depthState';
import { portfolioNetWorth } from '../world/property';
import { creditStop } from './ordinary/money';
import { byRegion } from '../world/countries';

const cash = (sim: Sim, m: Money) => formatMoney(m, { date: sim.state.day });

/** Wealth tier from total worth in average weeks: 0 ordinary, 1 ~millions, 2 ~tens of millions, 3 ~hundreds of millions+. */
export const TIER_WEEKS = [0, 1500, 15000, 150000] as const;
export const TIER_LABEL = ['Ordinary money', 'Millions', 'Tens of millions', 'Serious fortune'] as const;

export function totalWorth(sim: Sim): Money {
  const positions = (sim.state.depth?.positions ?? []).reduce((sum, p) => add(sum, sub(p.value, p.debt ?? zero(p.value.currency))), zero(sim.state.player.money.currency));
  return add(add(netWorth(sim.state.player), portfolioNetWorth(sim)), positions);
}

export function wealthTier(sim: Sim): 0 | 1 | 2 | 3 {
  const w = inWeeks(sim, totalWorth(sim));
  return w >= TIER_WEEKS[3] ? 3 : w >= TIER_WEEKS[2] ? 2 : w >= TIER_WEEKS[1] ? 1 : 0;
}

interface PlayDef {
  kind: WealthPosition['kind'];
  label: string;
  hint: string;
  tier: 1 | 2 | 3;
  /** Share of liquid cash for each size. */
  sizes: { id: string; label: string; share: number }[];
  /** Minimum stake in average weeks. */
  minWeeks: number;
  drift: number;
  vol: number;
  lockYears: number;
  leverage?: number;
  tags: string[];
}

export const PLAYS: PlayDef[] = [
  { kind: 'venture', label: 'Back a start-up', hint: 'A founder, a deck, a burn rate. Locked for three years.', tier: 1, sizes: [{ id: 'small', label: '5% of cash', share: 0.05 }, { id: 'big', label: '15% of cash', share: 0.15 }], minWeeks: 50, drift: 0.012, vol: 0.16, lockYears: 3, tags: ['10x or zero', 'Locked 3 yrs', 'Boardroom risk'] },
  { kind: 'property_fund', label: 'Buy into a property fund', hint: 'Warehouses and office blocks. Dull, steady, paid monthly.', tier: 1, sizes: [{ id: 'small', label: '10% of cash', share: 0.1 }, { id: 'big', label: '30% of cash', share: 0.3 }], minWeeks: 50, drift: 0.003, vol: 0.02, lockYears: 0, tags: ['+Cashflow', 'Low risk', 'Low upside'] },
  { kind: 'club_stake', label: 'Buy a stake in a football club', hint: 'A seat in the directors’ box and forty thousand opinions.', tier: 2, sizes: [{ id: 'minority', label: '20% of cash', share: 0.2 }, { id: 'control', label: '45% of cash', share: 0.45 }], minWeeks: 3000, drift: 0, vol: 0.05, lockYears: 1, tags: ['+Fame', '-Cashflow', 'Fan pressure'] },
  { kind: 'lbo', label: 'Leveraged buyout', hint: 'Buy a company with mostly borrowed money. Interest every month.', tier: 2, sizes: [{ id: 'small', label: '20% of cash + 2x debt', share: 0.2 }, { id: 'big', label: '40% of cash + 2x debt', share: 0.4 }], minWeeks: 3000, drift: 0.01, vol: 0.08, lockYears: 0, leverage: 2, tags: ['Leverage 3x', '+Upside', 'Margin call risk'] },
  { kind: 'sovereign', label: 'Co-invest with a sovereign fund', hint: 'Ports, airports, desalination. Patient money with politics attached.', tier: 3, sizes: [{ id: 'standard', label: '25% of cash', share: 0.25 }], minWeeks: 30000, drift: 0.007, vol: 0.05, lockYears: 2, tags: ['+Steady growth', 'Locked 2 yrs', 'Political risk'] },
  { kind: 'media', label: 'Buy a newspaper', hint: 'Lose money printing it. Gain the front page.', tier: 3, sizes: [{ id: 'standard', label: '15% of cash', share: 0.15 }], minWeeks: 20000, drift: -0.002, vol: 0.04, lockYears: 0, tags: ['-Press heat', '+Influence', 'Loses money'] },
];

const play = (kind: WealthPosition['kind']) => PLAYS.find((p) => p.kind === kind)!;

export interface PlayView {
  kind: WealthPosition['kind'];
  label: string;
  hint: string;
  tags: string[];
  sizes: { id: string; label: string; stake: string; reason?: string }[];
  reason?: string;
}

/** The plays this fortune can make now, with stakes in money and why any are closed. */
export function wealthPlays(sim: Sim): PlayView[] {
  const tier = wealthTier(sim);
  const liquid = sim.state.player.money;
  const monthUsed = !cooled(sim, 'wealth_play', 28);
  return PLAYS.filter((p) => p.tier <= tier + 1).map((p) => {
    const reason = playerAge(sim) < 18 ? 'Adults only.' : p.tier > tier ? `Opens at ${TIER_LABEL[p.tier]}.` : monthUsed ? 'One big play a month.' : p.leverage ? creditStop(sim) : undefined;
    return {
      kind: p.kind,
      label: p.label,
      hint: p.hint,
      tags: p.tags,
      ...(reason ? { reason } : {}),
      sizes: p.sizes.map((size) => {
        const stake = multiply(liquid, size.share);
        const small = inWeeks(sim, stake) < p.minWeeks;
        return { id: size.id, label: size.label, stake: cash(sim, stake), ...(small ? { reason: `Too small: needs ${cash(sim, multiply(week(sim), p.minWeeks))}.` } : {}) };
      }),
    };
  });
}

export function makePlay(sim: Sim, kind: WealthPosition['kind'], sizeId: string): string {
  const view = wealthPlays(sim).find((p) => p.kind === kind);
  const def = play(kind);
  const size = def.sizes.find((x) => x.id === sizeId);
  if (!view || !size) return 'Not on the table.';
  if (view.reason) return view.reason;
  const sizeView = view.sizes.find((x) => x.id === sizeId)!;
  if (sizeView.reason) return sizeView.reason;
  const s = sim.state;
  const d = depthState(sim);
  const stake = multiply(s.player.money, size.share);
  addMoney(sim, neg(stake));
  const debt = def.leverage ? multiply(stake, def.leverage) : undefined;
  const position: WealthPosition = {
    id: `w${d.seq++}`,
    kind,
    label: positionName(sim, kind),
    value: debt ? add(stake, debt) : stake,
    stake,
    ...(debt ? { debt } : {}),
    openedDay: s.day,
    ...(def.lockYears ? { lockedUntil: s.day + Math.round(def.lockYears * 365) } : {}),
    operator: 50 + sim.rng.events.int(0, 20),
  };
  d.positions.push(position);
  mark(sim, 'wealth_play');
  if (kind === 'club_stake' && s.player.paths.fame.active) s.player.paths.fame.reputation = clamp((s.player.paths.fame.reputation ?? 50) + 4, 0, 100);
  log(sim, { kind: 'milestone', title: `Big play: ${position.label}`, text: `${cash(sim, stake)} into ${position.label}${debt ? `, with ${cash(sim, debt)} borrowed` : ''}.`, significance: 3, eventId: `wealth_${kind}` });
  return `${cash(sim, stake)} goes into ${position.label}.${debt ? ` The bank lends ${cash(sim, debt)}; interest starts next month.` : ''}`;
}

function positionName(sim: Sim, kind: WealthPosition['kind']): string {
  const r = sim.rng.text;
  switch (kind) {
    case 'venture':
      return r.pick(['Quillstack', 'Brightlane Health', 'Orbitly', 'Fernway Logistics', 'Halo Ledger']);
    case 'property_fund':
      return r.pick(['Meridian Property Income', 'Northgate Logistics REIT', 'Castlebar Commercial']);
    case 'club_stake':
      return r.pick(byRegion(sim.state.region, { us: ['Hudson FC', 'Lakeshore United', 'Bay Union'], uk: ['Kingsferry Rovers', 'Ashworth Albion', 'Harbour Town'], de: ['SV Spreetal', 'FC Havelland 09', 'Union Moabit'] }));
    case 'lbo':
      return r.pick(['Corvell Foods', 'Stanbridge Engineering', 'Paxton Retail Group', 'Lindqvist Freight']);
    case 'sovereign':
      return r.pick(['Gulf Ports Partnership', 'Atlantic Airports Fund', 'Desert Water Infrastructure']);
    case 'media':
      return r.pick(byRegion(sim.state.region, { us: ['The Metropolitan Ledger', 'The Evening Courier'], uk: ['The Daily Herald', 'The Sunday Chronicle'], de: ['Der Abendkurier', 'Berliner Morgenblatt'] }));
  }
}

/** Equity: value less debt. */
export const equityOf = (p: WealthPosition): Money => sub(p.value, p.debt ?? zero(p.value.currency));

/** What selling now would bring (a haircut while locked; never below zero). */
export function exitValue(sim: Sim, p: WealthPosition): Money {
  const locked = p.lockedUntil !== undefined && sim.state.day < p.lockedUntil;
  const gross = multiply(p.value, locked ? 0.75 : 0.97);
  return max(zero(p.value.currency), sub(gross, p.debt ?? zero(p.value.currency)));
}

export function exitPosition(sim: Sim, id: string, haircut = 1): string {
  const d = depthState(sim);
  const p = d.positions.find((x) => x.id === id);
  if (!p) return 'Already gone.';
  const proceeds = multiply(exitValue(sim, p), haircut);
  addMoney(sim, proceeds);
  d.positions = d.positions.filter((x) => x.id !== id);
  const gain = sub(proceeds, p.stake);
  log(sim, { kind: 'system', title: `Sold: ${p.label}`, text: `${cash(sim, proceeds)} back (${gain.units >= 0n ? 'up' : 'down'} ${cash(sim, gain.units >= 0n ? gain : neg(gain))}).`, significance: 3, eventId: 'wealth_exit' });
  return `Sold ${p.label} for ${cash(sim, proceeds)}.`;
}

/** Pay down a quarter of a buyout's debt from cash. */
export function payDown(sim: Sim, id: string): string {
  const p = depthState(sim).positions.find((x) => x.id === id);
  if (!p?.debt || p.debt.units <= 0n) return 'No debt on it.';
  const amount = multiply(p.debt, 0.25);
  if (sim.state.player.money.units < amount.units) return `Paying down a quarter needs ${cash(sim, amount)}.`;
  addMoney(sim, neg(amount));
  p.debt = sub(p.debt, amount);
  return `${cash(sim, amount)} off the debt. Less interest, less danger.`;
}

const MONTH_DRIFT_DUBAI = 0.002;

/** Monthly: positions move, interest is paid, and at most one card comes back. */
export function tickWealth(sim: Sim): Card | undefined {
  const d = sim.state.depth;
  if (!d?.positions.length) return undefined;
  const s = sim.state;
  const rng = sim.rng.events;
  let card: Card | undefined;
  for (const p of d.positions) {
    const def = play(p.kind);
    const z = (rng.next() + rng.next() + rng.next() + rng.next() - 2) * 1.73;
    const drift = def.drift + (p.kind === 'sovereign' && s.travel?.hub === 'dubai' ? MONTH_DRIFT_DUBAI : 0) + (p.operator - 50) / 5000;
    const before = p.value;
    p.value = multiply(p.value, Math.exp(drift + def.vol * z));
    p.operator = clamp(p.operator + rng.int(-4, 3), 0, 100);
    if (p.kind === 'property_fund') addMoney(sim, multiply(p.value, 0.004));
    if (p.kind === 'club_stake') addMoney(sim, neg(multiply(p.stake, 0.004)));
    if (p.kind === 'media' && s.player.paths.fame.active) s.player.paths.fame.heat = clamp(s.player.paths.fame.heat - 2, 0, 100);
    if (p.debt && p.debt.units > 0n) {
      const interest = multiply(p.debt, 0.006);
      if (s.player.money.units >= interest.units) addMoney(sim, neg(interest));
      else p.debt = add(p.debt, interest);
      if (!card && p.value.units < multiply(p.debt, 1.15).units) card = marginCard(sim, p);
    }
    if (!card && p.kind === 'club_stake' && p.value.units < multiply(before, 0.95).units && cooled(sim, 'wealth_club', 120)) card = clubCard(sim, p);
    if (!card && (p.kind === 'venture' || p.kind === 'lbo' || p.kind === 'club_stake') && p.operator < 35 && cooled(sim, 'wealth_board', 180)) card = boardCard(sim, p);
  }
  return card;
}

function wealthCard(sim: Sim, kind: string, p: WealthPosition, title: string, body: string, choices: Card['choices']): Card {
  const card = systemCard(sim, kind, { title, body, category: 'money', interrupt: 'money', choices, significance: 3 });
  card.roles = { position: p.id };
  return card;
}

function marginCard(sim: Sim, p: WealthPosition): Card {
  mark(sim, 'wealth_margin');
  return wealthCard(sim, 'wealth_margin', p, `Margin call: ${p.label}`, `The business is worth ${cash(sim, p.value)} and owes ${cash(sim, p.debt!)}. The bank wants comfort by Friday.`, [
    { id: 'inject', label: 'Put more cash in', hint: `Pay a fifth of the debt: ${cash(sim, multiply(p.debt!, 0.2))}.`, tags: ['-Cash', 'Keep the company'] },
    { id: 'fire_sale', label: 'Sell it fast', hint: 'Whatever a buyer will pay this week.', tags: ['Out', '-15% price'] },
    { id: 'default', label: 'Hand back the keys', hint: 'Let the bank have it. Your stake goes, and so does your name in the City.', tags: ['-Stake', '-Reputation'] },
  ]);
}

function boardCard(sim: Sim, p: WealthPosition): Card {
  mark(sim, 'wealth_board');
  return wealthCard(sim, 'wealth_board', p, `Boardroom: ${p.label}`, 'The chief executive and the other investors no longer agree on anything. Both sides want your vote.', [
    { id: 'back_ceo', label: 'Back the chief executive', hint: 'Stability. The doubters go quiet, for now.', tags: ['+Operator grip', 'Same course'] },
    { id: 'replace_ceo', label: 'Bring in a new one', hint: 'A shake-up: the price dips, then maybe climbs.', tags: ['-5% now', 'Upside', 'Disruption'] },
    { id: 'sell_stake', label: 'Sell your stake', hint: 'Let them fight without you.', tags: ['Out', '-10% price'] },
  ]);
}

function clubCard(sim: Sim, p: WealthPosition): Card {
  mark(sim, 'wealth_club');
  return wealthCard(sim, 'wealth_club', p, `${p.label}: the fans turn`, 'Four defeats on the bounce. A banner in the away end has your name on it.', [
    { id: 'spend_big', label: 'Fund a striker', hint: 'Sign someone expensive in January.', tags: ['-Cash', '+Fans', '+Value'] },
    { id: 'balance_books', label: 'Balance the books', hint: 'Hold firm. The accountants applaud; nobody else does.', tags: ['-Reputation', 'Cash safe'] },
    { id: 'sell_up', label: 'Sell up', hint: 'Somebody always wants a club.', tags: ['Out', '+Privacy'] },
  ]);
}

export const WEALTH_BEATS = ['wealth_margin', 'wealth_board', 'wealth_club'] as const;

export function resolveWealthChoice(sim: Sim, card: Card, choiceId: string): string {
  const d = depthState(sim);
  const p = d.positions.find((x) => x.id === card.roles.position);
  if (!p) return 'It was settled without you.';
  const s = sim.state;
  const fame = s.player.paths.fame;
  switch (card.eventId) {
    case 'wealth_margin': {
      if (choiceId === 'inject') {
        const amount = multiply(p.debt!, 0.2);
        const paid = s.player.money.units >= amount.units ? amount : s.player.money;
        addMoney(sim, neg(paid));
        p.debt = sub(p.debt!, paid);
        return `${cash(sim, paid)} goes in. The bank relaxes; your accountant does not.`;
      }
      if (choiceId === 'fire_sale') return exitPosition(sim, p.id, 0.85);
      d.positions = d.positions.filter((x) => x.id !== p.id);
      s.player.flags.push('defaulted');
      if (fame.active) fame.reputation = clamp((fame.reputation ?? 50) - 5, 0, 100);
      log(sim, { kind: 'milestone', title: `Default: ${p.label}`, text: `Handed ${p.label} to the lenders. ${cash(sim, p.stake)} gone.`, significance: 4, eventId: 'wealth_default' });
      return `The bank takes ${p.label}. ${cash(sim, p.stake)} of your money goes with it, and lenders will remember the name.`;
    }
    case 'wealth_board': {
      if (choiceId === 'back_ceo') {
        p.operator = clamp(p.operator + 20, 0, 100);
        return 'You back the chief executive. The dissenters resign within a month.';
      }
      if (choiceId === 'replace_ceo') {
        p.value = multiply(p.value, 0.95);
        p.operator = 60 + sim.rng.events.int(0, 25);
        return 'A new chief executive, a press release, a dip in the price. Now the work starts.';
      }
      return exitPosition(sim, p.id, 0.9);
    }
    case 'wealth_club': {
      if (choiceId === 'spend_big') {
        const fee = multiply(p.stake, 0.08);
        addMoney(sim, neg(s.player.money.units >= fee.units ? fee : s.player.money));
        p.value = multiply(p.value, 1.04);
        if (fame.active) fame.reputation = clamp((fame.reputation ?? 50) + 3, 0, 100);
        return `${cash(sim, fee)} on a striker who scores on debut. For one afternoon you are loved.`;
      }
      if (choiceId === 'balance_books') {
        if (fame.active) fame.reputation = clamp((fame.reputation ?? 50) - 3, 0, 100);
        return 'You hold firm. The phone-ins are brutal, the balance sheet is fine.';
      }
      return exitPosition(sim, p.id, 0.95);
    }
  }
  return '';
}

export interface PositionView {
  id: string;
  label: string;
  kind: WealthPosition['kind'];
  equity: string;
  change: number;
  debt?: string;
  locked?: string;
  exit: string;
  operator: number;
}

export function positionsView(sim: Sim): PositionView[] {
  return (sim.state.depth?.positions ?? []).map((p) => {
    const equity = equityOf(p);
    const change = p.stake.units === 0n ? 0 : Number(equity.units - p.stake.units) / Number(p.stake.units);
    return {
      id: p.id,
      label: p.label,
      kind: p.kind,
      equity: cash(sim, equity),
      change,
      ...(p.debt && p.debt.units > 0n ? { debt: cash(sim, p.debt) } : {}),
      ...(p.lockedUntil !== undefined && sim.state.day < p.lockedUntil ? { locked: 'Locked: selling costs 25%' } : {}),
      exit: cash(sim, exitValue(sim, p)),
      operator: p.operator,
    };
  });
}
