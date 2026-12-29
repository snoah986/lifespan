/** Plain words for what the interact key will do at a door or a person. Short, specific, never generic. */
import type { CityPlace, PlaceKind } from '../../contracts/city';

export interface PlacePrompt {
  /** The action, in plain language: "Enter your home", "Go into The Red Lion". */
  title: string;
  /** The place name or why it cannot be used. */
  note: string;
}

/** What pressing the interact key does at a place of this kind. */
export function placeAction(place: Pick<CityPlace, 'kind' | 'name'>): string {
  const name = place.name;
  if (place.kind === 'home') return 'Enter your home';
  switch (place.kind) {
    case 'work': return 'Go in to work';
    case 'school': return 'Go into school';
    case 'garage': return 'Look at the cars and motorbikes';
    case 'station': return `Go into ${name}`;
    case 'hospital': return `Go inside ${name}`;
    case 'police': return `Go inside ${name}`;
    default: return `Go into ${name}`;
  }
}

const GENERIC_HINT = /^(go in|go in and shop)$/i;

/**
 * The prompt shown near a door. A shut place says why it is shut; otherwise the action names the place and the note
 * gives the useful detail the door adds ("See how the job is going"), or the place name when the hint is just "Go in".
 */
export function placePrompt(place: CityPlace, opt: { hint?: string; shut?: string } = {}): PlacePrompt {
  const title = placeAction(place);
  if (opt.shut) return { title, note: `Closed: ${opt.shut}` };
  const hint = opt.hint?.trim();
  return { title, note: hint && !GENERIC_HINT.test(hint) ? hint : place.name };
}

/** Talking to a neighbour: name them. */
export function personPrompt(name: string): PlacePrompt {
  return { title: `Talk to ${name}`, note: 'Stop for a chat' };
}
