import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Game } from '../engine/game';
import { createLifeState } from '../engine/creation';
import type { Card, GameState } from '../engine/state';
import { gameContent } from './content';
import { CommandHeader, CommandLauncher } from './CommandHeader';
import { isPriorityTransmission, START_YEARS, unlockedContextDomains } from './workspace';

describe('Midnight Command workspaces', () => {
  const content = gameContent();
  const game = Game.start(createLifeState('workspace-modern', { year: 2026, city: 'london' }, content), content);

  it('offers only 2020 and Present 2026 as modern start years', () => {
    expect(START_YEARS).toEqual([2020, 2026]);
  });

  it('keeps Politics, Football and Royalty out of the domain list until the life unlocks them', () => {
    const state = game.state;
    expect(unlockedContextDomains(state)).toEqual([]);
    state.politics = { bills: [], office: { officeId: 'mp', party: 'Labour', from: state.day } };
    expect(unlockedContextDomains(state)).toEqual(['politics']);
    state.player.football = { tier: 1, apps: 0 } as NonNullable<GameState['player']['football']>;
    state.royalty = { active: true } as NonNullable<GameState['royalty']>;
    expect(unlockedContextDomains(state)).toEqual(['politics', 'football', 'crown']);
  });

  it('shows the contextual HUD and searchable launcher', () => {
    const tabs = ['people', 'career', 'crime', 'business'] as const;
    const header = renderToStaticMarkup(<CommandHeader game={game} activeTab="people" tabs={[...tabs]} onTab={() => undefined} onAdvance={() => undefined} onOpenLauncher={() => undefined} />);
    const launcher = renderToStaticMarkup(<CommandLauncher game={game} open tabs={[...tabs]} onClose={() => undefined} onTab={() => undefined} />);
    expect(header).toContain('Advance month');
    expect(header).toContain('Quick jump');
    expect(header).toContain('Net worth');
    expect(launcher).toContain('role="dialog"');
    expect(launcher).toContain('Search workspaces');
    expect(launcher).toContain('Business');
  });

  it('reserves full-stage transmission for urgent crises and uses modal cards for routine decisions', () => {
    const base = { outcome: undefined, choices: [{ id: 'decide' }] } as unknown as Card;
    expect(isPriorityTransmission({ ...base, eventId: 'sfo_indictment', category: 'law' })).toBe(true);
    expect(isPriorityTransmission({ ...base, eventId: 'relationship_turning_point', category: 'people' })).toBe(false);
  });
});
