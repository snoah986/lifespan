/**
 * University / college applications — the step between A-levels (or senior year) and matriculation.
 *
 * After good results the player opens an application window (UCCA before 1993, UCAS after; "college applications" in
 * New York). They pick up to three courses. Each shows its entry requirements — intelligence, school grades, the
 * qualification itself, clubs and sport, the criminal and school record — and the odds of an offer. Decisions arrive a
 * few weeks later. Once the window closes and every decision is in, an offers card asks which place to take; the
 * accepted course becomes the degree (it can no longer be changed in the School tab). Headless play is never stuck:
 * a window left untouched applies to the three likeliest courses itself.
 *
 * Funding is described by era: grants and free tuition in post-war Britain, fees and loans from 1998, £9,000 fees
 * from 2012; tuition and merit, athletic or need-based aid in the US. Rolls use the events stream only.
 */
import { statuteOf } from '../systems/statutes';
import { yearOfDay } from './calendar';
import { addCorrespondence, correspondenceKind } from './desk';
import { log, systemCard } from './events';
import { multiply } from './money';
import { addMoney, clamp, type Sim } from './sim';
import { CLUBS, MAJORS, SPORTS, academicScore, schooling } from './schooling';
import type { Card, UniversityApplication, UniversityApplications } from './state';
import { universityCoursesAt, assessUniversityAdmission } from '../world/employment';
import { educationFinanceAt } from '../world/historicalRuntime';
import { byRegion } from '../world/countries';

export const MAX_APPLICATIONS = 3;
/** Days the application window stays open, and how long a decision takes. */
const WINDOW_DAYS = 90;
const DECISION_DAYS = 28;

export interface CourseDef {
  /** A key of MAJORS: the degree this course leads to. */
  id: string;
  minIntelligence: number;
  /** Clubs whose record an admissions tutor would notice. */
  clubs: readonly string[];
  /** Courses (medicine, law, teaching) that check character: a conviction closes or nearly closes them. */
  recordCheck: 'strict' | 'serious' | 'ordinary';
  /** Extra competition for places (medicine is always oversubscribed). */
  competition: number;
}

export const COURSES: readonly CourseDef[] = [
  { id: 'law', minIntelligence: 13, clubs: ['debate', 'politics', 'reading'], recordCheck: 'serious', competition: 0.08 },
  { id: 'medicine', minIntelligence: 14, clubs: ['chess', 'reading'], recordCheck: 'strict', competition: 0.15 },
  { id: 'engineering', minIntelligence: 12, clubs: ['chess'], recordCheck: 'ordinary', competition: 0.03 },
  { id: 'business', minIntelligence: 11, clubs: ['debate', 'student_paper'], recordCheck: 'ordinary', competition: 0.03 },
  { id: 'stem', minIntelligence: 12, clubs: ['chess'], recordCheck: 'ordinary', competition: 0.02 },
  { id: 'politics', minIntelligence: 11, clubs: ['debate', 'reading', 'politics', 'student_paper'], recordCheck: 'ordinary', competition: 0.02 },
  { id: 'media', minIntelligence: 9, clubs: ['art', 'music', 'drama', 'film', 'student_paper'], recordCheck: 'ordinary', competition: 0.04 },
  { id: 'education', minIntelligence: 9, clubs: ['reading', 'drama'], recordCheck: 'strict', competition: 0 },
  { id: 'sports_science', minIntelligence: 9, clubs: [], recordCheck: 'ordinary', competition: 0 },
];

export interface Requirement {
  label: string;
  detail: string;
  met: boolean;
  /** A hard requirement closes the course; a soft one only moves the odds. */
  hard: boolean;
}

export interface CourseView {
  id: string;
  label: string;
  requirements: Requirement[];
  /** Chance of an offer, 0–1 (0 if a hard requirement is unmet). */
  odds: number;
  funding: string;
  application?: UniversityApplication;
  available: boolean;
  reason?: string;
}

export interface ApplicationsView {
  scheme: string;
  /** Whether new applications can still be sent. */
  open: boolean;
  deadline: number;
  used: number;
  max: number;
  courses: CourseView[];
  offers: UniversityApplication[];
  accepted?: string;
  /** Offers can be answered now (window closed or all choices used, and every decision in). */
  canAnswer: boolean;
}

