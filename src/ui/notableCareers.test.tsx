import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { NotableCareerStudio } from './NotableCareerStudio';

describe('notable career entry rooms', () => {
  it('renders distinct stat-linked scenes and keeps the Crown room context-gated', () => {
    const content = loadContentDir('content');
    const game = Game.start(createLifeState('notable-career-render', { year: 2026, city: 'new_york' }, content), content);
    const markup = renderToStaticMarkup(<NotableCareerStudio game={game} onChange={() => undefined} onJump={() => undefined} />);

    expect(markup).toContain('Scout Showcase');
    expect(markup).toContain('Officer Selection Board');
    expect(markup).toContain('Pupillage &amp; Chambers Trial');
    expect(markup).toContain('Train · Pitch Drills / Sports Science');
    expect(markup).not.toContain('Crown Chamber');
    expect(markup).not.toContain('Apply for a commission');
  });
});
