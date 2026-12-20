import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { dayFromIso } from '../engine/calendar';
import { Game } from '../engine/game';
import { actionFlow, actionInbox } from '../engine/actions';
import { recruitAsset, requestSpyBriefing, runSpyMission, spyAssets, spyMissions, spySummary } from './spy';

const content = loadContentDir('content');

function agent(seed: string, year = 1980): Game {
  const g = Game.start(createLifeState(seed, { year, city: 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(35 * 365.25);
  s.world = { ...(s.world ?? {}), tension: 70, wars: [] };
  s.queue = [];
  return g;
}

describe('spy game (A-WS-07)', () => {
  it('generates Cold War, war and tension missions, and a mission resolves through the flow', () => {
    const g = agent('spy-cold-war');
    const s = g.state;
    const briefing = requestSpyBriefing(g.sim);
    expect(briefing.outcome?.ok).toBe(true);
    expect(briefing.outcome?.outcome).toBe('briefing_ready');
    const missions = spyMissions(g.sim);
    expect(missions.some((mission) => mission.source === 'history' && mission.title.includes('Cold War'))).toBe(true);
    expect(missions.some((mission) => mission.source === 'tension')).toBe(true);
    const cold = missions.find((mission) => mission.source === 'history')!;

    const recruited = recruitAsset(g.sim, 'embassy clerk');
    expect(recruited.outcome?.ok).toBe(true);
    expect(recruited.outcome?.outcome).toBe('asset_recruited');
    expect(recruited.outcome?.data?.npcId).toBeTruthy();
    const asset = spyAssets(g.sim)[0]!;
    expect(s.npcs[asset.npcId]).toBeDefined();
    expect(recruited.inbox?.refs.npcIds).toContain(asset.npcId);
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'spy', kind: 'recruit_asset', ok: true });

    vi.spyOn(g.sim.rng.service, 'next').mockReturnValueOnce(0).mockReturnValueOnce(0);
    const run = runSpyMission(g.sim, cold.id, 'unlawful', asset.id);
    expect(run.outcome?.ok).toBe(true);
    expect(run.outcome?.outcome).toBe('mission_blown');
    expect(cold.status).toBe('blown');
    expect(run.incidents).toHaveLength(1);
    expect(run.incidents?.[0]?.kind).toBe('espionage');
    expect(run.incidents?.[0]?.offenderIds).toContain(s.player.id);
    expect(s.incidents?.some((incident) => incident.kind === 'espionage' && incident.status === 'reported')).toBe(true);
    expect(s.world?.sanctions?.some((entry) => entry.by === cold.target)).toBe(true);
    expect(run.inbox?.refs.incidentIds).toEqual([run.incidents?.[0]?.id]);
    expect(run.inbox?.tone).toBe('bad');
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'spy', kind: 'run_mission', ok: true });
    expect(actionInbox(g.sim).filter((entry) => entry.system === 'spy').length).toBeGreaterThanOrEqual(3);
  });

  it('adds war-tied missions and keeps lawful and unlawful methods both available', () => {
    const g = agent('spy-war', 1945);
    const s = g.state;
    s.day = dayFromIso('1940-06-01');
    s.world!.tension = 50;
    s.world!.wars = [{ id: 'war_test', targetId: 'enemy_state', startedDay: s.day, weariness: 10, casualties: 100 }];
    const missions = spyMissions(g.sim);
    const warMission = missions.find((mission) => mission.source === 'war');
    expect(warMission).toBeDefined();
    expect(warMission!.warId).toBe('war_test');
    expect(warMission!.title).toContain('enemy state');
    const history = missions.find((mission) => mission.source === 'history')!;
    expect(history.title).toContain('Wartime');
    const recruited = recruitAsset(g.sim);
    const asset = spyAssets(g.sim)[0]!;
    const refused = runSpyMission(g.sim, history.id, 'unlawful', asset.id);
    expect(refused.outcome?.ok).toBe(false);
    expect(refused.outcome?.outcome).toBe('lawful_only');
    expect(refused.inbox).toBeDefined();
    vi.spyOn(g.sim.rng.service, 'next').mockReturnValueOnce(0).mockReturnValueOnce(0.99);
    const lawful = runSpyMission(g.sim, warMission!.id, 'lawful', asset.id);
    expect(lawful.outcome?.ok).toBe(true);
    expect(lawful.outcome?.outcome).toBe('mission_success');
    expect(warMission!.status).toBe('done');
    expect(lawful.incidents).toHaveLength(0);
    expect(spySummary(g.sim).intel).toBeGreaterThan(0);
    expect(recruited.outcome?.ok).toBe(true);
  });
});
