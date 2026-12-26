import type { Day } from '../engine/calendar';
import { multiply, type Money } from '../engine/money';
import type { City, Country, EducationPack, WorldRulesPack } from './historyTypes';
import type { Economy } from './economy';
import { educationFinanceAt } from './historicalRuntime';
import { sectorSeedAt } from './worldPacks';
import type { SectorSeedsPack } from '../contracts/worldPacks';
import { ECONOMY_SECTORS, type EconomySector } from '../contracts/economy';

export type UniversityCourse = NonNullable<EducationPack['courses']>[number];
export type JobTier = 'entry' | 'mid' | 'senior' | 'executiveSpecialist';
type JobMarketProfile = NonNullable<WorldRulesPack['jobMarkets']>[number];

const CAREER_SECTORS: Readonly<Record<string, EconomySector>> = {
  factory_worker: 'manufacturing', shop_assistant: 'retail', office_clerk: 'public', bus_driver: 'transport',
  nurse: 'health', teacher: 'public', doctor: 'health', engineer: 'construction', analyst: 'finance',
  programmer: 'tech', journalist: 'media', producer: 'media', electrician: 'construction', mechanic: 'manufacturing',
  estate_agent: 'property', chef: 'hospitality', security_guard: 'public', accountant: 'finance',
};

/** City-sector growth moves vacancy odds; an absent city pack leaves the existing national market untouched. */
export function sectorHiringMultiplier(packs: readonly SectorSeedsPack[], city: City, career: string, year: number): number {
  const sector = CAREER_SECTORS[career];
  if (!sector) return 1;
  const current = sectorSeedAt(packs, city, sector, year);
  const base = sectorSeedAt(packs, city, sector, 1945);
  if (!current || !base || base.jobsShareBp <= 0) return 1;
  return Math.max(0.62, Math.min(1.42, 0.72 + 0.28 * current.jobsShareBp / base.jobsShareBp));
}

export function sectorPayMultiplier(packs: readonly SectorSeedsPack[], city: City, career: string, year: number): number {
  const sector = CAREER_SECTORS[career];
  if (!sector) return 1;
  const current = sectorSeedAt(packs, city, sector, year);
  if (current?.wageBp === undefined) return 1;
  const peers = ECONOMY_SECTORS.map((key) => sectorSeedAt(packs, city, key, year)?.wageBp).filter((value): value is number => value !== undefined);
  if (!peers.length) return 1;
  const average = peers.reduce((sum, value) => sum + value, 0) / peers.length;
  return Math.max(0.78, Math.min(1.35, current.wageBp / average));
}

export interface AdmissionEvidence {
  intelligence: number;
  schoolCertificatePasses?: number;
  oLevelPasses?: number;
  gcsePasses?: number;
  aLevelPoints?: number;
  gpaHundredths?: number;
}

/** Courses currently admitting under the historically appropriate threshold profile. */
export function universityCoursesAt(packs: readonly EducationPack[], country: Country, year: number): UniversityCourse[] {
  return (packs.find((pack) => pack.country === country)?.courses ?? []).filter((course) =>
    course.entryThresholds.some((rule) => rule.fromYear <= year && (rule.toYear === undefined || year <= rule.toYear)),
  );
}

export function assessUniversityAdmission(course: UniversityCourse, year: number, evidence: AdmissionEvidence): { eligible: boolean; missing: string[] } {
  const rule = course.entryThresholds.find((candidate) => candidate.fromYear <= year && (candidate.toYear === undefined || year <= candidate.toYear));
  if (!rule) return { eligible: false, missing: ['No admissions profile for this year'] };
  const missing: string[] = [];
  if (evidence.intelligence < rule.minimumIntelligence) missing.push('intelligence threshold');
  if (rule.minimumSchoolCertificatePasses !== undefined && (evidence.schoolCertificatePasses ?? 0) < rule.minimumSchoolCertificatePasses) missing.push('school certificate passes');
  if (rule.minimumOLevelPasses !== undefined && (evidence.oLevelPasses ?? 0) < rule.minimumOLevelPasses) missing.push('O-level passes');
  if (rule.minimumGCSEPasses !== undefined && (evidence.gcsePasses ?? 0) < rule.minimumGCSEPasses) missing.push('GCSE passes');
  if (rule.minimumALevelPoints !== undefined && (evidence.aLevelPoints ?? 0) < rule.minimumALevelPoints) missing.push('A-level points');
  if (rule.minimumGpaHundredths !== undefined && (evidence.gpaHundredths ?? 0) < rule.minimumGpaHundredths) missing.push('GPA');
  return { eligible: missing.length === 0, missing };
}

