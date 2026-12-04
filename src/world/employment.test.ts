import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { dayFromYmd } from '../engine/calendar';
import { Economy } from './economy';
import { assessJobOffer, assessUniversityAdmission, degreeCareerMultiplier, jobMarketAt, universityAdmissionAt, universityCoursesAt, weeklySalaryEstimate } from './employment';

const content = loadContentDir('content');
const economy = new Economy(content.economics);

describe('era-aware admissions and job-market rules', () => {
  it('selects UK entry requirements for the school system in force at the time', () => {
    const uk = content.education.find((pack) => pack.country === 'UK')!;
    const oldThreshold = universityCoursesAt(content.education, 'UK', 1948).find((course) => course.id === 'engineering')!;
    const modernThreshold = universityCoursesAt(content.education, 'UK', 2020).find((course) => course.id === 'engineering')!;
    expect(assessUniversityAdmission(oldThreshold, 1948, { intelligence: 70, schoolCertificatePasses: 6 }).eligible).toBe(true);
    expect(assessUniversityAdmission(modernThreshold, 2020, { intelligence: 70, gcsePasses: 5, aLevelPoints: 10 }).eligible).toBe(false);
    expect(assessUniversityAdmission(modernThreshold, 2020, { intelligence: 70, gcsePasses: 6, aLevelPoints: 10 }).eligible).toBe(true);
    expect(degreeCareerMultiplier([uk], 'UK', 2020, 'engineering', 'factory_worker')).toBe(1.2);
  });

  it('uses date-scaled US admissions and salaries while applying record screening by sector', () => {
    const usCourse = universityCoursesAt(content.education, 'US', 2020).find((course) => course.id === 'engineering')!;
    expect(assessUniversityAdmission(usCourse, 2020, { intelligence: 70, gpaHundredths: 299 }).eligible).toBe(false);
    expect(assessUniversityAdmission(usCourse, 2020, { intelligence: 70, gpaHundredths: 300 }).eligible).toBe(true);
    expect(universityAdmissionAt(content.education, 'US', 'engineering', 2020, { intelligence: 70, gpaHundredths: 300 }).finance?.aidPrograms).toContain('pell_grants');

    const usJobs = content.worldRules;
    expect(jobMarketAt(usJobs, 'US', 'nurse', 1950)?.era.vetting.recordCheck).toBe('basic');
    expect(jobMarketAt(usJobs, 'US', 'nurse', 2020)?.era.vetting.recordCheck).toBe('licensed_profession');
    const earlier = weeklySalaryEstimate(usJobs, economy, 'US', 'nurse', 'entry', 1950, dayFromYmd(1950, 6, 1))!;
    const modern = weeklySalaryEstimate(usJobs, economy, 'US', 'nurse', 'entry', 2020, dayFromYmd(2020, 6, 1))!;
    expect(earlier.units).toBeGreaterThan(0n);
    expect(modern.units).toBeGreaterThan(earlier.units);
    expect(assessJobOffer(usJobs, 'US', 'nurse', 'entry', 2020, 0, 1, 'unspent').hiringChanceBp).toBe(2000);
    expect(assessJobOffer(usJobs, 'US', 'shop_assistant', 'entry', 2020, 0, 0, 'unspent').hiringChanceBp).toBeGreaterThan(2000);
  });

  it('gates senior and specialist roles on experience and qualifications', () => {
    const packs = content.worldRules;
    expect(assessJobOffer(packs, 'UK', 'teacher', 'senior', 2020, 4, 3, 'none').eligible).toBe(false);
    expect(assessJobOffer(packs, 'UK', 'teacher', 'senior', 2020, 8, 3, 'none').eligible).toBe(true);
    expect(assessJobOffer(packs, 'UK', 'teacher', 'executiveSpecialist', 2020, 14, 1, 'none').eligible).toBe(false);
  });
});
