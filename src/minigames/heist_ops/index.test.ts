import { describe, expect, it } from 'vitest';
import heistOps from './index';

describe('heist module entry', () => {
  it('registers the module and archetype', () => {
    expect(heistOps.id).toBe('heist_ops');
    expect(heistOps.archetype).toBe('heist_ops');
    expect(typeof heistOps.mount).toBe('function');
    expect(typeof heistOps.autoResolve).toBe('function');
  });
});
