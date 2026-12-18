import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { resolveAndDismiss } from './cardActions';
import { WorkspaceCanvas } from './WorkspaceCanvas';

const content = loadContentDir('content');

describe('full-stage command layout', () => {
  it('renders the active workspace in the full-stage layout', () => {
    const html = renderToStaticMarkup(createElement(WorkspaceCanvas, { children: 'Career workspace' }));
    expect(html).toContain('workspace-canvas');
    expect(html).toContain('Career workspace');
  });

  it('lays the play frame out as rail | page and takes decisions full screen without blurring them', () => {
    const css = readFileSync(new URL('./frame/frame.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.frame \{[^}]*display: grid; grid-template-columns: clamp\(13rem, 15vw, 20rem\) minmax\(0, 1fr\)/);
    const decision = css.match(/\.decision \{[^}]*\}/)?.[0] ?? '';
    expect(decision).toContain('position: fixed; inset: 0');
    expect(decision).not.toContain('blur');
    const inner = css.match(/\.decision-inner \{[^}]*\}/)?.[0] ?? '';
    expect(inner).not.toContain('blur');
  });

  it('resolves and dismisses a crisis choice in one action with a result for the toast', () => {
    const game = Game.start(createLifeState('crisis-dismiss', { year: 2026 }, content), content);
    game.state.queue = [{ id: 'crisis', day: game.state.day, source: 'system', eventId: 'unknown_crisis', category: 'crisis', interrupt: 'danger', title: 'A story is running', body: 'The papers have called.', choices: [{ id: 'deny', label: 'Deny it' }, { id: 'apologise', label: 'Apologise' }], roles: {} }];
    const feedback = resolveAndDismiss(game, 'deny');
    expect(feedback).toMatchObject({ title: 'A story is running', label: 'Deny it' });
    expect(game.currentCard).toBeUndefined();
  });
});
