/**
 * The job market: real vacancies with real requirements. Every career in the era is listed at the highest rung the
 * player could apply for, with what the employer asks — the qualification, the education route (pipelines.ts),
 * years of relevant experience, a skill bar on the job's own (visible) attributes, a criminal-record check — the
 * weekly pay and the odds of an offer. One application a month; the roll is on the events stream.
 *
 * Experience is months worked in each career (Player.experience, accrued by monthlyWork). It gates senior vacancies
 * and promotions alike: two years for the middle rung, six for the top. A good degree or internships (careerDoor's
 * start level) count as the experience for the middle rung.
 */
import { referenceOdds } from './workLife';
import { lookPenalty } from './ordinary/look';
import { athleteJobIsFootball, footballBarsJobs } from './footballPay';
import { roomFor } from './week';
import { yearOfDay } from '../engine/calendar';
import { kilometresBetween, seedOf } from '../world/places';
import { addCorrespondence, correspondenceKind } from '../engine/desk';
import { log } from '../engine/events';
import { multiply, type Money } from '../engine/money';
import { RECORD_BARRED, careerDoor } from '../engine/pipelines';
import { minimumAge } from '../engine/ageRules';
import { clamp, payFor, playerAge, type Sim } from '../engine/sim';
import { CAREERS, careerById, careerShiftStartMinute, type CareerDef } from '../data/careers';
import { pathOccupied } from '../paths/paths';
import { credentialCareerAccess } from '../world/migration';
import { macroState } from '../world/cycles';
import { recordBarrierBp, jobMarketAt, type JobTier } from '../world/employment';
import { LEVEL_EXPERIENCE_YEARS, retirementAge, startJob } from './career';
import { byRegion, justiceJurisdictionOf, neighbourhoodsOf, type Region } from '../world/countries';
import { recordSpentNow } from './youthJustice';
import { journeyTo, type JourneyOption } from './city/journey';
import { regionTownIn } from '../world/regionTowns';
import { weeks } from './ordinary/kit';

export { LEVEL_EXPERIENCE_YEARS };
/** Average of the job's attributes (1–20) an employer looks for at each rung. */
export const LEVEL_SKILL_BAR = [7, 10, 13] as const;
/** Days between applications. */
export const APPLICATION_GAP_DAYS = 28;

export interface VacancyRequirement {
  label: string;
  detail: string;
  met: boolean;
  /** Hard requirements close the vacancy; soft ones move the odds. */
  hard: boolean;
}

export interface Vacancy {
  career: CareerDef;
  level: 0 | 1 | 2;
  title: string;
  pay: Money;
  requirements: VacancyRequirement[];
  /** Chance of an offer, 0–1 (0 when a hard requirement is unmet). */
  odds: number;
  eligible: boolean;
  /** The player already holds this job. */
  current: boolean;
  /** Relevant experience, in years (one decimal). */
  experienceYears: number;
  /** Where this vacancy is based. The same seeded rule is used by the city commute after hiring. */
  workplace: string;
  /** This listing is in the town where the character lives. */
  localToHome: boolean;
  /** Stable UI key: one career may have both a local and a city listing. */
  listingId: string;
  /** Approximate road distance from home, not a straight-line measurement. */
  distanceKm: number;
  /** Typical local shift start, in minutes after midnight. */
  shiftStartMinute: number;
  /** Travel choices and one-way times calculated by the shared city journey system. */
  commuteOptions: JourneyOption[];
}

export interface JobMarketView {
  /** Undefined when the player may apply; otherwise why not. */
  closedReason?: string;
  /** Days until the next application can go in (0 = now). */
  waitDays: number;
  vacancies: Vacancy[];
}

export function experienceMonths(sim: Sim, careerId: string): number {
  return sim.state.player.experience?.[careerId] ?? 0;
}

const qualificationName = (sim: Sim, level: number): string => schoolLevelName(sim.state.region, yearOfDay(sim.state.day), level);

/** The job-market preview uses the exact key the city journey uses once this post is accepted. */
function vacancyWorkplace(sim: Sim, careerId: string): string {
  const s = sim.state;
  const districts = Object.values(neighbourhoodsOf(s.city, yearOfDay(s.day))).flat();
  if (!districts.length) return s.player.neighbourhood;
  return districts[seedOf(`${s.city}:${careerId}:${s.day}`) % districts.length]!;
}

