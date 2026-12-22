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

/** `proper`: words that are names in this title (a football club's, say) and keep their capitals. */
export function sentenceCaseTitle(title: string, proper?: ReadonlySet<string>): string {
  const trimmed = title.trim();
  if (!trimmed) return title;
  let first = true;
  return trimmed
    .split(/(\s+)/)
    .map((part) => {
      if (/^\s+$/.test(part) || part.length === 0) return part;
      if (first) {
        first = false;
        return part;
      }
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
