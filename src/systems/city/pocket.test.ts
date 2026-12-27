import { describe, expect, it } from 'vitest';
import type { Sim } from '../../engine/sim';
import { pocketPages, pocketPhone } from './pocket';

const DEVICES = [
  { id: 'hall', name: 'Hallway telephone', kind: 'landline', capabilities: ['calls'] },
  { id: 'old', name: 'Old mobile', kind: 'mobile', capabilities: ['calls', 'texts'] },
  { id: 'smart', name: 'Smartphone', kind: 'smartphone', capabilities: ['calls', 'texts', 'internet', 'apps'] },
];
const holding = (deviceId?: string, condition = 80): Sim => ({ state: { ...(deviceId ? { phone: { deviceId, condition, boughtDay: 0, notifications: [] } } : {}) }, content: { devices: [{ devices: DEVICES }] } }) as unknown as Sim;
const ALL = new Set(['people', 'family', 'world', 'social', 'market', 'desk', 'map', 'health', 'shop']);

describe('the phone in your pocket', () => {
  it('is not there for somebody without one, with only a hall telephone, or with a dead one', () => {
    expect(pocketPhone(holding())).toBeUndefined();
    expect(pocketPhone(holding('hall'))).toBeUndefined();
    expect(pocketPhone(holding('smart', 0))).toBeUndefined();
  });
  it('opens only what that phone could do', () => {
    expect(pocketPages(pocketPhone(holding('old'))!, ALL)).toEqual(['people']);
    expect(pocketPages(pocketPhone(holding('smart'))!, ALL)).toContain('desk');
  });
  it('never opens a page this life has not reached', () => {
    expect(pocketPages(pocketPhone(holding('smart'))!, new Set(['people', 'world']))).toEqual(['people', 'world']);
  });
});
