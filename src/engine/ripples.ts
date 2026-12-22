/**
 * Cross-system ripples: what happens in one pillar of a life (the courts, the firm, the press, the campaign) reaches
 * the others. Called once per simulated month, after the paths and businesses have ticked.
 *
 * Deterministic by design: no RNG stream is read, so adding a ripple can never shift a gameplay roll elsewhere
 * (AGENTS.md invariant 2). One-off ripples are keyed in `state.crossLinks.applied` and fire once; the gentle monthly
 * drifts are proportional to the state that causes them. Every ripple the player should notice is logged and added to
 * `state.ripples`, which feeds the stage ticker and the Chronicle.
 */
import { athleteForm } from '../systems/footballPay';
import { log } from './events';
import { toMajor, money, multiply, sub, compare, type Money } from './money';
import { clamp, playerAge, type Sim } from './sim';
import type { GameState, RippleNote } from './state';
import { yearOfDay } from './calendar';

export type Pillar = RippleNote['from'];

const MAX_FEED = 40;

function links(state: GameState): NonNullable<GameState['crossLinks']> {
  // First sight of a save: count what already happened as seen, so an old conviction does not ripple again.
  const c = state.player.paths.crime;
  state.crossLinks ??= { applied: [], seen: { convictions: c.convictions ?? 0, arrests: c.arrests ?? 0, awards: state.player.paths.fame.awards ?? 0 } };
  state.crossLinks.seen ??= {};
  return state.crossLinks;
}

/** Fire `fn` once per key across the whole life. */
function once(sim: Sim, key: string, fn: () => void): void {
  const l = links(sim.state);
  if (l.applied.includes(key)) return;
  l.applied.push(key);
  fn();
}

/** A counter that has grown since last month: returns how much. */
function grew(sim: Sim, key: string, value: number): number {
  const seen = links(sim.state).seen;
  const before = seen[key] ?? 0;
  seen[key] = value;
  return Math.max(0, value - before);
}

function note(sim: Sim, from: Pillar, to: Pillar[], title: string, text: string, significance = 3): void {
  const s = sim.state;
  (s.ripples ??= []).push({ day: s.day, from, to, title, text });
  if (s.ripples.length > MAX_FEED) s.ripples.splice(0, s.ripples.length - MAX_FEED);
  log(sim, { kind: 'system', title, text, significance, eventId: `ripple_${from}` });
}

const fameTouched = (s: GameState): boolean => s.player.paths.fame.active || (s.player.paths.fame.works?.length ?? 0) > 0;
const liveCompanies = (s: GameState) => (s.business?.companies ?? []).filter((c) => c.status !== 'exited');

/** Monthly cross-system pass. */
export function monthlyRipples(sim: Sim): void {
  const s = sim.state;
  if (s.ended) return;
  justiceRipples(sim);
  businessRipples(sim);
  fameRipples(sim);
  politicsRipples(sim);
  enterpriseRipples(sim);
  wealthPressure(sim);
}