const CAREERS_BY_LOCAL_WORK: Readonly<Record<string, readonly string[]>> = {
  'rail and freight': ['train_driver', 'lorry_driver', 'postal_worker', 'docker', 'refuse_collector'],
  warehousing: ['warehouse_worker', 'lorry_driver', 'postal_worker', 'factory_worker'],
  retail: ['shop_assistant', 'bank_teller', 'waiter', 'bartender'],
  'light manufacturing': ['factory_worker', 'mechanic', 'engineer', 'electrician'],
  'health and care': ['nurse', 'care_worker', 'doctor', 'paramedic', 'midwife', 'pharmacist'],
  'office work': ['office_clerk', 'accountant', 'bank_teller', 'call_centre', 'it_support', 'analyst'],
  'vehicle and engineering work': ['mechanic', 'engineer', 'electrician', 'factory_worker', 'builder'],
  'airport services': ['airline_pilot', 'cabin_crew', 'cleaner', 'security_guard', 'taxi_driver', 'courier'],
};

function localCareers(town: NonNullable<ReturnType<typeof regionTownIn>>): Set<string> {
  return new Set(town.localWork.flatMap((field) => CAREERS_BY_LOCAL_WORK[field] ?? []));
}

/** Cross-town train times and fares are estimates from the town pack; map routes remain owned by the city team. */
function vacancyCommute(sim: Sim, workplace: string): { distanceKm: number; options: JourneyOption[] } {
  const s = sim.state;
  const town = regionTownIn(s.city, s.player.neighbourhood);
  if (!town) {
    const direct = kilometresBetween(s.city, s.player.neighbourhood, workplace);
    return { distanceKm: Math.round((s.player.neighbourhood === workplace ? 0.9 : direct * 1.3) * 10) / 10, options: journeyTo(sim, workplace) };
  }
  if (workplace === town.name) return { distanceKm: 0.9, options: journeyTo(sim, workplace) };

  const cityDistricts = Object.values(neighbourhoodsOf(s.city, yearOfDay(s.day))).flat();
  if (!cityDistricts.includes(workplace)) return { distanceKm: 8, options: journeyTo(sim, workplace) };
  const cityLegKm = kilometresBetween(s.city, 'Bermondsey', workplace);
  const centralLegMinutes = Math.max(6, Math.round(cityLegKm * 2.5));
  const distanceKm = Math.round((town.centralMinutes * 0.62 + cityLegKm) * 10) / 10;
  const trainMinutes = town.centralMinutes + centralLegMinutes;
  // Town data stores a weekly return fare; a JourneyOption is shown per one-way trip.
  const trainFare = weeks(sim, town.weeklyFareShareBp / 20_000);
  const options: JourneyOption[] = [{
    mode: 'train', label: 'Train', minutes: trainMinutes, fare: trainFare,
    risk: trainMinutes > 60 ? 'A bad morning now and then.' : 'You would nearly always be on time.', tiring: trainMinutes > 50,
  }];
  const carAccess = journeyTo(sim, town.name).find((option) => option.mode === 'car');
  if (carAccess) options.push({
    mode: 'car', label: 'Drive', minutes: Math.round(town.centralMinutes * 1.45 + centralLegMinutes),
    fare: weeks(sim, 0.0003 * distanceKm), risk: 'Traffic can make this a bad morning.', tiring: true,
    ...(carAccess.reason ? { reason: carAccess.reason } : {}),
  });
  return { distanceKm, options };
}

function atWorkplace(sim: Sim, vacancy: Vacancy, workplace: string, localToHome: boolean): Vacancy {
  const commute = vacancyCommute(sim, workplace);
  return { ...vacancy, workplace, localToHome, listingId: `${vacancy.career.id}:${workplace}`, distanceKm: commute.distanceKm, commuteOptions: commute.options };
}

/** What a level of schooling was called there and then. */
export function schoolLevelName(region: Region, year: number, level: number): string {
  if (level <= 0) return 'None';
  if (level === 1) return byRegion(region, { us: 'High school credits', uk: year < 1988 ? 'O-levels' : 'GCSEs', de: 'Mittlere Reife' });
  if (level === 2) return byRegion(region, { us: 'High school diploma', uk: 'A-levels', de: 'Abitur' });
  return byRegion(region, { us: "Bachelor's degree", uk: 'A degree', de: 'A degree' });
}

function recordCheckName(sim: Sim): string {
  if (sim.state.region === 'us') return 'Background check';
  // The Federal Central Register Act's certificate of conduct, from 1 Jan 1972 (content/justice/de_justice_system.json).
  if (sim.state.region === 'de') return 'Certificate of conduct (Führungszeugnis)';
  const year = yearOfDay(sim.state.day);
  return year >= 2013 ? 'DBS check' : year >= 2002 ? 'CRB check' : 'Criminal record check';
}

function skillOf(sim: Sim, c: CareerDef): number {
  const a = sim.state.player.attributes;
  return c.attributes.reduce((t, id) => t + (a[id] ?? 10), 0) / Math.max(1, c.attributes.length);
}

