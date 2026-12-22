/**
 * Contacts & Leverage book (A-M2-06): who owes whom and what the player knows about them, built on the existing
 * favour/grudge ledger (`Npc.favour` and `Npc.grudge` stay the source of truth; this book mirrors them and keeps the
 * leverage history). Hidden traits are never copied: a contact record holds only name, public role, relation,
 * favour, grudge, alive flag, dates and leverage entries.
 *
 * Actions go through the shared action flow as `life.call_in_favour`, `life.dig_for_dirt` and `life.use_leverage`.
 */
import { formatMoney, multiply, neg } from '../engine/money';
import { addMoney, ageOf, clamp, isAlive, playerAge, type Sim } from '../engine/sim';
import { log } from '../engine/events';
import { registerActionHandler, resolveAction, type ActionHandler, type ActionResolution } from '../engine/actions';
import { paths } from '../paths/paths';
import type { Day } from '../engine/calendar';
import type { ContactRecord, ContactsBookState, GameState, LeverageEntry, LeverageKind, Npc } from '../engine/state';

export const CALL_FAVOUR_ACTION = 'call_in_favour';
export const DIG_DIRT_ACTION = 'dig_for_dirt';
export const USE_LEVERAGE_ACTION = 'use_leverage';

export const LEVERAGE_KIND_LABELS: Record<LeverageKind, string> = {
  favour: 'A favour owed',
  grudge: 'An old grudge',
  secret: 'A secret',
  blackmail: 'Something to hold over them',
  bribe: 'A bribe they took',
  shared_history: 'Shared history',
};

/** Read the book without creating it (older saves and a fresh life have none yet). */
export function readContacts(state: GameState): ContactsBookState {
  return state.contacts ?? { contacts: {}, seq: 1, calledIn: 0, dirtFound: 0 };
}

export function ensureContacts(state: GameState): ContactsBookState {
  state.contacts ??= readContacts(state);
  return state.contacts;
}

/** The public way to describe a person in the book — occupation, else relation or bond. Never a hidden trait. */
function knownForOf(npc: Npc): string | undefined {
  if (npc.occupation) return npc.occupation;
  if (npc.relation) return npc.relation;
  if (npc.bond && npc.bond !== 'acquaintance') return npc.bond;
  return undefined;
}

function relationOf(npc: Npc): string {
  return npc.relation ?? npc.bond ?? 'contact';
}

function shouldKeep(sim: Sim, npc: Npc, existing: ContactRecord | undefined): boolean {
  if (existing) return true;
  const crewIds = new Set((paths(sim).crime.crew ?? []).map((member) => member.npcId));
  return (
    npc.relation !== undefined ||
    ['friend', 'partner', 'spouse', 'ex_partner'].includes(npc.bond) ||
    crewIds.has(npc.id) ||
    npc.isBoss ||
    npc.relationship >= 25 ||
    npc.grudge >= 20 ||
    npc.favour > 0 ||
    npc.arc !== undefined
  );
}

/** Mirror the favour/grudge ledger into the book. Living people who matter are added or refreshed; dead stay as memory. */
export function syncContacts(sim: Sim): ContactsBookState {
  const s = sim.state;
  const book = ensureContacts(s);
  const seen = new Set<string>();
  for (const npc of Object.values(s.npcs)) {
    const existing = book.contacts[npc.id];
    if (isAlive(npc)) {
      if (!shouldKeep(sim, npc, existing)) continue;
      seen.add(npc.id);
      const record = existing ?? { npcId: npc.id, name: '', relation: 'contact', favour: 0, grudge: 0, alive: true, leverage: [] };
      record.name = `${npc.firstName} ${npc.surname}`;
      record.relation = relationOf(npc);
      const knownFor = knownForOf(npc);
      if (knownFor) record.knownFor = knownFor;
      else delete record.knownFor;
      record.favour = npc.favour;
      record.grudge = npc.grudge;
      record.alive = true;
      if (npc.metDay !== undefined) record.metDay = npc.metDay;
      if (npc.lastMemoryDay !== undefined) record.lastTouchedDay = npc.lastMemoryDay;
      book.contacts[npc.id] = record;
    } else if (existing) {
      existing.alive = false;
      existing.favour = npc.favour;
      existing.grudge = npc.grudge;
      existing.name = `${npc.firstName} ${npc.surname}`;
    }
  }
  return book;
}

