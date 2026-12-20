import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { politicsOf } from '../paths/politics';
import {
  attemptPartyCoup,
  contestPartyElection,
  extendAuthoritarianControl,
  foundParty,
  growParty,
  partyOf,
} from '../systems/politicsParty';
import { PoliticsPanel } from './PoliticsPanel';
import { PartyPanel } from './PartyPanel';
import {
  armyLoyaltyWord,
  axisLines,
  axisWord,
  coupView,
  economyWord,
  electionReason,
  eliteSplitWord,
  foreignPressureWord,
  foundingReason,
  growthOptions,
  ideologyOptions,
  membersWord,
  partyView,
  pressWord,
  readinessWord,
  riskWord,
  rulerView,
  unrestWord,
} from './partyModel';

const content = loadContentDir('content');

function adult(seed: string, year = 1995): Game {
  const g = Game.start(createLifeState(seed, { year, city: 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(35 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 3 };
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', s.day), 1000);
  s.queue = [];
  return g;
}

describe('party and ruler screen model (B-WS-06)', () => {
  it('uses plain words for party size, press, platform axes, coup readiness, pressures and risk', () => {
    expect(membersWord(40)).toBe('A small party');
    expect(membersWord(300)).toBe('A growing party');
    expect(membersWord(5000)).toBe('A mass movement');
    expect(pressWord(2)).toBe('Little coverage');
    expect(pressWord(80)).toBe('Heavy coverage');
    expect(axisWord({ low: 'State-led', high: 'Market-led' }, -2)).toBe('State-led');
    expect(axisWord({ low: 'State-led', high: 'Market-led' }, 0)).toBe('Balanced');
    expect(axisWord({ low: 'State-led', high: 'Market-led' }, 2)).toBe('Market-led');
    expect(axisLines({ economy: 1, state: 2, nation: 2, liberty: -2 })).toEqual([
      { label: 'Economy', word: 'Market-led' },
      { label: 'State power', word: 'Strong central state' },
      { label: 'Nation', word: 'Nation first' },
      { label: 'Liberty', word: 'Order first' },
    ]);
    expect(readinessWord(75)).toBe('Ready');
    expect(readinessWord(10)).toBe('Not yet');
    expect(unrestWord(80)).toBe('Widespread unrest');
    expect(unrestWord(5)).toBe('Calm');
    expect(eliteSplitWord(40)).toBe('Splits forming');
    expect(armyLoyaltyWord(50)).toBe('Wavering');
    expect(economyWord(70)).toBe('Strong');
    expect(foreignPressureWord(40)).toBe('High');
    expect(riskWord(70)).toBe('Critical');
    expect(riskWord(5)).toBe('Low');
    expect(ideologyOptions().some((entry) => entry.id === 'fascist' && entry.label === 'Fascist')).toBe(true);
  });

  it('shows the founding gate, then the party with its platform and party work', () => {
    const young = adult('party-screen-young');
    young.state.player.birthDay = young.state.day - Math.round(16 * 365.25);
    expect(foundingReason(young.sim)).toBe('You must be 18 to found a party.');
    expect(coupView(young.sim).reason).toBe('You need a party behind you to attempt a coup.');
    expect(electionReason(young.sim)).toBe('You do not lead a party.');

    const g = adult('party-screen-found');
    const s = g.state;
    expect(foundingReason(g.sim)).toBeUndefined();
    const options = growthOptions(s);
    expect(options.map((option) => option.id)).toEqual(['members', 'funds', 'press', 'seats']);
    expect(options.every((option) => option.reason === 'You do not lead a party.')).toBe(true);

    const beforeHtml = renderToStaticMarkup(createElement(PartyPanel, { game: g, onChange: () => {} }));
    expect(beforeHtml).toContain('Find your own party');
    expect(beforeHtml).toContain('Fascist');
    expect(beforeHtml).toContain('Two roads to power');
    expect(beforeHtml).toContain('Attempt a coup');
    expect(beforeHtml).not.toContain('http');

    expect(foundParty(g.sim, { name: 'Iron Front', ideology: 'fascist', economy: 1, state: 2, nation: 2, liberty: -2 }).outcome?.ok).toBe(true);
    const view = partyView(s)!;
    expect(view.name).toBe('Iron Front');
    expect(view.label).toBe('Fascist');
    expect(view.membersWord).toBe('A small party');
    expect(view.axes.find((axis) => axis.label === 'State power')!.word).toBe('Strong central state');
    expect(foundingReason(g.sim)).toBe('You already lead Iron Front.');
    expect(growthOptions(s).find((option) => option.id === 'seats')!.reason).toBe('You need at least 100 members first.');

    const html = renderToStaticMarkup(createElement(PartyPanel, { game: g, onChange: () => {} }));
    expect(html).toContain('Your party: Iron Front');
    expect(html).toContain('Party work');
    expect(html).toContain('Recruit members');
    expect(html).toContain('Contest a local seat');
    expect(html).toContain('Strong central state');

    for (let i = 0; i < 4; i++) expect(growParty(g.sim, 'members').outcome?.ok).toBe(true);
    expect(growParty(g.sim, 'press').outcome?.ok).toBe(true);
    expect(growParty(g.sim, 'funds').outcome?.ok).toBe(true);
    expect(growthOptions(s).find((option) => option.id === 'seats')!.reason).toBeUndefined();
    expect(growParty(g.sim, 'seats').outcome?.ok).toBe(true);
    expect(partyOf(g.sim)!.seats).toBe(1);
    expect(partyView(s)!.seats).toBe(1);
  });

  it('contests an election, takes the coup road and shows the ruler’s pressures and controls', () => {
    const g = adult('party-screen-ruler');
    const s = g.state;
    expect(foundParty(g.sim, { name: 'Civic Alliance', ideology: 'nationalist' }).outcome?.ok).toBe(true);
    const party = partyOf(g.sim)!;
    party.members = 320;
    party.press = 30;
    party.fundsWeeks = 12;
    expect(coupView(g.sim).canAttempt).toBe(true);
    const winSpy = vi.spyOn(g.sim.rng.political, 'next').mockReturnValue(0);
    const election = contestPartyElection(g.sim);
    winSpy.mockRestore();
    expect(election.outcome?.outcome).toBe('election_won');
    expect(politicsOf(g.sim).office?.party).toBe('Civic Alliance');
    expect(electionReason(g.sim)).toContain('You already hold office');
    expect(rulerView(g.sim)).toBeUndefined();

    const runner = adult('party-screen-coup');
    expect(foundParty(runner.sim, { name: 'National Front', ideology: 'fascist' }).outcome?.ok).toBe(true);
    const runnerParty = partyOf(runner.sim)!;
    runnerParty.members = 500;
    runnerParty.press = 20;
    expect(coupView(runner.sim).canAttempt).toBe(true);
    const coupSpy = vi.spyOn(runner.sim.rng.political, 'next').mockReturnValue(0);
    const coup = attemptPartyCoup(runner.sim);
    coupSpy.mockRestore();
    expect(coup.outcome?.outcome).toBe('coup_won');
    expect(coupView(runner.sim).reason).toBe('You already rule without a ballot.');

    const ruler = rulerView(runner.sim)!;
    expect(ruler.pressures.map((item) => item.id)).toEqual(['unrest', 'eliteSplit', 'armyLoyalty', 'economy', 'foreignPressure']);
    expect(ruler.pressures.every((item) => item.word.length > 2)).toBe(true);
    expect(ruler.controls.map((control) => control.id)).toEqual(['decrees', 'press', 'courts', 'police']);
    expect(ruler.riskWord).toBe(riskWord(ruler.risk));
    expect(ruler.sinceYear).toBeDefined();

    const rulerHtml = renderToStaticMarkup(createElement(PartyPanel, { game: runner, onChange: () => {} }));
    expect(rulerHtml).toContain('Ruler’s pressures');
    expect(rulerHtml).toContain('Risk of overthrow');
    expect(rulerHtml).toContain('Street unrest');
    expect(rulerHtml).toContain('Army loyalty');
    expect(rulerHtml).toContain('Foreign pressure');
    expect(rulerHtml).toContain('Rule by decree');
    expect(rulerHtml).toContain('Tighten the press');
    expect(rulerHtml).not.toContain('unrestBp');
    expect(rulerHtml).not.toContain('elite_split');

    expect(extendAuthoritarianControl(runner.sim, 'press').outcome?.ok).toBe(true);
    expect(rulerView(runner.sim)!.controls.find((control) => control.id === 'press')!.value).toBe(20);
  });
});

describe('party screen wiring (B-WS-06)', () => {
  it('renders the party and ruler panel inside the Politics page', () => {
    const g = adult('party-wiring');
    const html = renderToStaticMarkup(createElement(PoliticsPanel, { game: g, onChange: () => {}, onBridge: () => {}, onAutoBridge: () => {} }));
    expect(html).toContain('Find your own party');
    expect(html).toContain('Two roads to power');
    const source = readFileSync(join(__dirname, 'PoliticsPanel.tsx'), 'utf8');
    expect(source).toContain('<PartyPanel game={game} onChange={onChange} />');
  });
});
