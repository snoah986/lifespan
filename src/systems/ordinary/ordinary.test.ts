import { beforeAll, describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import type { LoadedContent } from '../../content/loader';
import { Game, hashPolicy } from '../../engine/game';
import { continueAsHeir } from '../../engine/heir';
import { createLifeState } from '../../engine/creation';
import { dayFromIso } from '../../engine/calendar';
import { createNpc, playerAge } from '../../engine/sim';
import { createRng } from '../../engine/rng';
import { addYears } from '../../engine/calendar';
import type { City } from '../../world/historyTypes';
import { deserialiseState, serialiseState } from '../../engine/state';
import { buyVehicle } from '../vehicles';
import { looksOf, lookPenalty } from './look';
import { creditStop } from './money';
import { hasLicence } from './driving';
import { openClaim, terms, yearsNeeded } from './claims';
import { inheritOrdinary } from './heir';
import { doOrdinary, ordinaryMonthly, resolveOrdinary, topicOf, type TopicId } from './index';
import { deal, ordOf, pick } from './kit';
import { adoption } from './adoption';
import { jury } from './jury';
import { inProtection } from './protection';

const IDS: TopicId[] = ['claims', 'suits', 'victim', 'jury', 'work', 'hustle', 'luck', 'street', 'relatives', 'debt', 'secrets', 'parents', 'driving', 'adoption', 'tattoos', 'cult', 'protection'];
let content: LoadedContent;
beforeAll(() => { content = loadContentDir('content'); });

function life(seed: string, city: City = 'london', age = 35, on = '2005-06-01'): Game {
  const day = dayFromIso(on);
  const game = Game.start(createLifeState(seed, { year: Math.max(1945, Number(on.slice(0, 4)) - age), city }, content), content);
  const s = game.state;
  s.queue = [];
  s.day = day;
  s.player.birthDay = addYears(day, -age) - 100;
  return game;
}
const rich = (game: Game, major: bigint) => { const p = game.state.player; p.money = { ...p.money, units: major * (p.money.currency === 'GBP' ? 4800n : 100n) }; };

describe('suing', () => {
  it('pays lawyers the way each country does', () => {
    const claim = (g: Game) => openClaim(g.sim, { kind: 'accident', against: 'the bus company', story: 'A bus.', worth: 40, merit: 80, proof: 60 });
    const us = life('sue-us', 'new_york'); const uk = life('sue-uk'); const de = life('sue-de', 'berlin');
    expect(terms(us.sim, claim(us), 'specialist').cut).toBeGreaterThan(0.3);
    expect(terms(uk.sim, claim(uk), 'specialist').cut ?? 0).toBeLessThanOrEqual(0.25);
    expect(terms(de.sim, claim(de), 'specialist').cut ?? 0).toBe(0);
  });
  it('asks for the years of service the law asked for at the time', () => {
    expect(yearsNeeded(1990)).toBeGreaterThan(yearsNeeded(2005));
  });
});

describe('jury service', () => {
  it('sits on a real case and writes its verdict there', () => {
    let done = 0;
    for (let i = 0; i < 9 && done < 3; i++) {
      const game = life(`jury-${i}`, (['london', 'new_york', 'berlin'] as const)[i % 3]);
      // The envelope comes when it comes: try month after month.
      let card = jury.chance!(game.sim);
      for (let m = 1; m < 1500 && !card; m++) { ordOf(game.sim).months = m; card = jury.chance!(game.sim); }
      if (!card) continue;
      const caseId = game.state.ordinary!.jury!.caseId;
      expect(game.state.courtCases!.find((c) => c.id === caseId)!.status).toBe('trial');
      game.state.queue = [card];
      for (let n = 0; n < 40 && game.currentCard; n++) {
        const c = game.currentCard;
        const want = c.eventId.endsWith('summons') ? 'go' : c.eventId.endsWith('room') ? 'guilty' : undefined;
        game.choose(want && c.choices.some((x) => x.id === want && !x.disabled) ? want : c.choices.find((x) => !x.disabled)!.id);
        game.acknowledge();
      }
      const court = game.state.courtCases!.find((c) => c.id === caseId)!;
      if (!game.state.ordinary!.verdicts.length) continue;
      expect(court.status).toBe('closed');
      expect(['guilty', 'not_guilty', 'dismissed']).toContain(court.verdict);
      expect(game.state.memory.some((m) => m.npcId === court.defendantIds[0])).toBe(true);
      done++;
    }
    expect(done).toBe(3);
  });
  it('never tells the player whether they were right', () => {
    const game = life('jury-secret');
    ordOf(game.sim).verdicts.push({ caseId: 'x', defendantId: 'nobody', guilty: true, truth: false, yourVote: true, due: game.state.day + 999 });
    expect(topicOf(game.sim, 'jury')!.lines.join(' ')).not.toMatch(/right|wrong/);
  });
});

describe('adoption naming', () => {
  it('offers a saved family-name card after a match and records the chosen name', () => {
    const game = life('adoption-name-card');
    const partner = createNpc(game.sim, game.sim.rng.npc, {
      sex: game.state.player.sex === 'female' ? 'male' : 'female',
      birthDay: game.state.player.birthDay,
      bond: 'spouse',
      context: 'romance',
      relationship: 70,
    });
    const match = deal(game.sim, 'adoption:match', 'The telephone', 'A baby needs a home.', [pick('yes_0', 'Say yes')]);
    const placed = resolveOrdinary(game.sim, match, 'yes_0');
    expect(placed.cards).toHaveLength(1);
    const nameCard = placed.cards![0]!;
    expect(nameCard.choices.length).toBeGreaterThanOrEqual(4);
    expect(nameCard.body).toContain(partner.firstName);
    const chosen = nameCard.choices[0]!.id;
    const named = resolveOrdinary(game.sim, nameCard, chosen);
    const child = Object.values(game.state.npcs).find((npc) => npc.relation === 'child')!;
    expect(named.text).toContain('chosen');
    expect(child.firstName).toBe(chosen);
    expect(game.state.legacy.find((row) => row.id === child.id)?.name).toBe(`${chosen} ${child.surname}`);
    expect(game.state.actions?.history.some((row) => row.kind === 'family_name')).toBe(true);
    expect(adoption.topic(game.sim)?.title).toBe('Another way to have children');
  });
});

describe('driving', () => {
  it('a car needs a licence first', () => {
    const game = life('drive');
    rich(game, 900_000n);
    expect(hasLicence(game.sim)).toBe(false);
    expect(buyVehicle(game.sim, 'runabout', 'cash')).toMatch(/keys/);
    ordOf(game.sim).driving = { lessons: 20, theory: true, fails: 0, passed: game.state.day, points: [] };
    expect(buyVehicle(game.sim, 'runabout', 'cash')).not.toMatch(/keys/);
  });
});

describe('debt', () => {
  it('bankruptcy clears what is owed and shuts every lender’s door', () => {
    const game = life('broke');
    rich(game, -60_000n);
    const file = topicOf(game.sim, 'debt')!.deeds.find((d) => d.id.startsWith('debt:bankrupt'))!;
    expect(file.reason).toBeUndefined();
    doOrdinary(game.sim, file.id);
    game.choose(game.currentCard!.choices[0]!.id);
    expect(game.state.player.money.units).toBeGreaterThanOrEqual(0n);
    expect(creditStop(game.sim)).toMatch(/lender/);
  });
});

describe('looks', () => {
  it('a neck tattoo shows, and a bank minds more than a kitchen', () => {
    const game = life('ink');
    ordOf(game.sim).tattoos.push({ id: 't', what: 'a swallow', place: 'neck', day: game.state.day });
    expect(looksOf(game.state)?.ink).toContain('neck');
    expect(lookPenalty(game.sim, 'teacher')).toBeGreaterThan(lookPenalty(game.sim, 'warehouse'));
  });
});

describe('protection and heirs', () => {
  it('nothing is protected until it is', () => expect(inProtection(life('prot').sim)).toBe(false));
  it('an heir gets the secrets and none of the claims', () => {
    const game = life('heir', 'london', 70);
    const s = game.state;
    const child = createNpc(game.sim, createRng('t', 'npc'), { surname: 'Test', sex: 'female', birthDay: addYears(s.day, -40), relation: 'child' });
    const o = ordOf(game.sim);
    openClaim(game.sim, { kind: 'accident', against: 'the bus company', story: 'A bus.', worth: 40, merit: 80, proof: 60 });
    o.secrets.push({ id: 'a', kind: 'adopted', holder: 'You', year: 1990, clues: 0, mine: true, otherId: child.id }, { id: 'b', kind: 'cult', holder: 'You', year: 1980, clues: 0, mine: true });
    const next = inheritOrdinary(s, child.id);
    expect(next.claims).toHaveLength(0);
    expect(next.secrets.map((x) => x.kind).sort()).toEqual(['adopted', 'cult']);
    expect(next.secrets.every((x) => !x.mine && x.holderId === s.player.id)).toBe(true);
    expect(typeof continueAsHeir).toBe('function');
  });
});

describe('whole lives', () => {
  const run = (seed: string, city: City, year: number, look: boolean) => {
    const game = Game.start(createLifeState(seed, { year, city }, content), content);
    const policy = hashPolicy(seed);
    const rng = createRng(`${seed}:hands`, 'text');
    for (let steps = 0; !game.state.ended && steps < 520; steps++) {
      while (game.currentCard) {
        const c = game.currentCard;
        if (c.choices.length && !c.outcome) {
          const said = game.choose(policy(c, game));
          if (c.eventId.startsWith('ord_')) expect(`${c.title} ${c.body} ${said} ${c.choices.map((x) => x.label + (x.hint ?? '')).join(' ')}`).not.toMatch(/undefined|NaN|\[object|\{\{|\babout 1 months/);
        }
        game.acknowledge();
      }
      if (look && steps % 60 === 0) {
        const before = serialiseState(game.state);
        for (const id of IDS) topicOf(game.sim, id);
        expect(serialiseState(game.state)).toBe(before);
      }
      for (const id of IDS) {
        const t = topicOf(game.sim, id);
        const open = t?.deeds.filter((d) => !d.reason) ?? [];
        if (open.length && rng.chance(0.08)) expect(doOrdinary(game.sim, rng.pick(open).id)).toBeTruthy();
      }
      game.advance('month');
    }
    return game;
  };
  it('are the same twice, survive a save, and looking changes nothing', () => {
    const a = serialiseState(run('ord-same', 'london', 1950, true).state);
    const b = serialiseState(run('ord-same', 'london', 1950, false).state);
    expect(a).toBe(b);
    expect(serialiseState(deserialiseState(a))).toBe(a);
  }, 60_000);
  for (const [city, year] of [['new_york', 1962], ['berlin', 1948]] as const) it(`run in ${city}`, () => { expect(playerAge(run(`ord-${city}`, city, year, false).sim)).toBeGreaterThan(5); }, 60_000);
  it('say nothing to a small child', () => { const g = life('tot', 'london', 4); expect(ordinaryMonthly(g.sim)).toEqual([]); });
});
