/**
 * Monthly power: the syndicate and scheme ticks, plus the two political crises that need a decision rather than a log
 * line — a confidence vote (or impeachment) when a leader's numbers collapse, and a defence incident on the defence
 * minister's desk. At most one card a month: raids first, then regulators and betrayals, then politics.
 *
 * Pure. Whether a crisis happens rolls on a day-seeded stream (ventures.ts); how it resolves rolls on the isolated
 * `political` stream, like every other political outcome.
 */
import { clamp, type Sim } from '../engine/sim';
import type { Card } from '../engine/state';
import { systemCard } from '../engine/events';
import { currentOffice, politicsOf, politicsState, resignOffice } from './politics';
import { resolveFraudCard, tickFraud } from './fraud';
import { threaded } from '../systems/echoes/thread';
import { resolveSyndicateCard, tickSyndicate } from './syndicate';
import { cooledFor, markUsed, ventureRoll } from './ventures';
import { inPrison } from './paths';
import { byCountry } from '../world/countries';

export const POWER_CARDS = new Set<string>(['syndicate_raid', 'fraud_betrayal', 'fraud_regulator', 'power_confidence', 'power_defence_incident']);

const CONFIDENCE_GAP_DAYS = 365;
const INCIDENT_GAP_DAYS = 300;

/** A leader whose approval has collapsed faces a confidence vote (UK) or impeachment (US). */
function confidenceCard(sim: Sim): Card | undefined {
  const s = sim.state;
  const office = currentOffice(s);
  const p = politicsState(s);
  if (!office || office.tier !== 'executive' || p.regime) return undefined;
  if (p.standing.approval >= 30 || !cooledFor(sim, 'confidence', CONFIDENCE_GAP_DAYS)) return undefined;
  if (!ventureRoll(sim, 'confidence').chance(0.2 + (30 - p.standing.approval) / 100)) return undefined;
  markUsed(sim, 'confidence');
  const country = office.country;
  return systemCard(sim, 'power_confidence', {
    title: byCountry(country, { UK: 'A vote of no confidence', US: 'Articles of impeachment', DE: 'A constructive vote of no confidence' }),
    body: byCountry(country, {
      UK: `Approval ${Math.round(p.standing.approval)}. The opposition tables the motion and half your own benches are taking calls from journalists.`,
      US: `Approval ${Math.round(p.standing.approval)}. The House Judiciary Committee has its articles drafted and its cameras booked.`,
      DE: `Approval ${Math.round(p.standing.approval)}. The opposition has a candidate and is counting heads: under Article 67 it needs a majority of the whole Bundestag to elect a successor.`,
    }),
    interrupt: 'danger',
    category: 'politics',
    significance: 5,
    choices: [
      { id: 'face_vote', label: byCountry(country, { UK: 'Face the vote', US: 'Fight it in the Senate', DE: 'Face the Bundestag' }), hint: 'Count the loyalists and call in every favour.', tags: ['Odds: party standing', 'Win: +Party', 'Lose: out of office'] },
      { id: 'go_country', label: byCountry(country, { UK: 'Call a snap election', US: 'Take it to the country', DE: 'Ask for a vote of confidence' }), hint: byCountry(country, { UK: 'Let the voters decide, and hope they like you more than your colleagues do.', US: 'A primetime address over the heads of Congress.', DE: 'Lose it on purpose, and the President may dissolve the Bundestag for an early election.' }), tags: ['Odds: approval', 'Win: +Approval', 'Lose: out of office'] },
      { id: 'resign', label: 'Resign with dignity', hint: 'Leave before they push you.', tags: ['Out of office', '+Credibility'] },
    ],
  });
}

/** Something goes wrong in the forces, and it lands on the defence minister's desk. */
function defenceIncidentCard(sim: Sim): Card | undefined {
  const s = sim.state;
  const office = currentOffice(s);
  const held = s.politics?.office;
  if (!office || (office.portfolio ?? held?.portfolio) !== 'defence' || !cooledFor(sim, 'defence_incident', INCIDENT_GAP_DAYS)) return undefined;
  const forces = politicsState(s).forces;
  const rng = ventureRoll(sim, 'defence_incident');
  if (!rng.chance(0.02 + (100 - forces.readiness) / 2000 + (100 - forces.morale) / 2000)) return undefined;
  markUsed(sim, 'defence_incident');
  const what = rng.pick([
    'Two recruits die on a training march in heat the instructors were told to ignore.',
    'A procurement contract turns out to have paid three times the list price for body armour that fails its tests.',
    'A leaked report says a friendly-fire death abroad was logged as enemy action.',
  ]);
  return systemCard(sim, 'power_defence_incident', {
    title: 'A defence incident',
    body: `${what} The papers have it by morning.`,
    interrupt: 'danger',
    category: 'politics',
    significance: 4,
    choices: [
      { id: 'inquiry', label: 'Order a public inquiry', hint: 'Open the files and take the hit now.', tags: ['−Approval', '+Credibility', '+Morale'] },
      { id: 'cover_up', label: 'Bury it', hint: 'National security, a D-notice, a quiet word with an editor.', tags: ['+Loyalty if it holds', 'Scandal if it leaks'] },
      { id: 'resign', label: 'Resign', hint: 'Take responsibility; keep your name.', tags: ['Out of office', '+Credibility'] },
    ],
  });
}

