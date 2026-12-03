import { describe, expect, it } from 'vitest';
import { parseTemplate, referencedRules, TextTemplateSchema } from './types';

describe('template syntax', () => {
  it('parses every token kind', () => {
    const { segments, errors } = parseTemplate(
      'Hi {{player.firstName:cap}}, {{walked|drove}} to the {{uk:pavement|us:sidewalk}}. {{@street_weather}}',
    );
    expect(errors).toEqual([]);
    expect(segments.map((s) => s.type)).toEqual(['text', 'data', 'text', 'alt', 'text', 'region', 'text', 'rule']);
    expect(segments[1]).toEqual({ type: 'data', path: 'player.firstName', filters: ['cap'] });
    expect(segments[5]).toEqual({ type: 'region', uk: 'pavement', us: 'sidewalk' });
  });

  it('allows an empty alternative for optional words', () => {
    expect(parseTemplate('a {{very |}}long day').errors).toEqual([]);
  });

  it.each([
    ['{{}}', 'empty placeholder'],
    ['{{plyer.name}}', 'unknown data root'],
    ['{{player.name:shout}}', 'unknown filter'],
    ['{{uk:lift}}', 'needs both'],
    ['{{uk:lift|elevator}}', 'mixes region'],
    ['{{@Bad-Rule}}', 'invalid rule name'],
    ['broken {{player.name', 'unbalanced'],
    ['stray }} here', 'unbalanced'],
  ])('rejects %s', (template, fragment) => {
    const { errors } = parseTemplate(template);
    expect(errors.join(' ')).toContain(fragment);
    expect(TextTemplateSchema.safeParse(template).success).toBe(false);
  });

  it('lists referenced rules', () => {
    expect(referencedRules('{{@a}} and {{@b_2}} and {{player.age}}')).toEqual(['a', 'b_2']);
  });
});
