import { describe, expect, it } from 'vitest';
import { loadContentDir } from './loader';

const content = loadContentDir('content');

describe('health condition pack', () => {
  it('has at least fifty injuries and twenty illnesses with care, timing and lasting-impact fields', () => {
    const pack = content.healthConditions.find((item) => item.id === 'common_health_1945_present');
    expect(pack).toBeDefined();
    expect(pack!.injuries.length).toBeGreaterThanOrEqual(50);
    expect(pack!.illnesses.length).toBeGreaterThanOrEqual(20);
    for (const condition of [...pack!.injuries, ...pack!.illnesses]) {
      expect(condition.treatment.length).toBeGreaterThan(4);
      expect(condition.severity).toBeGreaterThanOrEqual(1);
      expect(condition.severity).toBeLessThanOrEqual(5);
      expect(condition.sourceIds.length).toBeGreaterThan(0);
      if (condition.course === 'chronic' || condition.recoveryDays === null) expect(condition.course).not.toBe('acute');
      else expect(condition.recoveryDays).toBeGreaterThan(0);
    }
  });

  it('does not expose a modern illness before its first year', () => {
    const pack = content.healthConditions.find((item) => item.id === 'common_health_1945_present')!;
    expect(pack.illnesses.find((condition) => condition.id === 'covid_19')?.firstYear).toBe(2019);
    expect(pack.illnesses.find((condition) => condition.id === 'long_covid')?.firstYear).toBe(2020);
  });
});
