import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import { dayFromYmd } from '../../engine/calendar';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { deserialiseState, serialiseState, type Npc } from '../../engine/state';
import { DEEDS, deedBlocker, doDeed, othersAct } from './deeds';
import { choicesFor, readWords, sayStep } from './read';
import { weeks } from '../ordinary/kit';

const content = loadContentDir('content');
function life(age = 30, seed = 'talker'): { g: Game; id: Record<string, string> } {
  const g = Game.start(createLifeState(seed, { year: 1980, city: 'london' }, content), content);
  g.state.day = dayFromYmd(1980 + age, 6, 1);
  g.state.queue = [];
  const base = Object.values(g.state.npcs)[0]!;
  const add = (id: string, o: Partial<Npc>) => { g.state.npcs[id] = { ...structuredClone(base), id, relation: undefined, parentIds: undefined, deathDay: undefined, bond: 'friend', relationship: 40, grudge: 0, favour: 0, nemesis: false, birthDay: dayFromYmd(1978), ...o } as Npc; };
  for (const n of Object.values(g.state.npcs)) { n.deathDay = undefined; if (n.relation === 'mother') Object.assign(n, { firstName: 'Carol', surname: 'Finch', birthDay: dayFromYmd(1955) }); if (n.relation === 'father') Object.assign(n, { firstName: 'Ray', surname: 'Finch', birthDay: dayFromYmd(1954) }); }
  if (!Object.values(g.state.npcs).some((n) => n.relation === 'father')) add('father', { firstName: 'Ray', surname: 'Finch', sex: 'male', relation: 'father', birthDay: dayFromYmd(1954) });
  add('dan', { firstName: 'Dan', surname: 'Osei', sex: 'male', pronouns: 'he' });
  add('priya', { firstName: 'Priya', surname: 'Shah', sex: 'female', pronouns: 'she' });
  add('foe', { firstName: 'Gus', surname: 'Hale', sex: 'male', relationship: -50, grudge: 14, nemesis: true });
  g.state.player.money = weeks(g.sim, 40);
  const id: Record<string, string> = { dan: 'dan', priya: 'priya', foe: 'foe' };
  for (const n of Object.values(g.state.npcs)) if (n.relation) id[n.relation] ??= n.id;
  return { g, id };
}

