import { describe, expect, it } from 'vitest';
import { EventDefSchema } from './eventTypes';

const base = {
  id: 'test_event', category: 'work', title: 'T', body: 'B', stages: ['adulthood'],
  roles: [{ id: 'boss', select: 'boss' }],
};

describe('event schema', () => {
  it('applies defaults', () => {
    const ev = EventDefSchema.parse(base);
    expect(ev.weight).toBe(1);
    expect(ev.interrupt).toBe('none');
    expect(ev.choices).toEqual([]);
  });

  it('rejects effects on undefined roles', () => {
    const bad = {
      ...base,
      choices: [{ id: 'a', label: 'A', outcomes: [{ text: 'x', effects: [{ type: 'relationship', role: 'mother', delta: 5 }] }] }],
    };
    const res = EventDefSchema.safeParse(bad);
    expect(res.success).toBe(false);
    expect(JSON.stringify(res.error?.issues)).toContain('mother');
  });

  it('rejects duplicate choices, too many choices and out-of-range values', () => {
    const choice = { id: 'a', label: 'A', outcomes: [{ text: 'x' }] };
    expect(EventDefSchema.safeParse({ ...base, choices: [choice, choice] }).success).toBe(false);
    expect(EventDefSchema.safeParse({ ...base, choices: Array.from({ length: 6 }, (_, i) => ({ ...choice, id: `c${i}` })) }).success).toBe(false);
    expect(
      EventDefSchema.safeParse({
        ...base,
        immediate: [{ type: 'attribute', attribute: 'charisma', delta: 9 }],
      }).success,
    ).toBe(false);
    expect(EventDefSchema.safeParse({ ...base, immediate: [{ type: 'attribute', attribute: 'charm', delta: 1 }] }).success).toBe(false);
  });

  it('accepts era-proof and historical money effects', () => {
    const ev = {
      ...base,
      immediate: [
        { type: 'money', direction: 'out', amount: { weeksOfIncome: 2 } },
        { type: 'money', direction: 'in', amount: { fixed: { amount: 240, unit: 'old_pence', year: 1958 } } },
      ],
    };
    expect(EventDefSchema.safeParse(ev).success).toBe(true);
  });
});
