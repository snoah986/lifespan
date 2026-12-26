import { describe, expect, it } from 'vitest';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { dayFromYmd } from '../engine/calendar';
import { pounds } from '../engine/money';
import { loadContentDir } from '../content/loader';
import { resolveAction } from '../engine/actions';
import { phoneCasesMonthly, recordPolicePhoneSearch, recordStolenPhone } from './phoneCases';
import { sideRng } from './fameLayer';
import { resolveFameCard } from './pressLayer';

const content = loadContentDir('content');
function adult(seed: string) {
  const state = createLifeState(seed, { year: 2020 }, content);
  state.day = dayFromYmd(2020, 6, 1);
  state.player.birthDay = dayFromYmd(1990, 6, 1);
  state.player.money = pounds(5_000);
  return Game.start(state, content);
}

describe('phone risks and records', () => {
  it('secures a real phone through the action flow and keeps old saves valid', () => {
    const game = adult('phone-secure');
    game.state.phone = { deviceId: 'smartphone', boughtDay: game.state.day, condition: 80, notifications: [] };
    const result = resolveAction(game.sim, {
      system: 'fame', kind: 'secure_phone', actor: { type: 'player' }, origin: 'player_choice', stream: 'events',
    });
    expect(result.outcome).toMatchObject({ ok: true, outcome: 'secured' });
    expect(game.state.phone?.passcodeProtected).toBe(true);
    expect(game.state.actions?.history.at(-1)?.kind).toBe('secure_phone');
    const old = adult('phone-old-save');
    expect(() => Game.load(old.save(), content)).not.toThrow();
  });

  it('records a stolen phone only as a risk, then gives a clear way to warn contacts', () => {
    const game = adult('phone-stolen');
    game.state.social = {
      accounts: [], trends: {}, dms: [{ id: 'dm1', day: game.state.day, platformId: 'loop', npcId: 'nobody', text: 'Are we still on for tea?', fromPlayer: false, read: true }],
    };
    const item = recordStolenPhone(game.sim, 'smartphone');
    expect(item).toMatchObject({ kind: 'stolen_phone', status: 'open', dataAtRisk: true });
    game.state.day += 31;
    const [card] = phoneCasesMonthly(game.sim);
    expect(card?.eventId).toBe(`fame_card_phone_case_${item.id}`);
    expect(resolveFameCard(game.sim, card!, 'warn')).toContain('You tell the people in those messages');
    expect(item.status).toBe('contained');
    expect(game.state.actions?.history.at(-1)?.kind).toBe('phone_case_choice');
  });

  it('can produce a rare, seeded phone-access warning for a known online adult', () => {
    let game = adult('phone-hack-0');
    let attempts = 0;
    while (attempts < 100) {
      game.state.phone = { deviceId: 'smartphone', boughtDay: game.state.day, condition: 80, notifications: [] };
      game.state.fameLayer = { reach: { street: 30, city: 60, national: 100, international: 20 }, opinion: { general: 0, young: 0, older: 0, press: 0, industry: 0, street: 0, online: 0, fans: 0 }, love: 0, heat: 100, lastFedDay: game.state.day, overlayOn: true };
      game.state.social = { accounts: [{ platformId: 'loop', handle: 'poppy', followers: 10_000, verified: false, status: 'active', posts: [], algorithm: 0, earnings: pounds(0) }], dms: [], trends: {} };
      const cards = phoneCasesMonthly(game.sim);
      if (cards.length) {
        expect(cards[0]?.eventId).toContain('fame_card_phone_case_');
        break;
      }
      attempts++;
      game = adult(`phone-hack-${attempts}`);
    }
    expect(attempts).toBeLessThan(100);
    expect(game.state.phoneCases?.[0]).toMatchObject({ kind: 'hack_attempt', status: 'open' });
  });

  it('only records a leak when saved private messages existed, and never prints their text', () => {
    let game = adult('phone-leak-0');
    const id = 'phone_case_saved_message';
    let attempts = 0;
    while (!sideRng(game.sim, `phone-open-risk:${id}:${game.state.day}`).chance(0.18) && attempts < 100) {
      attempts++;
      game = adult(`phone-leak-${attempts}`);
    }
    expect(attempts).toBeLessThan(100);
    game.state.social = {
      accounts: [], trends: {}, dms: [{ id: 'dm2', day: game.state.day - 200, platformId: 'loop', npcId: 'nobody', text: 'Private words that should not be printed.', fromPlayer: true, read: true }],
    };
    game.state.phoneCases = [{ id, kind: 'stolen_phone', day: game.state.day - 70, deviceId: 'smartphone', status: 'open', dataAtRisk: true, nextReviewDay: game.state.day }];
    phoneCasesMonthly(game.sim);
    expect(game.state.phoneCases[0]?.status).toBe('leaked');
    const leak = game.state.log.find((entry) => entry.eventId === 'phone_private_message_leak');
    expect(leak?.text).toContain('saved message from');
    expect(leak?.text).not.toContain('Private words that should not be printed.');
  });

  it('keeps a police phone search linked to the existing search record, without making guilt claims', () => {
    const game = adult('phone-search');
    const result = recordPolicePhoneSearch(game.sim, { id: 'street_search_1', day: game.state.day, deviceId: 'smartphone', result: 'messages_read' });
    expect(result).toMatchObject({ kind: 'police_search', status: 'closed', sourceId: 'street_search_1', searchResult: 'messages_read' });
    expect(recordPolicePhoneSearch(game.sim, { id: 'street_search_1', day: game.state.day, deviceId: 'smartphone', result: 'messages_read' })).toBe(result);
    expect(result?.status).not.toBe('leaked');
  });
});
