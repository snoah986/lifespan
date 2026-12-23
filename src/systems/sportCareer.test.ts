import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { dayFromIso } from '../engine/calendar';
import { Game } from '../engine/game';
import { deserialiseState, serialiseState } from '../engine/state';
import { SportCareerStateSchema } from '../contracts/sport';
import { sportCareerView, tickSport } from './sportCareer';
import { resolveSportMove, tickMoves } from './sportMoves';

const content = loadContentDir('content');
function at(seed: string, age: number, year: number, city: 'london' | 'new_york' | 'berlin' = 'london') {
  const state = createLifeState(seed, { year: Math.max(1945, year - age), city }, content);
  state.day = dayFromIso(`${year}-06-01`);
  state.player.birthDay = state.day - Math.round(age * 365.25);
  state.player.education = { ...state.player.education, stage: age >= 18 ? 'finished' : 'secondary' };
  state.queue = [];
  return Game.start(state, content);
}
function strong(g: Game) { for (const id of Object.keys(g.state.sport!.skills)) g.state.sport!.skills[id] = 18; }
const monthKey = (year: number, month: number) => year * 12 + month;

describe('shared sports careers', () => {
  it('loads the sourced boxing pack with its own pathway and key moments', () => {
    const pack = content.sports.find((p) => p.sportId === 'boxing')!;
    expect(pack.skills.length).toBeGreaterThanOrEqual(4);
    expect(pack.keyMoments.length).toBeGreaterThan(0);
    expect(pack.competitions.every((c) => c.sources.length > 0)).toBe(true);
    expect(pack.transferRules.every((r) => r.sources.length > 0)).toBe(true);
  });

  it('keeps boxing amateur before 18, supports pro bouts, promoter moves and records long-term damage', () => {
    const young = at('box-underage', 17, 2004);
    expect(young.startSport('boxing')).toMatch(/took you on/i);
    strong(young);
    expect(young.sportAction('trial')).toMatch(/must wait until you are 18/i);
    expect(young.state.sport!.discipline).toMatchObject({ kind: 'boxing', phase: 'amateur', proBouts: 0 });
    const g = at('box-pro', 22, 2004);
    g.startSport('boxing'); strong(g);
    expect(g.sportAction('turn_pro')).toMatch(/turned professional/i);
    const boxer = g.state.sport!;
    for (let month = 1; month <= 12; month++) tickSport(g.sim, monthKey(2004, month));
    expect(boxer.discipline?.kind).toBe('boxing');
    if (boxer.discipline?.kind === 'boxing') expect(boxer.discipline.proBouts).toBe(4);
    expect(g.askSportMove()).toMatch(/new promoter/i);
  });

  it('keeps rugby union unpaid and amateur until 26 August 1995, then allows a paid contract', () => {
    const g = at('rugby-date', 22, 1995);
    g.state.day = dayFromIso('1995-08-25');
    g.state.player.birthDay = dayFromIso('1973-08-25');
    g.startSport('rugby_union'); strong(g);
    expect(g.state.sport?.discipline).toMatchObject({ kind: 'rugby_union', amateur: true });
    expect(g.sportAction('trial')).toMatch(/development squad/i);
    expect(g.state.sport?.career?.stage).toBe('amateur');
    expect(g.state.sport?.contract).toBeUndefined();
    const pro = at('rugby-pro-date', 22, 1995);
    pro.state.day = dayFromIso('1995-08-27'); pro.state.player.birthDay = dayFromIso('1973-08-27');
    pro.startSport('rugby_union'); strong(pro);
    expect(pro.state.sport?.discipline).toMatchObject({ kind: 'rugby_union', amateur: false });
    expect(pro.sportAction('trial')).toMatch(/professional place/i);
    expect(pro.state.sport?.contract).toBeDefined();
  });

  it('routes US basketball through school, college and the modern draft', () => {
    const g = at('basketball-draft', 18, 2006, 'new_york');
    expect(g.startSport('basketball')).toMatch(/took you on/i);
    strong(g);
    expect(g.sportAction('trial')).toMatch(/college place/i);
    expect(g.state.sport?.discipline).toMatchObject({ kind: 'basketball', route: 'college' });
    g.state.day = dayFromIso('2026-06-01'); g.state.player.birthDay = dayFromIso('2007-06-01');
    expect(g.sportAction('trial')).toMatch(/professional place/i);
    expect(g.state.sport?.discipline).toMatchObject({ kind: 'basketball', route: 'professional', draftYear: 2026 });
    if (g.state.sport?.discipline?.kind === 'basketball') expect(g.state.sport.discipline.draftPick).toBeGreaterThan(0);
  });

  it('tracks athletics events and personal bests without a club buying-transfer flow', () => {
    const g = at('athletics-meet', 22, 2018);
    expect(g.startSport('athletics')).toMatch(/took you on/i);
    strong(g); g.sportAction('trial');
    expect(g.state.sport?.contract).toBeUndefined();
    for (let year = 2018; year <= 2022; year++) for (let month = 1; month <= 12; month++) tickSport(g.sim, monthKey(year, month));
    expect(g.state.sport?.discipline?.kind).toBe('athletics');
    if (g.state.sport?.discipline?.kind === 'athletics') expect(g.state.sport.discipline.personalBests['100m']).toBeGreaterThan(0);
    expect(g.askSportMove()).toMatch(/no clubs buying/i);
  });

  it('runs German handball club moves and preserves records across save/load', () => {
    const g = at('handball-save', 23, 2018, 'berlin');
    expect(g.startSport('handball')).toMatch(/took you on/i);
    strong(g); g.sportAction('trial');
    // The contract runs out, and another club's offer is taken.
    g.state.sport!.contract!.untilDay = g.state.day;
    const offers = tickMoves(g.sim)!;
    resolveSportMove(g.sim, offers, offers.choices[0]!.id);
    expect(g.state.sport?.discipline).toMatchObject({ kind: 'handball', clubMoves: 1 });
    const view = sportCareerView(g.sim)!;
    expect(Object.keys(view)).not.toContain('potentialHidden');
    const restored = deserialiseState(serialiseState(g.state));
    expect(restored.sport?.discipline).toEqual(g.state.sport?.discipline);
    expect(restored.sport?.career?.form).toBe(g.state.sport?.career?.form);
  });

  it('loads the original sport state shape without the newly optional career and discipline fields', () => {
    const g = at('sport-legacy-save', 20, 2018);
    g.startSport('boxing');
    const legacy = { ...g.state.sport! };
    delete legacy.career; delete legacy.discipline;
    expect(SportCareerStateSchema.parse(legacy)).toEqual(legacy);
    g.state.sport = legacy;
    const restored = Game.start(deserialiseState(serialiseState(g.state)), content);
    expect(restored.sportCareer()?.stage).toBe('grassroots');
  });

  it('opens athletic_match with visible inputs only and makes the skip resolve through the capped fallback', () => {
    const g = at('sport-skip', 20, 2018);
    g.startSport('boxing');
    const open = g.beginSportMatch()!;
    expect(open.input.archetype).toBe('athletic_match');
    expect(open.input.attributes).not.toHaveProperty('hiddenPotential');
    expect(g.resolveSportMatch()).toMatch(/skipped/i);
    expect(g.state.sport?.career?.openMatchId).toBeUndefined();
  });

  it('pays a boxer the purse, and pays rugby players signed after 1996', () => {
    const boxer = at('box-purse', 22, 1965);
    boxer.startSport('boxing'); strong(boxer); boxer.sportAction('turn_pro');
    const before = boxer.state.player.money.units;
    for (let month = 1; month <= 12; month++) tickSport(boxer.sim, monthKey(1965, month));
    expect(boxer.state.player.money.units).toBeGreaterThan(before);
    expect(boxer.state.sport!.career!.season.income.units).toBe(boxer.state.player.money.units - before);
    const rugby = at('rugby-2010', 22, 2010);
    rugby.startSport('rugby_union'); strong(rugby); rugby.sportAction('trial');
    expect(rugby.state.sport?.contract?.weeklyWage.units).toBeGreaterThan(0n);
  });

  it('lets a sacked manager go, will not hand a side to a novice, and leaves the sport behind abroad', () => {
    const g = at('sport-sacked', 34, 2018);
    g.startSport('rugby_union'); g.sportAction('manage');
    for (let i = 0; i < 60 && g.state.sport!.career!.management; i++) { g.state.sport!.career!.management!.boardSupport = 5; tickSport(g.sim, monthKey(2019 + Math.floor(i / 12), (i % 12) + 1)); }
    expect(g.state.sport!.career!.management).toBeUndefined();
    expect(g.state.sport!.contract).toBeUndefined();
    const novice = at('sport-novice', 20, 2018);
    novice.startSport('rugby_union');
    expect(novice.sportAction('manage')).toMatch(/nobody hands/i);
    const mover = at('sport-abroad', 23, 2018, 'berlin');
    mover.startSport('handball'); strong(mover); mover.sportAction('trial');
    mover.state.country = 'US'; mover.state.player.money = { currency: 'USD', units: 0n };
    expect(tickSport(mover.sim, monthKey(2018, 7)).join()).toMatch(/abroad/i);
    expect(mover.state.sport?.contract).toBeUndefined();
  });

  it('gives one key moment a month', () => {
    const g = at('sport-moment', 20, 2018);
    g.startSport('boxing');
    expect(g.beginSportMatch()).toBeDefined(); g.resolveSportMatch();
    expect(g.beginSportMatch()).toBeUndefined();
  });

  it('lets a player move into management, make tactical calls, recruit, and face board pressure', () => {
    const g = at('sport-manager', 34, 2018);
    expect(g.startSport('rugby_union')).toMatch(/took you on/i);
    expect(g.sportAction('manage')).toMatch(/in charge/i);
    expect(g.state.sport?.career?.management?.squad).toHaveLength(6);
    expect(g.sportAction('tactic_fast')).toMatch(/fast break/i);
    expect(g.sportAction('team_talk')).toMatch(/morale is up/i);
    expect(g.sportAction('recruit')).toMatch(/joined the squad/i);
    for (let month = 1; month <= 3; month++) tickSport(g.sim, monthKey(2018, month));
    expect(g.state.sport?.career?.management?.record.played).toBe(3);
    expect(g.state.sport?.events.some((event) => event.kind === 'appointed')).toBe(true);
  });
});
