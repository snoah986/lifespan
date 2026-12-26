import type { Npc } from '../engine/state';

/** De-duplicate people for display: one row per NPC id, first occurrence wins. */
export function dedupePeople<T extends { id: string }>(people: readonly T[]): T[] {
  const seen = new Set<string>();
  return people.filter((person) => (seen.has(person.id) ? false : (seen.add(person.id), true)));
}

/** Relation label from the NPC record itself, never from screen state. */
export function relationLabel(npc: Pick<Npc, 'relation' | 'bond' | 'sex'>): string {
  switch (npc.relation) {
    case 'mother': return 'Mother';
    case 'father': return 'Father';
    case 'sibling': return 'Sibling';
    case 'child': return 'Child';
    case 'grandparent': return 'Grandparent';
    case 'grandchild': return 'Grandchild';
    case 'great_grandchild': return 'Great-grandchild';
    case 'descendant': return 'Family';
    default: break;
  }
  switch (npc.bond) {
    case 'spouse': return npc.sex === 'male' ? 'Husband' : npc.sex === 'female' ? 'Wife' : 'Spouse';
    case 'partner': return 'Partner';
    case 'ex_partner': return 'Ex-partner';
    case 'friend': return 'Friend';
    case 'family': return 'Family';
    default: return 'Contact';
  }
}

/** Friend standing word from the relationship score (-100..100). */
export function friendStanding(npc: Pick<Npc, 'relationship'>): string {
  const score = npc.relationship;
  if (score >= 60) return 'Close';
  if (score >= 35) return 'Friendly';
  if (score >= 15) return 'Warming';
  if (score >= 0) return 'Neutral';
  return 'Strained';
}
