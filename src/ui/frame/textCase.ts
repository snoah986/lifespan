import type { GameState } from '../../engine/state';
import { clubWords } from '../../systems/footballClubs';

/**
 * Event and card titles in sentence case (B-PT-09). Proper nouns, acronyms and exam names keep their capitals;
 * "Something Has Been Brought Home" reads "Something has been brought home".
 */
const KEEP = new Set([
  'I', "I'm", "I've", "I'd", "I'll",
  'UK', 'US', 'USA', 'NHS', 'TV', 'PM', 'MP',
  'London', 'New York', 'Berlin', 'England', 'Scotland', 'Wales', 'Ireland', 'Britain', 'British',
  'English', 'Scottish', 'Welsh', 'Irish', 'German', 'Europe', 'European', 'America', 'American',
  'Christmas', 'Easter', 'Ramadan', 'Diwali', 'Hanukkah', 'New', 'Year',
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
  'GCSE', 'GCSEs', 'A-level', 'A-levels', 'O-level', 'O-levels',
  'Mum', 'Dad', 'Nan', 'Gran', 'God',
]);

/** Small words that stay lower case even in a Title Case Title. */
const SMALL = new Set(['with', 'from', 'into', 'over', 'under', 'onto', 'than', 'that', 'upon', 'your', 'until', 'after', 'before', 'through', 'without', 'between', 'about']);

/** "Queen and Mitterrand open rail link" is a sentence already: whatever has a capital in it is somebody's name. */
const alreadySentence = (title: string): boolean => (title.match(/(?<=\s)\p{Ll}[\p{L}’'-]{3,}/gu) ?? []).some((w) => !SMALL.has(w));

/** `proper`: words that are names in this title (a football club's, say) and keep their capitals. */
export function sentenceCaseTitle(title: string, proper?: ReadonlySet<string>): string {
  const trimmed = title.trim();
  if (!trimmed) return title;
  if (alreadySentence(trimmed)) return trimmed;
  let first = true;
  let colon = false;
  return trimmed
    .split(/(\s+)/)
    .map((part) => {
      if (/^\s+$/.test(part) || part.length === 0) return part;
      if (first) {
        first = false;
        colon = part.endsWith(':');
        return part;
      }
      // What follows a colon is a name as often as not ("A new phone: Pear Max"): leave it as it was written.
      const named = colon;
      colon = part.endsWith(':');
      if (named) return part;
      const core = part.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
      if (!core || KEEP.has(core) || proper?.has(core)) return part;
      if (core.length > 1 && core === core.toUpperCase()) return part;
      if (/[a-z][A-Z]/.test(core)) return part;
      if (/^[A-Z][a-z]*$/.test(core) || /^[A-Z][a-z]*-[a-z]+$/.test(core)) {
        return part.replace(core, core.toLowerCase());
      }
      return part;
    })
    .join('');
}

/** Words the story itself capitalises mid-sentence: names, wherever they come from. */
export function namesIn(text: string): string[] {
  return [...text.matchAll(/(?<=[\p{Ll},;] )\p{Lu}[\p{Ll}’'-]+/gu)].map((m) => m[0].replace(/[’']s$/, ''));
}

/** Names that keep their capitals in this title: clubs, and anyone in the player's life named in full or by first name. */
export function properWords(state: GameState, title: string): ReadonlySet<string> {
  const words = new Set(clubWords(state, title));
  const inTitle = new Set(title.match(/[\p{L}'’-]+/gu) ?? []);
  for (const p of [state.player, ...Object.values(state.npcs)]) {
    if (inTitle.has(p.firstName)) words.add(p.firstName);
    if (title.includes(`${p.firstName} ${p.surname}`)) for (const w of p.surname.split(' ')) words.add(w);
  }
  return words;
}
