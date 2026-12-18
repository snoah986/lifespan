import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { activeHistoricalLaws, educationFinanceAt, justiceRulesAt, mediaDistributionAt, mediaHooksBetween, mediaRegimesAt, sportsStageAt } from './historicalRuntime';

const content = loadContentDir('content');

describe('historical education, sport, justice, and media data', () => {
  it('keeps different UK and US school stages and tuition-support regimes distinct', () => {
    const uk = content.education.find((pack) => pack.country === 'UK')!;
    const us = content.education.find((pack) => pack.country === 'US')!;
    expect(uk.stages.map((stage) => stage.id)).toContain('sixth_form');
    expect(uk.stages.find((stage) => stage.id === 'secondary')!.credentials).toContain('gcse');
    expect(us.stages.map((stage) => stage.id)).toContain('community_college');
    expect(uk.finance.find((point) => point.year === 1998)!.tuitionFee.amount).toBe(100_000);
    expect(uk.finance.find((point) => point.year === 2012)!.tuitionFee.amount).toBe(900_000);
    expect(us.finance.find((point) => point.year === 1945)!.aidPrograms).toContain('gi_bill_veteran_education');
    expect(us.finance.some((point) => point.aidPrograms.includes('pell_grants'))).toBe(true);
    expect(uk.finance.at(-1)!.year).toBe(2026);
    expect(us.finance.at(-1)!.year).toBe(2026);
  });

  it('maps school and post-school credentials into existing career tracks', () => {
    expect(content.qualifications.find((pack) => pack.country === 'UK')!.mappings.some((map) => map.credential === 'btec_level_3')).toBe(true);
    expect(content.qualifications.find((pack) => pack.country === 'US')!.mappings.find((map) => map.credential === 'associate_degree')!.careers).toContain('nurse');
  });

  it('contains the requested sports, safeguarded progression stages, and injury/burnout parameters', () => {
    const ukSports = content.sportsPathways.find((pack) => pack.country === 'UK')!.sports;
    const usSports = content.sportsPathways.find((pack) => pack.country === 'US')!.sports;
    expect(ukSports.map((sport) => sport.id)).toEqual(expect.arrayContaining(['football', 'athletics', 'boxing', 'rugby']));
    expect(usSports.map((sport) => sport.id)).toEqual(expect.arrayContaining(['basketball', 'american_football', 'baseball', 'track']));
    for (const sport of [...ukSports, ...usSports]) {
      expect(sport.stages.at(-1)!.entryThreshold).toBe(sport.proContractThreshold);
      expect(sport.stages.some((stage) => stage.injuryRiskBp > 0 && stage.burnoutRiskBp > 0)).toBe(true);
    }
  });

  it('loads era-sensitive criminal-record and broadcasting regimes with supporting laws', () => {
    const justice = content.justice.flatMap((pack) => pack.systems);
    expect(justice.some((rule) => rule.id === 'uk_pace_1984' && rule.effects.warningAndCounselBp === 9000)).toBe(true);
    expect(justice.some((rule) => rule.id === 'uk_rehabilitation_offenders_1974' && rule.effects.recordSpentAfterMonths === 60)).toBe(true);
    expect(justice.some((rule) => rule.id === 'us_anti_drug_1986' && rule.effects.mandatoryMinimumMonths === 60)).toBe(true);
    expect(justice.some((rule) => rule.id === 'ny_clean_slate_2023' && rule.effects.recordSealingAvailable)).toBe(true);
    expect(content.mediaRules.flatMap((pack) => pack.regimes).some((rule) => rule.id === 'uk_pirate_radio_1964')).toBe(true);
    expect(content.mediaRules.flatMap((pack) => pack.regimes).some((rule) => rule.id === 'us_creator_platform_2009')).toBe(true);
    expect(content.mediaRules.flatMap((pack) => pack.timelineHooks).some((hook) => hook.id === 'uk_pirate_radio_peak')).toBe(true);
    expect(content.mediaRules.flatMap((pack) => pack.timelineHooks).some((hook) => hook.id === 'us_ftc_endorsement_guides')).toBe(true);
    expect(content.laws.has('uk_defamation_act_2013')).toBe(true);
    expect(content.laws.has('us_communications_amendments_payola_1960')).toBe(true);
  });

  it('resolves education funding, sport eligibility, laws, and media distribution by era', () => {
    const uk50 = educationFinanceAt(content.education, 'UK', 1955)!;
    const uk90 = educationFinanceAt(content.education, 'UK', 1998)!;
    const uk20 = educationFinanceAt(content.education, 'UK', 2020)!;
    expect(uk50.maintenanceGrantShareBp).toBe(8500);
    expect(uk90.tuitionFee.amount).toBe(100_000);
    expect(uk20.maintenanceGrantShareBp).toBe(0);
    expect(educationFinanceAt(content.education, 'US', 1950)!.aidPrograms).toContain('gi_bill_veteran_education');
    expect(educationFinanceAt(content.education, 'US', 2020)!.aidPrograms).toContain('pell_grants');

    const sports = sportsStageAt(content.sportsPathways, 'UK', 'football', 17, 95);
    expect(sports?.progression).toBe('professional_contract');
    expect(sportsStageAt(content.sportsPathways, 'UK', 'football', 17, 5)).toBeUndefined();

    const laws = content.laws.values();
    expect(activeHistoricalLaws(laws, 'US', '1967-01-01', 'us_federal')).not.toContain('us_fair_housing_act_1968');
    expect(activeHistoricalLaws(content.laws.values(), 'US', '1969-01-01', 'us_federal')).toContain('us_fair_housing_act_1968');
    expect(activeHistoricalLaws(content.laws.values(), 'UK', '2014-01-01', 'england_wales', { uk_defamation_act_2013: 'off' })).not.toContain('uk_defamation_act_2013');
    expect(activeHistoricalLaws(content.laws.values(), 'UK', '2014-01-01', 'england_wales', { uk_defamation_act_2013: 'on' })).toContain('uk_defamation_act_2013');

    const pirate = mediaDistributionAt(content.mediaRules, 'UK', 'radio', '1965-06-01', false)!;
    expect(pirate.regime.id).toBe('uk_pirate_radio_1964');
    expect(pirate.censored).toBe(true);
    expect(pirate.audienceReachBp).toBe(0);
    const online90 = mediaDistributionAt(content.mediaRules, 'US', 'internet', '1999-01-01')!;
    const creator20 = mediaDistributionAt(content.mediaRules, 'US', 'social_media', '2020-01-01')!;
    expect(online90.audienceReachBp).toBeLessThan(creator20.audienceReachBp);
    expect(creator20.disclosureRequired).toBe(true);
    expect(mediaRegimesAt(content.mediaRules, 'UK', '1952-01-01').some((rule) => rule.id === 'uk_public_broadcasting_1945')).toBe(true);
    expect(mediaHooksBetween(content.mediaRules, '1955-01-01', '1956-01-01').some((hook) => hook.id === 'uk_itv_launch')).toBe(true);
    // A country filter keeps another country's media news out of the feed.
    expect(mediaHooksBetween(content.mediaRules, '1955-01-01', '1956-01-01', 'US', content.laws).some((hook) => hook.id === 'uk_itv_launch')).toBe(false);
    expect(mediaHooksBetween(content.mediaRules, '1981-01-01', '1982-01-01', 'UK', content.laws).some((hook) => hook.id === 'us_mtv_video_era')).toBe(false);
    expect(mediaHooksBetween(content.mediaRules, '1981-01-01', '1982-01-01', 'US', content.laws).some((hook) => hook.id === 'us_mtv_video_era')).toBe(true);

    expect(justiceRulesAt(content.justice, 'UK', '1985-01-01', 'england_wales').some((rule) => rule.id === 'uk_pace_1984')).toBe(true);
    expect(justiceRulesAt(content.justice, 'UK', '1970-01-01', 'england_wales').some((rule) => rule.id === 'uk_rehabilitation_offenders_1974')).toBe(false);
  });
});
