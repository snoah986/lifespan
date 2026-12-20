import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { dayFromIso } from '../engine/calendar';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { recruitAsset, requestSpyBriefing, runSpyMission, spyAssets, spyMissions } from '../systems/spy';
import { SpyPanel } from './SpyPanel';
import { visiblePages } from './frame/sections';
import {
  assetViews,
  assetWord,
  burnedAssets,
  debriefs,
  difficultyWord,
  enemyName,
  exposureWord,
  methodOptions,
  openMissions,
  sourceWord,
  spyStatus,
  statusWord,
  tensionWord,
} from './spyModel';

const content = loadContentDir('content');

function agent(seed: string, year = 1980): Game {
  const g = Game.start(createLifeState(seed, { year, city: 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(35 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 3 };
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', s.day), 1000);
  s.world = { ...(s.world ?? {}), tension: 70, wars: [] };
  s.queue = [];
  return g;
}

describe('spy screen model (B-WS-04)', () => {
  it('uses plain words for sources, difficulty, status, assets and tension', () => {
    expect(sourceWord('war')).toBe('From a war');
    expect(sourceWord('history')).toBe('From the year you live in');
    expect(sourceWord('tension')).toBe('From world tension');
    expect(difficultyWord(4)).toBe('Very hard');
    expect(difficultyWord(3)).toBe('Hard');
    expect(difficultyWord(2)).toBe('Steady');
    expect(statusWord('blown')).toBe('Blown');
    expect(statusWord('done')).toBe('Done');
    expect(assetWord(80)).toBe('High');
    expect(assetWord(30)).toBe('Low');
    expect(exposureWord(10)).toBe('Low');
    expect(exposureWord(80)).toBe('High');
    expect(tensionWord(75)).toBe('High');
    expect(tensionWord(45)).toBe('Rising');
    expect(tensionWord(10)).toBe('Calm');
    expect(enemyName('soviet_union')).toBe('soviet union');
  });

  it('shows an empty board before the briefing, then the taskings with both methods side by side', () => {
    const g = agent('spy-screen-board');
    const s = g.state;
    const emptyHtml = renderToStaticMarkup(createElement(SpyPanel, { game: g, onChange: () => {} }));
    expect(emptyHtml).toContain('Briefing desk');
    expect(emptyHtml).toContain('Request a briefing');
    expect(emptyHtml).toContain('No assets yet');
    expect(emptyHtml).not.toContain('http');

    expect(requestSpyBriefing(g.sim).outcome?.ok).toBe(true);
    const missions = openMissions(s);
    expect(missions.length).toBeGreaterThan(0);
    expect(missions.some((mission) => mission.source === 'From the year you live in')).toBe(true);
    expect(missions.some((mission) => mission.source === 'From world tension')).toBe(true);
    expect(missions[0]!.reward).toMatch(/Gains \d+ points of intelligence/);

    const noAsset = methodOptions(s, missions[0]!);
    expect(noAsset.map((option) => option.id)).toEqual(['lawful', 'unlawful']);
    expect(noAsset.every((option) => option.reason === 'Recruit an asset first. An operation needs a person on the ground.')).toBe(true);

    expect(recruitAsset(g.sim, 'embassy clerk').outcome?.ok).toBe(true);
    const assets = assetViews(s);
    expect(assets.length).toBe(1);
    expect(assets[0]!.role).toBe('embassy clerk');
    expect(assets[0]!.name.split(' ').length).toBeGreaterThanOrEqual(1);
    expect(assets[0]!.loyaltyWord).toBe('Steady');
    expect(assets[0]!.exposureWord).toBe('Low');
    expect(methodOptions(s, missions[0]!).every((option) => option.reason === undefined)).toBe(true);
    expect(spyStatus(s)).toMatchObject({ assets: 1, open: missions.length, tension: 'High' });

    const html = renderToStaticMarkup(createElement(SpyPanel, { game: g, onChange: () => {} }));
    expect(html).toContain('Mission board');
    expect(html).toContain('Run it the lawful way');
    expect(html).toContain('Run it the unlawful way');
    expect(html).toContain('embassy clerk');
    expect(html).toContain('Recruit an asset');
    expect(html).toContain('World tension');
  });

  it('locks the unlawful method in a wartime setting and lists a blown mission as a debrief', () => {
    const g = agent('spy-screen-wartime', 1945);
    const s = g.state;
    s.day = dayFromIso('1940-06-01');
    s.world = { ...(s.world ?? {}), tension: 50, wars: [{ id: 'war_test', targetId: 'enemy_state', startedDay: s.day, weariness: 10, casualties: 100 }] };
    const missions = spyMissions(g.sim);
    const wartime = openMissions(s).find((mission) => mission.lawfulOnly)!;
    expect(wartime).toBeDefined();
    expect(openMissions(s).some((mission) => mission.source === 'From a war')).toBe(true);
    expect(recruitAsset(g.sim).outcome?.ok).toBe(true);
    const options = methodOptions(s, wartime);
    expect(options.find((option) => option.id === 'lawful')!.reason).toBeUndefined();
    expect(options.find((option) => option.id === 'unlawful')!.reason).toContain('only a lawful method');

    const asset = spyAssets(g.sim)[0]!;
    // First roll succeeds and the second trips exposure: the mission is blown.
    vi.spyOn(g.sim.rng.service, 'next').mockReturnValueOnce(0).mockReturnValueOnce(0);
    const run = runSpyMission(g.sim, wartime.id, 'lawful', asset.id);
    expect(run.outcome?.outcome).toBe('mission_blown');
    expect(burnedAssets(s) + assetViews(s).length).toBe(1);
    const closed = debriefs(s);
    expect(closed.some((item) => item.id === wartime.id && item.status === 'Blown' && item.blown)).toBe(true);
    expect(missions.length).toBeGreaterThan(1);

    const html = renderToStaticMarkup(createElement(SpyPanel, { game: g, onChange: () => {} }));
    expect(html).toContain('Debriefs');
    expect(html).toContain('Blown');
    expect(html).toContain('diplomatic fallout');
  });
});

describe('spy screen wiring (B-WS-04)', () => {
  it('puts the Spy page in the rail and renders the spy panel there', () => {
    const g = agent('spy-rail');
    const pages = visiblePages(g.state, { later: [], imprisoned: false });
    expect(pages.has('spy')).toBe(true);
    expect(pages.has('war')).toBe(false);
    const play = readFileSync(join(__dirname, 'Play.tsx'), 'utf8');
    expect(play).toContain('<SpyPanel');
    const sections = readFileSync(join(__dirname, 'frame/sections.ts'), 'utf8');
    expect(sections).toContain("{ id: 'spy', label: 'Spy' }");
    const takeover = readFileSync(join(__dirname, 'frame/PathTakeover.tsx'), 'utf8');
    expect(takeover).toContain("'spy'");
  });
});
