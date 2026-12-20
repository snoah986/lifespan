import { describe, expect, it } from 'vitest';
import { Game } from './game';
import { createLifeState } from './creation';
import { loadContentDir } from '../content/loader';
import { actionFlow, actionInbox, markActionInboxRead, registerActionHandler, resolveAction, runDueActions, unreadActionInboxCount } from './actions';
import { deserialiseState, serialiseState } from './state';
import { declareWar, endWar } from '../paths/politics';
import { ActionRequestSchema } from '../contracts/actions';
import { cardFromEvent, resolveContentChoice } from './events';
import { tickPaths } from '../paths/paths';

const content = loadContentDir('content');

function newGame(seed = 'actions-flow'): Game {
  const game = Game.start(createLifeState(seed, { year: 2000 }, content), content);
  game.state.player.birthDay = game.state.day - Math.round(40 * 365.25);
  game.state.queue = [];
  return game;
}

function holdOffice(game: Game, officeId: string): void {
  const s = game.state;
  s.politics = {
    bills: [],
    office: { officeId, party: 'Labour', from: s.day },
    terms: [{ officeId, party: 'Labour', from: s.day }],
    standing: { credibility: 70, approval: 55, party: 65, scandal: 0, rivals: 1 },
    forces: { troops: 40_000, readiness: 55, morale: 55, loyalty: 60, budgetWeeks: 8 },
  };
}

registerActionHandler('life', 'test_echo', (sim, request, rng) => ({
  ok: true,
  outcome: 'echoed',
  text: `echo ${String(request.inputs.word ?? '')}`,
  inbox: request.inputs.loud ? { title: 'Echo', text: 'You hear yourself.', tone: 'neutral' } : undefined,
  incidents: request.inputs.crime
    ? [{ kind: 'theft', place: { where: sim.state.city }, offenderIds: ['player'], severity: 2, summary: 'A wallet goes missing.', evidence: [{ kind: 'witness', strength: 40, heldBy: 'police', note: '' }] }]
    : [],
  followUps: request.inputs.chain ? [{ afterDays: 30, request: { system: 'life', kind: 'test_echo', actor: { type: 'system', name: 'later' }, origin: 'follow_up', inputs: { word: 'later' }, stream: 'events' } }] : [],
  data: { roll: rng.int(1, 6) },
}));