describe('reading what somebody typed', () => {
  const { g, id } = life();
  const cases: [string, string, string?][] = [
    ['say sorry to my mum', 'apologise', 'mother'], ['apologise to Dan', 'apologise', 'dan'], ['I want to have a chat with priya', 'talk', 'priya'], ['ring dad', 'talk', 'father'], ['call Dan', 'talk', 'dan'],
    ['visit my mother', 'visit', 'mother'], ['hang out with dan', 'visit', 'dan'], ['go round to Priya’s', 'visit', 'priya'], ['take Priya out for dinner', 'visit', 'priya'], ['punch Gus Hale', 'hit', 'foe'], ['beat up my enemy', 'hit', 'foe'],
    ['threaten Gus', 'threaten', 'foe'], ['quietly threaten gus', 'threaten', 'foe'], ['lend Dan £50', 'lend', 'dan'], ['lend 50 quid to dan', 'lend', 'dan'], ['borrow £100 from my dad', 'borrow', 'father'], ['ask dad for some money', 'borrow', 'father'],
    ['buy mum some flowers', 'gift', 'mother'], ['give priya £20', 'gift', 'priya'], ['ask Dan for advice', 'advice', 'dan'], ['insult gus', 'insult', 'foe'], ['call gus an idiot', 'insult', 'foe'], ['argue with dad', 'argue', 'father'], ['shout at Dan', 'argue', 'dan'],
    ['forgive Gus', 'forgive', 'foe'], ['tell Priya a secret', 'confide', 'priya'], ['confess to priya', 'confide', 'priya'], ['lie to Dan', 'lie', 'dan'], ['steal from Dan', 'steal', 'dan'], ['follow Gus', 'spy', 'foe'], ['dig up dirt on Gus', 'dirt', 'foe'],
    ['stop talking to Dan', 'cut_off', 'dan'], ['cut Dan out of my life', 'cut_off', 'dan'], ['call in a favour from dan', 'favour', 'dan'], ['promise to visit mum', 'promise', 'mother'], ['thank Dan', 'compliment', 'dan'],
    ['quit my job', 'quit'], ['resign', 'quit'], ['ask my boss for a raise', 'raise'], ['ask for a pay rise', 'raise'], ['work late', 'stay_late'], ['go to the pub', 'place'], ['get a coffee', 'place'], ['go to the library', 'place'], ['go for a run', 'exercise'], ['do nothing', 'rest'], ['stay in bed', 'rest'],
    ['learn french', 'practise'], ['practise the guitar', 'practise'], ['become a nurse', 'job'], ['apply for teacher', 'job'], ['give £200 to charity', 'give_away'], ['donate £10', 'give_away'],
    ['buy a house', 'page'], ['see a doctor', 'page'], ['start a business', 'page'], ['run for mayor', 'page'], ['go for a walk', 'page'], ['go outside', 'page'], ['move to another country', 'page'], ['find a girlfriend', 'page'], ['look for a job', 'page'],
  ];
  it.each(cases)('“%s”', (text, deed, who) => {
    const r = readWords(g.sim, text, g.menuEntries());
    expect(r.steps[0]?.deed).toBe(deed);
    if (who) expect(r.steps[0]?.who).toBe(id[who]);
  });
  it('reads the money, the manner and the day', () => {
    const r = readWords(g.sim, 'Honestly apologise to Dan next week');
    expect(r.steps[0]).toMatchObject({ deed: 'apologise', manner: 'honestly', days: 7 });
    const lend = readWords(g.sim, 'lend dan £1,250');
    expect(BigInt(lend.steps[0]!.amount!)).toBe(1250n * 4800n);
  });
  it('reads several things in a row, and who “him” is', () => {
    const r = readWords(g.sim, 'go to the pub, then ring Dan and then lend him £20');
    expect(r.steps.map((x) => x.deed)).toEqual(['place', 'talk', 'lend']);
    expect(r.steps[2]!.who).toBe('dan');
  });
  it('knows who a story is about and who is told', () => {
    expect(readWords(g.sim, 'tell Priya a rumour about Gus').steps[0]).toMatchObject({ deed: 'rumour', who: 'priya', other: 'foe' });
    const half = readWords(g.sim, 'spread a rumour about Gus');
    expect(half.steps[0]).toMatchObject({ deed: 'rumour', other: 'foe' });
    expect(half.ask?.field).toBe('who');
    expect(readWords(g.sim, 'introduce Dan to Priya').steps[0]).toMatchObject({ who: 'dan', other: 'priya' });
  });
  it('asks when something is missing or could be two people', () => {
    expect(readWords(g.sim, 'lend dan some money').ask?.field).toBe('amount');
    g.state.npcs.dan2 = { ...structuredClone(g.state.npcs.dan!), id: 'dan2', surname: 'Boyle' };
    expect(readWords(g.sim, 'hit dan').ask).toMatchObject({ field: 'who' });
    expect(readWords(g.sim, 'hit Dan Boyle').ask).toBeUndefined();
    delete g.state.npcs.dan2;
  });
  it('says so when the person is not there', () => {
    const dad = Object.values(g.state.npcs).find((n) => n.relation === 'father')!;
    dad.deathDay = g.state.day;
    expect(readWords(g.sim, 'ring dad')).toMatchObject({ steps: [], nobody: 'Ray died. You can only talk to the wall about it.' });
    dad.deathDay = undefined;
    expect(readWords(g.sim, 'visit my daughter').nobody).toMatch(/no daughter/);
  });
  it('says so when it does not follow, and never crashes on rubbish', () => {
    for (const text of ['', '   ', 'asdf qwer', '£££', '((((', 'the', '💥', 'x'.repeat(5000), 'then then then', '.*', '\\d+']) expect(() => readWords(g.sim, text, g.menuEntries())).not.toThrow();
    expect(readWords(g.sim, 'asdf qwer').steps).toEqual([]);
  });
  it('is only looking: reading changes nothing', () => {
    const before = serialiseState(g.state);
    readWords(g.sim, 'punch Gus, then steal from Dan, then quit');
    expect(serialiseState(g.state)).toBe(before);
  });
});