function enterpriseRipples(sim: Sim): void {
  const s = sim.state;
  const crime = s.player.paths.crime;
  const fame = s.player.paths.fame;
  const syndicate = s.syndicate;
  if (syndicate && fame.works?.length && fame.brandImage === 'outlaw') {
    fame.doubleLifeExposure = clamp((fame.doubleLifeExposure ?? 0) + 0.8, 0, 100);
    fame.heat = clamp(fame.heat + 0.4, 0, 100);
    crime.heat = clamp(crime.heat + 0.4, 0, 100);
    once(sim, `syndicate-fame:${yearOfDay(s.day)}`, () => note(sim, 'crime', ['fame', 'politics'], 'The lyrics draw a second look', 'A public feud and the crew’s messages begin to appear in the same set of files. Your name carries further—and brings more heat.', 3));
  }
  for (const fraud of s.schemes ?? []) {
    if (fraud.status !== 'running' || !fraud.caseId) continue;
    for (const company of liveCompanies(s)) company.auditHeat = clamp(company.auditHeat + 0.6, 0, 100);
    s.player.stress = clamp(s.player.stress + 0.35, 0, 100);
    if (fame.active || fame.works?.length) fame.heat = clamp(fame.heat + 0.25, 0, 100);
    once(sim, `fraud-case:${fraud.caseId}`, () => note(sim, 'crime', ['business', 'politics', 'fame'], 'The case reaches the boardroom', 'Investigators follow the money into company books and donor lists. Partners, staff and sponsors start asking what else may surface.', 4));
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Justice → career doors (pipelines.ts already shuts them), business fronts, press, campaign

function justiceRipples(sim: Sim): void {
  const s = sim.state;
  const crime = s.player.paths.crime;
  const fame = s.player.paths.fame;
  const camp = s.politics?.campaign;
  const companies = liveCompanies(s);

  const newConvictions = grew(sim, 'convictions', crime.convictions ?? 0);
  if (newConvictions > 0) {
    const hit: string[] = [];
    for (const c of companies) {
      c.reputation = clamp(c.reputation - 15 * newConvictions, 0, 100);
      c.auditHeat = clamp(c.auditHeat + 20 * newConvictions, 0, 100);
    }
    if (companies.length) hit.push(companies.length === 1 ? `${companies[0]!.name}'s bank calls in a review` : 'your companies\' banks call in reviews');
    if (fameTouched(s)) {
      fame.reputation = clamp((fame.reputation ?? 50) - 15 * newConvictions, 0, 100);
      fame.heat = clamp(fame.heat + 20 * newConvictions, 0, 100);
      hit.push('the papers have a photograph from the court steps');
    }
    if (camp) {
      camp.support = clamp(camp.support - 12 * newConvictions, 0, 100);
      hit.push(`support in ${camp.district} falls away`);
    }
    note(
      sim,
      'justice',
      ['career', ...(companies.length ? (['business'] as const) : []), ...(fameTouched(s) ? (['fame'] as const) : []), ...(camp ? (['politics'] as const) : [])],
      'A record follows you',
      `The conviction goes on file. Vetted professions are closed to you now${hit.length ? `; ${hit.join(', ')}` : ''}.`,
      4,
    );
  }

  const newArrests = grew(sim, 'arrests', crime.arrests ?? 0);
  if (newArrests > 0 && (fameTouched(s) || camp || companies.length)) {
    if (fameTouched(s)) fame.heat = clamp(fame.heat + 8 * newArrests, 0, 100);
    if (camp) camp.support = clamp(camp.support - 4 * newArrests, 0, 100);
    for (const c of companies) c.auditHeat = clamp(c.auditHeat + 5 * newArrests, 0, 100);
    note(sim, 'justice', ['fame', 'politics', 'business'], 'Word of the arrest gets about', 'Nobody has been convicted of anything, as your solicitor keeps saying. People repeat it anyway.', 2);
  }

  for (const c of s.justiceLedger ?? []) {
    if (!c.perpetratorIds.includes(s.player.id)) continue;
    if (c.status === 'acquitted') {
      once(sim, `acquitted:${c.caseId}`, () => {
        if (fameTouched(s)) fame.clout = clamp((fame.clout ?? 0) + 6, 0, 100);
        if (camp) camp.support = clamp(camp.support + 3, 0, 100);
        note(sim, 'justice', ['fame', 'politics'], 'Walked free', 'Not guilty. Some of those who crossed the road to avoid you now cross it to shake your hand.', 3);
      });
    }
  }

  // Sustained police attention reaches the books of any business you run.
  if (crime.heat >= 60) for (const c of companies) c.auditHeat = clamp(c.auditHeat + 1, 0, 100);
}

// ---------------------------------------------------------------------------------------------------------------------
// Business → personal wealth, stress, the press

function businessRipples(sim: Sim): void {
  const s = sim.state;
  const p = s.player;
  const fame = p.paths.fame;
  for (const c of liveCompanies(s)) {
    if (c.public) {
      once(sim, `ipo:${c.id}`, () => {
        if (fameTouched(s)) fame.clout = clamp((fame.clout ?? 0) + 8, 0, 100);
        p.stress = clamp(p.stress + 4, 0, 100);
        note(sim, 'business', ['money', 'fame'], `${c.name} is a listed company`, 'Your name is on a prospectus and your wealth now moves with a share price you can check every morning, and do.', 3);
      });
    }
    const overstretched = c.debt.units > 0n && compare(c.debt, c.valuation) > 0;
    if (overstretched) {
      p.stress = clamp(p.stress + 1, 0, 100);
      once(sim, `overstretched:${c.id}:${yearOfDay(s.day)}`, () =>
        note(sim, 'business', ['money'], `${c.name} owes more than it is worth`, 'The bank wants a personal guarantee. You sleep less.', 2),
      );
    }
    if (c.status === 'distressed') p.happiness = clamp(p.happiness - 1, 0, 100);
    // A scandal at the firm finds the founder.
    if (c.auditHeat >= 80 && fameTouched(s)) fame.heat = clamp(fame.heat + 1, 0, 100);
  }

  // Market regimes: a downturn year is felt by anyone holding paper.
  const year = yearOfDay(s.day);
  const downturn = (year >= 1973 && year <= 1975) || (year >= 1980 && year <= 1981) || year === 1987 || (year >= 1990 && year <= 1991) || (year >= 2000 && year <= 2002) || (year >= 2008 && year <= 2009) || year === 2020;
  const exposed = liveCompanies(s).length > 0 || (s.business?.positions.length ?? 0) > 0;
  if (downturn && exposed) {
    once(sim, `downturn:${year}`, () => {
      p.stress = clamp(p.stress + 5, 0, 100);
      note(sim, 'business', ['money', 'politics'], 'The downturn reaches your books', `${year} is a bad year to own things. Valuations soften, lenders tighten and everyone you meet has a theory.`, 2);
    });
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Fame → business leverage, campaign, public standing

function fameRipples(sim: Sim): void {
  const s = sim.state;
  const fame = s.player.paths.fame;
  if (!fameTouched(s)) return;
  const clout = fame.clout ?? 0;
  const rep = fame.reputation ?? 50;

  // Endorsement leverage: a known face sells product; a disliked one does not.
  for (const c of liveCompanies(s)) {
    if (!['media', 'retail', 'hospitality', 'franchise', 'tech'].includes(c.sector)) continue;
    const target = clamp(50 + (rep - 50) * 0.6 + clout * 0.25, 0, 100);
    c.reputation = clamp(c.reputation + clamp((target - c.reputation) / 12, -1.5, 1.5), 0, 100);
    c.clout = clamp(c.clout + clamp((clout - c.clout) / 20, -1, 1), 0, 100);
    if (fame.brandImage === 'outlaw' && ['media', 'tech', 'finance'].includes(c.sector)) c.auditHeat = clamp(c.auditHeat + 0.35, 0, 100);
    if (fame.brandImage === 'clean' && fame.heat >= 65) c.reputation = clamp(c.reputation - 0.4, 0, 100);
  }

  // A campaign rides (or drowns in) the candidate's public standing.
  const camp = s.politics?.campaign;
  if (camp) {
    camp.media = clamp(camp.media + clamp((clout - camp.media) / 25, -1, 1.5), 0, 100);
    camp.support = clamp(camp.support + clamp((rep - 50) / 40 - fame.heat / 70, -2, 1.5), 0, 100);
    if (fame.brandImage === 'outlaw' && camp.planks.some((plank) => plank === 'crime' || plank === 'policing')) camp.support = clamp(camp.support - 0.7, 0, 100);
  }

  // A sports career's form feeds public love. The player can pivot to pundit work or club ownership in Fame.
  const form = athleteForm(s);
  if (fame.lane === 'sports' && form !== undefined) {
    if (form >= 0.78) { fame.love = clamp((fame.love ?? 50) + 0.45, 0, 100); fame.clout = clamp((fame.clout ?? 0) + 0.35, 0, 100); }
    if (form < 0.3) fame.heat = clamp(fame.heat + 0.25, 0, 100);
  }
  if (fame.sportsClub && camp?.planks.includes('sports')) camp.support = clamp(camp.support + 0.3, 0, 100);

  // Partners and exes have their own memories. Being famous changes what a falling-out can cost.
  const partner = fame.powerCoupleId ? s.npcs[fame.powerCoupleId] : undefined;
  if (partner && partner.deathDay === undefined && partner.relationship < 15) {
    fame.love = clamp((fame.love ?? 50) - 0.7, 0, 100);
    fame.heat = clamp(fame.heat + 0.5, 0, 100);
    once(sim, `power-couple-row:${yearOfDay(s.day)}`, () => note(sim, 'fame', ['fame', 'money'], 'A private split goes public', `${partner.firstName} and the star are no longer in step. The joint deal is under pressure, and every old photograph gets a new caption.`, 3));
  }
  const bitterEx = Object.values(s.npcs).find((npc) => npc.bond === 'ex_partner' && npc.deathDay === undefined && npc.grudge >= 8);
  if (bitterEx && fame.heat >= 25) {
    once(sim, `ex-leak:${bitterEx.id}:${yearOfDay(s.day)}`, () => {
      fame.heat = clamp(fame.heat + 8, 0, 100); fame.love = clamp((fame.love ?? 50) - 5, 0, 100);
      note(sim, 'fame', ['fame', 'politics'], 'An old message gets out', `${bitterEx.firstName} shares a private story. The details are small; the timing is not.`, 3);
    });
  }

  if (s.player.paths.crime.active && fame.rank >= 1 && fame.brandImage === 'outlaw') {
    fame.doubleLifeExposure = clamp((fame.doubleLifeExposure ?? 0) + 0.5, 0, 100);
    s.player.paths.crime.heat = clamp(s.player.paths.crime.heat + 0.3, 0, 100);
  }

  const awards = grew(sim, 'awards', fame.awards ?? 0);
  if (awards > 0) {
    for (const c of liveCompanies(s)) c.reputation = clamp(c.reputation + 4, 0, 100);
    if (camp) camp.support = clamp(camp.support + 3, 0, 100);
    s.player.happiness = clamp(s.player.happiness + 4, 0, 100);
    note(sim, 'fame', ['business', 'politics'], 'A trophy on the mantelpiece', 'The award opens doors that were merely ajar: sponsors return calls, and a party whip asks if you have ever thought of standing.', 3);
  }

  if (fame.heat >= 75) {
    once(sim, `scandal:${yearOfDay(s.day)}`, () => {
      for (const c of liveCompanies(s)) c.reputation = clamp(c.reputation - 6, 0, 100);
      if (camp) camp.support = clamp(camp.support - 5, 0, 100);
      note(sim, 'fame', ['business', 'politics'], 'The story will not die', 'Press heat this high leaves the building with you. Your companies field calls about you; so does your campaign.', 3);
    });
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Politics → companies, household

function politicsRipples(sim: Sim): void {
  const s = sim.state;
  const companies = liveCompanies(s);
  for (const b of s.politics?.bills ?? []) {
    if (b.status !== 'passed') continue;
    once(sim, `bill:${b.id}`, () => {
      const effects: string[] = [];
      if (companies.length && b.area === 'economy' && b.direction === 'growth') {
        for (const c of companies) c.marginBp = clamp(c.marginBp + 150, 0, 9000);
        effects.push('margins at your companies improve');
      }
      if (companies.length && b.area === 'economy' && b.direction === 'redistribute') {
        for (const c of companies) c.valuation = multiply(c.valuation, 0.97);
        effects.push('the market marks your companies down for the new tax');
      }
      if (companies.length && b.lobby.includes('business')) {
        for (const c of companies) c.clout = clamp(c.clout + 5, 0, 100);
        effects.push('the business lobby remembers who carried their bill');
      }
      if (b.area === 'housing' && b.direction === 'tenants' && s.player.assets?.housing.tenure === 'renting') {
        s.player.happiness = clamp(s.player.happiness + 2, 0, 100);
        effects.push('your own rent eases');
      }
      if (b.area === 'health' && b.direction === 'invest') {
        s.player.health = clamp(s.player.health + 2, 0, 100);
        s.player.stress = clamp(s.player.stress - 2, 0, 100);
        effects.push('the waiting list moves for you too');
      }
      if (!effects.length) return;
      note(sim, 'politics', ['business', 'money'], `${b.title}: the consequences`, `${effects.join('; ').replace(/^./, (x) => x.toUpperCase())}.`, 3);
    });
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Balance: a large fortune costs money to keep (staff, school fees, a second home, advisers). Only liquid wealth counts
// (cash, savings, index fund): the family home, the pension and business equity are left out, so an ordinary homeowner
// never pays it and a paper fortune in a company does not drain the founder's cash.

/** Liquid wealth above this many years of average earnings pays an upkeep on the excess. */
const UPKEEP_THRESHOLD_YEARS = 10;
/** Monthly upkeep on the excess, in basis points (≈ 0.6% a year). */
const UPKEEP_BP_MONTH = 5;

function wealthPressure(sim: Sim): void {
  const s = sim.state;
  if (playerAge(sim) < 21) return;
  const awe = sim.economy.averageWeeklyEarnings(s.country, s.day);
  const threshold = multiply(awe, 52 * UPKEEP_THRESHOLD_YEARS);
  const assets = s.player.assets;
  const estate = money(s.player.money.currency, s.player.money.units + (assets?.savings.units ?? 0n) + (assets?.indexFund.units ?? 0n));
  if (compare(estate, threshold) <= 0) return;
  const excess = sub(estate, threshold);
  const upkeep: Money = money(excess.currency, (excess.units * BigInt(UPKEEP_BP_MONTH)) / 10_000n);
  if (upkeep.units <= 0n || s.player.money.units <= 0n) return;
  const paid = upkeep.units > s.player.money.units ? s.player.money : upkeep;
  s.player.money = sub(s.player.money, paid);
  once(sim, 'upkeep:first', () =>
    note(sim, 'money', ['money'], 'The cost of having', `Wealth turns out to be a job. There is staff, insurance, advice on the advice — about ${Math.round(toMajor(multiply(paid, 12))).toLocaleString('en-GB')} a year of it, and rising with the estate.`, 2),
  );
}
