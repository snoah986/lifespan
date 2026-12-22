/**
 * Inbox model (B-WS-01, docs/WORLD_SYSTEMS.md §2, §9): one list for every action result (state.actions.inbox) and
 * every letter or email (state.inbox), with letters as one more kind. Pure: no React, no game writes, so the merge,
 * filters, ordering and links are tested headlessly.
 */
import { ACTION_SYSTEMS, type ActionRefs, type ActionSystem, type InboxEntry, type InboxTone } from '../contracts/actions';
import type { Day } from '../engine/calendar';
import type { GameState } from '../engine/state';
import { warCountry } from '../systems/war';
import type { PageId } from './frame/sections';

/** Filter chips: all, each action system, and letters. */
export type InboxFilter = 'all' | 'letters' | ActionSystem;
export type InboxOrder = 'newest' | 'important';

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
  group: Exclude<InboxFilter, 'all'>;
  /** Plain label above the title ("Politics", "Law", "Letter", "Bill"). */
  label: string;
  tone: InboxTone | 'neutral';
  importance: number;
  /** Importance in words, never a bare number ("Important", "Life-changing"). */
  importanceWord: string;
  read: boolean;
  sender?: string;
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
    links: [],
  };
}

/** Every action result and letter in one list, newest first. */
export function buildInbox(state: GameState): InboxItem[] {
  const actions = (state.actions?.inbox ?? []).map((entry) => fromAction(state, entry));
  const letters = (state.inbox ?? []).map((item) => fromLetter(state, item));
  return sortInbox([...actions, ...letters], 'newest');
}

/** Filter chips in a stable order: All, each system that has something, then Letters. Counts match the list. */
export function inboxFilterOptions(items: readonly InboxItem[]): { id: InboxFilter; label: string; count: number; unread: number }[] {
  const out: { id: InboxFilter; label: string; count: number; unread: number }[] = [
    { id: 'all', label: 'All', count: items.length, unread: items.filter((i) => !i.read).length },
  ];
  for (const system of ACTION_SYSTEMS) {
    const mine = items.filter((i) => i.group === system);
    if (mine.length) out.push({ id: system, label: SYSTEM_LABELS[system], count: mine.length, unread: mine.filter((i) => !i.read).length });
  }
  const letters = items.filter((i) => i.group === 'letters');
  if (letters.length) out.push({ id: 'letters', label: 'Letters', count: letters.length, unread: letters.filter((i) => !i.read).length });
  return out;
}

export function filterInbox(items: readonly InboxItem[], filter: InboxFilter): InboxItem[] {
  if (filter === 'all') return [...items];
  return items.filter((i) => i.group === filter);
}

export function sortInbox(items: readonly InboxItem[], order: InboxOrder): InboxItem[] {
  const byKey = (a: InboxItem, b: InboxItem) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  return [...items].sort((a, b) =>
    order === 'important' ? b.importance - a.importance || b.day - a.day || byKey(a, b) : b.day - a.day || b.importance - a.importance || byKey(a, b),
  );
}
