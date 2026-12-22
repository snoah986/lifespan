import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { emptySchooling } from '../engine/schooling';
import { meetTeacher, nextExam, schoolName, teacherNotices, yourTeacher } from '../systems/schoolLife';
import { ActionRow, SchoolPanel } from './SchoolPanel';
import { matchLines } from './footballLines';

// B-PT-06: the school tabs do not float over content and look clickable, option pickers are buttons,
// and Last matches shows only match lines.
describe('school screen (B-PT-06)', () => {
  it('renders club and sport options as labelled buttons, not a browser dropdown', () => {
    const action = {
      id: 'sport',
      label: 'School sport',
      hint: 'Pick one.',
      available: true,
      options: [
        { id: 'football', label: 'Football' },
        { id: 'athletics', label: 'Athletics', reason: 'Closed this term.' },
      ],
    } as unknown as Parameters<typeof ActionRow>[0]['action'];
    const html = renderToStaticMarkup(createElement(ActionRow, { action, onTake: () => {} }));
    expect(html).not.toContain('<select');
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('Football');
    expect(html).toContain('Athletics');
  });

  it('keeps summary lines out of Last matches', () => {
    expect(matchLines(['4 games · best 10.0', 'Riverside 2–1 Northgate', 'A blank afternoon at home.'])).toEqual([
      'A blank afternoon at home.',
      'Riverside 2–1 Northgate',
    ]);
  });
});

const content = loadContentDir('content');
function pupil(age: number, city: 'london' | 'new_york' | 'berlin' = 'london'): Game {
  const g = Game.start(createLifeState('pupil', { year: 1960, city }, content), content);
  const p = g.state.player;
  p.birthDay = g.state.day - Math.round((age + 0.1) * 365.25);
  p.education = { ...p.education, stage: age < 11 ? 'primary' : 'secondary', school: age < 11 ? 'primary' : 'comprehensive' };
  p.schooling = emptySchooling();
  g.state.queue = [];
  meetTeacher(g.sim);
  return g;
}

describe('the school page', () => {
  const page = (g: Game) => renderToStaticMarkup(createElement(SchoolPanel, { game: g, onChange: () => {} }));

  it('names the school, the year, the teacher and the exam, on one page without scores', () => {
    const g = pupil(8);
    const html = page(g);
    expect(html).toContain('Primary School');
    expect(html).toContain('Juniors');
    expect(html).toContain(yourTeacher(g.sim)!.surname);
    expect(html).toContain('The eleven-plus is in');
    expect(html).not.toMatch(/tablist|Scouting|apprenticeship|class="meter|What next/);
  });

  it('gives the eleven-plus to nobody outside England', () => {
    expect(nextExam(pupil(8, 'new_york').sim)).toBeUndefined();
    const ny = pupil(10, 'new_york');
    for (let i = 0; i < 30 && ny.age < 12; i++) { ny.state.queue = []; ny.step(); }
    expect(ny.state.player.education.elevenPlus).toBeUndefined();
    expect(schoolName(ny.sim)).toMatch(/Middle School|Academy/);
  });

  it('has a teacher who remembers what you did', () => {
    const g = pupil(12);
    const t = yourTeacher(g.sim)!;
    const before = t.relationship;
    teacherNotices(g.sim, 'study');
    expect(t.relationship).toBeGreaterThan(before);
    teacherNotices(g.sim, 'truant');
    teacherNotices(g.sim, 'act_up');
    expect(t.relationship).toBeLessThan(before);
  });
});
