/**
 * World State anchors (DECISIONS.md #67). Every way of breaking an anchor — a `break_anchor` or `political_office`
 * effect, or a path milestone — goes through `breakAnchor`, which:
 *   1. records it (brokenAnchors + anchorLog with day, domain and source), so it persists in saves;
 *   2. re-syncs laws (some laws depend on anchors);
 *   3. prints a headline (World view + Desk) and a log entry;
 *   4. sets off the domain's downstream reaction (e.g. a police crackdown after a new underworld power).
 * Timeline events whose anchor is broken are not just skipped: when their date passes, the World view records the
 * history that did not happen (`counterfactual` headlines).
 */
import { yearOfDay, addYears } from './calendar';
import { addCorrespondence, correspondenceKind } from './desk';
import { log, syncHistoricalLaws } from './events';
import { clamp, type Sim } from './sim';
import type { AnchorRecord, GameState, Headline } from './state';
import { applyPolicyModifierShock } from '../systems/economy';
import { anchorDomain, type AnchorDomain } from './worldView';
import { byRegion, cityName, type Region } from '../world/countries';

const MAX_HEADLINES = 200;
const CRACKDOWN_YEARS = 3;

/** A parody paper of record for each region (never a real masthead). */
export function paperName(region: Region): string {
  return byRegion(region, { uk: 'The Evening Courier', us: 'The New York Ledger', de: 'Der Abendkurier' });
}

export function addHeadline(sim: Sim, h: Omit<Headline, 'day'>): void {
  const list = (sim.state.headlines ??= []);
  list.push({ day: sim.state.day, ...h });
  if (list.length > MAX_HEADLINES) list.splice(0, list.length - MAX_HEADLINES);
}

/** Today's front page: the latest headline dated on or before today (never a future edition). */
export function frontPageHeadline(state: GameState): Headline | undefined {
  let best: Headline | undefined;
  for (const h of state.headlines ?? []) {
    if (h.day > state.day) continue;
    if (!best || h.day >= best.day) best = h;
  }
  return best;
}

/** Recent front pages, newest first, dated on or before today. */
export function frontPageHeadlines(state: GameState, limit = 30): Headline[] {
  return (state.headlines ?? [])
    .map((h, i) => ({ h, i }))
    .filter(({ h }) => h.day <= state.day)
    .sort((a, b) => a.h.day - b.h.day || a.i - b.i)
    .reverse()
    .slice(0, limit)
    .map(({ h }) => h);
}

const DOMAIN_HEADLINE: Record<AnchorDomain, (city: string) => string> = {
  politics: () => 'An upset nobody predicted',
  crime: (city) => `Police chiefs promise to clean up ${city}`,
  fame: () => 'A new name on every front page',
  military: () => 'Changes at the top of the forces',
  intelligence: () => 'Questions the government will not answer',
  history: () => 'Not the way it was supposed to go',
};

/** Break an anchor. Returns false if it was already broken (nothing happens twice). */
export function breakAnchor(sim: Sim, anchor: string, source: string, note?: string): boolean {
  const s = sim.state;
  if (s.brokenAnchors.includes(anchor)) return false;
  const domain = anchorDomain(anchor);
  s.brokenAnchors.push(anchor);
  const rec: AnchorRecord = { anchor, day: s.day, domain, source, city: s.city, ...(note ? { note } : {}) };
  (s.anchorLog ??= []).push(rec);
  syncHistoricalLaws(sim);
  const city = cityName(s.city);
  const title = DOMAIN_HEADLINE[domain](city);
  addHeadline(sim, { kind: 'divergence', title, text: note ?? `The record and the history books part company in ${yearOfDay(s.day)}.`, anchor });
  if (note) log(sim, { kind: 'milestone', title: 'The record diverges', text: note, significance: 4, eventId: `anchor_${domain}` });
  addCorrespondence(sim, { kind: correspondenceKind(sim, 'letter'), sender: paperName(s.region), subject: title, body: note ?? title });
  react(sim, rec);
  applyTransatlanticRipples(sim, rec);
  return true;
}

function applyTransatlanticRipples(sim: Sim, rec: AnchorRecord): void {
  const year = yearOfDay(rec.day);
  const world = (sim.state.world ??= {});
  const applied = (world.appliedRipples ??= []);
  for (const pack of sim.content.worldRules) for (const ripple of pack.anchorRipples) {
    if (applied.includes(ripple.id) || year < ripple.fromYear || (ripple.toYear !== undefined && year > ripple.toYear)) continue;
    if (!ripple.triggerAnchors.includes(rec.anchor)) continue;
    const fx = ripple.effect;
    const deltas: Partial<GameState['policyModifiers']> = {};
    for (const key of ['incomeTaxBp', 'wageBp', 'employmentAccessBp', 'housingCostBp', 'housingAccessBp', 'unrestBp'] as const) {
      const delta = fx[key] ?? 0;
      if (delta) {
        sim.state.policyModifiers[key] = clamp(sim.state.policyModifiers[key] + delta, -5000, 5000);
        deltas[key] = delta;
      }
    }
    for (const id of fx.turnLawsOn) sim.state.lawOverrides[id] = 'on';
    for (const id of fx.turnLawsOff) sim.state.lawOverrides[id] = 'off';
    applied.push(ripple.id);
    syncHistoricalLaws(sim);
    applyPolicyModifierShock(sim, deltas, `Policy change: ${ripple.headline}`, {
      actor: { type: 'system', name: 'foreign affairs desk' },
      origin: 'npc_decision',
    });
    addHeadline(sim, { kind: 'divergence', title: ripple.headline, text: `A cross-Atlantic consequence of ${rec.anchor.replace(/_/g, ' ')} reshapes policy and law.`, anchor: rec.anchor });
    addCorrespondence(sim, { kind: correspondenceKind(sim, 'letter'), sender: 'Foreign affairs desk', subject: ripple.headline, body: `A policy response has been recorded following ${rec.anchor.replace(/_/g, ' ')}. The linked statutory rules have been updated.` });
  }
}

/** The world pushes back. Each reaction is mechanical and read by the systems through worldView / state.world. */
function react(sim: Sim, rec: AnchorRecord): void {
  const s = sim.state;
  const world = (s.world ??= {});
  switch (rec.domain) {
    case 'crime':
      // A new power in the underworld brings a crackdown in that city: crime heat cools slowly, unrest rises.
      world.crackdownCity = rec.city;
      world.crackdownUntil = addYears(s.day, CRACKDOWN_YEARS);
      s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp + 300, -5000, 5000);
      break;
    case 'politics':
      // A changed election unsettles things for a while.
      s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp + 200, -5000, 5000);
      applyPolicyModifierShock(sim, { unrestBp: 200 }, 'Political upset', {
        actor: { type: 'system', name: 'political weather' },
        origin: 'npc_decision',
      });
      break;
    case 'intelligence':
      // An operation that went differently makes the service jumpy: everyone's heat rises a little.
      s.player.paths.intelligence.heat = clamp(s.player.paths.intelligence.heat + 5, 0, 100);
      break;
    default:
      break;
  }
}

/** A conditional timeline event that will not happen because its anchor broke: recorded once, as a counterfactual. */
export function recordCounterfactual(sim: Sim, historyId: string, title: string, anchor: string): void {
  const s = sim.state;
  if (s.firedHistory.includes(historyId)) return;
  s.firedHistory.push(historyId);
  addHeadline(sim, { kind: 'counterfactual', title, text: 'What the history books record for this date does not happen here.', anchor, historyId });
}
