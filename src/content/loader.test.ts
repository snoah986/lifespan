import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ContentValidationError, crossCheck, loadContentDir, parseContentFile } from './loader';

const grammarYaml = `kind: grammar
id: g
rules:
  hello:
    - "Hello, {{player.firstName}}."
`;

const eventsJson = JSON.stringify({
  kind: 'events',
  id: 'e',
  events: [{ id: 'greeting', category: 'family', title: 'Hi', body: '{{@hello}}', stages: ['adulthood'] }],
});

describe('content loader', () => {
  it('loads YAML and JSON packs together', () => {
    const dir = mkdtempSync(join(tmpdir(), 'lifespan-content-'));
    writeFileSync(join(dir, 'g.yaml'), grammarYaml);
    writeFileSync(join(dir, 'e.json'), eventsJson);
    const content = loadContentDir(dir);
    expect(content.events.has('greeting')).toBe(true);
    expect(content.grammarRules.has('hello')).toBe(true);
  });

  it('reports file, line and path for schema errors', () => {
    const text = `kind: events
id: bad
events:
  - id: broken
    category: work
    title: "Hello {{plyer.name}}"
    body: ok
    stages: [adulthood]
`;
    const { errors } = parseContentFile('content/bad.yaml', text);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ file: 'content/bad.yaml', line: 6, path: 'events[0].title' });
    expect(errors[0]!.message).toContain('unknown data root');
  });

  it('reports YAML syntax errors with a line', () => {
    const { errors } = parseContentFile('x.yaml', 'kind: events\nid: [unclosed\n');
    expect(errors[0]?.message).toContain('syntax error');
    expect(errors[0]?.line).toBeDefined();
  });

  it('rejects an unknown pack kind', () => {
    const { errors } = parseContentFile('x.yaml', 'kind: recipes\nid: x\n');
    expect(errors[0]?.message).toContain('"kind" must be one of');
  });

  it('cross-checks missing grammar rules, follow-ups and duplicate ids', () => {
    const ev = (id: string, extra: object = {}) => ({ id, category: 'work', title: 'T', body: 'B', stages: ['adulthood'], ...extra });
    const a = parseContentFile('a.json', JSON.stringify({
      kind: 'events', id: 'a',
      events: [
        ev('one', { body: '{{@missing_rule}}' }),
        ev('two', { choices: [{ id: 'c', label: 'C', outcomes: [{ text: 't', effects: [{ type: 'follow_up', event: 'nowhere', afterWeeks: { min: 1, max: 2 } }] }] }] }),
      ],
    }));
    const b = parseContentFile('b.json', JSON.stringify({ kind: 'events', id: 'b', events: [ev('one')] }));
    expect(a.errors).toEqual([]);
    const { errors } = crossCheck([
      { file: 'a.json', pack: a.pack!, parsed: a.parsed },
      { file: 'b.json', pack: b.pack!, parsed: b.parsed },
    ]);
    const messages = errors.map((e) => e.message).join('\n');
    expect(messages).toContain('unknown grammar rule "{{@missing_rule}}"');
    expect(messages).toContain('follow_up to unknown event "nowhere"');
    expect(messages).toContain('duplicate event id "one"');
  });

  it('flags dead era rules, impossible age gates, and conditional anchors without producers', () => {
    const grammar = parseContentFile('g.json', JSON.stringify({ kind: 'grammar', id: 'g', rules: { unused_line: ['A line'] } }));
    const events = parseContentFile('e.json', JSON.stringify({ kind: 'events', id: 'e', events: [{ id: 'unreachable', category: 'work', title: 'T', body: 'B', stages: ['adulthood'], age: { min: 0, max: 5 } }] }));
    const timeline = parseContentFile('t.json', JSON.stringify({ kind: 'timeline', id: 't', events: [{ id: 'conditional_event', date: '1970-01-01', scope: 'national', countries: ['UK'], category: 'politics', title: 'T', description: 'D', divergence: { mode: 'conditional', anchor: 'uk_pm_missing' }, sources: [{ title: 'A cited source' }] }] }));
    const { errors } = crossCheck([
      { file: 'g.json', pack: grammar.pack! },
      { file: 'e.json', pack: events.pack! },
      { file: 't.json', pack: timeline.pack! },
    ]);
    const messages = errors.map((e) => e.message).join('\n');
    expect(messages).toContain('unreferenced grammar rule "unused_line"');
    expect(messages).toContain('age bounds do not overlap any enabled life stage');
    expect(messages).toContain('conditional timeline anchor "uk_pm_missing" has no office-holder producer');
  });

  it('throws a ContentValidationError listing everything', () => {
    const dir = mkdtempSync(join(tmpdir(), 'lifespan-content-'));
    writeFileSync(join(dir, 'e.json'), eventsJson); // references {{@hello}} which is missing
    expect(() => loadContentDir(dir)).toThrow(ContentValidationError);
  });

  it('validates the real content folder', () => {
    const content = loadContentDir('content');
    expect(content.education.map((pack) => pack.country).sort()).toEqual(['DE', 'UK', 'US']);
    expect(content.qualifications.map((pack) => pack.country).sort()).toEqual(['DE', 'UK', 'US']);
    expect(content.sportsPathways.map((pack) => pack.country).sort()).toEqual(['DE', 'UK', 'US']);
    expect(content.justice).toHaveLength(3);
    expect(content.mediaRules).toHaveLength(3);
    expect(content.mediaRules.flatMap((pack) => pack.timelineHooks).some((hook) => hook.id === 'uk_itv_launch')).toBe(true);
    expect(content.timeline.has('uk_itv_launch')).toBe(false);
    expect(content.timeline.get('itv_launch_1955')?.description).toContain('Independent Television begins');
    expect([...content.timeline.values()].some((event) => event.description.includes('FTC updates endorsement disclosure guidance'))).toBe(true);
    expect(content.laws.has('us_first_step_act_2018')).toBe(true);
  });
});
