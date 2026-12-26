/**
 * Cross-generation causality (A-M2-07): when the next generation takes over, the parent's key events and their own
 * causes are saved as a compact ancestor record. The Chronicle resolves `anc_*` cause ids against these records, links
 * the handover to the ancestor's defining moments, and links present-day milestones to an ancestor's event through a
 * shared person or event. Only public log data is copied: never hidden traits.
 */
import { ageOf } from './sim';
import type { AncestorEvent, AncestorMemoryCause, AncestorRecord, GameState } from './state';

export const MAX_ANCESTORS = 10;
export const MAX_ANCESTOR_EVENTS = 40;
const MAX_TEXT = 400;

export function ancestorsOf(state: GameState): AncestorRecord[] {
  return state.ancestors ?? [];
}

/** Snapshot the dying player's key public events (significance 3+, or anything with causes), newest kept. */
export function snapshotAncestor(state: GameState): AncestorRecord {
  const p = state.player;
  const record = state.legacy.find((member) => member.id === p.id);
  const memById = new Map(state.memory.map((m) => [m.id, m]));
  const picked = state.log
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => entry.significance >= 3 || (entry.causes?.length ?? 0) > 0)
    .slice(-MAX_ANCESTOR_EVENTS);
  const events: AncestorEvent[] = picked.map(({ entry, index }) => {
    const causes: AncestorMemoryCause[] = (entry.causes ?? []).flatMap((id) => {
      const memory = memById.get(id);
      if (!memory) return [];
      const npc = state.npcs[memory.npcId];
      return [{ interaction: memory.interaction, day: memory.day, age: memory.playerAge, npc: npc ? `${npc.firstName} ${npc.surname}` : 'someone' }];
    });
    return {
      id: `anc_${p.id}_${index}`,
      day: entry.day,
      age: entry.age,
      kind: entry.kind,
      title: entry.title,
      text: entry.text.length > MAX_TEXT ? `${entry.text.slice(0, MAX_TEXT - 1)}…` : entry.text,
      significance: entry.significance,
      ...(entry.eventId ? { eventId: entry.eventId } : {}),
      ...(entry.npcIds?.length ? { npcIds: [...new Set(entry.npcIds)] } : {}),
      ...(causes.length ? { causes } : {}),
      ...(entry.threads?.length ? { threads: [...entry.threads] } : {}),
    };
  });
  const deathDay = p.deathDay;
  return {
    id: p.id,
    name: `${p.firstName} ${p.surname}`,
    relation: record?.relation === 'founder' ? 'founder' : 'parent',
    generation: record?.generation ?? ancestorsOf(state).length,
    ...(deathDay !== undefined ? { diedDay: deathDay, age: ageOf(p, deathDay) } : {}),
    events,
  };
}

/**
 * Add the dying player to the ancestor ledger and return the cause ids of their defining moments, which become the
 * new chapter's causes in the heir's Chronicle.
 */
export function recordAncestorHandover(state: GameState): { ancestors: AncestorRecord[]; causeIds: string[] } {
  const snapshot = snapshotAncestor(state);
  const ancestors = [...ancestorsOf(state), snapshot].slice(-MAX_ANCESTORS);
  const causeIds = [...snapshot.events]
    .sort((a, b) => b.significance - a.significance || b.day - a.day)
    .slice(0, 3)
    .map((event) => event.id);
  return { ancestors, causeIds };
}
