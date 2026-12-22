import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply, money } from '../engine/money';
import { createNpc } from '../engine/sim';
import type { Npc } from '../engine/state';
import { CHARITY_ID, beneficiaryOptions, makeWill, settleEstate, willPreview } from './estate';
import { clearFamilyDebt, familyDebt, familyDebtMonthly, recordFamilyDebt } from './family';
import { coachChild } from './parenting';

const content = loadContentDir('content');

function parentOf(seed: string): { game: Game; child: Npc; second: Npc } {
  const game = Game.start(createLifeState(seed, { year: 1995, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(45 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.player.money = multiply(game.sim.economy.averageWeeklyEarnings('UK', s.day), 100);
  s.queue = [];
  const child = createNpc(game.sim, game.sim.rng.npc, { birthDay: s.day - Math.round(10 * 365.25), relation: 'child', bond: 'family', context: 'family' });
  const second = createNpc(game.sim, game.sim.rng.npc, { birthDay: s.day - Math.round(8 * 365.25), relation: 'child', bond: 'family', context: 'family' });
  s.legacy.push(
    { id: child.id, name: `${child.firstName} ${child.surname}`, relation: 'child', generation: 2, birthDay: child.birthDay },
    { id: second.id, name: `${second.firstName} ${second.surname}`, relation: 'child', generation: 2, birthDay: second.birthDay },
  );
  return { game, child, second };
}

describe('estate: the will editor', () => {
  it('offers children, close people and a charity', () => {
    const { game, child, second } = parentOf('estate-options');
    const ids = beneficiaryOptions(game.sim).map((option) => option.id);
    expect(ids).toContain(child.id);
    expect(ids).toContain(second.id);
    expect(ids).toContain(CHARITY_ID);
  });

  it('honours unequal shares exactly and previews the amounts', () => {
    const { game, child, second } = parentOf('estate-shares');
    makeWill(game.sim, [child.id, second.id], { [child.id]: 3, [second.id]: 1 });
    const preview = willPreview(game.sim);
    expect(preview.signed).toBe(true);
    expect(preview.rows.map((row) => row.share)).toEqual([0.75, 0.25]);
    const total = preview.rows.reduce((sum, row) => sum + row.amount.units, 0n);
    expect(total).toBe(preview.estate.units);
    expect(preview.rows[0]!.amount.units).toBe((preview.estate.units * 3n) / 4n);
  });

  it('falls back to living children with no will', () => {
    const { game, child, second } = parentOf('estate-default');
    expect(willPreview(game.sim).signed).toBe(false);
    const estate = willPreview(game.sim).estate.units;
    settleEstate(game.sim);
    const paid = child.inheritance!.units + second.inheritance!.units;
    expect(paid).toBe(estate);
    expect(child.inheritance!.units).toBeGreaterThan(0n);
  });

  it('lets a charity take a share and leaves the family the rest', () => {
    const { game, child } = parentOf('estate-charity');
    makeWill(game.sim, [child.id, CHARITY_ID]);
    const estate = willPreview(game.sim).estate.units;
    settleEstate(game.sim);
    expect(child.inheritance!.units).toBe(estate / 2n);
  });

  it('carries coaching attributes and path into the heir record', () => {
    const { game, child } = parentOf('estate-legacy');
    coachChild(game.sim, child.id, 'football');
    coachChild(game.sim, child.id, 'football');
    makeWill(game.sim, [child.id]);
    settleEstate(game.sim);
    const record = game.state.legacy.find((member) => member.id === child.id)!;
    expect(record.lifePath).toBe('football');
    expect(record.attributes?.fitness).toBe(child.attributes.fitness);
    expect(record.inherited?.units).toBeGreaterThan(0n);
  });

  it('lets the family react: cut out stings, a bigger share warms, re-signing is quiet', () => {
    const { game, child, second } = parentOf('estate-reactions');
    const [r1, r2, g2] = [child.relationship, second.relationship, second.grudge];
    const note = makeWill(game.sim, [child.id]);
    expect(note).toMatch(new RegExp(`${second.firstName} finds out`));
    expect(note).toMatch(new RegExp(`${child.firstName} is quietly touched`));
    expect(second.relationship).toBe(Math.max(-100, r2 - 15));
    expect(second.grudge).toBe(Math.min(20, g2 + 4));
    expect(child.relationship).toBe(Math.min(100, r1 + 5));
    const again = makeWill(game.sim, [child.id]);
    expect(again).not.toMatch(/finds out|touched/);
    expect(second.relationship).toBe(Math.max(-100, r2 - 15));
  });

  it('refuses an empty will and a dead beneficiary', () => {
    const { game, child } = parentOf('estate-refuse');
    expect(makeWill(game.sim, [])).toMatch(/at least one/i);
    child.deathDay = game.state.day;
    expect(makeWill(game.sim, [child.id])).toMatch(/not alive/i);
    expect(willPreview(game.sim).rows).toHaveLength(0);
  });

  it('passes a negative estate to the next generation as family debt', () => {
    const { game, child } = parentOf('estate-debt');
    game.state.player.money = money(game.state.player.money.currency, -5000000n);
    settleEstate(game.sim);
    expect(child.inheritance).toBeUndefined();
    expect(game.state.family?.debt).toEqual(money(game.state.player.money.currency, 5000000n));
  });

  it('counts a home loan once: it goes with the home, only the rest becomes family debt', () => {
    const settle = (seed: string, cash: bigint) => {
      const { game } = parentOf(seed);
      const s = game.state;
      const gbp = (units: bigint) => money('GBP', units);
      s.player.money = gbp(cash);
      s.player.assets = {
        housing: { tenure: 'mortgaged', homeValue: gbp(1_000_000n), mortgageBalance: gbp(5_000_000n), rateType: 'fixed', yearsLeft: 20 },
        savings: gbp(0n), indexFund: gbp(0n), pensionPot: gbp(0n), lastValuationDay: s.day,
      };
      delete s.property;
      settleEstate(game.sim);
      return familyDebt(s).units;
    };
    expect(settle('estate-loan-once', 0n)).toBe(0n);
    expect(settle('estate-loan-overdrawn', -300_000n)).toBe(300_000n);
  });

  it('is paid down a little each month, or all at once, and never pushes anyone below nothing', () => {
    const { game } = parentOf('estate-debt-paid');
    const s = game.state;
    s.player.money = money('GBP', 1_000_000n);
    recordFamilyDebt(s, money('GBP', 200_000n));
    familyDebtMonthly(game.sim);
    expect(familyDebt(s).units).toBe(150_000n);
    expect(s.player.money.units).toBe(950_000n);
    s.player.money = money('GBP', 0n);
    familyDebtMonthly(game.sim);
    expect(familyDebt(s).units).toBe(150_000n);
    clearFamilyDebt(game.sim);
    expect(familyDebt(s).units).toBe(150_000n);
    s.player.money = money('GBP', 150_000n);
    clearFamilyDebt(game.sim);
    expect(familyDebt(s).units).toBe(0n);
    expect(s.player.money.units).toBe(0n);
    expect(s.log.some((entry) => entry.eventId === 'family_debt_paid')).toBe(true);
  });
});
