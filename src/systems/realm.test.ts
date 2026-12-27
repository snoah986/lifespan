import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { Game } from '../engine/game';
import { serialiseState } from '../engine/state';
import { COUNTRY_SHAPES } from '../data/countryShapes';
import { REGIONS } from '../data/realm';
import { declareWar, resignOffice } from '../paths/politics';
import type { Country } from '../world/historyTypes';
import { frontMonth, occupied, orderFront } from './fronts';
import { leader, reign, type Reign, type Style } from './reigns';
import { candidates, movesLeft, realmMonthly, realmMove, realmView, reasons, resolveRealm, type LeaderKind } from './realm';
import { systemCard } from '../engine/events';

const content = loadContentDir('content');
const COUNTRIES: Country[] = ['UK', 'US', 'DE'];
const months = (g: Game, n: number) => { for (let i = 0; i < n; i++) { g.state.day += 30; realmMonthly(g.sim); } };

describe('running a country', () => {
  it('draws every region it counts, and counts everybody once', () => {
    for (const c of COUNTRIES) {
      expect(COUNTRY_SHAPES[c].regions.map((r) => r.id).sort()).toEqual(REGIONS[c].map((r) => r.id).sort());
      expect(REGIONS[c].reduce((n, r) => n + r.people, 0)).toBe(100);
    }
    expect(Object.keys(realmView(leader(content, 'wall', 'DE', 'elected', 1975).state)!.regions)).not.toContain('saxony');
  });

  it('belongs only to whoever leads, and looking changes nothing', () => {
    const g = leader(content, 'look', 'UK', 'elected');
    const before = serialiseState(g.state); realmView(g.state); candidates(g.sim, 'health'); expect(serialiseState(g.state)).toBe(before);
    const mods = { ...g.state.policyModifiers };
    months(g, 10); expect(g.state.realm).toBeDefined(); expect(g.state.policyModifiers).not.toEqual(mods);
    resignOffice(g.sim); const after = { ...g.state.policyModifiers }; const applied = { ...g.state.realm!.applied };
    realmMonthly(g.sim); expect(g.state.realm).toBeUndefined(); expect(realmView(g.state)).toBeUndefined();
    for (const [k, v] of Object.entries(applied)) expect(g.state.policyModifiers[k as 'healthBp']).toBe(after[k as 'healthBp'] - v!);
    expect(g.state.log.some((l) => l.title === 'What you left behind')).toBe(true);
  });

  it('answers to money: starve the hospitals and the places that care say so first', () => {
    const g = leader(content, 'wards', 'UK', 'elected'); realmMove(g.sim, 'budget', { dept: 'health', level: 0 }); months(g, 30);
    const r = g.state.realm!; expect(r.quality.health).toBeLessThan(30); expect(reasons(g.state, r, 'scotland')[0]!.text).toBe('the hospitals are full');
    expect(r.regions.scotland!.mood).toBeLessThan(r.regions.south_east!.mood);
  });

  it('allows two big things a month', () => {
    const g = leader(content, 'busy', 'US', 'elected');
    expect(realmMove(g.sim, 'visit', { region: 'texas' }).ok).toBe(true); expect(realmMove(g.sim, 'visit', { region: 'lakes' }).ok).toBe(true);
    expect(realmMove(g.sim, 'visit', { region: 'plains' }).ok).toBe(false); g.state.day += 31; expect(movesLeft(g.state, g.state.realm!)).toBe(2);
  });

  it('hands a department to a real person, and takes it back', () => {
    const g = leader(content, 'seat', 'DE', 'elected'); const who = candidates(g.sim, 'schools')[0]!;
    expect(realmMove(g.sim, 'appoint', { dept: 'schools', who: who.key }).ok).toBe(true);
    const id = g.state.realm!.ministers.schools!.npcId; expect(`${g.state.npcs[id]!.firstName} ${g.state.npcs[id]!.surname}`).toBe(who.name);
    realmMove(g.sim, 'sack', { dept: 'schools' }); expect(g.state.realm!.ministers.schools).toBeUndefined(); expect(g.state.npcs[id]!.grudge).toBeGreaterThan(0);
  });

  it('builds something in the end, and it stays built', () => {
    const g = leader(content, 'road', 'UK', 'elected'); realmMove(g.sim, 'build', { project: 'motorway', region: 'wales' }); months(g, 70);
    expect(g.state.realm!.done.map((d) => d.id)).toContain('motorway'); expect(g.state.realm!.regions.wales!.built).toBeGreaterThan(5);
  });

  it('remembers abroad', () => {
    const g = leader(content, 'abroad', 'UK', 'elected'); const trust = () => realmView(g.state)!.nations.france!.trust; const start = trust();
    realmMove(g.sim, 'help', { nation: 'france' }); expect(trust()).toBeGreaterThan(start); realmMove(g.sim, 'ban', { nation: 'france' }); expect(trust()).toBeLessThan(start); expect(g.state.realm!.nations.france!.memory).toHaveLength(2);
  });

  it('loses the war at home if it is lost badly enough, and says so', () => {
    const g = leader(content, 'landed', 'UK', 'ruler'); months(g, 1); declareWar(g.sim, 'pacific_power'); const war = g.state.world!.wars!.at(-1)!;
    let seen = 0;
    for (let i = 0; i < 80 && war.endedDay === undefined; i++) { g.state.day += 30; war.campaign!.enemyStrength = 100; war.weariness = 10; for (const r of war.campaign!.regions) orderFront(g.sim, war.id, r.id, 'back'); frontMonth(g.sim, war, () => 0.5); seen = Math.max(seen, occupied(g.state)); }
    expect(seen).toBeGreaterThanOrEqual(45); expect(war.campaign!.outcome).toBe('defeat'); expect(g.state.politics!.regime).toBeUndefined();
  });

  it('can end at the gates', () => {
    const g = leader(content, 'gates', 'US', 'ruler'); months(g, 1); const card = systemCard(g.sim, 'realm_gates', { title: 'x', body: 'x', choices: [{ id: 'fly', label: 'x' }] });
    expect(resolveRealm(g.sim, card, 'fly')).toContain('helicopter'); expect(g.state.politics!.regime).toBeUndefined();
  });

  it('runs inside a whole life, and saves and loads', () => {
    const g = leader(content, 'life', 'UK', 'elected'); realmMove(g.sim, 'appoint', { dept: 'army', who: candidates(g.sim, 'army')[0]!.key }); declareWar(g.sim, 'argentina');
    for (let i = 0; i < 40; i++) { while (g.state.queue.length) { const c = g.state.queue[0]!; if (c.choices.length && !c.outcome) g.choose(c.choices.find((x) => !x.disabled)!.id); g.state.queue = g.state.queue.filter((x) => x !== c); } g.advance('step'); if (!g.state.politics?.office) break; }
    const again = Game.load(serialiseState(g.state), content); expect(again.state.realm).toEqual(g.state.realm);
  });
});

