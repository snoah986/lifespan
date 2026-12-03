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

  it('throws a ContentValidationError listing everything', () => {
    const dir = mkdtempSync(join(tmpdir(), 'lifespan-content-'));
    writeFileSync(join(dir, 'e.json'), eventsJson); // references {{@hello}} which is missing
    expect(() => loadContentDir(dir)).toThrow(ContentValidationError);
  });

  it('validates the real content folder', () => {
    expect(() => loadContentDir('content')).not.toThrow();
  });
});
