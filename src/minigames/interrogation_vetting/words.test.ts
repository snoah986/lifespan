import { describe, expect, it } from 'vitest';
import { ICON_IDS } from './icons';
import { NAMES, SPEECH, favoursFor, fileTopics, heldTongue, pressQuestions, shouts, smallTalk, wantLines } from './words';

const CITIES = ['london', 'new_york', 'berlin'] as const;
const ROOMS = ['police', 'vetting', 'intel', 'board', 'parole'] as const;

describe('what gets said', () => {
  it('has sixty different questions for each way of being asked', () => {
    const room = new Set([...smallTalk('london'), ...ROOMS.flatMap((v) => [...fileTopics(v)])].flatMap((t) => [...t.ask, ...t.recall]));
    expect(room.size).toBeGreaterThanOrEqual(60);
    for (const v of ['sting', 'feud', 'junket'] as const) expect(new Set(pressQuestions(v)).size).toBeGreaterThanOrEqual(60);
    for (const c of CITIES) expect(new Set(shouts(NAMES[c])).size).toBeGreaterThanOrEqual(60);
    expect(new Set(wantLines()).size).toBeGreaterThanOrEqual(60);
  });
  it('keeps every line short and every answer drawable', () => {
    const topics = [...CITIES.flatMap((c) => smallTalk(c)), ...ROOMS.flatMap((v) => [...fileTopics(v)])];
    for (const t of topics) { for (const q of [...t.ask, ...t.recall]) expect(q.split(' ').length, q).toBeLessThanOrEqual(9); expect(new Set(t.answers.map((a) => a.id)).size).toBe(3); for (const a of t.answers) { expect(ICON_IDS).toContain(a.icon); expect(a.say.length, a.say).toBeLessThanOrEqual(24); } }
    for (const speeches of Object.values(SPEECH)) for (const s of speeches) expect(s.length).toBeGreaterThanOrEqual(4);
  });
  it('asks for the right kind of lawyer', () => { expect(heldTongue('police', 'london').say).toMatch(/solicitor/); expect(heldTongue('police', 'new_york').say).toMatch(/lawyer/); });
  it('puts the bill on the table when there is one', () => { const f = favoursFor(['housing'], 3); expect(f).toHaveLength(4); expect(new Set(f.map((x) => x.id)).size).toBe(4); });
});
