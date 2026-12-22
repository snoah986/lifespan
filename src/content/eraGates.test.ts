import { describe, expect, it } from 'vitest';
import { loadContentDir } from './loader';

/** Words for things that did not exist yet, and the first year a card may mention them. */
const FIRST_YEAR: [RegExp, number][] = [
  [/\b(PDF|e-?mail|website)\b/i, 1992],
  [/\b(group chat|smartphone|podcast|streaming|hashtag|app store)\b/i, 2004],
  [/\b(crypto|encrypted (group|handset)|chatbot|gig app)\b/i, 2009],
  [/\b(frontier models|AI-enabled|Drafted for you)\b/i, 2020],
];

describe('events belong to their time', () => {
  const events = [...loadContentDir('content').events.values()];
  it('never mentions a thing before it existed', () => {
    const wrong: string[] = [];
    for (const ev of events) {
      const text = [ev.title, ev.body, ...ev.choices.flatMap((c) => [c.label, c.hint ?? ''])].join(' ').replace(/\{\{[^}]*\}\}/g, ' ');
      const from = ev.years?.from ?? 1945;
      for (const [word, year] of FIRST_YEAR) if (word.test(text) && from < year) wrong.push(`${ev.id} (from ${from}): ${text.match(word)![0]}`);
    }
    expect(wrong).toEqual([]);
  });
});