function apps(sim: Sim): UniversityApplications | undefined {
  return sim.state.player.education.applications;
}

/** True while the player is between results and a decision about university. */
export function applying(sim: Sim): boolean {
  const a = apps(sim);
  return !!a && a.accepted === undefined && sim.state.player.education.stage === 'sixth_form';
}

export function schemeName(sim: Sim): string {
  if (sim.state.region === 'us') return 'College applications';
  // ZVS allocated restricted subjects from 1973; it became the Stiftung für Hochschulzulassung (hochschulstart.de) in 2010.
  if (sim.state.region === 'de') {
    const y = yearOfDay(sim.state.day);
    return y < 1973 ? 'University applications' : y < 2010 ? 'ZVS' : 'hochschulstart.de';
  }
  return yearOfDay(sim.state.day) < 1993 ? 'UCCA' : 'UCAS';
}

/** The era's bar for a place, on the academic scale: places expanded from ~5% of leavers in the 1960s to ~40% by 2000. */
function eraBar(year: number): number {
  return year < 1965 ? 12.5 : year < 1990 ? 11.5 : year < 2000 ? 10.5 : 9.5;
}

/**
 * German student finance from the DE education pack: lecture fees (Hörergeld) until 1970, the Honnef model from 1957,
 * BAföG from 1971 as a full grant, a full loan 1983–90, half grant and half loan since. No general tuition fees after
 * 1970 in Berlin.
 */
function germanFunding(dated: NonNullable<ReturnType<typeof educationFinanceAt>>): { kind: NonNullable<UniversityApplication['funding']>['kind']; label: string } {
  const feeMarks = Math.round(dated.tuitionFee.amount / 100);
  const fee = feeMarks > 0 ? `lecture fees of about DM ${feeMarks}` : 'no tuition fees';
  const grant = dated.maintenanceGrantShareBp, loan = dated.maintenanceLoanShareBp;
  if (dated.aidPrograms.includes('bafoeg')) {
    if (grant >= 10_000) return { kind: 'grant', label: `No tuition fees; BAföG as a full grant, means-tested` };
    if (loan >= 10_000) return { kind: 'loan', label: `No tuition fees; BAföG paid entirely as a loan, means-tested` };
    return { kind: 'need_grant', label: `No tuition fees; BAföG, half grant and half loan, means-tested` };
  }
  if (dated.aidPrograms.includes('honnef_model')) return { kind: 'need_grant', label: `${fee[0]!.toUpperCase()}${fee.slice(1)}; Honnef-model support if the family qualifies` };
  return { kind: 'family', label: `${fee[0]!.toUpperCase()}${fee.slice(1)}, paid by the family` };
}

/** What a place costs and who pays, by era and region (approximate; described, not charged). */
function eraFunding(sim: Sim): { kind: NonNullable<UniversityApplication['funding']>['kind']; label: string } {
  const year = yearOfDay(sim.state.day);
  const cls = sim.state.player.socialClass;
  if (sim.state.region === 'us') {
    if (cls === 'working' && year >= 1980) return { kind: 'need_grant', label: 'Tuition, offset by a Pell Grant and a federal loan' };
    if (cls === 'working' && year >= 1972) return { kind: 'need_grant', label: 'Tuition, offset by a federal grant and a loan' };
    if (year >= 1965) return { kind: 'loan', label: cls === 'upper' ? 'Tuition, paid by the family' : 'Tuition, partly on a federal student loan' };
    return { kind: 'family', label: 'Tuition, paid by the family where it can be' };
  }
  if (year < 1962) return { kind: 'grant', label: 'A county award, if the council will give one' };
  if (year < 1990) return { kind: 'grant', label: cls === 'upper' ? 'Fees paid; a minimum maintenance grant' : 'Fees paid and a full maintenance grant' };
  if (year < 1998) return { kind: 'grant', label: 'Fees paid; a frozen grant topped up by a student loan' };
  if (year < 2006) return { kind: 'loan', label: 'Up to £1,000 a year in fees, means-tested; a student loan' };
  if (year < 2012) return { kind: 'loan', label: '£3,000 a year in fees on a student loan' };
  if (year < 2017) return { kind: 'loan', label: '£9,000 a year in fees on a student loan' };
  return { kind: 'loan', label: '£9,250 a year in fees on a student loan' };
}