describe('doing it', () => {
  it('runs every deed there is, twice the same from the same save', () => {
    for (const d of DEEDS.filter((x) => !['menu', 'page'].includes(x.id))) {
      const once = () => {
        const { g } = life(30, `d-${d.id}`);
        g.state.npcs.dan!.favour = 2;
        if (d.group === 'love') g.state.npcs.priya!.bond = 'partner';
        const step = { deed: d.id, ...(d.needs?.includes('who') ? { who: 'dan' } : {}), ...(d.needs?.includes('other') ? { other: 'priya' } : {}), ...(d.needs?.includes('amount') ? { amount: weeks(g.sim, 1).units.toString() } : {}) };
        const what = d.needs?.includes('what') ? choicesFor(g.sim, step, 'what')[0]?.id : undefined;
        expect(sayStep(g.sim, step), d.id).not.toMatch(/undefined|\bthem\b/);
        const r = g.act({ ...step, ...(what ? { what } : {}) });
        expect(r.text, d.id).toBeTruthy();
        // Everything that follows from it, for a year.
        for (let i = 0; i < 14 && !g.state.ended; i++) { g.state.queue = []; g.advance('month'); }
        return serialiseState(g.state);
      };
      expect(once(), d.id).toBe(once());
    }
  }, 60_000);
  it('puts something off, and does it on the day', () => {
    const { g } = life();
    expect(g.act({ deed: 'gift', who: 'dan', amount: weeks(g.sim, 1).units.toString(), days: 7 }).text).toMatch(/diary/);
    const before = g.state.npcs.dan!.relationship;
    const back = Game.start(deserialiseState(serialiseState(g.state)), content);
    back.state.queue = [];
    back.advance('month');
    expect(back.state.npcs.dan!.relationship).toBeGreaterThan(before);
    expect(back.state.actions!.inbox.some((x) => /present/i.test(x.title))).toBe(true);
  });
  it('makes a crime a crime: on file, and an arrest only if it was reported', () => {
    let calls = 0;
    for (let i = 0; i < 24; i++) {
      const { g } = life(30, `fists-${i}`);
      doDeed(g.sim, { deed: 'hit', who: 'foe' });
      const inc = g.state.incidents!.find((x) => x.victimIds.includes('foe'))!;
      expect(inc).toMatchObject({ kind: 'violence', status: 'unreported', offenderIds: [g.state.player.id] });
      for (let m = 0; m < 2 && !g.state.queue.some((c) => c.eventId === 'deed_police'); m++) { g.state.queue = []; g.advance('month'); }
      const card = g.state.queue.find((c) => c.eventId === 'deed_police');
      if (!card) continue;
      calls++;
      g.state.queue = [card];
      const pick = card.choices[i % 3]!;
      expect(g.choose(pick.id)).toBeTruthy();
      if (pick.id.startsWith('admit')) expect(inc.status === 'closed' || g.state.incidents!.find((x) => x.id === inc.id)!.status === 'closed').toBe(true);
    }
    expect(calls).toBeGreaterThan(3);
    expect(calls).toBeLessThan(23);
  });
  it('protects children, both ways round', () => {
    const { g } = life(30);
    g.state.npcs.dan!.birthDay = dayFromYmd(2002);
    for (const deed of ['hit', 'threaten', 'propose', 'borrow'] as const) expect(deedBlocker(g.sim, { deed, who: 'dan', amount: '4800' }), deed).toBeTruthy();
    const kid = life(9).g;
    for (const deed of ['threaten', 'propose', 'borrow', 'dirt', 'break_up', 'evening'] as const) expect(deedBlocker(kid.sim, { deed, who: 'dan', amount: '4800', what: 'in' }), deed).toMatch(/young/);
  });
  it('says no to the dead, to an empty pocket and to a second go the same month', () => {
    const { g } = life();
    expect(g.act({ deed: 'talk', who: 'dan' }).ok).toBe(true);
    expect(g.act({ deed: 'talk', who: 'dan' }).ok).toBe(false);
    g.state.player.money = weeks(g.sim, 0);
    expect(g.act({ deed: 'lend', who: 'priya', amount: '480000' }).text).toMatch(/You have/);
    g.state.npcs.priya!.deathDay = g.state.day;
    expect(g.act({ deed: 'talk', who: 'priya' }).text).toMatch(/died/);
  });
  it('lets other people do things to you, about once a year or less', () => {
    const { g } = life(30, 'visited');
    let asked = 0;
    for (let i = 0; i < 240; i++) {
      g.state.day += 30; g.state.queue = [];
      for (const card of othersAct(g.sim)) {
        asked++;
        g.state.queue = [card];
        expect(g.choose(card.choices.find((c) => !c.disabled)!.id)).toBeTruthy();
      }
    }
    expect(asked).toBeGreaterThan(5);
    expect(asked).toBeLessThanOrEqual(21);
  });
});