/** The rule for the whole thing: neglect catches up with you, care pays, and no one habit always wins. */
describe.each(COUNTRIES)('a hundred reigns in %s', (country) => {
  it.each(['elected', 'ruler', 'crown'] as LeaderKind[])('%s', (kind) => {
    const run = (style: Style): Reign[] => Array.from({ length: 6 }, (_, i) => reign(leader(content, `reign-${i}`, country, kind), style, 240));
    const mean = (rs: Reign[], of: (r: Reign) => number) => rs.reduce((n, r) => n + of(r), 0) / rs.length;
    const idle = run('idle'); const careful = run('careful'); const spender = run('spender'); const miser = run('miser'); const fighter = run('fighter'); const builder = run('builder');
    expect(mean(careful, (r) => r.months)).toBeGreaterThan(mean(idle, (r) => r.months)); expect(mean(careful, (r) => r.mood)).toBeGreaterThan(mean(idle, (r) => r.mood) + 8);
    for (const bad of [spender, miser]) { expect(mean(bad, (r) => r.months)).toBeLessThan(mean(careful, (r) => r.months)); expect(mean(bad, (r) => r.low)).toBeLessThan(18); }
    expect(mean(builder, (r) => r.built)).toBeGreaterThan(2);
    // Two terms are all an American president gets, however well it goes, so there the difference is in the country.
    if (country === 'US' && kind === 'elected') { expect(mean(careful, (r) => r.months)).toBeLessThan(114); expect(mean(fighter, (r) => r.mood)).toBeLessThan(mean(careful, (r) => r.mood)); }
    else expect(mean(fighter, (r) => r.months)).toBeLessThan(mean(careful, (r) => r.months));
    for (const rs of [idle, careful, builder, spender, miser, fighter]) expect(rs.every((r) => r.end === 'lasted')).toBe(false);
  }, 60_000);
});
