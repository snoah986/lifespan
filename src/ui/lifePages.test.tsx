import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { ProfilePage } from './ProfilePage';
import { HealthPage } from './HealthPage';
import { feedHabit } from '../systems/vices';
import { LifestylePanel, Parties } from './LifestylePanel';
import { SECTIONS, sectionOf } from './frame/sections';
import { comingLine, wishLines } from './frame/profileModel';
import { fitnessWord, healthWord, paranoiaLine, stressWord } from './frame/healthWords';
import { CRIME_TABS } from './tabs';

const content = loadContentDir('content');

function lifeAtAge(age: number): Game {
  const game = Game.start(createLifeState('b-lp', { year: 2020, city: 'london' }, content), content);
  game.state.queue = [];
  game.state.player.birthDay = game.state.day - Math.round(age * 365.25);
  return game;
}

// B-LP-02/03/05: Profile, Health and mind, and the Lifestyle split from docs/LIFE_PAGES_REDESIGN.md.
describe('Profile page (B-LP-02)', () => {
  it('is one of four light You pages and includes Health and mind', () => {
    const you = SECTIONS.find((s) => s.id === 'you')!;
    expect(you.pages.map((p) => p.label)).toEqual(['Profile', 'Life story', 'Lifestyle', 'Health and mind']);
    expect(sectionOf('health')).toBe('you');
  });

  it('turns objectives into wishes, not stat goals', () => {
    const game = lifeAtAge(30);
    const lines = wishLines(game);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line).toMatch(/^You would like to /);
    expect(comingLine([], [], game.state.day)).toContain('Nothing on the horizon');
  });

  it('shows portrait, attribute words, reputation, people, wishes and rivals to an adult', () => {
    const game = lifeAtAge(30);
    game.state.player.reputationTags = ['reliable'];
    const html = renderToStaticMarkup(createElement(ProfilePage, { game, onPage: () => {}, onChange: () => {} }));
    expect(html).toContain('What you are made of');
    expect(html).toContain('Reputation');
    expect(html).toContain('People who matter');
    expect(html).toContain('Wishes');
    expect(html).toContain('Rivals');
    expect(html).toContain('What');
    expect(html).toContain('coming:');
    expect(html).not.toContain('The story, sold');
    expect(html).not.toContain('Objectives');
  });

  it('keeps adult Profile sections away from a child', () => {
    const html = renderToStaticMarkup(createElement(ProfilePage, { game: lifeAtAge(6), onPage: () => {}, onChange: () => {} }));
    expect(html).toContain('Wishes');
    expect(html).not.toContain('People who matter');
    expect(html).not.toContain('Rivals');
  });

  it('moves "The story, sold" to the fame/press page', () => {
    const pub = readFileSync(join(__dirname, 'PublicLifePanel.tsx'), 'utf8');
    expect(pub).toContain('LegacyDesk');
    expect(pub).toContain("tab === 'deals' && <LegacyDesk");
  });
});

describe('Health and mind page (B-LP-03)', () => {
  it('describes body and mind in words only', () => {
    expect(healthWord(90)).toBe('fit and well');
    expect(stressWord(80)).toBe('stretched thin');
    expect(paranoiaLine(20)).toBeUndefined();
    expect(paranoiaLine(60)).toMatch(/street/);
    expect(fitnessWord(16)).toBe('very fit');
  });

  it('offers a doctor and someone to talk to, and never a menu of vices', () => {
    const game = lifeAtAge(30);
    const page = () => renderToStaticMarkup(createElement(HealthPage, { game, onChange: () => {} }));
    expect(page()).toContain('Your doctor');
    expect(page()).toContain('Someone to talk to');
    expect(page()).not.toMatch(/Habits|Paranoia|stem cell|night out|\/100/i);
    feedHabit(game.sim, 'drink', 40);
    expect(page()).toContain('Drinking');
    expect(page()).toContain('Cut down');
  });

  it('shows a child only how they are', () => {
    const html = renderToStaticMarkup(createElement(HealthPage, { game: lifeAtAge(7), onChange: () => {} }));
    expect(html).toContain('health-now');
    expect(html).not.toContain('Someone to talk to');
    expect(html).not.toContain('Habits');
  });
});

describe('Lifestyle split (B-LP-05)', () => {
  it('keeps only Style and Moving abroad on the Lifestyle page and drops the clout/access chips', () => {
    const html = renderToStaticMarkup(createElement(LifestylePanel, { game: lifeAtAge(30), onChange: () => {} }));
    expect(html).toContain('Style &amp; possessions');
    expect(html).toContain('Moving abroad');
    expect(html).not.toContain('Stash &amp; Wash');
    expect(html).not.toContain('VIP Parties');
    expect(html).not.toContain('Clout');
    expect(html).not.toContain('Leverage');
    expect(html).not.toContain('Access');
    expect(html).not.toContain('Exile');
  });

  it('moves laundering and exile to the Crime screen', () => {
    expect(CRIME_TABS.map((t) => t.label)).toContain('Stash & Wash');
    const crime = readFileSync(join(__dirname, 'CrimePanel.tsx'), 'utf8');
    expect(crime).toContain("tab === 'laundry'");
    expect(crime).toContain('<Stash');
    expect(crime).toContain('<Exile');
    const lifestyle = readFileSync(join(__dirname, 'LifestylePanel.tsx'), 'utf8');
    expect(lifestyle).toContain('export function Stash');
    expect(lifestyle).toContain('export function Exile');
  });

  it('moves VIP parties to the fame page', () => {
    const pub = readFileSync(join(__dirname, 'PublicLifePanel.tsx'), 'utf8');
    expect(pub).toContain('title="Nights out"');
    expect(pub).toContain('<Parties');
  });

  it('age-gates the grown-up parts everywhere', () => {
    const child = lifeAtAge(8);
    const html = renderToStaticMarkup(createElement(LifestylePanel, { game: child, onChange: () => {} }));
    expect(html).not.toContain('Style &amp; possessions');
    expect(html).not.toContain('Moving abroad');
    expect(html).toContain('grown-up');
    const parties = renderToStaticMarkup(createElement(Parties, { game: child, onChange: () => {} }));
    expect(parties).toContain('Not yet');
    expect(parties).not.toContain('Host your own');
  });
});