/** Admission result and the dated fee/grant/loan profile that applies to the applicant's country and year. */
export function universityAdmissionAt(packs: readonly EducationPack[], country: Country, courseId: string, year: number, evidence: AdmissionEvidence) {
  const course = universityCoursesAt(packs, country, year).find((candidate) => candidate.id === courseId);
  const finance = educationFinanceAt(packs, country, year);
  if (!course) return { course: undefined, finance, eligible: false, missing: ['No course admissions profile for this year'] };
  return { course, finance, ...assessUniversityAdmission(course, year, evidence) };
}

/** Degree lift used when mapping a completed course into an existing career track. */
export function degreeCareerMultiplier(packs: readonly EducationPack[], country: Country, year: number, courseId: string, careerId: string): number {
  const course = universityCoursesAt(packs, country, year).find((candidate) => candidate.id === courseId);
  return course?.careerMultipliers.find((entry) => entry.career === careerId)?.multiplier ?? 1;
}

export function jobMarketAt(packs: readonly WorldRulesPack[], country: Country, career: string, year: number) {
  for (const profile of packs.flatMap((pack) => pack.jobMarkets ?? [])) {
    if (profile.country !== country || profile.career !== career) continue;
    const era = profile.eras.find((candidate) => candidate.fromYear <= year && (candidate.toYear === undefined || year <= candidate.toYear));
    if (era) return { profile, era };
  }
  return undefined;
}

export function weeklySalaryEstimate(packs: readonly WorldRulesPack[], economy: Economy, country: Country, career: string, tier: JobTier, year: number, date: Day): Money | undefined {
  const market = jobMarketAt(packs, country, career, year);
  if (!market) return undefined;
  return multiply(economy.averageWeeklyEarnings(country, date), market.era.tiers[tier].salaryMultiplier);
}

/** ASSUMED for a trade the dated profiles do not describe: roughly what a factory or a shop makes of a record. */
const PLAIN_BARRIER = { unspent: 2_500, spent: 800 } as const;

/**
 * How much a record costs an applicant here. The dated profiles stop at the last recorded year and leave some trades and
 * countries out; the nearest profile then speaks for them, so no gap in the pack reads as "nobody will have you".
 */
export function recordBarrierBp(packs: readonly WorldRulesPack[], country: Country, career: string, year: number, record: 'none' | 'spent' | 'unspent'): { barrierBp: number; reviewRequired: boolean } {
  if (record === 'none') return { barrierBp: 0, reviewRequired: false };
  const dated = jobMarketAt(packs, country, career, year)?.era;
  const last = dated ?? packs.flatMap((pack) => pack.jobMarkets ?? []).filter((x) => x.country === country && x.career === career)
    .flatMap((x) => x.eras).filter((era) => era.fromYear <= year).sort((a, b) => b.fromYear - a.fromYear)[0];
  if (!last) return { barrierBp: PLAIN_BARRIER[record], reviewRequired: record === 'unspent' };
  const { vetting } = last;
  return { barrierBp: vetting.recordCheck === 'none' ? 0 : record === 'unspent' ? vetting.unspentRecordBarrierBp : vetting.spentRecordBarrierBp, reviewRequired: vetting.reviewRequired };
}

/** Qualification, experience and record checks shape hiring odds, without making a conviction a universal ban. */
export function assessJobOffer(
  packs: readonly WorldRulesPack[],
  country: Country,
  career: string,
  tier: JobTier,
  year: number,
  experienceYears: number,
  qualificationLevel: number,
  record: 'none' | 'spent' | 'unspent',
): { eligible: boolean; hiringChanceBp: number; reviewRequired: boolean; reason?: string } {
  const market = jobMarketAt(packs, country, career, year);
  if (!market) return { eligible: false, hiringChanceBp: 0, reviewRequired: false, reason: 'No dated job-market profile is available.' };
  const requirements = market.era.tiers[tier];
  if (experienceYears < requirements.minimumExperienceYears) return { eligible: false, hiringChanceBp: 0, reviewRequired: market.era.vetting.reviewRequired, reason: 'Experience requirement not met.' };
  if (qualificationLevel < requirements.minimumQualificationLevel) return { eligible: false, hiringChanceBp: 0, reviewRequired: market.era.vetting.reviewRequired, reason: 'Qualification requirement not met.' };
  const barrier = market.era.vetting.recordCheck === 'none' ? 0
    : record === 'unspent' ? market.era.vetting.unspentRecordBarrierBp
      : record === 'spent' ? market.era.vetting.spentRecordBarrierBp : 0;
  return { eligible: true, hiringChanceBp: Math.max(0, 10_000 - barrier), reviewRequired: market.era.vetting.reviewRequired };
}
