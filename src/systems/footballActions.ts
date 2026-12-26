/**
 * Every button on the Football page, and every football card, in one place, so game.ts needs one call for each.
 *
 * Pure.
 */
import { createRng, type RandomStream } from '../engine/rng';
import { registerActionHandler } from '../engine/actions';
import { clamp, type Sim } from '../engine/sim';
import type { Card } from '../engine/state';
import type { MinigameInput } from '../minigames/types';
import { MANAGER_CARD_IDS, resignPost, resolveManagerChoice, setTactics } from './footballManager';
import { TRANSFER_CARD_IDS, askTransfer, resolveTransferChoice, type TransferAsk } from './footballTransfers';
import { CAREER_BEAT_IDS, resolveCareerBeat } from './footballCareer';
import { football, joinFootball, leaveFootball, requestFootballTrial, resolveFootballChoice, setAttitude, setDoubleUp, setPosition, setTrainingFocus, type FootballTrialRouteId, type TrainingFocus } from './football';
import { resolveAfter } from './footballAfter';
import { momentInput, momentLabel } from './footballMoments';
import { nudgeClub } from './footballMatch';
import { sportEvent } from './footballCore';
import { interviewBlocked } from './footballView';
import type { Attitude } from './footballTypes';

export type FootballActionId = 'join' | 'focus' | 'attitude' | 'position' | 'double_up' | 'club_only' | 'leave' | 'interview' | 'tactics' | 'resign' | 'ask_trial' | TransferAsk;

registerActionHandler('sport', 'request_football_trial', (sim, request) => {
  const route = request.inputs.route;
  if (route !== 'open_trial' && route !== 'school_coach' && route !== 'referral') {
    return { ok: false, outcome: 'unknown_trial_route', text: 'Choose an open trial, a school coach or a trusted contact.', inbox: { title: 'Trial route', text: 'Choose an open trial, a school coach or a trusted contact.', tone: 'warning', importance: 1 } };
  }
  const result = requestFootballTrial(sim, route);
  return {
    ok: Boolean(result.card),
    outcome: result.card ? 'trial_invitation' : 'trial_request_answered',
    text: result.text,
    ...(result.card ? { data: { card: JSON.stringify(result.card) } } : {}),
    inbox: { title: result.card ? 'A trial is possible' : 'Trial request', text: result.text, tone: result.card ? 'good' : 'warning', importance: result.card ? 2 : 1 },
  };
});

export function footballDo(sim: Sim, action: FootballActionId, arg?: string): string | undefined {
  switch (action) {
    case 'join':
      return joinFootball(sim);
    case 'focus':
      return arg ? setTrainingFocus(sim, arg as TrainingFocus) : undefined;
    case 'attitude':
      return arg ? setAttitude(sim, arg as Attitude) : undefined;
    case 'position':
      return arg ? setPosition(sim, arg) : undefined;
    case 'double_up':
      return setDoubleUp(sim, true);
    case 'club_only':
      return setDoubleUp(sim, false);
    case 'leave':
      return leaveFootball(sim);
    case 'interview':
      return interview(sim, arg);
    case 'tactics':
      return arg ? setTactics(sim, arg) : undefined;
    case 'resign':
      return resignPost(sim);
    case 'ask_trial':
      return arg ? requestFootballTrial(sim, arg as FootballTrialRouteId).text : 'Choose a trial route first.';
    default:
      return askTransfer(sim, action);
  }
}

function interview(sim: Sim, tone: string | undefined): string | undefined {
  const f = football(sim);
  if (!f?.me || interviewBlocked(sim)) return undefined;
  f.me.lastInterviewDay = sim.state.day;
  const fame = sim.state.player.paths.fame;
  const known = (d: number) => {
    if (fame.active) fame.reputation = clamp((fame.reputation ?? 50) + d, 0, 100);
  };
  if (tone === 'praise') {
    nudgeClub(f, { mood: 5, trust: 2 });
    sportEvent(sim, f.me, 'rating', `"It is a team game," you told the paper, and it printed that.`, { clubId: f.clubId });
    return 'You mention eleven people by name. All eleven cut it out.';
  }
  if (tone === 'self') {
    nudgeClub(f, { mood: -5 });
    f.buzz = clamp(f.buzz + 10, 0, 100);
    known(2);
    sportEvent(sim, f.me, 'rating', 'A full page about you, and one line about the club.', { clubId: f.clubId });
    return 'A full page and a photograph with your arms folded. Somebody has drawn on the copy in the canteen.';
  }
  const lands = sim.rng.events.chance(0.5);
  nudgeClub(f, lands ? { trust: 3, mood: 5 } : { trust: -8, mood: -2 });
  known(lands ? 1 : -1);
  sportEvent(sim, f.me, 'rating', lands ? 'You said the training pitch was a car park. The club has ordered turf.' : 'You said the training pitch was a car park. The manager has read it twice.', { clubId: f.clubId });
  return lands ? 'You say what everybody was thinking, and for once everybody admits it.' : 'You say what everybody was thinking. Nobody admits it.';
}

const has = (ids: readonly string[], id: string) => ids.includes(id);

/** Resolve any football card, or undefined when the card is not one of ours. */
export function resolveFootballCard(sim: Sim, card: Card, choiceId: string): { text: string; cards: Card[] } | undefined {
  if (!card.eventId.startsWith('football_')) return undefined;
  if (has(CAREER_BEAT_IDS, card.eventId)) return resolveCareerBeat(sim, card, choiceId);
  if (has(TRANSFER_CARD_IDS, card.eventId)) return resolveTransferChoice(sim, card, choiceId);
  if (has(MANAGER_CARD_IDS, card.eventId)) return resolveManagerChoice(sim, card, choiceId);
  if (card.eventId === 'football_after' || card.eventId === 'football_retire') return resolveAfter(sim, card, choiceId);
  return resolveFootballChoice(sim, card, choiceId);
}

export interface MomentSession {
  input: MinigameInput;
  rng: RandomStream;
  label: string;
  index: number;
  of: number;
}

/** Open the next key moment to be played by hand. */
export function openMoment(sim: Sim): MomentSession | undefined {
  const m = football(sim)?.matchday?.moments;
  if (!m || m.results.length >= m.plan.length) return undefined;
  const index = m.results.length;
  const id = `moment-${sim.state.day}-${index}`;
  const input = momentInput(sim, id);
  if (!input) return undefined;
  m.open = id;
  return { input, rng: createRng(`${sim.state.seed}:${id}`, 'minigame'), label: momentLabel(sim, m.plan[index]!), index, of: m.plan.length };
}
