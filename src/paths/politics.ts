/** Campaign, bill drafting, and coalition whip mechanics. */
import type { Sim } from '../engine/sim';
import { log } from '../engine/events';
import { clamp } from '../engine/sim';
import type { PoliticsState } from '../engine/state';

const state = (sim: Sim): PoliticsState => (sim.state.politics ??= { bills: [] });
export function planCampaign(sim: Sim, input: { office: string; district: string; planks: string[]; funding: string; groundGame: number; media: number }): void {
  const ground = clamp(input.groundGame, 0, 100), media = clamp(input.media, 0, 100);
  state(sim).campaign = { ...input, groundGame: ground, media, support: clamp(25 + ground * 0.25 + media * 0.2 + (input.funding === 'grassroots' ? 8 : input.funding === 'corporate' ? -4 : 0), 0, 90) };
  log(sim, { kind: 'milestone', title: 'Campaign launched', text: `Standing for ${input.office} in ${input.district} on ${input.planks.join(', ') || 'a local platform'}.`, significance: 3, eventId: 'politics_campaign' });
}
export function draftBill(sim: Sim, input: { title: string; clauses: string[]; lobby?: string[]; discipline: number }): string {
  const b = { id: `bill_${sim.state.nextId++}`, title: input.title.trim() || 'A private member’s bill', clauses: input.clauses, lobby: input.lobby ?? [], discipline: clamp(input.discipline, 0, 100), approval: clamp(35 + input.clauses.length * 6 + (input.lobby?.length ?? 0) * 4, 0, 95), status: 'draft' as const, day: sim.state.day };
  state(sim).bills.push(b); return b.id;
}
export function whipBill(sim: Sim, id: string): boolean {
  const b = state(sim).bills.find((x) => x.id === id); if (!b || b.status !== 'draft') return false;
  const chance = clamp(0.2 + b.discipline / 200 + b.approval / 250 + b.lobby.length * 0.035, 0.05, 0.9);
  if (sim.rng.events.chance(chance)) {
    b.status = 'passed';
    const effects: Record<string, Partial<typeof sim.state.policyModifiers>> = {
      housing: { housingCostBp: -400, housingAccessBp: 500 }, crime: { unrestBp: -250 }, policing: { unrestBp: -250 }, health: { unrestBp: -100 }, tax: { incomeTaxBp: 300 }, business: { employmentAccessBp: 150, wageBp: 100 }, transit: { housingAccessBp: 100 },
    };
    for (const clause of b.clauses) { const effect = effects[clause.toLowerCase()]; if (effect) for (const [key, value] of Object.entries(effect)) sim.state.policyModifiers[key as keyof typeof effect] = clamp(sim.state.policyModifiers[key as keyof typeof effect]! + value!, -5000, 5000); }
    const lawId = `political_${b.id}`; sim.state.activeLaws.push(lawId); sim.state.lawOverrides[lawId] = 'on';
    sim.state.headlines ??= []; sim.state.headlines.push({ day: sim.state.day, kind: 'divergence', title: `Bill passes: ${b.title}`, text: `Negotiated clauses: ${b.clauses.join(', ')}. Coalition support came from ${b.lobby.join(', ') || 'the party'}.` });
  } else b.status = 'failed';
  log(sim, { kind: 'milestone', title: b.status === 'passed' ? `Bill passed: ${b.title}` : `Bill defeated: ${b.title}`, text: b.status === 'passed' ? 'The coalition held and the new rules take effect.' : 'The whip count fell short; the proposal remains out of law.', significance: 4, eventId: 'politics_bill' });
  return b.status === 'passed';
}
