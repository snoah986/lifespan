/**
 * Depth dispatcher: the monthly beats that make the late and adult game react to itself. At most one beat card a
 * month (a party follow-up first, then crises, then opportunities), so the stage stays readable.
 *
 * Beats live in their systems: wealth (systems/wealth.ts), parties, leaks and audits (systems/nightlife.ts), bases
 * (systems/bases.ts), cases, love and milestones (systems/storyBeats.ts) and public life (paths/fameBeats.ts).
 *
 * Pure: reads and writes state; rolls use the `events` stream inside each system.
 */
import { log } from './events';
import { depthState } from './depthState';
import type { Sim } from './sim';
import type { Card } from './state';
import { WEALTH_BEATS, resolveWealthChoice, tickWealth } from '../systems/wealth';
import { auditCard, partyGuestCard, partyLeakCard, resolveAudit, resolvePartyGuest, resolvePartyLeak } from '../systems/nightlife';
import { baseCard, resolveBaseChoice, tickBase } from '../systems/bases';
import { caseFileCard, loveCard, milestoneCard, resolveCaseFile, resolveLove, resolveMilestone } from '../systems/storyBeats';
import { fameBeatCard, resolveFameBeat } from '../paths/fameBeats';
import { inPrison } from '../paths/paths';

/** Every card kind the dispatcher owns. */
export const DEPTH_CARDS = new Set<string>([...WEALTH_BEATS, 'party_guest', 'party_leak', 'stash_audit', 'base_event', 'case_file', 'love_beat', 'milestone_review', 'fame_beat']);

/** Monthly: quiet effects for everyone, then at most one card. */
export function monthlyDepth(sim: Sim): Card[] {
  if (sim.state.ended) return [];
  tickBase(sim);
  moralityClause(sim);
  const wealth = tickWealth(sim);
  if (inPrison(sim)) return wealth ? [wealth] : [];
  const card = partyGuestCard(sim) ?? wealth ?? partyLeakCard(sim) ?? caseFileCard(sim) ?? auditCard(sim) ?? loveCard(sim) ?? fameBeatCard(sim) ?? baseCard(sim);
  return card ? [card] : [];
}

/** On a birthday: the decade review. */
export function birthdayDepth(sim: Sim): Card[] {
  const card = milestoneCard(sim);
  return card ? [card] : [];
}

export function resolveDepthChoice(sim: Sim, card: Card, choiceId: string): string {
  switch (card.eventId) {
    case 'party_guest':
      return resolvePartyGuest(sim, card, choiceId);
    case 'party_leak':
      return resolvePartyLeak(sim, choiceId);
    case 'stash_audit':
      return resolveAudit(sim, choiceId);
    case 'base_event':
      return resolveBaseChoice(sim, choiceId);
    case 'case_file':
      return resolveCaseFile(sim, card, choiceId);
    case 'love_beat':
      return resolveLove(sim, card, choiceId);
    case 'milestone_review':
      return resolveMilestone(sim, card, choiceId);
    case 'fame_beat': {
      const text = resolveFameBeat(sim, card, choiceId);
      if (choiceId === 'sign_clause') depthState(sim).last.morality_scandals = sim.state.player.paths.fame.scandals ?? 0;
      return text;
    }
    default:
      return resolveWealthChoice(sim, card, choiceId);
  }
}

/** A signed morality clause: the next scandal voids the sponsor deal. */
function moralityClause(sim: Sim): void {
  const s = sim.state;
  if (!s.player.flags.includes('morality_clause')) return;
  const f = s.player.paths.fame;
  const at = depthState(sim).last.morality_scandals ?? 0;
  if ((f.scandals ?? 0) <= at) return;
  f.contracts = (f.contracts ?? []).filter((c) => c.kind !== 'sponsor');
  s.player.flags = s.player.flags.filter((x) => x !== 'morality_clause');
  log(sim, { kind: 'event', title: 'Morality clause triggered', text: 'The scandal voided the sponsor deal.', significance: 3, eventId: 'fame_morality_void' });
}
