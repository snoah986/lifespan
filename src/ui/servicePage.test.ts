import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { serviceWage } from '../paths/paths';
import { serviceEraBlocker, womensCorps } from '../paths/serviceRules';
import { rankTitle } from '../paths/types';
import { ServicePage } from './ServicePage';
import { askNearerHome, chooseBranch, commandsForces, ensureUniform, nearerHomeBlocker, nextRankLine, uniformMonthly } from '../systems/uniform';
import { startWarCampaign, WAR_COUNTRIES } from '../systems/war';

const content = loadContentDir('content');

function recruit(seed: string, year = 1980, sex: 'male' | 'female' = 'male', city: 'london' | 'berlin' = 'london'): Game {
  const g = Game.start(createLifeState(seed, { year: 1950, city, sex }, content), content);
  const s = g.state;
  s.day += Math.round((year - 1950) * 365.25);
  s.player.birthDay = s.day - 24 * 365;
  s.player.education = { ...s.player.education, stage: 'finished', level: 3 };
  s.player.health = 95;
  s.player.job = undefined;
  s.queue = [];
  return g;
}

const page = (g: Game) => renderToStaticMarkup(createElement(ServicePage, { game: g, onChange: () => {} }));

describe('life in uniform', () => {
  it('joins the branch you picked, pays a wage, and puts named people beside you', () => {
    const g = recruit('uniform-navy');
    chooseBranch(g.sim, 'navy');
    expect(g.takePathAction('military_enlist')).toBe(true);
    const s = g.state;
    expect(serviceWage(g.sim)!.units).toBeGreaterThan(0n);
    expect(rankTitle('military', s.player.paths.military, 'uk')).toBe('Ordinary Seaman');
    const u = ensureUniform(g.sim)!;
    expect(u.unit).toMatch(/^HMS /);
    expect(u.mateIds).toHaveLength(3);
    const html = page(g);
    expect(html).toContain(s.npcs[u.commanderId]!.surname);
    expect(html).toContain('a week');
    expect(html).not.toMatch(/Loyalty|Morale|Intel \d/);
  });

  it('records a tour, turns mates into friends, and lets you ask to be nearer home once a year', () => {
    const g = recruit('uniform-tour');
    g.takePathAction('military_enlist');
    const s = g.state;
    s.queue = [];
    uniformMonthly(g.sim, 1);
    s.player.paths.military.busy = 'deployment';
    s.player.paths.military.theatre = 'Belize';
    uniformMonthly(g.sim, 2);
    s.day += 200;
    s.player.paths.military.busy = undefined;
    uniformMonthly(g.sim, 3);
    expect(s.uniform!.tours).toEqual([expect.objectContaining({ place: 'Belize', to: s.day })]);
    for (let m = 4; m < 34; m++) uniformMonthly(g.sim, m);
    expect(s.uniform!.mateIds.some((id) => s.npcs[id]!.bond === 'friend')).toBe(true);
    s.uniform!.near = false;
    askNearerHome(g.sim);
    if (!s.uniform!.near) expect(nearerHomeBlocker(g.sim)).toMatch(/next year|months/);
    expect(nextRankLine(g.sim)).toMatch(/is next/);
  });

  it('keeps to what the years allowed', () => {
    expect(serviceEraBlocker('male', 'de', recruit('era', 1953).state.day)).toMatch(/1956/);
    expect(womensCorps('female', 'uk', 'army', recruit('corps', 1965).state.day)).toBe("Women's Royal Army Corps");
    expect(womensCorps('female', 'uk', 'army', recruit('corps2', 1996).state.day)).toBeUndefined();
    const g = recruit('berlin-woman', 1965, 'female', 'berlin');
    expect(page(g)).toContain('takes no women until 1975');
  });

  it('carries an old save over to the paid career, rank and all', () => {
    const g = recruit('uniform-old');
    g.state.service = { active: true, branch: 'army', rank: 4, loyalty: 60, morale: 60, intel: 40, cover: 90, ops: 9, deployments: 2, station: 'Depot', command: true, startDay: g.state.day - 4000 };
    const loaded = Game.load(g.save(), content);
    const m = loaded.state.player.paths.military;
    expect(loaded.state.service).toBeUndefined();
    expect(m).toMatchObject({ active: true, track: 'officer', rank: 5, deployments: 2 });
    expect(commandsForces(loaded.state)).toBe(true);
    expect(serviceWage(loaded.sim)!.units).toBeGreaterThan(0n);
  });

  it('shows rank-specific unit choices and puts senior campaign command on the service page', () => {
    const g = recruit('service-board');
    Object.assign(g.state.player.paths.military, { active: true, track: 'enlisted', rank: 1, standing: 40 });
    ensureUniform(g.sim);
    const enlisted = page(g);
    expect(enlisted).toContain('Your unit');
    expect(enlisted).toContain('Check everyone’s kit');
    expect(enlisted).not.toContain('{mate}');

    Object.assign(g.state.player.paths.military, { track: 'officer', rank: 5 });
    ensureUniform(g.sim);
    startWarCampaign(g.sim, WAR_COUNTRIES.find((row) => row.id === 'korea')!);
    const command = page(g);
    expect(command).toContain('The government sets the war and budget');
    expect(command).toContain('Resolve this month’s orders');
    expect(command).toContain('Command the front');
  });
});