export type ContactSort = 'name' | 'favour' | 'grudge' | 'leverage';

export interface ContactRow {
  npcId: string;
  name: string;
  relation: string;
  knownFor?: string;
  /** They owe you (0–20). */
  favour: number;
  /** They hold it against you (0–20). */
  grudge: number;
  alive: boolean;
  /** Unspent leverage entries on this person. */
  leverage: LeverageEntry[];
  leverageCount: number;
  lastTouchedDay?: Day;
  metDay?: Day;
}

/** The book as the player reads it: one row per contact, sorted by favour, grudge, leverage or name. */
export function contactRows(sim: Sim, opts: { sort?: ContactSort; includeDead?: boolean } = {}): ContactRow[] {
  const book = syncContacts(sim);
  const rows: ContactRow[] = Object.values(book.contacts)
    .filter((record) => opts.includeDead || record.alive)
    .map((record) => {
      const leverage = record.leverage.filter((entry) => entry.usedDay === undefined);
      return {
        npcId: record.npcId,
        name: record.name,
        relation: record.relation,
        ...(record.knownFor ? { knownFor: record.knownFor } : {}),
        favour: record.favour,
        grudge: record.grudge,
        alive: record.alive,
        leverage,
        leverageCount: leverage.length,
        ...(record.lastTouchedDay !== undefined ? { lastTouchedDay: record.lastTouchedDay } : {}),
        ...(record.metDay !== undefined ? { metDay: record.metDay } : {}),
      };
    });
  const sort = opts.sort ?? 'favour';
  rows.sort((a, b) => {
    if (sort === 'name') return a.name.localeCompare(b.name);
    if (sort === 'grudge') return b.grudge - a.grudge || b.favour - a.favour;
    if (sort === 'leverage') return b.leverageCount - a.leverageCount || b.favour - a.favour;
    return b.favour - a.favour || b.grudge - a.grudge;
  });
  return rows;
}

/** Record what the player knows or holds over someone. Adds a row to the book if the person is not in it yet. */
export function recordLeverage(
  sim: Sim,
  npcId: string,
  kind: LeverageKind,
  weight: number,
  label: string,
  source: string,
): LeverageEntry | undefined {
  const s = sim.state;
  const npc = s.npcs[npcId];
  if (!npc) return undefined;
  const book = syncContacts(sim);
  const record = (book.contacts[npcId] ??= {
    npcId,
    name: `${npc.firstName} ${npc.surname}`,
    relation: relationOf(npc),
    ...(knownForOf(npc) ? { knownFor: knownForOf(npc) } : {}),
    favour: npc.favour,
    grudge: npc.grudge,
    alive: isAlive(npc),
    leverage: [],
  });
  const entry: LeverageEntry = {
    id: `leverage_${book.seq++}`,
    kind,
    weight: Math.max(1, Math.min(5, Math.round(weight))),
    label,
    day: s.day,
    source,
  };
  record.leverage.push(entry);
  return entry;
}

function refused(text: string, npcId?: string) {
  return {
    ok: false,
    outcome: 'refused',
    text,
    inbox: { title: 'Contacts', text, tone: 'warning' as const, importance: 2 },
    ...(npcId ? { refs: { npcIds: [npcId] } } : {}),
    tags: ['contacts', 'refused'],
    data: {},
  };
}