function bestSportLevel(sim: Sim): { id: string; level: number } | undefined {
  const sc = sim.state.player.schooling;
  if (!sc) return undefined;
  let best: { id: string; level: number } | undefined;
  for (const [id, r] of Object.entries(sc.sports)) if (!best || r.level > best.level) best = { id, level: r.level };
  return best;
}

function courseDef(id: string): CourseDef | undefined {
  return COURSES.find((c) => c.id === id);
}

/** Entry requirements and odds for one course, for the player as they are now. */
export function assessCourse(sim: Sim, course: CourseDef): { requirements: Requirement[]; odds: number } {
  const s = sim.state;
  const p = s.player;
  const sc = schooling(sim);
  const major = MAJORS[course.id]!;
  const region = s.region;
  const year = yearOfDay(s.day);
  const academic = academicScore(sim);
  const bar = eraBar(year);
  const reqs: Requirement[] = [];
  let historicalEntryPenalty = 0;
  const contentCourses = universityCoursesAt(sim.content.education, sim.state.country, year);
  const aliases: Record<string, string[]> = {
    law: ['law', 'business_and_accounting'], medicine: ['medicine_and_nursing'], engineering: ['engineering'],
    business: ['business_and_accounting'], stem: ['engineering'], politics: ['teacher_education', 'business_and_accounting'],
    media: ['teacher_education'], education: ['teacher_education'], sports_science: ['teacher_education'],
  };
  const datedCourse = contentCourses.find((candidate) => (aliases[course.id] ?? [course.id]).includes(candidate.id));
  if (datedCourse) {
    const result = assessUniversityAdmission(datedCourse, year, {
      intelligence: Math.round(((p.attributes.intelligence - 1) / 19) * 100),
      schoolCertificatePasses: p.education.level >= 1 ? 5 : 0,
      oLevelPasses: p.education.level >= 1 ? 5 : 0,
      gcsePasses: p.education.level >= 1 ? 5 : 0,
      aLevelPoints: p.education.level >= 2 ? Math.round(sc.grades * 1.2) : 0,
      gpaHundredths: p.education.level >= 2 ? Math.round(sc.grades) : 0,
    });
    if (result.missing.length) {
      historicalEntryPenalty = Math.min(0.4, result.missing.length * 0.12);
      reqs.push({ label: 'Historical entry standard', detail: result.missing.join(', '), met: false, hard: false });
    }
  }
  reqs.push({ label: byRegion(region, { us: 'High school diploma', uk: 'A-levels', de: 'Abitur' }), detail: p.education.level >= 2 ? 'Passed' : 'Not passed', met: p.education.level >= 2, hard: true });
  reqs.push({ label: 'Intelligence', detail: p.attributes.intelligence >= course.minIntelligence ? 'Quick enough' : 'The work may be beyond you', met: p.attributes.intelligence >= course.minIntelligence, hard: false });
  reqs.push({ label: 'School grades', detail: sc.grades >= major.minGrades ? 'Good enough' : 'Lower than they usually take', met: sc.grades >= major.minGrades, hard: false });
  const exams = academic >= bar + 1.5 ? 'Strong' : academic >= bar ? 'Good enough' : 'Below the usual offer';
  reqs.push({ label: byRegion(region, { us: 'Grades and test scores', uk: 'Exam results', de: 'Abitur average (Numerus clausus)' }), detail: exams, met: academic >= bar, hard: false });
  const clubs = course.clubs.filter((c) => sc.clubs[c] !== undefined);
  const sport = bestSportLevel(sim);
  const sportCounts = course.id === 'sports_science' ? (sport?.level ?? 0) >= 2 : (sport?.level ?? 0) >= 3;
  if (course.clubs.length || course.id === 'sports_science') {
    const names = clubs.map((c) => CLUBS[c]?.label ?? c);
    if (sportCounts && sport) names.push(SPORTS[sport.id]?.[s.region] ?? sport.id);
    reqs.push({ label: 'Clubs and sport', detail: names.length ? names.join(', ') : 'Nothing an admissions tutor would notice', met: names.length > 0, hard: false });
  }
  const record = p.flags.includes('criminal_record');
  const expelled = sc.record.expulsions > 0;
  const recordHard = record && course.recordCheck === 'strict';
  reqs.push({
    label: course.recordCheck === 'ordinary' ? 'Character' : byRegion(region, { us: 'Character and fitness', uk: 'Fitness to practise', de: 'Certificate of good conduct' }),
    detail: record ? (recordHard ? 'A conviction rules this course out' : 'A conviction must be declared') : expelled ? 'Expelled from school once' : 'Clean record',
    met: !record && !expelled,
    hard: recordHard,
  });

  if (reqs.some((r) => r.hard && !r.met)) return { requirements: reqs, odds: 0 };
  let odds = 0.5 + 0.12 * (academic - bar) + 0.05 * (p.attributes.intelligence - course.minIntelligence) + 0.006 * (sc.grades - major.minGrades);
  odds -= course.competition;
  if (clubs.length) odds += 0.06;
  if (sportCounts) odds += course.id === 'sports_science' ? 0.1 : 0.04;
  if (record) odds -= course.recordCheck === 'serious' ? 0.35 : 0.15;
  if (expelled) odds -= 0.1;
  return { requirements: reqs, odds: clamp(odds * (1 - historicalEntryPenalty), 0.03, 0.95) };
}

