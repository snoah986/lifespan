/**
 * Inbox model: what is waiting for an answer, and every action result (state.actions.inbox) and letter (state.inbox)
 * newest first. Pure: no React, no game writes.
 */
import type { ActionRefs, ActionSystem, InboxEntry, InboxTone } from '../contracts/actions';
import type { Day } from '../engine/calendar';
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

export interface InboxItem {
  /** Stable list key, prefixed so action and letter ids can never collide. */
  key: string;
  id: string;
  source: 'action' | 'letter';
  day: Day;
  title: string;
  text: string;
  /** Filter group the item belongs to: an action system, or 'letters'. */
  group: 'letters' | ActionSystem;
  /** Plain label above the title ("Politics", "Law", "Letter", "Bill"). */
  label: string;
  tone: InboxTone | 'neutral';
  importance: number;
  /** Importance in words, never a bare number ("Important", "Life-changing"). */
  importanceWord: string;
  read: boolean;
  sender?: string;
  /** The regular household account, folded into one line. */
  bill?: boolean;
  links: InboxLink[];
}

export const SYSTEM_LABELS: Record<ActionSystem, string> = {
  life: 'Life',
  law: 'Law',
  military: 'Military',
  spy: 'Spy',
  war: 'War',
  politics: 'Politics',
  business: 'Business',
  crime: 'Crime',
  sport: 'Sport',
  fame: 'Fame',
};

const LETTER_LABELS: Record<string, string> = {
  letter: 'Letter',
  bill: 'Bill',
  job_notice: 'Job notice',
  email: 'Email',
};

const LETTER_IMPORTANCE: Record<string, number> = { bill: 3, job_notice: 3, letter: 2, email: 2 };

const IMPORTANCE_WORDS: Record<number, string> = {
  1: 'Minor',
  2: 'Everyday',
  3: 'Worth knowing',
  4: 'Important',
  5: 'Life-changing',
};

export function importanceWord(importance: number): string {
  return IMPORTANCE_WORDS[Math.max(1, Math.min(5, Math.round(importance)))] ?? 'Everyday';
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

function refLinks(state: GameState, refs: ActionRefs): InboxLink[] {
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

function fromAction(state: GameState, entry: InboxEntry): InboxItem {
  return {
    key: `action:${entry.id}`,
    id: entry.id,
    source: 'action',
    day: entry.day,
    title: entry.title,
    text: entry.text,
    group: entry.system,
    label: SYSTEM_LABELS[entry.system] ?? entry.system,
    tone: entry.tone,
    importance: entry.importance,
    importanceWord: importanceWord(entry.importance),
    read: entry.read,
    links: refLinks(state, entry.refs),
  };
}

function fromLetter(state: GameState, item: GameState['inbox'][number]): InboxItem {
  const importance = LETTER_IMPORTANCE[item.kind] ?? 2;
  return {
    key: `letter:${item.id}`,
    id: item.id,
    source: 'letter',
    day: item.day,
    title: item.subject,
    text: item.body,
    group: 'letters',
    label: LETTER_LABELS[item.kind] ?? item.kind.replace(/_/g, ' '),
    tone: 'neutral',
    importance,
    importanceWord: importanceWord(importance),
    read: item.read,
    sender: item.sender,
    ...(/^Household account/.test(item.sender) ? { bill: true } : {}),
    links: [],
  };
}

/** Every action result and letter in one list, newest first. */
export function buildInbox(state: GameState): InboxItem[] {
  const actions = (state.actions?.inbox ?? []).map((entry) => fromAction(state, entry));
  const letters = (state.inbox ?? []).map((item) => fromLetter(state, item));
  return [...actions, ...letters].sort(newestFirst);
}

const newestFirst = (a: InboxItem, b: InboxItem) => b.day - a.day || b.importance - a.importance || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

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
  if (partner) for (const w of partnerView(sim)?.wishes ?? []) out.push({ id: `wish-${w.kind}`, text: wishText(sim, partner, w), go: 'Talk about it', page: 'family' });
  for (const p of s.property?.owned ?? []) {
    const waiting = s.home?.lets[p.id]?.applicants?.length ?? 0;
    if (waiting > 0) out.push({ id: `let-${p.id}`, text: `${waiting === 1 ? 'Somebody wants' : `${waiting} people want`} to rent your empty place.`, go: 'Choose a tenant', page: 'property' });
  }
  return out;
}

/** The one number on the menu: what is waiting, plus what is unread. Household bills do not count. */
export function inboxCount(sim: Sim): number {
  return needsAnswer(sim).filter((w) => w.page !== 'feed').length + buildInbox(sim.state).filter((i) => !i.read && !i.bill).length;
}