const callFavourHandler: ActionHandler = (sim, request) => {
  const s = sim.state;
  const npcId = String(request.inputs.npcId ?? '');
  const npc = s.npcs[npcId];
  if (!npc || !isAlive(npc)) return refused('They are not around any more.', npcId || undefined);
  if (playerAge(sim) < 16) return refused('You are too young to call in favours of this kind.', npc.id);
  if (ageOf(npc, s.day) < 18) return refused(`${npc.firstName} is a child. This is not a debt you can collect.`, npc.id);
  if (npc.favour < 1) return refused(`${npc.firstName} does not owe you a favour.`, npc.id);
  const book = ensureContacts(s);
  book.lastCalledDay ??= {};
  const last = book.lastCalledDay[npc.id];
  if (last !== undefined && s.day - last < 365) return refused(`${npc.firstName} has already helped you this year. Put it away until the next one.`, npc.id);
  const cash = sim.economy.convert(multiply(sim.economy.averageWeeklyEarnings(s.country, s.day), 0.5), s.player.money.currency, s.day);
  addMoney(sim, cash);
  npc.favour = clamp(npc.favour - 1, 0, 20);
  npc.lastMemoryDay = s.day;
  book.lastCalledDay[npc.id] = s.day;
  book.calledIn = (book.calledIn ?? 0) + 1;
  syncContacts(sim);
  const text = `${npc.firstName} pays up without being asked twice. A favour called in, and some help with the bills: ${formatMoney(cash, { date: s.day })}.`;
  log(sim, { kind: 'system', title: `A favour called in with ${npc.firstName}`, text, significance: 2, npcIds: [npc.id], eventId: 'contact_favour_called' });
  return {
    ok: true,
    outcome: 'favour_called',
    text,
    inbox: { title: `A favour from ${npc.firstName}`, text, tone: 'good', importance: 2 },
    refs: { npcIds: [npc.id] },
    tags: ['contacts', 'favour', 'called'],
    data: { amount: cash.units.toString() },
  };
};

const digDirtHandler: ActionHandler = (sim, request, rng) => {
  const s = sim.state;
  const npcId = String(request.inputs.npcId ?? '');
  const npc = s.npcs[npcId];
  if (!npc || !isAlive(npc)) return refused('There is nobody there to ask about.', npcId || undefined);
  if (playerAge(sim) < 16) return refused('You are too young to be digging up other people’s secrets.', npc.id);
  if (ageOf(npc, s.day) < 18) return refused(`${npc.firstName} is a child. There is nothing there to dig for.`, npc.id);
  const cost = sim.economy.convert(multiply(sim.economy.averageWeeklyEarnings(s.country, s.day), 0.5), s.player.money.currency, s.day);
  if (s.player.money.units < cost.units) return refused('Asking around costs half a week of average pay. You do not have it.', npc.id);
  const book = ensureContacts(s);
  book.lastDugDay ??= {};
  const last = book.lastDugDay[npc.id];
  if (last !== undefined && s.day - last < 180) return refused(`You have already been asking about ${npc.firstName} this year. People talk.`, npc.id);
  addMoney(sim, neg(cost));
  book.lastDugDay[npc.id] = s.day;
  const odds = Math.min(0.85, 0.5 + (npc.relationship < 0 || npc.grudge > 0 ? 0.1 : 0));
  if (rng.chance(odds)) {
    const entry = recordLeverage(sim, npc.id, 'secret', npc.grudge >= 10 ? 3 : 2, 'A secret they would rather you did not repeat', 'dug_up');
    book.dirtFound = (book.dirtFound ?? 0) + 1;
    syncContacts(sim);
    const text = `A few quiet questions and someone finally talks. You know something about ${npc.firstName} that they would rather you did not.`;
    log(sim, { kind: 'system', title: `Leverage on ${npc.firstName}`, text, significance: 3, npcIds: [npc.id], eventId: 'contact_dirt_found' });
    return {
      ok: true,
      outcome: 'dirt_found',
      text,
      inbox: { title: `Leverage on ${npc.firstName}`, text, tone: 'good', importance: 3 },
      refs: { npcIds: [npc.id] },
      tags: ['contacts', 'leverage', 'dirt_found'],
      ...(entry ? { data: { leverageId: entry.id, weight: String(entry.weight) } } : {}),
    };
  }
  npc.relationship = clamp(npc.relationship - 4, -100, 100);
  npc.grudge = clamp(npc.grudge + 2, 0, 20);
  syncContacts(sim);
  const text = `The questions get back to ${npc.firstName} before the answers do. They remember who was asking.`;
  log(sim, { kind: 'system', title: `${npc.firstName} hears you were asking`, text, significance: 2, npcIds: [npc.id], eventId: 'contact_dirt_failed' });
  return {
    ok: true,
    outcome: 'nothing_found',
    text,
    inbox: { title: `${npc.firstName} hears you were asking`, text, tone: 'warning', importance: 2 },
    refs: { npcIds: [npc.id] },
    tags: ['contacts', 'leverage', 'nothing_found'],
    data: {},
  };
};

