import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { dayFromYmd } from '../engine/calendar';
import { Game } from '../engine/game';
import { systemCard } from '../engine/events';
import { actionFlow, actionInbox } from '../engine/actions';
import { serialiseState } from '../engine/state';
import { tickIncidentInvestigations } from '../systems/investigation';
import { ensureStreets } from '../world/streets';
import { resolvePostcodeFeudChoice, startPostcodeFeud, tickPostcodeFeuds } from './postcodeFeuds';

const content = loadContentDir('content');

function makeGame(seed: string): Game {
  const game = Game.start(createLifeState(seed, { year: 2000 }, content), content);
  game.state.queue = [];
  game.state.player.birthDay = game.state.day - Math.round(16 * 365.25);
  ensureStreets(game.sim);
  return game;
}

describe('postcode feuds and rideouts', () => {
  it('can surface a school conflict from local conditions during the monthly simulation', () => {
    let card: ReturnType<typeof tickPostcodeFeuds>;
    let game: Game | undefined;
    for (let n = 0; n < 40 && !card; n++) {
      game = makeGame(`feud-monthly-${n}`);
      game.state.player.birthDay = game.state.day - Math.round(15 * 365.25);
      game.state.player.education.stage = 'secondary';
      game.state.day = dayFromYmd(2015, 1, 1);
      for (let m = 0; m < 36 && !card; m++) { game.state.player.birthDay = game.state.day - Math.round(15 * 365.25); card = tickPostcodeFeuds(game.sim); game.state.day += 31; }
    }
    expect(card?.eventId).toMatch(/^path_postcode_school_feud_/);
    expect(game?.state.streets?.postcodeFeuds?.[0]?.peerIds).toHaveLength(1);
  });

  it('does not happen before its time', () => {
    const game = makeGame('feud-1962');
    game.state.player.education.stage = 'secondary';
    game.state.day = dayFromYmd(1962, 1, 1);
    for (let m = 0; m < 240; m++) { game.state.player.birthDay = game.state.day - Math.round(15 * 365.25); expect(tickPostcodeFeuds(game.sim)).toBeUndefined(); game.state.day += 31; }
  });

  it('keeps a school dispute as a long-running feud and gives the player a way to stay out', () => {
    const game = makeGame('feud-school-choice');
    const feud = startPostcodeFeud(game.sim)!;
    const card = { ...systemCard(game.sim, 'path_postcode_school', {
      title: 'A dispute', body: '',
      choices: [{ id: 'back_friend', label: 'Back your friend' }, { id: 'stay_out', label: 'Stay out' }],
    }), eventId: `path_postcode_school_${feud.id}` };

    const text = resolvePostcodeFeudChoice(game.sim, card, 'back_friend');
    expect(text).toMatch(/stand by your friend/i);
    expect(game.state.streets?.postcodeFeuds?.[0]).toMatchObject({ status: 'feud', playerStance: 'involved' });
    expect(actionFlow(game.sim).history.at(-1)).toMatchObject({ system: 'crime', kind: 'postcode_school_choice', outcome: 'backed_friend' });

    const stay = { ...systemCard(game.sim, 'path_postcode_school', { title: 'A dispute', body: '', choices: [] }), eventId: `path_postcode_school_${feud.id}` };
    resolvePostcodeFeudChoice(game.sim, stay, 'stay_out');
    expect(game.state.streets?.postcodeFeuds?.[0]?.playerStance).toBe('staying_out');
  });

  it('records a joined rideout, files violence and leaves evidence investigators can use', () => {
    let chosen: Game | undefined;
    let feudId = '';
    for (let n = 0; n < 40 && !chosen; n++) {
      const game = makeGame(`feud-rideout-${n}`);
      const feud = startPostcodeFeud(game.sim)!;
      feud.status = 'feud';
      chosen = game;
      feudId = feud.id;
      // Continue until the deterministic action stream produces a violent, sloppy outcome.
      const card = { ...systemCard(game.sim, 'path_postcode_rideout', { title: 'Rideout', body: '', choices: [] }), eventId: `path_postcode_rideout_${feudId}` };
      resolvePostcodeFeudChoice(game.sim, card, 'go');
      const followUp = game.state.queue.find((queued) => queued.eventId === `path_postcode_rideout_followup_${feudId}`);
      expect(followUp?.choices.map((choice) => choice.id)).toEqual(['leave_now', 'stay_near', 'call_for_help']);
      if (!followUp) continue;
      game.state.queue = game.state.queue.filter((queued) => queued !== followUp);
      resolvePostcodeFeudChoice(game.sim, followUp, 'stay_near');
      const record = game.state.streets?.rideouts?.at(-1);
      if (!record?.incidentId || !record.sloppy) chosen = undefined;
    }
    expect(chosen).toBeDefined();
    const game = chosen!;
    const record = game.state.streets?.rideouts?.at(-1)!;
    const incident = game.state.incidents?.find((item) => item.id === record.incidentId);
    expect(record).toMatchObject({ joined: true, sloppy: true, outcome: 'incident_reported' });
    expect(incident).toMatchObject({ kind: 'violence', offenderIds: [game.state.player.id], status: 'reported' });
    expect(incident?.evidence.length).toBeGreaterThan(0);
    expect(actionInbox(game.sim).at(-1)?.refs.incidentIds).toContain(incident?.id);
    expect(actionFlow(game.sim).history.at(-1)?.incidentIds).toContain(incident?.id);
    tickIncidentInvestigations(game.sim);
    expect(game.state.courtCases?.some((item) => item.incidentId === incident?.id)).toBe(true);
  });

  it('loads old saves without feud fields and saves new feud records', () => {
    const game = makeGame('feud-save-compat');
    const feud = startPostcodeFeud(game.sim)!;
    const loaded = Game.load(game.save(), content);
    expect(loaded.state.streets?.postcodeFeuds?.[0]?.id).toBe(feud.id);
    const old = structuredClone(loaded.state);
    if (old.streets) {
      delete old.streets.postcodeFeuds;
      delete old.streets.rideouts;
    }
    expect(() => Game.load(serialiseState(old), content)).not.toThrow();
  });
});
