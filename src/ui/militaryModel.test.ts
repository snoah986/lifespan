import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { enlist, runPromotionBoard, serveOperation } from '../systems/military';
import { MilitaryPanel } from './MilitaryPanel';
import { visiblePages } from './frame/sections';
import {
  branchWord,
  commandWords,
  enlistOptions,
  eraWord,
  joinWords,
  operationOptions,
  postingsFor,
  promotionView,
  rankLadder,
  standingWord,
} from './militaryModel';

const content = loadContentDir('content');

function adult(seed: string, year = 1990): Game {
  const g = Game.start(createLifeState(seed, { year, city: 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(24 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 3 };
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', s.day), 1000);
  s.queue = [];
  return g;
}

describe('military screen model (B-WS-03)', () => {
  it('uses plain words for branches, eras and meters', () => {
    expect(branchWord('army')).toBe('Army');
    expect(branchWord('air_force')).toBe('Air Force');
    expect(branchWord('intel')).toBe('Intelligence');
    expect(eraWord(adult('mil-era', 1980).state)).toBe('Cold War');
    expect(eraWord(adult('mil-era2', 2020).state)).toBe('Modern era');
    expect(standingWord(80)).toBe('High');
    expect(standingWord(55)).toBe('Steady');
    expect(standingWord(30)).toBe('Low');
    expect(standingWord(10)).toBe('Critical');
  });

  it('refuses enlistment before the era age rule and offers all four branches after it', () => {
    const g = adult('mil-young');
    const s = g.state;
    s.player.birthDay = s.day - Math.round(15 * 365.25);
    const blocked = enlistOptions(g.sim);
    expect(blocked.map((option) => option.branch)).toEqual(['army', 'navy', 'air_force', 'intel']);
    expect(blocked.every((option) => option.reason === 'Recruitment starts at 18 in this era.')).toBe(true);
    expect(joinWords(g.sim)).toContain('Ages 18 to 35');
    const html = renderToStaticMarkup(createElement(MilitaryPanel, { game: g, onChange: () => {} }));
    expect(html).toContain('Not in uniform');
    expect(html).toContain('Enlist in the Army');
    expect(html).toContain('Enlist in the Intelligence');
    expect(html).toContain('Recruitment starts at 18');

    const grown = adult('mil-ready');
    const open = enlistOptions(grown.sim);
    expect(open.every((option) => option.reason === undefined)).toBe(true);
    expect(open[0]!.startRank).toBe('Private');
    const readyHtml = renderToStaticMarkup(createElement(MilitaryPanel, { game: grown, onChange: () => {} }));
    expect(readyHtml).toContain('Join up');
    expect(readyHtml).toContain('Private');
    expect(readyHtml).not.toContain('Already');
  });

  it('shows branch, rank, posting, operations and command for a serving soldier and promotes at the board', () => {
    const g = adult('mil-serve');
    const s = g.state;
    const enlisted = enlist(g.sim, 'army');
    expect(enlisted.outcome?.ok).toBe(true);
    expect(s.service?.postingId).toBe('home_depot');

    const postings = postingsFor(s);
    expect(postings.length).toBe(3);
    expect(postings.find((item) => item.current)?.id).toBe('home_depot');
    const ladder = rankLadder(g.sim);
    expect(ladder[0]).toMatchObject({ name: 'Private', current: true });
    expect(ladder[4]).toMatchObject({ name: 'General', current: false });

    const ops = operationOptions(s);
    expect(ops.map((op) => op.id)).toEqual(['training', 'deployment', 'gathering', 'covert']);
    expect(ops.find((op) => op.id === 'covert')!.reason).toBe('Only intelligence or senior command runs covert operations.');
    expect(ops.find((op) => op.id === 'training')!.reason).toBeUndefined();

    const promo = promotionView(g.sim);
    expect(promo.next).toBe('Corporal');
    expect(promo.canSit).toBe(false);
    expect(promo.reason).toContain('The next board sits in');
    expect(promo.ready).toBe(false);
    expect(promo.needs.length).toBeGreaterThan(0);
    expect(commandWords(s)).toMatchObject({ label: 'Not in command', held: false });

    const html = renderToStaticMarkup(createElement(MilitaryPanel, { game: g, onChange: () => {} }));
    expect(html).toContain('Private, Army');
    expect(html).toContain('Service record');
    expect(html).toContain('Postings');
    expect(html).toContain('Home training depot');
    expect(html).toContain('Covert operation');
    expect(html).toContain('Command and promotion');
    expect(html).toContain('The ladder');
    expect(html).toContain('Only intelligence or senior command');
    expect(html).not.toContain('covert_');

    expect(serveOperation(g.sim, 'training').outcome?.ok).toBe(true);
    expect(s.service!.evaluations).toBe(1);

    // Make the record meet the first board, wind the board date back a year, and sit it.
    s.service!.ops = 3;
    s.service!.evaluations = 2;
    s.service!.intel = 30;
    s.service!.loyalty = 60;
    s.service!.lastBoardDay = s.day - 400;
    const due = promotionView(g.sim);
    expect(due.canSit).toBe(true);
    expect(due.ready).toBe(true);
    expect(due.reason).toBeUndefined();
    const board = runPromotionBoard(g.sim);
    expect(board.outcome?.ok).toBe(true);
    expect(board.outcome?.outcome).toBe('promoted');
    expect(s.service!.rank).toBe(1);
    expect(s.service!.command).toBe(false);
    expect(rankLadder(g.sim).find((rung) => rung.current)?.name).toBe('Corporal');

    // Command rank shows command held instead of a board button.
    s.service!.rank = 4;
    s.service!.command = true;
    expect(commandWords(s)).toMatchObject({ label: 'In command', held: true });
    const commandHtml = renderToStaticMarkup(createElement(MilitaryPanel, { game: g, onChange: () => {} }));
    expect(commandHtml).toContain('In command');
    expect(commandHtml).toContain('Command held');
    expect(commandHtml).toContain('War page');
  });
});

describe('military screen wiring (B-WS-03)', () => {
  it('keeps the Service page in the rail for every life and renders the military panel there', () => {
    const g = adult('mil-rail');
    const pages = visiblePages(g.state, { later: [], imprisoned: false });
    expect(pages.has('service')).toBe(true);
    const play = readFileSync(join(__dirname, 'Play.tsx'), 'utf8');
    expect(play).toContain('<MilitaryPanel');
    const sections = readFileSync(join(__dirname, 'frame/sections.ts'), 'utf8');
    expect(sections).not.toContain("service: track('service')");
    const takeover = readFileSync(join(__dirname, 'frame/PathTakeover.tsx'), 'utf8');
    expect(takeover).toContain('branchWord');
  });
});
