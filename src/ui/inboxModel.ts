/**
 * What is waiting for an answer, wherever in the life it is kept, and links to what an action touched. Pure: no React,
 * no game writes.
 */
import { inPrison } from '../paths/paths';
import type { ActionRefs } from '../contracts/actions';
import type { Sim } from '../engine/sim';
import type { GameState } from '../engine/state';
import { offeredDoors } from '../systems/careerDoors';
import { partnerOf } from '../systems/dating';
import { partnerView, wishText } from '../systems/partner';
import { warCountry } from '../systems/war';
import type { PageId } from './frame/sections';

export interface InboxLink {
  kind: 'person' | 'place' | 'case' | 'incident' | 'war' | 'business';
  id: string;
  label: string;
  /** Where the link opens (people open their profile drawer instead). */
  page?: PageId;
}

const PLACE_LABELS: Record<string, string> = {
  london: 'London',
  new_york: 'New York',
  berlin: 'Berlin',
  uk: 'Britain',
  us: 'the United States',
  usa: 'the United States',
  de: 'Germany',
  germany: 'Germany',
};

export function placeLabel(id: string): string {
  const known = PLACE_LABELS[id];
  if (known) return known;
  const words = id.replace(/_/g, ' ').trim();
  return words ? words[0]!.toUpperCase() + words.slice(1) : 'somewhere';
}

const short = (text: string, max = 64) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/** Where a court matter lives: your own case, or the lawyer's desk. Otherwise it is only news. */
function courtPage(state: GameState, people: readonly string[]): { page?: 'cases' | 'law' } {
  if (people.some((id) => id === 'player' || id === state.player.id)) return { page: 'cases' };
  return state.law?.active ? { page: 'law' } : {};
}

export function refLinks(state: GameState, refs: ActionRefs): InboxLink[] {
  const out: InboxLink[] = [];
  const seen = new Set<string>();
  const add = (link: InboxLink) => {
    const key = `${link.kind}:${link.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(link);
  };
  for (const id of refs.npcIds ?? []) {
    if (id === 'player') continue;
    const npc = state.npcs[id];
    if (!npc) continue;
    add({ kind: 'person', id, label: `${npc.firstName} ${npc.surname}`.trim() });
  }
  for (const place of refs.places ?? []) add({ kind: 'place', id: place, label: placeLabel(place), page: 'map' });
  for (const id of refs.incidentIds ?? []) {
    const incident = (state.incidents ?? []).find((i) => i.id === id);
    if (!incident) continue;
    add({ kind: 'incident', id, label: short(incident.summary), ...courtPage(state, incident.offenderIds) });
  }
  for (const id of refs.caseIds ?? []) {
    const courtCase = (state.courtCases ?? []).find((c) => c.id === id);
    if (!courtCase) continue;
    add({ kind: 'case', id, label: `Case: ${short(courtCase.charges.join(', '))}`, ...courtPage(state, courtCase.defendantIds) });
  }
  for (const id of refs.warIds ?? []) {
    const war = (state.world?.wars ?? []).find((w) => w.id === id);
    if (!war) continue;
    add({ kind: 'war', id, label: `War: ${warCountry(war.targetId)?.name ?? 'the enemy'}`, page: 'war' });
  }
  for (const id of refs.businessIds ?? []) {
    const company = (state.business?.companies ?? []).find((c) => c.id === id);
    if (!company) continue;
    add({ kind: 'business', id, label: `Business: ${company.name}`, page: 'business' });
  }
  return out;
}

export interface Waiting {
  id: string;
  text: string;
  go: string;
  page: PageId;
}

/** Things other people are waiting to hear from you about, wherever in the life they are kept. */
export function needsAnswer(sim: Sim): Waiting[] {
  const s = sim.state;
  const out: Waiting[] = [];
  if (s.ended) return out;
  for (const c of s.queue) if (c.choices.length > 0 && !c.outcome) out.push({ id: c.id, text: c.title, go: 'Decide', page: 'feed' });
  for (const d of offeredDoors(sim)) out.push({ id: d.id, text: `${d.opener} has put your name forward: ${d.title.toLowerCase()}. It will not wait past ${d.daysLeft} days.`, go: 'See the offer', page: 'market' });
  const uni = s.player.education.applications;
  if (uni && !uni.accepted && uni.entries.some((e) => e.outcome === 'offer') && s.player.education.stage !== 'university') out.push({ id: 'university', text: 'You have a university offer to answer.', go: 'See the offer', page: 'school' });
  const partner = partnerOf(sim);
  if (partner && !inPrison(sim)) for (const w of partnerView(sim)?.wishes ?? []) out.push({ id: `wish-${w.kind}`, text: wishText(sim, partner, w), go: 'Talk about it', page: 'family' });
  for (const p of s.property?.owned ?? []) {
    const waiting = s.home?.lets[p.id]?.applicants?.length ?? 0;
    if (waiting > 0) out.push({ id: `let-${p.id}`, text: `${waiting === 1 ? 'Somebody wants' : `${waiting} people want`} to rent your empty place.`, go: 'Choose a tenant', page: 'property' });
  }
  return out;
}

/** The one number on the menu: what is waiting, plus post you have not seen. Household bills do not count. */
export function feedCount(sim: Sim): number {
  return needsAnswer(sim).filter((w) => w.page !== 'feed').length + sim.state.inbox.filter((i) => !i.read && !/^Household account/.test(i.sender)).length;
}
