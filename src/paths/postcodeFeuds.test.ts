import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { dayFromYmd } from '../engine/calendar';
import { Game } from '../engine/game';
import { systemCard } from '../engine/events';
import { actionFlow, actionInbox } from '../engine/actions';
import { serialiseState } from '../engine/state';
import { fileIncident, tickIncidentInvestigations } from '../systems/investigation';
import { ensureStreets } from '../world/streets';
import { PHONE_READ_START_BP, resolvePostcodeFeudChoice, searchSeizedStreetPhone, startPostcodeFeud, tickPostcodeFeuds } from './postcodeFeuds';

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

  it('saves the group chat as a record of choices, not a how-to guide', () => {
    const game = makeGame('feud-group-chat');
    game.state.day = dayFromYmd(2015, 1, 1);
    const feud = startPostcodeFeud(game.sim)!;
    feud.status = 'feud';
    const invite = { ...systemCard(game.sim, 'path_postcode_rideout', { title: 'Rideout', body: '', choices: [] }), eventId: `path_postcode_rideout_${feud.id}` };
    resolvePostcodeFeudChoice(game.sim, invite, 'go');
    const chat = game.state.streets?.groupChats?.at(-1);
    expect(chat?.memberIds).toContain(game.state.player.id);
    expect(chat?.messages.map((message) => message.action)).toEqual(['invite', 'accept']);
    expect(chat?.messages.map((message) => message.text).join(' ')).not.toMatch(/route|weapon|attack|target/i);

    const followUp = game.state.queue.find((card) => card.eventId === `path_postcode_rideout_followup_${feud.id}`)!;
    game.state.queue = game.state.queue.filter((card) => card !== followUp);
    resolvePostcodeFeudChoice(game.sim, followUp, 'call_for_help');
    expect(chat?.messages.at(-1)?.action).toBe('call_for_help');
    expect(game.state.streets?.rideouts?.at(-1)?.chatId).toBe(chat?.id);
  });

  it('does not invent group-chat records before the 2005 mobile-messaging era threshold', () => {
    const game = makeGame('feud-pre-chat-era');
    game.state.day = dayFromYmd(2004, 1, 1);
    const feud = startPostcodeFeud(game.sim)!;
    feud.status = 'feud';
    const invite = { ...systemCard(game.sim, 'path_postcode_rideout', { title: 'Rideout', body: '', choices: [] }), eventId: `path_postcode_rideout_${feud.id}` };
    resolvePostcodeFeudChoice(game.sim, invite, 'go');
    expect(game.state.streets?.groupChats).toBeUndefined();
  });

  it('uses the documented 35% phone-read tuning and does not charge someone for chat membership alone', () => {
    expect(PHONE_READ_START_BP).toBe(3_500);
    let readGame: Game | undefined;
    for (let n = 0; n < 50 && !readGame; n++) {
      const game = makeGame(`feud-phone-read-${n}`);
      game.state.day = dayFromYmd(2015, 1, 1);
      const feud = startPostcodeFeud(game.sim)!;
      feud.status = 'feud';
      const invite = { ...systemCard(game.sim, 'path_postcode_rideout', { title: 'Rideout', body: '', choices: [] }), eventId: `path_postcode_rideout_${feud.id}` };
      resolvePostcodeFeudChoice(game.sim, invite, 'go');
      const followUp = game.state.queue.find((card) => card.eventId === `path_postcode_rideout_followup_${feud.id}`)!;
      game.state.queue = game.state.queue.filter((card) => card !== followUp);
      resolvePostcodeFeudChoice(game.sim, followUp, 'call_for_help');
      const rideout = game.state.streets?.rideouts?.at(-1)!;
      if (!rideout.chatId) continue;
      const incident = fileIncident(game.sim, {
        kind: 'violence',
        place: { where: game.state.city, neighbourhood: game.state.player.neighbourhood, country: game.state.country },
        offenderIds: [game.state.player.id],
        evidence: [{ kind: 'report', strength: 10, heldBy: 'police', note: 'A report describes a disagreement.' }],
        severity: 1,
        summary: 'A report describes an argument outside a shop.',
      });
      rideout.incidentId = incident.id;
      game.state.phone = { deviceId: 'smartphone', boughtDay: game.state.day, condition: 100, notifications: [] };
      searchSeizedStreetPhone(game.sim, game.state.player.id, `phone_search_${n}`);
      if (game.state.streets?.phoneSearches?.at(-1)?.result === 'messages_read') {
        readGame = game;
        const evidenceCount = incident.evidence.length;
        searchSeizedStreetPhone(game.sim, game.state.player.id, `phone_search_${n}`);
        expect(game.state.streets?.phoneSearches).toHaveLength(1);
        expect(incident.evidence).toHaveLength(evidenceCount);
        expect(incident.offenderIds).toEqual([game.state.player.id]);
        expect(incident.evidence.some((entry) => entry.kind === 'document' && entry.strength === 8)).toBe(true);
        tickIncidentInvestigations(game.sim);
        expect(game.state.courtCases?.some((caseFile) => caseFile.incidentId === incident.id) ?? false).toBe(false);
      }
    }
    expect(readGame).toBeDefined();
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
      delete old.streets.groupChats;
      delete old.streets.phoneSearches;
    }
    expect(() => Game.load(serialiseState(old), content)).not.toThrow();
  });
});
