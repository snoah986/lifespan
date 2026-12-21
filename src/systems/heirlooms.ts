/**
 * Named heirlooms (DESIGN.md §10.3, A-M2-05): persistent objects with a provenance record of every owner and what
 * happened to them. A specific bequest in the will wins; otherwise the groomed heir, then the will's cash heirs (or
 * intestacy), then a living child or spouse. The item itself stays in `state.heirlooms` across generations and keeps
 * every row of its history.
 */
import type { Money } from '../engine/money';
import { isAlive, type Sim } from '../engine/sim';
import type { GameState, Heirloom, HeirloomEvent, HeirloomKind } from '../engine/state';

const CHARITY = 'charity';

export const HEIRLOOM_KIND_LABELS: Record<HeirloomKind, string> = {
  ring: 'Ring',
  watch: 'Watch',
  jewellery: 'Jewellery',
  medal: 'Medal',
  book: 'Book',
  tool: 'Tool',
  furniture: 'Furniture',
  tape: 'Tape',
  badge: 'Badge',
  vehicle: 'Vehicle',
  weapon: 'Weapon',
  other: 'Keepsake',
};

export function heirloomsOf(state: GameState): Heirloom[] {
  return state.heirlooms ?? [];
}

/** Named objects the player owns today. */
export function playerHeirlooms(sim: Sim): Heirloom[] {
  return heirloomsOf(sim.state).filter((item) => item.ownerId === sim.state.player.id);
}

export function heirloomById(state: GameState, id: string): Heirloom | undefined {
  return heirloomsOf(state).find((item) => item.id === id);
}

export interface HeirloomInput {
  name: string;
  kind: HeirloomKind;
  value: Money;
  how?: HeirloomEvent['kind'];
  fromId?: string;
  fromName?: string;
  note?: string;
}

/** Make, buy or receive a named object; the first provenance row is written here. */
export function createHeirloom(sim: Sim, input: HeirloomInput): Heirloom {
  const s = sim.state;
  s.heirlooms ??= [];
  const p = s.player;
  const ownerName = `${p.firstName} ${p.surname}`;
  const item: Heirloom = {
    // Append-only list, so the length gives a stable id without moving the shared nextId counter.
    id: `heirloom_${s.heirlooms.length + 1}`,
    name: input.name,
    kind: input.kind,
    value: input.value,
    ownerId: p.id,
    ownerName,
    since: s.day,
    provenance: [{
      day: s.day,
      kind: input.how ?? 'bought',
      ownerId: p.id,
      ownerName,
      ...(input.fromId ? { fromId: input.fromId } : {}),
      ...(input.fromName ? { fromName: input.fromName } : {}),
      ...(input.note ? { note: input.note } : {}),
    }],
  };
  s.heirlooms.push(item);
  return item;
}

/** Leave a named object to a living person in the will, or clear the bequest with no second argument. */
export function bequeathHeirloom(sim: Sim, heirloomId: string, toId?: string): string {
  const s = sim.state;
  const item = heirloomById(s, heirloomId);
  if (!item || item.ownerId !== s.player.id) return 'That object is not yours to leave.';
  if (!toId) {
    delete item.bequestTo;
    return `${item.name} is no longer promised to anyone in particular; it will go with the estate.`;
  }
  const person = s.npcs[toId];
  if (!person || !isAlive(person)) return 'That person is not alive to receive it.';
  item.bequestTo = person.id;
  return `${item.name} is left to ${person.firstName} ${person.surname} in the will.`;
}

/** Record something else that happened to a named object (pawned, sold, lost, stolen, recovered, a milestone). */
export function recordHeirloomEvent(sim: Sim, heirloomId: string, kind: HeirloomEvent['kind'], note?: string): string {
  const s = sim.state;
  const item = heirloomById(s, heirloomId);
  if (!item) return 'No such heirloom.';
  // Sold, lost, stolen and pawned items stay in the ledger with their full history.
  const owner = s.npcs[item.ownerId];
  const ownerName = owner ? `${owner.firstName} ${owner.surname}` : item.ownerName;
  item.provenance.push({
    day: s.day,
    kind,
    ownerId: item.ownerId,
    ownerName,
    ...(note ? { note } : {}),
  });
  return `${item.name}: ${kind}${note ? ` (${note})` : ''}.`;
}

function nextOwnerFor(s: GameState, item: Heirloom, heirs: { id: string; weight: number }[]): string | undefined {
  if (item.bequestTo) {
    const chosen = s.npcs[item.bequestTo];
    if (chosen && isAlive(chosen)) return chosen.id;
  }
  const groomed = s.memoir?.heirId ? s.npcs[s.memoir.heirId] : undefined;
  if (groomed && isAlive(groomed)) return groomed.id;
  for (const entry of heirs) {
    if (entry.id === CHARITY) continue;
    const person = s.npcs[entry.id];
    if (person && isAlive(person)) return person.id;
  }
  const children = Object.values(s.npcs)
    .filter((npc) => npc.relation === 'child' && isAlive(npc))
    .sort((a, b) => b.relationship - a.relationship);
  if (children[0]) return children[0].id;
  const spouse = Object.values(s.npcs).find((npc) => isAlive(npc) && (npc.bond === 'spouse' || npc.bond === 'partner'));
  return spouse?.id;
}

/**
 * Pass the player's named objects on death. A specific bequest wins; otherwise the groomed heir, the estate's heirs,
 * then a living child or spouse. Adds a provenance row with the previous and new owner and links the item to the new
 * owner's LegacyRecord. Returns the items that changed hands.
 */
export function passHeirlooms(sim: Sim, heirs: { id: string; weight: number }[] = []): Heirloom[] {
  const s = sim.state;
  const p = s.player;
  const playerName = `${p.firstName} ${p.surname}`;
  const passed: Heirloom[] = [];
  for (const item of heirloomsOf(s)) {
    if (item.ownerId !== p.id) continue;
    const nextId = nextOwnerFor(s, item, heirs);
    if (!nextId) {
      item.provenance.push({ day: s.day, kind: 'event', ownerId: p.id, ownerName: playerName, note: 'no_heir' });
      continue;
    }
    const person = s.npcs[nextId]!;
    const toName = `${person.firstName} ${person.surname}`;
    const byBequest = item.bequestTo === nextId;
    item.ownerId = person.id;
    item.ownerName = toName;
    delete item.bequestTo;
    item.provenance.push({
      day: s.day,
      kind: byBequest ? 'bequeathed' : 'inherited',
      ownerId: person.id,
      ownerName: toName,
      fromId: p.id,
      fromName: playerName,
      note: byBequest ? 'will' : 'estate',
    });
    const record = s.legacy.find((member) => member.id === person.id);
    if (record) record.heirloomIds = [...new Set([...(record.heirloomIds ?? []), item.id])];
    passed.push(item);
  }
  return passed;
}
