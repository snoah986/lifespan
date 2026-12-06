import type { Card, GameState } from '../engine/state';

/** New Life only offers a recent start or the current world date. */
export const START_YEARS = [2020, 2026] as const;
export type OriginPreset = 'standard' | 'street' | 'affluent' | 'royal';

export type ContextDomain = 'politics' | 'football' | 'crown';

/** These domains stay out of the launcher until this life has a real connection to them. */
export function unlockedContextDomains(state: GameState): ContextDomain[] {
  const domains: ContextDomain[] = [];
  const politics = state.politics;
  if (politics?.campaign || politics?.office || (politics?.terms?.length ?? 0) > 0) domains.push('politics');
  const football = state.player.football;
  if (football && (football.tier > 0 || football.apps > 0 || football.offer || football.contract)) domains.push('football');
  if (state.royalty?.active) domains.push('crown');
  return domains;
}

/** Urgent crises take the stage; ordinary choices stay in a focused decision card. */
export function isPriorityTransmission(card: Card | undefined): boolean {
  if (!card || card.outcome || card.choices.length === 0) return false;
  return /raid|indict|impeach|coup|counter.?coup|betray|arrest|parole|war_declared|major_transfer|death|blackmail|scaffold_law_verdict|sfo|sec investigation/i.test(`${card.eventId} ${card.category}`);
}

export function domainLabel(domain: string): string {
  if (domain === 'people') return 'Life';
  if (domain === 'family') return 'Love';
  if (domain === 'property') return 'Assets';
  if (domain === 'crown') return 'Royalty';
  return domain === 'football' ? 'Football' : domain[0]!.toUpperCase() + domain.slice(1);
}
