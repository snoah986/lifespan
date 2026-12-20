/**
 * C-PT-03 / C-PT-04: content text fixes from the owner's playtest videos.
 * Pins the specific lines that were wrong, plus the sentence-case title rule.
 */
import { describe, expect, it } from 'vitest';
import { loadContentDir } from './loader';

const content = loadContentDir('content');
const allEvents = [...content.events.values()];

function eventTexts(id: string): string[] {
  const ev = content.events.get(id);
  expect(ev, `event ${id} is missing`).toBeDefined();
  const out = [ev!.title, ev!.body];
  for (const choice of ev!.choices) {
    out.push(choice.label);
    for (const outcome of choice.outcomes) out.push(outcome.text);
  }
  return out;
}

describe('playtest text fixes', () => {
  it('removes the coded handle and the fixed 2014 date from daily pulse', () => {
    const text = allEvents.flatMap((ev) => [ev.body, ...ev.choices.flatMap((c) => c.outcomes.map((o) => o.text))]).join('\n');
    expect(text).not.toContain('Patriot_Eagle_88');
    expect(text).toContain('Civic_Badger_52');
    expect(content.events.get('daily_bad_night')?.body ?? '').not.toContain('{{2014|');
    expect(eventTexts('daily_bad_night').join(' ')).toContain('{{a conversation from school|');
  });

  it('does not repeat smell sentences or boiled milk on the first day at school', () => {
    const body = eventTexts('first_day_nursery_gate').join(' ');
    expect(body).not.toContain('boiled milk');
    expect(body.match(/smell/g)?.length ?? 0).toBeLessThanOrEqual(1);
  });

  it('keeps 1950s props out of cards that can fire in the 2030s and 2040s', () => {
    expect(eventTexts('library_ticket_saturday').join(' ')).not.toMatch(/macintosh|eiderdown/i);
    expect(eventTexts('day_trip_to_the_seaside').join(' ')).not.toMatch(/flask/i);
  });

  it('uses sentence case on event titles', () => {
    for (const id of ['new_arrival_in_the_next_room', 'first_day_nursery_gate', 'library_ticket_saturday', 'day_trip_to_the_seaside']) {
      const title = content.events.get(id)!.title;
      const caps = title.split(/\s+/).slice(1).filter((w) => /^[A-Z]/.test(w));
      expect(caps, `${id}: ${title}`).toEqual([]);
    }
    // Across the deck, no event title keeps Title Case on ordinary function words.
    const titleCaseWords = /\b(Has|Is|Are|Was|Were|The|A|An|In|On|Of|And|For|With|To|At|From|By|Be|It|That|This|There)\b/;
    const offenders = allEvents.filter((ev) => {
      if (ev.title.includes('{{')) return false;
      const rest = ev.title.split(/\s+/).slice(1).join(' ');
      return titleCaseWords.test(rest);
    });
    expect(offenders.map((e) => `${e.id}: ${e.title}`)).toEqual([]);
  });
});