/** One vacancy: career c at rung `level`, assessed for the player now. */
export function assessVacancy(sim: Sim, c: CareerDef, level: 0 | 1 | 2, workplaceOverride?: string, localToHome = false): Vacancy {
  const s = sim.state;
  const p = s.player;
  const door = careerDoor(sim, c);
  const reqs: VacancyRequirement[] = [];
  const age = playerAge(sim);
  if (age < c.minAge) reqs.push({ label: 'Minimum age', detail: `${c.minAge}`, met: false, hard: true });
  if (p.education.stage !== 'finished') reqs.push({ label: 'Education', detail: 'Finish school first', met: false, hard: true });
  reqs.push({ label: 'Qualification', detail: qualificationName(sim, c.qualification), met: p.education.level >= c.qualification, hard: true });
  if (c.opens) reqs.push({ label: 'Route in', detail: door.reasons.join('; '), met: door.open, hard: true });
  const months = experienceMonths(sim, c.id);
  const years = Math.round((months / 12) * 10) / 10;
  const tier: JobTier = level === 0 ? 'entry' : level === 1 ? 'mid' : 'senior';
  const profile = jobMarketAt(sim.content.worldRules, s.country, c.id, yearOfDay(s.day));
  const needYears = Math.max(level <= door.startLevel ? 0 : LEVEL_EXPERIENCE_YEARS[level], profile?.era.tiers[tier].minimumExperienceYears ?? 0);
  const minQualification = profile?.era.tiers[tier].minimumQualificationLevel;
  if (minQualification !== undefined && p.education.level < minQualification) reqs.push({ label: 'Historical qualification', detail: `${qualificationName(sim, minQualification)} required`, met: false, hard: true });
  if (needYears > 0 || level > 0) {
    reqs.push({ label: 'Experience', detail: needYears ? `${needYears} years in the trade · you have ${years}` : door.reasons.at(-1) ?? 'None asked', met: years >= needYears, hard: true });
  }
  const skill = skillOf(sim, c);
  const bar = LEVEL_SKILL_BAR[level];
  reqs.push({ label: 'Skills', detail: skill >= bar ? 'Good enough' : bar - skill > 3 ? 'Well short of what they want' : 'A little short of what they want', met: skill >= bar, hard: false });
  const record = p.flags.includes('criminal_record');
  const convictions = (s.justiceLedger ?? []).filter((item) => item.perpetratorIds.includes(p.id) && ['convicted', 'paroled'].includes(item.status));
  const recordSpent = record && convictions.length > 0 && convictions.every((item) => recordSpentNow(sim, item));
  const recordStatus = record ? (recordSpent ? 'spent' : 'unspent') : 'none';
  const barrier = recordBarrierBp(sim.content.worldRules, s.country, c.id, yearOfDay(s.day), recordStatus);
  const barred = RECORD_BARRED.has(c.id);
  reqs.push({
    label: barred ? `Enhanced ${recordCheckName(sim)}` : recordCheckName(sim),
    detail: record ? (recordSpent ? 'Spent under the current rehabilitation period' : barred ? 'An unspent conviction closes this profession' : 'A conviction must be declared') : 'Clear',
    met: !record || recordSpent,
    hard: barred && record && !recordSpent,
  });
  const seen = lookPenalty(sim, c.id);
  if (seen >= 0.05) reqs.push({ label: 'Appearance', detail: seen >= 0.3 ? 'They will look at you, and then at the door' : 'They will notice', met: false, hard: false });
  const access = credentialCareerAccess(sim, c.id);
  if (!access.allowed) reqs.push({ label: 'Recognised credentials', detail: access.reason ?? 'Not recognised here', met: false, hard: true });

  const current = p.job?.careerId === c.id && p.job.level === level;
  let odds = 0;
  if (!reqs.some((r) => r.hard && !r.met)) {
    odds = 0.55 + 0.05 * (skill - bar) - 0.08 * level + 0.03 * Math.min(4, Math.max(0, years - needYears));
    if (c.opens && door.open) odds += 0.1;
    if (p.job?.careerId === c.id) odds += 0.08; // known to the trade
    odds += referenceOdds(s);
    odds -= barrier.barrierBp / 10_000;
    if (barrier.reviewRequired && record && !recordSpent) odds -= 0.05;
    odds *= 1 + s.policyModifiers.employmentAccessBp / 10_000;
    const cycle = macroState(s).cycle;
    odds *= cycle === 'crash' ? 0.62 : cycle === 'recession' ? 0.8 : cycle === 'boom' ? 1.12 : cycle === 'wartime' ? 1.06 : 1;
    odds = clamp(odds - seen, 0.05, 0.92);
  }
  const pay = payFor(sim, c.id, level);
  const workplace = workplaceOverride ?? vacancyWorkplace(sim, c.id);
  const commute = vacancyCommute(sim, workplace);
  return {
    career: c, level, title: c.titles[level], pay, requirements: reqs, odds, eligible: odds > 0 && !current, current,
    experienceYears: years, workplace, localToHome, listingId: `${c.id}:${workplace}`, distanceKm: commute.distanceKm,
    shiftStartMinute: careerShiftStartMinute(c.id), commuteOptions: commute.options,
  };
}