const useLeverageHandler: ActionHandler = (sim, request) => {
  const s = sim.state;
  const npcId = String(request.inputs.npcId ?? '');
  const npc = s.npcs[npcId];
  if (!npc || !isAlive(npc)) return refused('They are not around any more.', npcId || undefined);
  const book = syncContacts(sim);
  const record = book.contacts[npc.id];
  const wanted = request.inputs.leverageId ? String(request.inputs.leverageId) : undefined;
  const entry = record?.leverage.find((item) => item.usedDay === undefined && (wanted === undefined || item.id === wanted));
  if (!entry) return refused(`You have nothing to hold over ${npc.firstName} right now.`, npc.id);
  entry.usedDay = s.day;
  npc.grudge = clamp(npc.grudge - 3, 0, 20);
  npc.favour = clamp(npc.favour + 1, 0, 20);
  npc.lastMemoryDay = s.day;
  syncContacts(sim);
  const text = `You lean on what you know about ${npc.firstName}. They back off and do you a good turn; the hold is spent.`;
  log(sim, { kind: 'system', title: `A hold on ${npc.firstName} spent`, text, significance: 3, npcIds: [npc.id], eventId: 'contact_leverage_used' });
  return {
    ok: true,
    outcome: 'leverage_used',
    text,
    inbox: { title: `A hold on ${npc.firstName} spent`, text, tone: 'good', importance: 3 },
    refs: { npcIds: [npc.id] },
    tags: ['contacts', 'leverage', 'used'],
    data: { leverageId: entry.id },
  };
};

registerActionHandler('life', CALL_FAVOUR_ACTION, callFavourHandler);
registerActionHandler('life', DIG_DIRT_ACTION, digDirtHandler);
registerActionHandler('life', USE_LEVERAGE_ACTION, useLeverageHandler);

/** Call in a favour from a contact through the shared action flow. */
export function callInFavour(sim: Sim, npcId: string): ActionResolution {
  return resolveAction(sim, {
    system: 'life',
    kind: CALL_FAVOUR_ACTION,
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: { npcId },
    stream: 'npc',
    refs: { npcIds: [npcId] },
  });
}

/** Pay to dig for dirt on a contact; success records leverage, failure cools the relationship. */
export function digForDirt(sim: Sim, npcId: string): ActionResolution {
  return resolveAction(sim, {
    system: 'life',
    kind: DIG_DIRT_ACTION,
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: { npcId },
    stream: 'npc',
    refs: { npcIds: [npcId] },
  });
}

/** Spend one unspent piece of leverage on a contact. */
export function useLeverage(sim: Sim, npcId: string, leverageId?: string): ActionResolution {
  return resolveAction(sim, {
    system: 'life',
    kind: USE_LEVERAGE_ACTION,
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: { npcId, ...(leverageId ? { leverageId } : {}) },
    stream: 'npc',
    refs: { npcIds: [npcId] },
  });
}

/** Plain text for the last action outcome (helpers for UI callers). */
export function contactActionText(resolution: ActionResolution): string {
  return resolution.outcome?.text ?? '';
}
