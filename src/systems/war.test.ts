import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game, hashPolicy, playToEnd } from '../engine/game';
import { actionFlow, actionInbox } from '../engine/actions';
import { multiply } from '../engine/money';
import { declareWar, politicsOf } from '../paths/politics';
import { peaceDeal, planCampaign, resolveWarTurn, warPlanOptions } from './war';

const content = loadContentDir('content');

function adult(seed: string): Game {
  const g = Game.start(createLifeState(seed, { year: 2000 }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(40 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.player.health = 90;
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings(s.country, s.day), 500);
  s.queue = [];
  return g;
}

function hold(g: Game, officeId: string): void {
  const s = g.state;
  s.politics = {
    bills: [],
    office: { officeId, party: 'Labour', from: s.day },
    terms: [{ officeId, party: 'Labour', from: s.day }],
    standing: { credibility: 70, approval: 55, party: 65, scandal: 0, rivals: 1 },
    forces: { troops: 40_000, readiness: 55, morale: 55, loyalty: 60, budgetWeeks: 8 },
  };
}

function makeCommander(g: Game): void {
  g.state.service = {
    active: true,
    branch: 'army',
    rank: 4,
    loyalty: 60,
    morale: 60,
    intel: 10,
    cover: 100,
    ops: 0,
    deployments: 0,
    station: 'Northern field command',
    posting: 'Northern field command',
    postingId: 'north_command',
    command: true,
  };
}

describe('war campaign (A-WS-08)', () => {
  it('Politics sets entry, alliances and budget; only a commander plans', () => {
    const g = adult('war-campaign');
    hold(g, 'uk_pm');
    const declared = declareWar(g.sim, 'argentina');
    expect(declared.ok).toBe(true);
    const war = g.state.world!.wars!.find((item) => item.id === declared.warId)!;
    expect(war.campaign).toBeDefined();
    expect(war.campaign!.theatre).toBe('South Atlantic');
    expect(war.campaign!.goal).toBe('take_region');
    expect(war.campaign!.regions).toHaveLength(3);
    expect(war.campaign!.budgetWeeks).toBe(politicsOf(g.sim).forces.budgetWeeks);

    const refused = planCampaign(g.sim, war.id, 'attack');
    expect(refused.outcome?.ok).toBe(false);
    expect(refused.outcome?.outcome).toBe('not_commander');
    expect(refused.inbox).toBeDefined();

    makeCommander(g);
    const plans = warPlanOptions();
    expect(plans.filter((plan) => plan.lawful).length).toBeGreaterThanOrEqual(5);
    expect(plans.filter((plan) => !plan.lawful).length).toBe(3);
    expect(plans.find((plan) => !plan.lawful)?.hint).toContain('Unlawful');

    const planned = planCampaign(g.sim, war.id, 'attack');
    expect(planned.outcome?.ok).toBe(true);
    expect(planned.outcome?.outcome).toBe('plan_set');
    expect(planned.inbox?.title).toContain('Campaign plan');
    expect(war.campaign!.plan).toBe('attack');
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'war', kind: 'plan_campaign', ok: true });

    const beforeBudget = war.campaign!.budgetWeeks;
    politicsOf(g.sim).forces.budgetWeeks = beforeBudget + 2;
    vi.spyOn(g.sim.rng.political, 'next').mockReturnValue(0.99);
    resolveWarTurn(g.sim, war.id);
    vi.restoreAllMocks();
    expect(war.campaign!.budgetWeeks).toBe(beforeBudget + 2);
  });

  it('a war can end in a peace deal before total defeat', () => {
    const g = adult('war-peace');
    hold(g, 'uk_pm');
    const declared = declareWar(g.sim, 'argentina');
    const war = g.state.world!.wars!.find((item) => item.id === declared.warId)!;
    makeCommander(g);
    expect(planCampaign(g.sim, war.id, 'attack').outcome?.ok).toBe(true);
    vi.spyOn(g.sim.rng.political, 'next').mockReturnValue(0);
    const turn = resolveWarTurn(g.sim, war.id);
    expect(turn.outcome?.ok).toBe(true);
    expect(turn.outcome?.outcome).toBe('peace_talks_open');
    expect(war.endedDay).toBeUndefined();
    expect(war.campaign!.phase).toBe('peace_talks');
    expect(war.campaign!.peaceOffered).toBe(true);
    expect(war.campaign!.regions.some((region) => region.control === 'taken')).toBe(true);
    expect(turn.inbox?.title).toContain('Peace talks open');
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'war', kind: 'resolve_turn', ok: true });
    expect(g.state.worldEconomy?.shocks.length ?? 0).toBeGreaterThan(0);

    const beforeTension = g.state.world!.tension!;
    const peace = peaceDeal(g.sim, war.id, 'ceasefire');
    expect(peace.outcome?.ok).toBe(true);
    expect(peace.outcome?.outcome).toBe('peace_signed');
    expect(war.endedDay).toBeDefined();
    expect(war.campaign!.phase).toBe('ended');
    expect(war.campaign!.outcome).toBe('ceasefire');
    expect(war.campaign!.peaceTerms).toBe('ceasefire');
    expect(peace.inbox?.title).toContain('Peace signed');
    expect(peace.inbox?.refs.warIds).toContain(war.id);
    expect(actionInbox(g.sim).at(-1)?.title).toContain('Peace signed');
    expect(g.state.world!.tension!).toBeLessThan(beforeTension);
    vi.restoreAllMocks();
  });

  it('unlawful plans sit beside lawful plans and create a war-crime incident and sanctions', () => {
    const g = adult('war-crime');
    hold(g, 'uk_pm');
    const declared = declareWar(g.sim, 'gulf_state');
    const war = g.state.world!.wars!.find((item) => item.id === declared.warId)!;
    makeCommander(g);
    const planned = planCampaign(g.sim, war.id, 'mistreat_prisoners');
    expect(planned.outcome?.ok).toBe(true);
    expect(planned.outcome?.outcome).toBe('unlawful_plan_set');
    expect(planned.inbox?.tone).toBe('warning');
    vi.spyOn(g.sim.rng.political, 'next').mockReturnValue(0);
    const turn = resolveWarTurn(g.sim, war.id);
    expect(turn.outcome?.ok).toBe(true);
    expect(turn.outcome?.outcome).toBe('war_crime_ordered');
    expect(turn.incidents).toHaveLength(1);
    expect(turn.incidents?.[0]?.kind).toBe('war_crime');
    const incident = turn.incidents![0]!;
    expect(g.state.incidents?.some((item) => item.id === incident.id && item.kind === 'war_crime' && item.status === 'reported')).toBe(true);
    expect(g.state.world?.sanctions?.some((entry) => entry.by === 'a Gulf state')).toBe(true);
    expect(g.state.world?.sanctions?.some((entry) => entry.by === 'United Nations')).toBe(true);
    expect(turn.inbox?.title).toContain('War crime');
    expect(turn.inbox?.refs.incidentIds).toContain(incident.id);
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'war', kind: 'resolve_turn', ok: true });
    expect(actionInbox(g.sim).at(-1)?.tone).toBe('bad');
    vi.restoreAllMocks();
  });

  it('runs a whole life at war without crashing', () => {
    const g = adult('whole-life-war');
    hold(g, 'uk_pm');
    const declared = declareWar(g.sim, 'argentina');
    expect(declared.ok).toBe(true);
    makeCommander(g);
    expect(planCampaign(g.sim, declared.warId!, 'attack').outcome?.ok).toBe(true);
    const done = playToEnd(g, hashPolicy('whole-life-war'));
    expect(done.state.ended).toBe(true);
    expect(done.state.player.deathDay).toBeDefined();
    // The action history is capped (400 records), so a long life pushes the war's records out; check the campaign itself.
    const war = done.state.world?.wars?.find((item) => item.id === declared.warId);
    expect(war?.campaign?.turn ?? 0).toBeGreaterThan(0);
  }, 120_000);
});
