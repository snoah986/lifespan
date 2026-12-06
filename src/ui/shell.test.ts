import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import type { Card } from '../engine/state';
import { DomainBar, PriorityTransmission, QuickJump, WorkspaceHeader } from './shell/Shell';

const content = loadContentDir('content');
const LABELS = { people: 'People', log: 'Life', crime: 'Crime', business: 'Business', politics: 'Politics', crown: 'Crown', football: 'Football' };

function adult(seed: string): Game {
  const game = Game.start(createLifeState(seed, { year: 2026, city: 'london' }, content), content);
  game.state.player.birthDay = game.state.day - Math.round(30 * 365.25);
  game.state.queue = [];
  delete game.state.royalty;
  return game;
}

const bar = (game: Game) =>
  renderToStaticMarkup(createElement(DomainBar, {
    game,
    activeDomain: 'life',
    labels: LABELS,
    onDomain: () => {},
    onQuickJump: () => {},
  }));

describe('the Midnight Command shell renders', () => {
  it('gates Politics, Football and Royalty out of the bar for a plain adult', () => {
    const html = bar(adult('shell-plain'));
    expect(html).toContain('Life');
    expect(html).toContain('Business');
    expect(html).toContain('Jump');
    expect(html).not.toContain('Politics');
    expect(html).not.toContain('Football');
    expect(html).not.toContain('Royalty');
  });

  it('adds each domain, with telemetry, as the life unlocks it', () => {
    const game = adult('shell-unlock');
    game.state.politics = { bills: [], standing: { credibility: 60, approval: 44, party: 71, scandal: 0, rivals: 1 } };
    game.state.player.football = {
      tier: 3, club: 'Riverside FC', joinedDay: game.state.day, focus: 'rest', doubleUp: false,
      form: 66, fatigue: 20, outDays: 0, buzz: 30, apps: 4, goals: 1, standouts: 1, trials: 1,
      trialsMissed: 0, releases: 0, progress: {}, recent: [],
    };
    const html = bar(game);
    expect(html).toContain('Politics');
    expect(html).toContain('Football');
    const header = renderToStaticMarkup(createElement(WorkspaceHeader, {
      game,
      domain: 'politics',
      activeTab: 'politics',
      labels: LABELS,
      onAdvanceMonth: () => {},
      onAdvanceNext: () => {},
      onQuickJump: () => {},
    }));
    expect(header).toContain('Cash');
    expect(header).toContain('Net worth');
    expect(header).toContain('Advance Month');
    expect(header).toContain('Next Event');
    expect(header).toContain('Enter · A · RT');
    expect(header.match(/Next Event/g)).toHaveLength(1);
    expect(header.match(/Advance Month/g)).toHaveLength(1);
    expect(header).toContain('Approval');
    expect(header).toContain('Party');
    expect(header).toContain('Military');
  });

  it('shows the active career, Public Life, legal and command telemetry', () => {
    const game = adult('shell-careers');
    const renderHeader = (activeTab: string, domain: 'life' | 'business' = 'life') => renderToStaticMarkup(createElement(WorkspaceHeader, {
      game, domain, activeTab, labels: LABELS, onAdvanceMonth: () => {}, onAdvanceNext: () => {}, onQuickJump: () => {},
    }));
    expect(renderHeader('fame')).toContain('Love / heat');
    expect(renderHeader('law', 'business')).toContain('Cases won');
    expect(renderHeader('empire', 'business')).toContain('Studio');
    expect(renderHeader('career')).toContain('Weekly pay');
  });

  it('opens a searchable Quick-Jump only when asked', () => {
    const closed = renderToStaticMarkup(createElement(QuickJump, { open: false, tabs: ['people', 'crime'], labels: LABELS, onClose: () => {}, onGo: () => {} }));
    expect(closed).toBe('');
    const open = renderToStaticMarkup(createElement(QuickJump, { open: true, tabs: ['people', 'crime'], labels: LABELS, onClose: () => {}, onGo: () => {} }));
    expect(open).toContain('Quick-Jump Command Launcher');
    expect(open).toContain('Search workspaces');
    expect(open).toContain('Scores, crew, supply, heat and the syndicate');
  });

  it('renders a Priority Transmission with its choices and risk banner', () => {
    const card: Card = {
      id: 'raid',
      day: 10,
      source: 'content',
      eventId: 'us_police_visit',
      category: 'crime',
      interrupt: 'danger',
      title: 'Two officers at the door',
      body: 'They are not here to arrest you.',
      choices: [
        { id: 'invite_them_in', label: 'Invite them in', hint: 'Heat up' },
        { id: 'speak_in_the_doorway', label: 'Speak in the doorway' },
      ],
      roles: {},
    };
    const html = renderToStaticMarkup(createElement(PriorityTransmission, {
      card,
      playable: () => false,
      onChoose: () => {},
      onContinue: () => {},
    }));
    expect(html).toContain('Priority transmission');
    expect(html).toContain('Two officers at the door');
    expect(html).toContain('Risk: high');
    expect(html).toContain('Invite them in');
  });
});
