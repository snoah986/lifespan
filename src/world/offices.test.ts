import { describe, expect, it } from 'vitest';
import { holderOn, primeMinisterOn } from './offices';
import type { OfficeHoldersPack } from './historyTypes';

const pack: OfficeHoldersPack = {
  kind: 'office_holders',
  id: 'test_pms',
  office: 'uk_prime_minister',
  holders: [
    { name: 'Clement Attlee', party: 'Labour', from: '1945-07-26', to: '1951-10-26', anchor: 'uk_pm_1945', sources: [{ title: 'Test pack' }], confidence: 'high' },
    { name: 'Winston Churchill', party: 'Conservative', from: '1951-10-26', to: '1955-04-05', anchor: 'uk_pm_1951', sources: [{ title: 'Test pack' }], confidence: 'high' },
    { name: 'Keir Starmer', party: 'Labour', from: '2024-07-05', anchor: 'uk_pm_2024', sources: [{ title: 'Test pack' }], confidence: 'high' },
  ],
};

describe('office holders', () => {
  it('finds the holder whose term contains the date, with from inclusive and to exclusive', () => {
    expect(primeMinisterOn([pack], '1945-07-25')).toBeUndefined();
    expect(primeMinisterOn([pack], '1945-07-26')?.name).toBe('Clement Attlee');
    expect(primeMinisterOn([pack], '1951-10-25')?.name).toBe('Clement Attlee');
    expect(primeMinisterOn([pack], '1951-10-26')?.name).toBe('Winston Churchill');
  });

  it('covers partial dates and an incumbent with no end date', () => {
    expect(primeMinisterOn([pack], '1953')?.name).toBe('Winston Churchill');
    expect(primeMinisterOn([pack], '2030-01-01')?.name).toBe('Keir Starmer');
  });

  it('ignores other offices and unknown dates before the first term', () => {
    expect(holderOn([pack], 'us_president', '1950-01-01')).toBeUndefined();
    expect(primeMinisterOn([pack], '1939-01-01')).toBeUndefined();
    expect(primeMinisterOn([], '1950-01-01')).toBeUndefined();
  });
});
