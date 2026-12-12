import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game, hashPolicy, playToEnd } from '../engine/game';
import { HIDDEN_ATTRIBUTE_IDS, attributeLabel } from '../engine/attributes';
import { educationAuthority } from '../data/london';
import { yearOfDay } from '../engine/calendar';
import { ordinal, pensionsAuthority } from './mail';

const content = loadContentDir('content');
const life = (seed: string, year: number) => playToEnd(Game.start(createLifeState(seed, { year }, content), content), hashPolicy(seed));

describe('correspondence', () => {
  it('a whole life leaves a trail of letters, all fully written', () => {
    for (const [seed, year] of [['mail-a', 1946], ['mail-b', 1968], ['mail-c', 1990]] as const) {
      const g = life(seed, year);
      const mail = g.state.mail;
      expect(mail.length).toBeGreaterThan(3);
      for (const m of mail) {
        expect(m.body).not.toMatch(/\{\{|\}\}/);
        expect(m.subject.length).toBeGreaterThan(0);
        expect(m.body.trim().length).toBeGreaterThan(20);
      }
      // Never more than one card per milestone birthday.
      const tags = mail.map((m) => m.tag).filter((t) => t?.startsWith('birthday_'));
      expect(new Set(tags).size).toBe(tags.length);
      expect(g.state.stats.missingText).toBe(0);
    }
  });

  it('switches from letters to email with the era, but cards still come by post', () => {
    const old = life('mail-era-1', 1946);
    const young = life('mail-era-2', 1985);
    for (const g of [old, young]) for (const m of g.state.mail) if (yearOfDay(m.day) < 1996) expect(m.medium).toBe('letter');
    for (const g of [old, young]) {
      for (const m of g.state.mail) {
        if (m.kind === 'card' || m.kind === 'official') expect(m.medium).toBe('letter');
      }
    }
    expect(young.state.mail.some((m) => m.medium === 'email')).toBe(true);
  });

  it('never mentions hidden traits', () => {
    const g = life('mail-hidden', 1955);
    const text = g.state.mail.map((m) => `${m.subject} ${m.body}`).join(' ').toLowerCase();
    for (const id of HIDDEN_ATTRIBUTE_IDS) expect(text).not.toContain(attributeLabel(id).toLowerCase());
  });

  it('uses the right authority for the era', () => {
    expect(educationAuthority('Bermondsey', 1956)).toMatch(/London County Council/);
    expect(educationAuthority('Bermondsey', 1970)).toBe('Inner London Education Authority');
    expect(educationAuthority('Bermondsey', 1995)).toMatch(/Southwark/);
    expect(educationAuthority('Ealing', 1956)).toMatch(/Middlesex/);
    expect(educationAuthority('Ealing', 1970)).toMatch(/London Borough of Ealing/);
    expect(pensionsAuthority(1975)).toBe('Department of Health and Social Security');
    expect(pensionsAuthority(2010)).toBe('Department for Work and Pensions');
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 100].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '100th']);
  });
});
