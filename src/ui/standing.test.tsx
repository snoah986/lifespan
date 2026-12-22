import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { GlossaryPage } from './GlossaryPage';
import { describeSave, sortSaves } from './frame/savesModel';
import { searchGlossary, GLOSSARY } from './frame/glossary';
import { SECTIONS } from './frame/sections';

const content = loadContentDir('content');

function lifeAtAge(age: number): Game {
  const game = Game.start(createLifeState('b-standing', { year: 1995, city: 'london' }, content), content);
  game.state.queue = [];
  game.state.player.birthDay = game.state.day - Math.round(age * 365.25);
  return game;
}

describe('saves screen helpers (B-S-02)', () => {
  it('describes a save and marks Ironman', () => {
    const summary = describeSave('life-abc', 1000, JSON.stringify({ mode: 'ironman', day: 3653, player: { firstName: 'Theo', surname: 'Barnes', birthDay: 0 } }));
    expect(summary.mode).toBe('ironman');
    expect(summary.name).toBe('Theo Barnes');
    expect(summary.age).toBe(10);
    expect(describeSave('broken', 1, 'not json').mode).toBe('free');
    expect(sortSaves([{ id: 'a', modified: 1 }, { id: 'b', modified: 3 }])[0]!.id).toBe('b');
  });

  it('has load, Ironman marker and two-step delete in the settings screen', () => {
    const src = readFileSync(join(__dirname, 'frame/StartPage.tsx'), 'utf8');
    expect(src).toContain('Ironman');
    expect(src).toContain('Confirm delete');
    expect(src).toContain('saves.remove');
    expect(src).toContain('onLoad');
  });
});

describe('help glossary (B-S-03)', () => {
  it('explains common terms and searches by word or meaning', () => {
    expect(GLOSSARY.length).toBeGreaterThanOrEqual(25);
    expect(searchGlossary('estate').some((e) => e.term === 'Estate')).toBe(true);
    expect(searchGlossary('police').some((e) => e.term === 'Heat')).toBe(true);
    expect(searchGlossary('zzzzz')).toEqual([]);
  });

  it('renders the glossary page', () => {
    const html = renderToStaticMarkup(createElement(GlossaryPage));
    expect(html).toContain('What the words mean');
    expect(html).toContain('Estate');
    expect(html).toContain('Find a word');
    expect(SECTIONS.find((s) => s.id === 'world')!.pages.map((p) => p.id)).toContain('help');
  });
});

describe('dead-end sweep (B-S-04)', () => {
  it('gives every page in the rail a render branch', () => {
    const play = readFileSync(join(__dirname, 'Play.tsx'), 'utf8');
    for (const page of SECTIONS.flatMap((s) => s.pages)) {
      expect(play, page.id).toContain(`'${page.id}'`);
    }
  });
});