function marketClosed(sim: Sim): string | undefined {
  const p = sim.state.player;
  if (sim.state.ended) return 'The story is over.';
  if (p.retired) return 'You are retired.';
  const football = footballBarsJobs(sim.state);
  if (football) return football;
  if (pathOccupied(sim)) return 'Your other life takes all your time.';
  if (p.education.stage !== 'finished') return 'Finish your education first.';
  const age = playerAge(sim);
  if (age < minimumAge(sim, 'jobs')) return 'Too young to work.';
  if (age >= retirementAge(sim)) return 'Past retirement age.';
  return roomFor(sim, 'job');
}

/** Every career in the era, listed at the highest rung the player could apply for (or its entry rung if none). */
export function jobMarket(sim: Sim): JobMarketView {
  if (sim.state.sport?.isMainCareer) return { closedReason: `${sim.state.sport.sportId.replace(/_/g, ' ')} is your main job now. Sport decisions are on the Sport page.`, waitDays: 0, vacancies: [] };
  const s = sim.state;
  const year = yearOfDay(s.day);
  const last = s.eventHistory.job_application?.at(-1);
  const waitDays = last === undefined ? 0 : Math.max(0, last + APPLICATION_GAP_DAYS - s.day);
  const vacancies: Vacancy[] = [];
  for (const c of CAREERS) {
    if (c.id === 'athlete' && athleteJobIsFootball(sim.state)) continue;
    if ((c.years?.from !== undefined && year < c.years.from) || (c.years?.to !== undefined && year > c.years.to)) continue;
    const rungs = ([2, 1, 0] as const).map((l) => assessVacancy(sim, c, l));
    const own = s.player.job?.careerId === c.id ? s.player.job.level : -1;
    // The best rung open to you above your own; otherwise the entry rung (shown with what it needs).
    const pick = rungs.find((v) => v.odds > 0 && v.level > own) ?? rungs.find((v) => v.level === Math.min(2, own + 1)) ?? rungs[2]!;
    vacancies.push(pick);
    const town = regionTownIn(s.city, s.player.neighbourhood);
    if (town && localCareers(town).has(c.id)) vacancies.push(assessVacancy(sim, c, pick.level, town.name, true));
  }
  vacancies.sort((a, b) => Number(b.eligible) - Number(a.eligible) || Number(b.localToHome) - Number(a.localToHome) || b.odds - a.odds || a.career.id.localeCompare(b.career.id));
  return { closedReason: marketClosed(sim), waitDays, vacancies };
}

/** Apply for a vacancy. Returns the outcome line, or undefined if the application can't be made now. */
export function applyForJob(sim: Sim, careerId: string, level: 0 | 1 | 2, workplace?: string): string | undefined {
  const s = sim.state;
  const c = careerById(careerId);
  const market = jobMarket(sim);
  if (!c || market.closedReason || market.waitDays > 0) return undefined;
  const v = assessVacancy(sim, c, level);
  if (!v.eligible) return undefined;
  const town = workplace ? regionTownIn(s.city, workplace) : undefined;
  if (workplace && town && !localCareers(town).has(careerId)) return undefined;
  if (workplace && !town && workplace !== vacancyWorkplace(sim, careerId)) return undefined;
  (s.eventHistory.job_application ??= []).push(s.day);
  const region = s.region;
  const sender = byRegion(region, { us: 'Human Resources', uk: yearOfDay(s.day) < 1990 ? 'Personnel department' : 'HR department', de: 'Personalabteilung' });
  if (!sim.rng.events.chance(v.odds)) {
    addCorrespondence(sim, { kind: correspondenceKind(sim), sender, subject: `Your application: ${v.title}`, body: 'Thank you for your interest. On this occasion we will not be taking your application further.' });
    return `No offer for the ${v.title.toLowerCase()} post. You can try again next month.`;
  }
  const job = s.player.job;
  if (job && job.careerId === careerId) {
    // Moving up your own trade with a new employer: same career, the higher rung.
    job.level = level;
    job.levelSince = s.day;
    if (workplace) job.workplace = workplace;
    log(sim, { kind: 'milestone', title: 'New post', text: `Took a post as ${v.title.toLowerCase()}.`, significance: 3 });
    addCorrespondence(sim, { kind: correspondenceKind(sim, 'job_notice'), sender, subject: 'Appointment confirmed', body: `Your appointment as ${v.title.toLowerCase()} is confirmed.` });
    return `Offer accepted: ${v.title}.`;
  }
  const text = startJob(sim, careerId, level, workplace);
  return `Offer accepted: ${v.title}. ${text}`;
}