export function monthlyPower(sim: Sim): Card[] {
  const s = sim.state;
  if (s.ended || (!s.syndicate && !s.schemes?.length && !s.politics?.office)) return [];
  const raid = tickSyndicate(sim);
  const fraud = threaded(sim, () => tickFraud(sim));
  const politics = inPrison(sim) ? undefined : (confidenceCard(sim) ?? defenceIncidentCard(sim));
  const card = raid ?? fraud ?? politics;
  return card ? [card] : [];
}

function resolveConfidence(sim: Sim, choiceId: string): string {
  const p = politicsOf(sim);
  const rng = sim.rng.political;
  if (choiceId === 'resign') {
    resignOffice(sim, 'resigned before the vote');
    p.standing.credibility = clamp(p.standing.credibility + 5, 0, 100);
    return 'A statement on the steps, a word for the staff, and a car that takes you home. History may be kinder than the lobby was.';
  }
  const odds = choiceId === 'go_country' ? clamp(0.2 + p.standing.approval / 80, 0.1, 0.7) : clamp(0.25 + p.standing.party / 150 + p.standing.credibility / 300, 0.1, 0.85);
  if (rng.chance(odds)) {
    if (choiceId === 'go_country') {
      p.standing.approval = clamp(p.standing.approval + 10, 0, 100);
      p.standing.party = clamp(p.standing.party + 5, 0, 100);
      return 'The country gives you another chance. Your colleagues pretend they always meant to.';
    }
    p.standing.party = clamp(p.standing.party + 8, 0, 100);
    p.standing.scandal = Math.max(0, p.standing.scandal - 5);
    return 'You survive by a handful of votes. Everyone who voted against you is now in your phone under a new name.';
  }
  resignOffice(sim, choiceId === 'go_country' ? 'lost the election you called' : 'lost the vote');
  return choiceId === 'go_country' ? 'The voters agree with your colleagues. The removal vans are booked for Friday.' : 'The motion carries. You are out by the end of the week.';
}

function resolveIncident(sim: Sim, choiceId: string): string {
  const p = politicsOf(sim);
  if (choiceId === 'resign') {
    resignOffice(sim, 'resigned over the incident');
    p.standing.credibility = clamp(p.standing.credibility + 4, 0, 100);
    return 'You take responsibility in a short statement. The papers call it honourable, then forget you by the weekend.';
  }
  if (choiceId === 'inquiry') {
    p.standing.approval = clamp(p.standing.approval - 3, 0, 100);
    p.standing.credibility = clamp(p.standing.credibility + 4, 0, 100);
    p.forces.morale = clamp(p.forces.morale + 5, 0, 100);
    return 'An inquiry with a retired judge and a two-year timetable. The ranks notice someone took it seriously.';
  }
  if (sim.rng.political.chance(0.4)) {
    p.standing.scandal = clamp(p.standing.scandal + 25, 0, 100);
    p.standing.approval = clamp(p.standing.approval - 8, 0, 100);
    return 'It leaks within the month, with your signature on the memo. Now the story is the cover-up.';
  }
  p.forces.loyalty = clamp(p.forces.loyalty + 3, 0, 100);
  return 'The story dies on page nine. The brass remember who protected them.';
}

export function resolvePowerChoice(sim: Sim, card: Card, choiceId: string): string {
  switch (card.eventId) {
    case 'syndicate_raid':
      return resolveSyndicateCard(sim, card, choiceId);
    case 'fraud_betrayal':
    case 'fraud_regulator':
      return resolveFraudCard(sim, card, choiceId);
    case 'power_confidence':
      return resolveConfidence(sim, choiceId);
    case 'power_defence_incident':
      return resolveIncident(sim, choiceId);
    default:
      return '';
  }
}
