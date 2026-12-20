import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { dayFromIso } from '../engine/calendar';
import { Game, hashPolicy, playToEnd } from '../engine/game';
import { actionFlow, actionInbox } from '../engine/actions';
import { multiply } from '../engine/money';
import { declareWar } from '../paths/politics';
import { planCampaign, resolveWarTurn } from './war';
import { changeHistoricalWar, preventHistoricalWar, warHistoryTick, warHistoryView } from './warHistory';
import { tickIncidentInvestigations } from './investigation';

const content = loadContentDir('content');

function adult(seed: string, year = 1980): Game {
  const g = Game.start(createLifeState(seed, { year, city: 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(40 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 3 };
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', s.day), 1000);
  s.queue = [];
  return g;
}

function hold(g: Game, officeId = 'uk_pm'): void {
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

describe('historical war anchors and changed timelines (A-WS-09)', () => {
  it('fires a due historical war anchor through the flow and files it in the Inbox', () => {
    const g = adult('war-history-fire', 1980);
    const s = g.state;
    hold(g);
    s.day = dayFromIso('1982-04-01');
    s.world = { ...(s.world ?? {}), tension: 30, wars: [] };
    warHistoryTick(g.sim);
    expect(warHistoryView(g.sim).anchors.falklands_war_1982).toBe('fired');
    const war = s.world?.wars?.find((item) => item.targetId === 'argentina');
    expect(war).toBeDefined();
    expect(war!.campaign?.theatre).toBe('South Atlantic');
    expect(war!.campaign?.goal).toBe('take_region');
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'war', kind: 'historical_war_start', ok: true });
    expect(actionInbox(g.sim).at(-1)).toMatchObject({ system: 'war', title: 'Historical war: Falklands War' });
  });

  it('can prevent a historical war, break its anchor, and start a new war from tension in the changed timeline', () => {
    const g = adult('war-history-prevent', 1980);
    const s = g.state;
    hold(g);
    s.day = dayFromIso('1981-06-01');
    s.world = { ...(s.world ?? {}), tension: 30, wars: [] };

    const prevented = preventHistoricalWar(g.sim, 'falklands_war_1982');
    expect(prevented.outcome?.ok).toBe(true);
    expect(prevented.outcome?.outcome).toBe('historical_war_prevented');
    expect(prevented.inbox?.title).toBe('War prevented: Falklands War');
    expect(warHistoryView(g.sim).anchors.falklands_war_1982).toBe('prevented');
    expect(warHistoryView(g.sim).changedTimeline).toBe(true);
    expect(s.brokenAnchors).toContain('military_war_falklands_1982');
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'war', kind: 'prevent_historical_war', ok: true });

    warHistoryTick(g.sim);
    expect(s.world?.wars ?? []).toHaveLength(0);

    s.world!.tension = 70;
    s.day = dayFromIso('1982-06-01');
    vi.spyOn(g.sim.rng.political, 'next').mockReturnValue(0);
    warHistoryTick(g.sim);
    vi.restoreAllMocks();
    expect(warHistoryView(g.sim).newWars).toHaveLength(1);
    expect(s.world?.wars?.some((war) => war.id === warHistoryView(g.sim).newWars[0])).toBe(true);
    expect(actionFlow(g.sim).history.some((record) => record.system === 'war' && record.kind === 'new_war_from_tension' && record.ok)).toBe(true);
    expect(actionInbox(g.sim).some((entry) => entry.title.startsWith('New war from tension:'))).toBe(true);
  });

  it('can change a historical war: it starts with a different goal and breaks the anchor', () => {
    const g = adult('war-history-change', 1980);
    const s = g.state;
    hold(g);
    s.day = dayFromIso('1981-06-01');
    s.world = { ...(s.world ?? {}), tension: 30, wars: [] };
    const changed = changeHistoricalWar(g.sim, 'falklands_war_1982');
    expect(changed.outcome?.ok).toBe(true);
    expect(changed.outcome?.outcome).toBe('historical_war_changed');
    expect(changed.inbox?.title).toBe('War changed: Falklands War');
    expect(warHistoryView(g.sim).anchors.falklands_war_1982).toBe('changed');
    expect(warHistoryView(g.sim).changedTimeline).toBe(true);
    expect(s.brokenAnchors).toContain('military_war_falklands_1982');
    const war = s.world?.wars?.find((item) => item.targetId === 'argentina');
    expect(war).toBeDefined();
    expect(war!.campaign?.goal).toBe('hold_regions');
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'war', kind: 'change_historical_war', ok: true });
  });

  it('turns an unlawful war choice into an incident, an international court case and sanctions', () => {
    const g = adult('war-history-crime', 2000);
    const s = g.state;
    hold(g);
    const declared = declareWar(g.sim, 'gulf_state');
    expect(declared.ok).toBe(true);
    makeCommander(g);
    expect(planCampaign(g.sim, declared.warId!, 'mistreat_prisoners').outcome?.ok).toBe(true);
    vi.spyOn(g.sim.rng.political, 'next').mockReturnValue(0);
    const turn = resolveWarTurn(g.sim, declared.warId!);
    vi.restoreAllMocks();
    expect(turn.outcome?.outcome).toBe('war_crime_ordered');
    const incident = turn.incidents![0]!;
    expect(incident.kind).toBe('war_crime');

    tickIncidentInvestigations(g.sim);
    const courtCase = s.courtCases?.find((item) => item.incidentId === incident.id);
    expect(courtCase).toBeDefined();
    expect(courtCase!.court).toBe('international');
    expect(courtCase!.charges.join(' ')).toContain('war crime');
    expect(courtCase!.status).toBe('filed');
    const investigated = s.incidents?.find((item) => item.id === incident.id)!;
    expect(investigated.status).toBe('charged');
    expect(investigated.caseId).toBe(courtCase!.id);
    expect(actionFlow(g.sim).history.some((record) => record.system === 'law' && record.kind === 'investigate_incident' && record.ok)).toBe(true);
    expect(s.world?.sanctions?.some((entry) => entry.by === 'a Gulf state')).toBe(true);
    expect(s.world?.sanctions?.some((entry) => entry.by === 'United Nations')).toBe(true);
  });

  it('runs a whole life in a changed timeline without crashing', () => {
    const g = adult('whole-life-war-history', 1980);
    hold(g);
    g.state.day = dayFromIso('1981-06-01');
    expect(preventHistoricalWar(g.sim, 'falklands_war_1982').outcome?.ok).toBe(true);
    const done = playToEnd(g, hashPolicy('whole-life-war-history'));
    expect(done.state.ended).toBe(true);
    expect(done.state.player.deathDay).toBeDefined();
    // The action history is capped (400 records), so check the anchor's state rather than the prevent record.
    expect(done.state.warHistory?.anchors.falklands_war_1982).toBe('prevented');
  }, 120_000);
});
