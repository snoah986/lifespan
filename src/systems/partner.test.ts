import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { createNpc } from '../engine/sim';
import type { Npc } from '../engine/state';
import { weeklyIncome } from './finance';
import { childLife, childrenMonthly, coachChild, tastes, withChild } from './parenting';
import { askWork, chooseBabyName, doTogether, endAffair, expectBaby, familyPlanningView, howThingsAre, monthlyChance, partnerMonthly, partnerState, planFamily, refuseWish, resolveBabyName, resolveFamilyPlan, startAffair } from './partner';
import { partnerWeeklyIncome } from './partnerWork';

const content = loadContentDir('content');

function couple(seed: string, age = 28, year = 1990): { g: Game; partner: Npc } {
  const g = Game.start(createLifeState(seed, { year, city: 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round((age + 0.3) * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished' };
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', s.day), 60);
  s.queue = [];
  const partner = createNpc(g.sim, g.sim.rng.npc, { sex: s.player.sex === 'female' ? 'male' : 'female', birthDay: s.player.birthDay, bond: 'spouse', context: 'romance', relationship: 70 });
  return { g, partner };
}
const months = (g: Game, n: number, each?: () => void) => {
  for (let i = 0; i < n; i++) { g.state.day += 30; each?.(); partnerMonthly(g.sim); }
};
const children = (g: Game) => Object.values(g.state.npcs).filter((n) => n.relation === 'child');

describe('a partner', () => {
  it('has a job of their own, and its wage reaches the household', () => {
    const { g } = couple('p-work');
    const p = partnerState(g.sim)!;
    expect(p.work!.title.length).toBeGreaterThan(2);
    p.work = { title: 'nurse', pay: 1, status: 'full' };
    const full = weeklyIncome(g.sim).units;
    p.work.status = 'home';
    expect(partnerWeeklyIncome(g.sim).units).toBe(0n);
    expect(weeklyIncome(g.sim).units).toBeLessThan(full);
  });

  it('can say no about their own work', () => {
    const { g, partner } = couple('p-no');
    partner.attributes.ambition = 15;
    partnerState(g.sim)!.work = { title: 'nurse', pay: 1, status: 'full' };
    expect(askWork(g.sim, 'home').ok).toBe(false);
    expect(partnerState(g.sim)!.work!.status).toBe('full');
  });

  it('makes the plan about children count', () => {
    expect(monthlyChance(25)).toBeGreaterThan(monthlyChance(38));
    expect(monthlyChance(46)).toBe(0);
    let trying = 0;
    let waiting = 0;
    for (let i = 0; i < 20; i++) {
      for (const plan of ['trying', 'wait'] as const) {
        const { g } = couple(`p-plan-${i}`);
        expect(planFamily(g.sim, plan).ok).toBe(true);
        months(g, 36);
        if (plan === 'trying') trying += Number(children(g).length > 0);
        else waiting += Number(children(g).length > 0);
      }
    }
    expect(trying).toBeGreaterThanOrEqual(16);
    expect(waiting).toBeLessThanOrEqual(6);
  });

  it('will not start a baby where there cannot be one', () => {
    expect(planFamily(couple('p-old', 52).g.sim, 'trying').ok).toBe(false);
    const { g, partner } = couple('p-same');
    partner.sex = g.state.player.sex;
    expect(planFamily(g.sim, 'trying').ok).toBe(false);
  });

  it('shows the partner’s wishes and worries in plain words', () => {
    const { g, partner } = couple('p-family-view');
    const p = partnerState(g.sim)!;
    p.wishes = [{ kind: 'child', asked: g.state.day, by: g.state.day + 90 }];
    p.strain = 60;
    const view = familyPlanningView(g.sim)!;
    expect(view.partnerName).toBe(partner.firstName);
    expect(view.wants).toContain('asked to talk');
    expect(view.fears).toContain('Things between you need attention first.');
  });

  it('routes family plans and baby names through the shared action flow', () => {
    const { g, partner } = couple('p-family-actions');
    expect(resolveFamilyPlan(g.sim, 'trying')).toContain('agree to try');
    expect(g.state.actions?.history.some((row) => row.kind === 'family_plan')).toBe(true);
    expect(expectBaby(g.sim, partner.id, g.state.day + 30).ok).toBe(true);
    const suggested = familyPlanningView(g.sim)!.partnerSuggestion!;
    expect(resolveBabyName(g.sim, suggested)).toContain('chosen');
    expect(g.state.actions?.history.some((row) => row.kind === 'family_name')).toBe(true);
    expect(g.state.actions?.inbox.some((item) => item.title === 'A name for the baby')).toBe(true);
  });

  it('uses the chosen name in the birth record and notice', () => {
    const { g, partner } = couple('p-name-at-birth');
    expect(expectBaby(g.sim, partner.id, g.state.day + 30).ok).toBe(true);
    const chosen = familyPlanningView(g.sim)!.partnerSuggestion!;
    expect(chooseBabyName(g.sim, chosen).ok).toBe(true);
    g.state.day += 30;
    partnerMonthly(g.sim);
    const child = children(g)[0]!;
    expect(child.firstName).toBe(chosen);
    expect(g.state.legacy.find((row) => row.id === child.id)?.name).toBe(`${chosen} ${child.surname}`);
    expect([...g.state.inbox].reverse().find((item) => item.subject === 'A new arrival')?.body).toContain(chosen);
  });

  it('asks for things by a date, and minds when the date goes by', () => {
    const { g, partner } = couple('p-wish');
    const p = partnerState(g.sim)!;
    p.wishes = [{ kind: 'away', asked: g.state.day, by: g.state.day + 90 }];
    expect(doTogether(g.sim, 'away').ok).toBe(true);
    expect(p.wishes).toHaveLength(0);
    p.wishes = [{ kind: 'marry', asked: g.state.day, by: g.state.day + 20 }, { kind: 'near_family', asked: g.state.day, by: g.state.day + 20, area: 'Somewhere else' }];
    expect(refuseWish(g.sim, 'marry').ok).toBe(true);
    const before = partner.relationship;
    g.state.day += 30;
    partnerMonthly(g.sim);
    expect(p.brokenDay).toBe(g.state.day);
    expect(partner.relationship).toBeLessThan(before);
    expect(howThingsAre(g.sim).length).toBeGreaterThan(10);
  });

  it('keeps an ordinary marriage together on its own, and loses a neglected one', () => {
    let kept = 0;
    for (let i = 0; i < 12; i++) {
      const { g, partner } = couple(`p-keep-${i}`);
      months(g, 120);
      kept += Number(partner.bond === 'spouse');
    }
    expect(kept).toBeGreaterThanOrEqual(8);
    const { g, partner } = couple('p-lost');
    const money = g.state.player.money.units;
    months(g, 200, () => { const p = partnerState(g.sim); if (p) p.strain = 95; });
    expect(partner.bond).toBe('ex_partner');
    expect(g.state.player.money.units).toBeLessThan(money);
  });

  it('is told about an affair by somebody, and the papers only care if you are known', () => {
    const { g } = couple('p-affair');
    expect(startAffair(g.sim).ok).toBe(true);
    const other = g.state.npcs[partnerState(g.sim)!.affair!.npcId]!;
    expect(other.relation).toBeUndefined();
    const papers = g.state.headlines?.length ?? 0;
    months(g, 80, () => { partnerState(g.sim)!.strain = 10; });
    expect(g.state.log.some((e) => e.eventId === 'affair_found_out')).toBe(true);
    expect(g.state.headlines?.length ?? 0).toBe(papers);
    const quiet = couple('p-affair-2').g;
    startAffair(quiet.sim);
    expect(endAffair(quiet.sim).ok).toBe(true);
  });
});

describe('children', () => {
  const kid = (g: Game, age: number) => createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.day - Math.round((age + 0.2) * 365.25), relation: 'child', bond: 'family', context: 'family', relationship: 60 });

  it('have a year, a friend, a worry and something they love', () => {
    const { g } = couple('c-life', 40);
    const child = kid(g, 9);
    const life = childLife(g.sim, child);
    expect(life.now).toMatch(/Year 5/);
    expect(life.friend).toMatch(/\w+ \w+/);
    expect(childLife(g.sim, child)).toEqual(life);
    expect(withChild(g.sim, child.id, 'visit')).toMatch(/wrong age/);
  });

  it('warm to what they love and resent what they hate', () => {
    const { g } = couple('c-taste', 40);
    let seen = 0;
    for (let i = 0; i < 20; i++) {
      const child = kid(g, 10);
      const { loves, hates } = tastes(g.sim, child);
      for (const [path, up] of [[loves.path, true], [hates, false]] as const) {
        if (!path) continue;
        const before = child.relationship;
        coachChild(g.sim, child.id, path);
        expect(child.relationship > before).toBe(up);
        g.state.day += 30;
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(10);
  });

  it('grow up, find work and move out', () => {
    const { g } = couple('c-grown', 50);
    const child = kid(g, 23);
    childrenMonthly(g.sim);
    expect(child.occupation).toBeTruthy();
    expect(childLife(g.sim, child).now).toContain(child.livesIn!);
  });
});