describe('shared action flow', () => {
  it('resolves an action, files an Inbox entry, records history and incidents', () => {
    const g = newGame();
    const r = resolveAction(g.sim, { system: 'life', kind: 'test_echo', actor: { type: 'player' }, origin: 'player_choice', inputs: { word: 'hi', loud: true, crime: true }, stream: 'events' });
    expect(r.queued).toBe(false);
    expect(r.outcome?.text).toBe('echo hi');
    expect(r.inbox?.title).toBe('Echo');
    expect(r.incidents).toHaveLength(1);
    expect(r.incidents[0]!.status).toBe('reported');
    expect(r.inbox?.refs.incidentIds).toEqual([r.incidents[0]!.id]);
    expect(g.sim.state.incidents?.length).toBe(1);
    expect(actionFlow(g.sim).history.at(-1)?.outcome).toBe('echoed');
    expect(unreadActionInboxCount(g.sim)).toBe(1);
    markActionInboxRead(g.sim, true);
    expect(unreadActionInboxCount(g.sim)).toBe(0);
  });

  it('queues future actions and follow-ups, and resolves them in day order', () => {
    const g = newGame();
    const today = g.sim.state.day;
    resolveAction(g.sim, { system: 'life', kind: 'test_echo', actor: { type: 'player' }, origin: 'player_choice', inputs: { chain: true }, stream: 'events' });
    expect(actionFlow(g.sim).pending).toHaveLength(1);
    expect(actionFlow(g.sim).pending[0]!.day).toBe(today + 30);
    expect(runDueActions(g.sim, today + 29)).toHaveLength(0);
    const due = runDueActions(g.sim, today + 30);
    expect(due).toHaveLength(1);
    expect(due[0]!.outcome?.text).toBe('echo later');
    expect(actionFlow(g.sim).history.at(-1)?.causedBy).toBeDefined();
  });

  it('is deterministic for the same seed and rolls only on the requested stream', () => {
    const roll = (seed: string) => {
      const g = newGame(seed);
      const events = g.sim.rng.events.getState();
      const r = resolveAction(g.sim, { system: 'life', kind: 'test_echo', actor: { type: 'player' }, origin: 'player_choice', inputs: {}, stream: 'karma' });
      expect(g.sim.rng.events.getState()).toEqual(events);
      return r.outcome?.data.roll;
    };
    expect(roll('same')).toBe(roll('same'));
  });

  it('rejects invalid requests and unknown kinds', () => {
    const g = newGame();
    expect(() => ActionRequestSchema.parse({ system: 'nope', kind: 'x', actor: { type: 'player' }, origin: 'player_choice', stream: 'events' })).toThrow();
    expect(() => resolveAction(g.sim, { system: 'life', kind: 'no_such_kind', actor: { type: 'player' }, origin: 'player_choice', stream: 'events' })).toThrow(/No action handler/);
  });

  it('survives a save and load with queued actions and Inbox entries', () => {
    const g = newGame();
    resolveAction(g.sim, { system: 'life', kind: 'test_echo', actor: { type: 'player' }, origin: 'player_choice', inputs: { loud: true, chain: true }, stream: 'events' });
    const back = deserialiseState(serialiseState(g.sim.state));
    expect(back.actions?.pending).toHaveLength(1);
    expect(back.actions?.inbox).toHaveLength(1);
  });

  it('routes a story-card choice through the flow and records it (A-WS-01)', () => {
    const g = newGame('card-choice-flow');
    const ev = content.events.get('lon_veteran_private_armour')!;
    const card = cardFromEvent(g.sim, ev, {});
    const text = resolveContentChoice(g.sim, card, 'take');
    expect(text).toMatch(/pay is good/i);
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({
      system: 'life',
      kind: 'content_card_choice',
      actor: { type: 'player' },
      origin: 'story_card',
      ok: true,
      outcome: 'chosen',
    });
    const entry = actionInbox(g.sim).at(-1)!;
    expect(entry).toMatchObject({ system: 'life', title: card.title });
    expect(entry.text).toMatch(/pay is good/i);
  });

  it('routes the monthly path tick through the flow and records it (A-WS-01)', () => {
    const g = newGame('monthly-tick-flow');
    const before = actionFlow(g.sim).history.length;
    tickPaths(g.sim);
    expect(actionFlow(g.sim).history.length).toBe(before + 1);
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({
      system: 'life',
      kind: 'monthly_paths',
      actor: { type: 'system', name: 'monthly_tick' },
      origin: 'monthly_tick',
      ok: true,
    });
  });

  it('routes the Politics war powers through the flow (reference migration)', () => {
    const g = newGame('war-flow');
    holdOffice(g, 'uk_councillor');
    const refused = declareWar(g.sim, 'argentina');
    expect(refused.ok).toBe(false);
    expect(refused.reason).toBe('No war powers.');
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'politics', kind: 'declare_war', outcome: 'refused' });
    expect(actionInbox(g.sim)).toHaveLength(0);

    holdOffice(g, 'uk_pm');
    const war = declareWar(g.sim, 'argentina');
    expect(war.ok).toBe(true);
    expect(war.warId).toBeDefined();
    const entry = actionInbox(g.sim).at(-1)!;
    expect(entry).toMatchObject({ system: 'politics', tone: 'warning', importance: 5 });
    expect(entry.refs.warIds).toEqual([war.warId]);

    expect(endWar(g.sim, war.warId!).ok).toBe(true);
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ kind: 'end_war', outcome: 'war_ended' });
    expect(endWar(g.sim, 'war_missing').ok).toBe(false);
  });
});
