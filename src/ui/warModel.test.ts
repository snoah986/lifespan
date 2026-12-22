import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import type { ServiceState, WarRecord } from '../engine/state';
import { ensureWarCampaign, peaceDeal, planCampaign, resolveWarTurn } from '../systems/war';
import { WarPanel } from './WarPanel';
import { visiblePages } from './frame/sections';
import {
  commandNote,
  controlWord,
  countryName,
  goalHint,
  goalWord,
  outcomeWord,
  peaceOptions,
  phaseWord,
  planOptions,
  planWord,
  strengthWord,
  warStatus,
  warViews,
  wearinessWord,
} from './warModel';

const content = loadContentDir('content');

function adult(seed: string): Game {
  const g = Game.start(createLifeState(seed, { year: 1990, city: 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(35 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 3 };
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', s.day), 1000);
  s.queue = [];
  return g;
}

function commander(seed: string): Game {
  const g = adult(seed);
  const s = g.state;
  const service: ServiceState = {
    active: true,
    branch: 'army',
    rank: 4,
    loyalty: 70,
    morale: 65,
    intel: 40,
    cover: 100,
    ops: 10,
    deployments: 3,
    station: 'Northern field command',
    postingId: 'north_command',
    posting: 'Northern field command',
    evaluations: 8,
    command: true,
    startDay: s.day - 5000,
    lastBoardDay: s.day - 400,
  };
  s.service = service;
  return g;
}

function atWar(g: Game): WarRecord {
  const s = g.state;
  const war: WarRecord = { id: 'war_gulf', targetId: 'gulf_state', startedDay: s.day, weariness: 10, casualties: 0 };
  s.world = { ...(s.world ?? {}), wars: [war], tension: 30 };
  ensureWarCampaign(g.sim, war);
  return war;
}

describe('war screen model (B-WS-05)', () => {
  it('uses plain words for goals, phases, regions, meters and outcomes', () => {
    expect(goalWord('take_region')).toBe('Take a region');
    expect(goalWord('force_terms')).toBe('Force the enemy to terms');
    expect(goalHint('hold_regions')).toContain('two months');
    expect(phaseWord('peace_talks')).toBe('Peace talks open');
    expect(controlWord('taken')).toBe('Taken');
    expect(controlWord('lost')).toBe('Lost');
    expect(outcomeWord('ceasefire')).toBe('Ceasefire');
    expect(outcomeWord(undefined)).toBe('Ended');
    expect(strengthWord(80)).toBe('Strong');
    expect(strengthWord(30)).toBe('Low');
    expect(wearinessWord(60)).toBe('High');
    expect(wearinessWord(10)).toBe('Low');
    expect(planWord('hold')).toBe('Hold');
    expect(planWord(undefined)).toBe('No plan set');
    expect(countryName({ id: 'w', targetId: 'argentina', startedDay: 0, weariness: 0, casualties: 0 })).toBe('Argentina');
  });

  it('shows no war, then a theatre map, goals, lawful and unlawful plans beside each other', () => {
    const g = adult('war-screen-empty');
    expect(warViews(g.sim).active).toHaveLength(0);
    expect(warStatus(g.sim)).toMatchObject({ active: 0, canPlan: false });
    expect(commandNote(g.sim)).toBe('Politics and commanders plan the war.');
    const emptyHtml = renderToStaticMarkup(createElement(WarPanel, { game: g, onChange: () => {} }));
    expect(emptyHtml).toContain('No war to fight');
    expect(emptyHtml).toContain('campaign room');

    const c = commander('war-screen-map');
    const war = atWar(c);
    const view = warViews(c.sim).active[0]!;
    expect(view.country).toBe('a Gulf state');
    expect(view.theatre).toBe('Gulf theatre');
    expect(view.goalText).toBe('Take a region');
    expect(view.regions.map((region) => region.name)).toEqual(['Coastal plain', 'Air bases', 'Oil terminals']);
    expect(view.regions.every((region) => region.controlWord === 'Contested')).toBe(true);
    expect(view.canPlan).toBe(true);
    expect(commandNote(c.sim)).toBe('You can plan the campaign.');

    const options = planOptions(c.sim, view);
    expect(options.map((option) => option.id)).toEqual(['attack', 'hold', 'supply', 'air', 'sea', 'target_civilians', 'mistreat_prisoners', 'banned_weapons']);
    expect(options.filter((option) => option.lawful)).toHaveLength(5);
    expect(options.filter((option) => !option.lawful)).toHaveLength(3);
    expect(options.every((option) => option.reason === undefined)).toBe(true);
    expect(options[0]!.chosen).toBe(false);

    atWar(g);
    const locked = planOptions(g.sim, warViews(g.sim).active[0]!);
    expect(locked.every((option) => option.reason === 'Only a commander or the defence minister can plan the campaign.')).toBe(true);

    expect(peaceOptions(view).every((option) => option.reason !== undefined)).toBe(true);

    const html = renderToStaticMarkup(createElement(WarPanel, { game: c, onChange: () => {} }));
    expect(html).toContain('The war against a Gulf state');
    expect(html).toContain('Theatre map');
    expect(html).toContain('Coastal plain');
    expect(html).toContain('Contested');
    expect(html).toContain('Goal');
    expect(html).toContain('Monthly plan');
    expect(html).toContain('Lawful plans');
    expect(html).toContain('Unlawful orders');
    expect(html).toContain('Target civilians');
    expect(html).toContain('Resolve next month');
    expect(html).toContain('Peace talks');
    expect(html).not.toContain('http');

    const unlawful = planCampaign(c.sim, war.id, 'target_civilians');
    expect(unlawful.outcome?.ok).toBe(true);
    expect(unlawful.outcome?.outcome).toBe('unlawful_plan_set');
    expect(war.campaign!.plan).toBe('target_civilians');
    expect(warViews(c.sim).active[0]!.planText).toBe('Target civilians');
    expect(planOptions(c.sim, warViews(c.sim).active[0]!).find((option) => option.id === 'target_civilians')!.chosen).toBe(true);

    const lawful = planCampaign(c.sim, war.id, 'attack');
    expect(lawful.outcome?.ok).toBe(true);
    expect(war.campaign!.plan).toBe('attack');
  });

  it('resolves a month, opens peace talks and signs a peace deal before total defeat', () => {
    const g = commander('war-screen-peace');
    const war = atWar(g);
    const turn = resolveWarTurn(g.sim, war.id);
    expect(turn.outcome?.ok).toBe(true);
    const after = warViews(g.sim).active[0]!;
    expect(after.turn).toBe(1);
    expect(after.casualties).toBeGreaterThan(0);
    expect(after.phase).not.toBe('ended');

    war.campaign!.peaceOffered = true;
    war.campaign!.phase = 'peace_talks';
    const talking = warViews(g.sim).active[0]!;
    expect(talking.peaceOpen).toBe(true);
    expect(peaceOptions(talking).every((option) => option.reason === undefined)).toBe(true);
    const turning = planOptions(g.sim, talking);
    expect(turning.every((option) => option.reason === 'Peace talks are open; a new plan can wait.')).toBe(true);
    const talksHtml = renderToStaticMarkup(createElement(WarPanel, { game: g, onChange: () => {} }));
    expect(talksHtml).toContain('Peace talks open');
    expect(talksHtml).toContain('Sign a ceasefire');
    expect(talksHtml).toContain('Peace on your terms');
    expect(talksHtml).toContain('waiting on peace talks');

    const peace = peaceDeal(g.sim, war.id, 'ceasefire');
    expect(peace.outcome?.ok).toBe(true);
    expect(peace.outcome?.outcome).toBe('peace_signed');
    expect(war.endedDay).toBeDefined();
    const settled = warViews(g.sim);
    expect(settled.active).toHaveLength(0);
    expect(settled.ended[0]).toMatchObject({ country: 'a Gulf state', outcome: 'Ceasefire' });

    const doneHtml = renderToStaticMarkup(createElement(WarPanel, { game: g, onChange: () => {} }));
    expect(doneHtml).toContain('No war to fight');
    expect(doneHtml).toContain('Wars on the record');
    expect(doneHtml).toContain('Ceasefire');
  });
});

describe('war screen wiring (B-WS-05)', () => {
  it('keeps War reachable as a tab on Politics, not as its own menu line', () => {
    const g = adult('war-rail');
    const pages = visiblePages(g.state, { later: [], imprisoned: false });
    expect(pages.has('war')).toBe(true);
    const play = readFileSync(join(__dirname, 'Play.tsx'), 'utf8');
    expect(play).toContain("activePage === 'war'");
    const sections = readFileSync(join(__dirname, 'frame/sections.ts'), 'utf8');
    expect(sections).not.toContain("{ id: 'war', label: 'War' }");
    const takeover = readFileSync(join(__dirname, 'frame/PathTakeover.tsx'), 'utf8');
    expect(takeover).toContain("'war'");
  });
});