/** Funding attached to an offer: a scholarship where the record earns one, otherwise the era's terms. */
export function fundingFor(sim: Sim, course: CourseDef): NonNullable<UniversityApplication['funding']> {
  const sport = bestSportLevel(sim);
  const region = sim.state.region;
  if (sport && sport.level >= 4) {
    const name = (SPORTS[sport.id]?.[sim.state.region] ?? sport.id).toLowerCase();
    return { kind: 'sports_scholarship', label: byRegion(region, { us: `An athletic scholarship (${name})`, uk: `A sports bursary (${name})`, de: `A place on an elite-sport programme (${name})` }) };
  }
  const academic = academicScore(sim);
  if (academic >= Math.max(15, eraBar(yearOfDay(sim.state.day)) + 3.5) && course.competition < 0.15) {
    return { kind: 'scholarship', label: byRegion(region, { us: 'A merit scholarship', uk: 'A college scholarship for academic promise', de: 'A Studienstiftung scholarship' }) };
  }
  const law = statuteOf(sim.state, 'university');
  if (law === 'free') return { kind: 'grant', label: 'No fees, and a grant to live on. The law says so' };
  if (law === 'paid') return { kind: 'loan', label: 'A loan for all of it. The law says so' };
  const dated = educationFinanceAt(sim.content.education, sim.state.country, yearOfDay(sim.state.day));
  if (dated) {
    const tuitionOnLoan = dated.tuitionLoanShareBp > 0;
    const livingGrant = dated.maintenanceGrantShareBp > 0;
    const tuitionUnit = dated.tuitionFee.unit === 'old_pence' ? 240 : 100;
    const tuitionPounds = dated.tuitionFee.amount / tuitionUnit;
    if (region === 'uk' && tuitionPounds > 0 && yearOfDay(sim.state.day) < 2006) {
      const amount = String(Math.round(tuitionPounds)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      return { kind: tuitionOnLoan ? 'loan' : 'grant', label: `£${amount} a year in tuition fees; ${tuitionOnLoan ? 'student-loan' : 'grant'} support applies` };
    }
    if (region === 'de') return germanFunding(dated);
    if (dated.aidPrograms.includes('gi_bill_veteran_education')) return { kind: 'grant', label: 'GI Bill veteran education support where eligible' };
    if (region === 'uk' && yearOfDay(sim.state.day) < 1962 && dated.aidPrograms.includes('local_authority_awards')) return { kind: 'grant', label: 'A county award, if the council will give one' };
    if (!tuitionOnLoan && livingGrant) return { kind: 'grant', label: 'Tuition covered; maintenance grant support is means-tested' };
    if (tuitionOnLoan && livingGrant) return { kind: 'need_grant', label: 'Tuition and living costs financed through student loans with means-tested grant support' };
    if (tuitionOnLoan) return { kind: 'loan', label: 'Tuition and maintenance financed mainly through student loans' };
  }
  return eraFunding(sim);
}

/** Open the application window (the A-levels / senior year card). Returns outcome text. */
export function openApplications(sim: Sim): string {
  const s = sim.state;
  s.player.education.applications = { opened: s.day, deadline: s.day + WINDOW_DAYS, entries: [] };
  const region = s.region;
  addCorrespondence(sim, {
    kind: correspondenceKind(sim),
    sender: byRegion(region, { us: 'Guidance counselor', uk: schemeName(sim), de: schemeName(sim) }),
    subject: byRegion(region, { us: 'College applications', uk: 'Your application form', de: 'Your application for a place' }),
    body: `Choose up to ${MAX_APPLICATIONS} courses in the School tab. Each shows what the admissions tutors look for and your chances. Applications close in about three months; decisions follow within weeks.`,
  });
  return byRegion(region, { us: 'The guidance counselor hands you a stack of brochures and a deadline.', uk: 'The form arrives: a handful of boxes for the rest of your life.', de: 'The form arrives, with your Abitur average already deciding half of it.' });
}

/** The applications panel. Undefined when there is no window (before results, or after the decision). */
export function applicationsView(sim: Sim): ApplicationsView | undefined {
  const a = apps(sim);
  if (!a || !applying(sim)) return undefined;
  const s = sim.state;
  const open = a.accepted === undefined && s.day <= a.deadline && a.entries.length < MAX_APPLICATIONS;
  const courses = COURSES.map((course): CourseView => {
    const { requirements, odds } = assessCourse(sim, course);
    const application = a.entries.find((e) => e.courseId === course.id);
    const reason = application ? undefined : !open ? (a.accepted !== undefined ? 'Your decision is made.' : s.day > a.deadline ? 'Applications have closed.' : `You have used all ${MAX_APPLICATIONS} choices.`) : odds === 0 ? requirements.find((r) => r.hard && !r.met)?.detail : undefined;
    return { id: course.id, label: MAJORS[course.id]!.label, requirements, odds, funding: fundingFor(sim, course).label, application, available: !application && open && odds > 0, reason };
  });
  const offers = a.entries.filter((e) => e.outcome === 'offer');
  const decided = a.entries.every((e) => e.outcome !== undefined);
  const windowDone = s.day > a.deadline || a.entries.length >= MAX_APPLICATIONS;
  return { scheme: schemeName(sim), open, deadline: a.deadline, used: a.entries.length, max: MAX_APPLICATIONS, courses, offers, accepted: a.accepted, canAnswer: a.accepted === undefined && a.entries.length > 0 && decided && windowDone };
}

/** Send one application. Returns the confirmation line, or undefined if it can't be sent. */
export function applyToCourse(sim: Sim, courseId: string): string | undefined {
  const view = applicationsView(sim);
  const course = courseDef(courseId);
  const entry = view?.courses.find((c) => c.id === courseId);
  if (!view || !course || !entry?.available) return undefined;
  const s = sim.state;
  s.player.education.applications!.entries.push({ courseId, day: s.day, decisionDay: s.day + DECISION_DAYS, odds: entry.odds });
  return `Application sent: ${entry.label}. A decision should come within a month.`;
}

/** "No more choices": close the window early so offers can be answered once the decisions are in. */
export function closeApplications(sim: Sim): boolean {
  const a = apps(sim);
  if (!a || !applying(sim) || a.entries.length === 0) return false;
  a.deadline = Math.min(a.deadline, sim.state.day);
  return true;
}

/** Decisions due by today: rolled on the events stream, one letter each. */
function decide(sim: Sim): void {
  const a = apps(sim)!;
  const s = sim.state;
  for (const e of a.entries) {
    if (e.outcome || e.decisionDay > s.day) continue;
    const course = courseDef(e.courseId)!;
    // Odds are re-read at decision time (a conviction in between counts), but never above what was shown.
    const odds = Math.min(e.odds, assessCourse(sim, course).odds);
    const offer = sim.rng.events.chance(odds);
    e.outcome = offer ? 'offer' : 'rejected';
    const label = MAJORS[e.courseId]!.label;
    if (offer) e.funding = fundingFor(sim, course);
    addCorrespondence(sim, {
      kind: correspondenceKind(sim),
      sender: byRegion(s.region, { us: 'Office of Admissions', uk: 'Admissions tutor', de: 'Studierendensekretariat (admissions office)' }),
      subject: offer ? `Offer: ${label}` : `Your application: ${label}`,
      body: offer ? `We are pleased to offer you a place to read ${label.toLowerCase()}. Funding: ${e.funding!.label.toLowerCase()}.` : `We regret that we are unable to offer you a place to read ${label.toLowerCase()} this year.`,
    });
  }
}

/**
 * Daily housekeeping while applying (called each step): decisions, an automatic application for a window left
 * untouched, and the offers card once every decision is in. Returns cards to show.
 */
export function tickApplications(sim: Sim): Card[] {
  if (!applying(sim)) return [];
  const a = apps(sim)!;
  const s = sim.state;
  // Nobody filled in the form: the school sends it off with the three likeliest courses.
  if (s.day > a.deadline && a.entries.length === 0) {
    const picks = COURSES.map((c) => ({ c, odds: assessCourse(sim, c).odds })).filter((x) => x.odds > 0).sort((x, y) => y.odds - x.odds).slice(0, MAX_APPLICATIONS);
    for (const { c, odds } of picks) a.entries.push({ courseId: c.id, day: s.day, decisionDay: s.day + DECISION_DAYS, odds });
    if (picks.length === 0) return [finish(sim, 'No course would take you. You will have to find work.')];
  }
  decide(sim);
  const view = applicationsView(sim)!;
  if (!view.canAnswer || a.offersSent) return [];
  a.offersSent = true;
  const region = s.region;
  if (view.offers.length === 0) {
    return [finish(sim, byRegion(region, { us: 'Every envelope is thin. No college will take you this year.', uk: 'No offers. Not this year, at least.', de: 'No place. Your average missed the cut-off this year.' }))];
  }
  return [systemCard(sim, 'uni_offers', {
    title: byRegion(region, { us: 'College Offers', uk: 'University Offers', de: 'University Places' }),
    body: `${view.offers.length === 1 ? 'One offer' : `${view.offers.length} offers`} in hand. Which will it be?`,
    choices: [
      ...view.offers.map((o) => ({ id: `accept:${o.courseId}`, label: `Read ${MAJORS[o.courseId]!.label.toLowerCase()}`, hint: o.funding?.label })),
      { id: 'decline', label: 'Turn them down and find work' },
    ],
    category: 'school',
    significance: 3,
  })];
}

function finish(sim: Sim, text: string): Card {
  const s = sim.state;
  s.player.education.applications!.accepted = 'declined';
  s.player.education.stage = 'finished';
  return systemCard(sim, 'uni_rejected', { title: byRegion(s.region, { us: 'No College Place', uk: 'No University Place', de: 'No University Place' }), body: text, category: 'school', significance: 3 });
}

/** Take an offer: matriculate into that degree. Returns outcome text. */
export function acceptOffer(sim: Sim, courseId: string): string {
  const s = sim.state;
  const a = apps(sim);
  const offer = a?.entries.find((e) => e.courseId === courseId && e.outcome === 'offer');
  if (!a || !offer || a.accepted !== undefined) return '';
  a.accepted = courseId;
  s.player.education.stage = 'university';
  const sc = schooling(sim);
  sc.major = courseId;
  sc.majorDay = s.day;
  const label = MAJORS[courseId]!.label;
  if (offer.funding?.kind === 'scholarship') {
    addMoney(sim, multiply(sim.economy.averageWeeklyEarnings(s.country, s.day), 8));
    if (!s.player.flags.includes('academic_scholarship')) s.player.flags.push('academic_scholarship');
  }
  log(sim, { kind: 'milestone', title: byRegion(s.region, { us: 'College', uk: 'University', de: 'University' }), text: `Went up to read ${label.toLowerCase()}${offer.funding ? ` (${offer.funding.label.toLowerCase()})` : ''}.`, significance: 4 });
  return 'Three years. A room of your own. A different world.';
}

/** Turn down every offer. */
export function declineOffers(sim: Sim): string {
  const a = apps(sim);
  if (!a || a.accepted !== undefined) return '';
  a.accepted = 'declined';
  sim.state.player.education.stage = 'finished';
  return 'Time to earn a living.';
}
