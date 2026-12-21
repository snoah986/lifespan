/**
 * Sealed ancestor folder (A-M2-08): a read-only snapshot of the dead ancestor's Chronicle, kept in the save. It is
 * sealed on death and carried, cloned, into every later generation. Readers get a copy from `openSealedFolder`, so
 * nothing in the UI can change the saved record. Hidden traits are included because the ancestor is dead (the
 * Chronicle rule: they are revealed only after death).
 */
import { buildChronicle } from '../engine/chronicle';
import type { GameState, SealedAncestorFolder } from '../engine/state';

export const MAX_SEALED_ANCESTORS = 10;

export function sealedAncestorsOf(state: GameState): SealedAncestorFolder[] {
  return state.sealedAncestors ?? [];
}

/** Folder list for the Desk: newest first, with just the header facts. */
export function sealedAncestorList(state: GameState): { id: string; name: string; relation: string; generation: number; lifespan: string; sealedDay: number; readOnly: true }[] {
  return [...sealedAncestorsOf(state)]
    .reverse()
    .map((folder) => ({
      id: folder.id,
      name: folder.name,
      relation: folder.relation,
      generation: folder.generation,
      lifespan: folder.lifespan,
      sealedDay: folder.sealedDay,
      readOnly: true,
    }));
}

/** Build the snapshot from the current state without saving it yet. */
export function buildSealedFolder(state: GameState): SealedAncestorFolder {
  const chronicle = buildChronicle(state);
  const p = state.player;
  const record = state.legacy.find((member) => member.id === p.id);
  return {
    id: p.id,
    name: chronicle.name,
    relation: record?.relation === 'founder' ? 'founder' : 'parent',
    generation: record?.generation ?? sealedAncestorsOf(state).length,
    sealedDay: p.deathDay ?? state.day,
    lifespan: chronicle.lifespan,
    obituary: chronicle.obituary,
    infobox: chronicle.infobox,
    sections: chronicle.sections,
    timeline: chronicle.timeline,
    causality: chronicle.causality,
    hiddenTraits: chronicle.hiddenTraits,
    score: chronicle.score,
    readOnly: true,
  };
}

/** Seal the dead player's Chronicle into the save. Replaces an existing folder with the same id; keeps the newest 10. */
export function sealAncestorFolder(state: GameState): SealedAncestorFolder {
  const folder = buildSealedFolder(state);
  const others = sealedAncestorsOf(state).filter((entry) => entry.id !== folder.id);
  state.sealedAncestors = [...others, folder].slice(-MAX_SEALED_ANCESTORS);
  return folder;
}

/** Copy of one sealed folder for the Desk. Changing the copy never changes the saved folder. */
export function openSealedFolder(state: GameState, id: string): SealedAncestorFolder | undefined {
  const folder = sealedAncestorsOf(state).find((entry) => entry.id === id);
  return folder ? structuredClone(folder) : undefined;
}
