/** Which events set which others going, read once from the packs. */
import type { LoadedContent } from './parse';

const read = new WeakMap<LoadedContent, ReadonlyMap<string, ReadonlySet<string>>>();

/** Follow-up event id -> the events that can lead to it. */
export function followUps(content: LoadedContent): ReadonlyMap<string, ReadonlySet<string>> {
  const known = read.get(content);
  if (known) return known;
  const parents = new Map<string, Set<string>>();
  for (const ev of content.events.values()) {
    for (const choice of ev.choices) for (const outcome of choice.outcomes) for (const fx of outcome.effects ?? []) {
      if (fx.type !== 'follow_up') continue;
      const set = parents.get(fx.event) ?? new Set<string>();
      set.add(ev.id);
      parents.set(fx.event, set);
    }
  }
  read.set(content, parents);
  return parents;
}
