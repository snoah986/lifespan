import { describe, expect, it } from 'vitest';
import { CLUBS, MAJORS, SUBJECT_FOCUS, TRACKS } from '../engine/schooling';
import { CAREERS } from './careers';

describe('the list of jobs', () => {
  it('has each job once, under a name nobody else has', () => {
    expect(new Set(CAREERS.map((c) => c.id)).size).toBe(CAREERS.length);
    const titles = CAREERS.flatMap((c) => c.titles);
    expect(titles.filter((t, i) => titles.indexOf(t) !== i)).toEqual([]);
  });
  it('only asks for subjects, tracks and clubs that exist', () => {
    for (const c of CAREERS) {
      for (const m of c.opens?.majors ?? []) expect(MAJORS[m], `${c.id} ${m}`).toBeDefined();
      for (const t of c.opens?.tracks ?? []) expect(TRACKS[t], `${c.id} ${t}`).toBeDefined();
      for (const f of c.opens?.focus ?? []) expect(SUBJECT_FOCUS[f], `${c.id} ${f}`).toBeDefined();
      for (const k of c.opens?.clubs ?? []) expect(CLUBS[k], `${c.id} ${k}`).toBeDefined();
    }
  });
});
