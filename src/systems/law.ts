/**
 * The law as a working life: training by country, a wage, one to three cases with a named client and a hearing date, and
 * a promotion that takes years. Cases come from the court lists, which only ever hold incidents that happened. Preparing a
 * case uses the month; the hearing comes on its day whether the file is ready or not.
 *
 * Rolls use the `legal` stream; people come from `npc`. The bench is systems/lawBench.ts.
 */
import { registerActionHandler, resolveAction } from '../engine/actions';
import { addYears, yearOfDay, ymdFromDay } from '../engine/calendar';
import { log } from '../engine/events';
import { setCaseStatus } from '../engine/justiceLedger';
import { money, multiply, neg, type Money } from '../engine/money';
import { pace, tooSoon, YEAR } from '../engine/pace';
import { unspentRecord } from '../engine/pipelines';
import { addMoney, birthDayForAge, clamp, createNpc, fullName, isAlive, newId, playerAge, withArticle, type Sim } from '../engine/sim';
import type { GameState, LawRoute, LawState, LegalCase, LegalCaseKind, LegalPrep } from '../engine/state';
import type { CourtCase, Incident, IncidentKind } from '../contracts/incidents';
import { byRegion } from '../world/countries';
import { evidenceStrength, fileIncident, investigateIncident } from './investigation';
import { roomFor } from './week';

type Said = { ok: boolean; text: string };
const no = (text: string): Said => ({ ok: false, text });
const monthOf = (day: number) => { const d = ymdFromDay(day); return d.year * 12 + d.month; };
const cap = (text: string) => text.replace(/^./, (ch) => ch.toUpperCase());

// ---------------------------------------------------------------------------------------------------------------------
// Ways in

interface RouteDef {
  id: LawRoute;
  region: GameState['region'];
  label: string;
  what: string;
  firm: string;
  ranks: readonly [string, string, string, string];
  /** Years of paid training, after any unpaid lectures. */
  years: number;
  exam: string;
}

export const LAW_ROUTES: readonly RouteDef[] = [
  { id: 'solicitor', region: 'uk', label: 'Train as a solicitor', what: 'Two years in an office learning the work, on a small wage. Clients, letters, and the lower courts.', firm: 'Marlow, Finch & Pell', ranks: ['Trainee solicitor', 'Solicitor', 'Partner', 'Judge'], years: 2, exam: 'the Law Society finals' },
  { id: 'barrister', region: 'uk', label: 'Train as a barrister', what: 'One year following somebody better than you around the courts. Then you are paid by the case, or not at all.', firm: 'Quill Court Chambers', ranks: ['Pupil barrister', 'Barrister', 'KC', 'Judge'], years: 1, exam: 'the Bar finals' },
  { id: 'attorney', region: 'us', label: 'Go to law school', what: 'Three years of tuition fees and then the bar exam. A firm takes you on once you have passed.', firm: 'Hudson & Mercer', ranks: ['Law student', 'Associate', 'Partner', 'Judge'], years: 0, exam: 'the bar exam' },
  { id: 'rechtsanwalt', region: 'de', label: 'Start the Referendariat', what: 'Two years moving between courts and offices on a trainee wage, with the second state exam at the end.', firm: 'Brandt & Kessler', ranks: ['Rechtsreferendar', 'Rechtsanwalt', 'Partner', 'Judge'], years: 2, exam: 'the second state exam' },
];

const defaultRoute = (s: GameState): LawRoute => byRegion(s.region, { uk: 'solicitor', us: 'attorney', de: 'rechtsanwalt' } as const);
export const routeOf = (s: GameState): RouteDef => LAW_ROUTES.find((r) => r.id === (s.law?.route ?? defaultRoute(s)))!;
export const lawRoutes = (s: GameState): RouteDef[] => LAW_ROUTES.filter((r) => r.region === s.region);

const TUITION_WEEKS_A_YEAR = 20;
/** Weekly pay in weeks of average earnings, by rank. */
const PAY_WEEKS = [0.75, 1.6, 2.9, 2.6] as const;

function weeksMoney(sim: Sim, weeks: number): Money {
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  return money(sim.state.player.money.currency, BigInt(Math.round(Number(awe.units) * weeks)));
}

function spend(sim: Sim, weeks: number): boolean {
  const cost = weeksMoney(sim, weeks);
  if (sim.state.player.money.units < cost.units) return false;
  addMoney(sim, neg(cost));
  return true;
}

export const lawOf = (sim: Sim): LawState | undefined => sim.state.law;
export const lawView = (s: GameState): LawState | undefined => (s.law?.active ? s.law : undefined);

export function lawRankName(s: GameState, rank: number): string {
  const name = routeOf(s).ranks[clamp(rank, 0, 3)]!;
  const year = yearOfDay(s.day);
  // The senior rank is named for whoever is on the throne.
  return name === 'KC' && year >= 1952 && year < 2022 ? 'QC' : name;
}

/** Already doing the job through the ordinary market: the training is behind you, or part of it. */
const lawyerJob = (s: GameState) => (s.player.job?.careerId === 'lawyer' ? s.player.job : undefined);

/** Why this way in is shut (undefined = open). */
export function lawBlocker(sim: Sim, route: LawRoute = defaultRoute(sim.state)): string | undefined {
  const s = sim.state;
  const p = s.player;
  if (s.law?.active) return 'You are already in the law.';
  if (s.law?.disbarred || p.flags.includes('disbarred')) return 'You were struck off. Nobody will have you back.';
  if (p.paths.crime.busy === 'prison') return 'Not from a cell.';
  if (unspentRecord(sim)) return 'Your criminal record shuts this door until it is spent.';
  if (lawyerJob(s)) return undefined;
  const lawDegree = p.schooling?.major === 'law' && p.education.level >= 3;
  if (p.education.stage !== 'finished') return 'Finish your studies first.';
  if (lawDegree) return undefined;
  if (route === 'rechtsanwalt') return 'You need a law degree and the first state exam.';
  if (p.education.level >= 3) return undefined;
  if (route === 'solicitor' && yearOfDay(s.day) < 1990 && p.education.level >= 2) return undefined;
  if (playerAge(sim) < 18) return 'You are too young.';
  return route === 'solicitor' && yearOfDay(s.day) < 1990 ? 'You need A-levels to be articled to a firm, or a degree.' : 'You need a degree first.';
}

/** How long it takes from here, in words, and what it costs. */
export function lawTerms(sim: Sim, route: LawRoute): string {
  const s = sim.state;
  if (lawyerJob(s)) return 'You keep your job and your wage, and get paid for each case on top.';
  const { lectures, years } = trainingYears(sim, route);
  if (route === 'attorney') return 'Three years of fees, about twenty weeks’ pay a year.';
  if (lectures) return `A year of conversion lectures without pay, then ${years === 1 ? 'one year' : `${years} years`} in training.`;
  return years === 5 ? 'Five years’ articles, because you have no degree.' : years === 1 ? 'One year in training.' : `${years} years in training.`;
}

function trainingYears(sim: Sim, route: LawRoute): { lectures: number; years: number } {
  const p = sim.state.player;
  const def = LAW_ROUTES.find((r) => r.id === route)!;
  if (route === 'attorney') return { lectures: 3, years: 0 };
  if (p.education.level < 3) return { lectures: 0, years: 5 };
  return { lectures: p.schooling?.major === 'law' ? 0 : 1, years: def.years };
}

export function startLawCareer(sim: Sim, route: LawRoute = defaultRoute(sim.state)): Said {
  const s = sim.state;
  const why = lawBlocker(sim, route);
  if (why) return no(why);
  if (lawyerJob(s)) return openDesk(sim, route);
  const full = roomFor(sim, 'law');
  if (full) return no(full);
  const def = LAW_ROUTES.find((r) => r.id === route)!;
  const { lectures, years } = trainingYears(sim, route);
  s.law = {
    active: true, rank: 0, route, firm: def.firm, reputation: 45, ethics: 80, wins: 0, losses: 0, disbarred: false, bribeExposure: 0, cases: [],
    training: { from: s.day, until: addYears(s.day, lectures + years), ...(lectures ? { lectures: addYears(s.day, lectures) } : {}), study: 0, fails: 0 },
  };
  if (!s.player.flags.includes('lawyer')) s.player.flags.push('lawyer');
  const text = lectures ? `You start the lectures. ${route === 'attorney' ? 'The first bill arrives before the first book.' : `If you pass, ${s.law.firm} will train you.`}` : `${s.law.firm} takes you on. Your first case is a filing cabinet.`;
  log(sim, { kind: 'milestone', title: 'Went into the law', text, significance: 3, eventId: 'law_start' });
  return { ok: true, text };
}

/** A lawyer by trade has a desk with real cases on it: the job pays the wage, and what comes to court here comes to them. */
function openDesk(sim: Sim, route: LawRoute): Said {
  const s = sim.state;
  const job = lawyerJob(s)!;
  const old = s.law;
  s.law = {
    active: true, employed: true, rank: employedRank(route, job.level), route, firm: LAW_ROUTES.find((r) => r.id === route)!.firm,
    reputation: old?.reputation ?? 45, ethics: old?.ethics ?? 80, wins: old?.wins ?? 0, losses: old?.losses ?? 0, disbarred: false, bribeExposure: old?.bribeExposure ?? 0, cases: [],
    ...(old?.opponents ? { opponents: old.opponents } : {}),
    ...(employedRank(route, job.level) > 0 ? { qualifiedDay: old?.qualifiedDay ?? job.startDay } : {}),
  };
  if (!s.player.flags.includes('lawyer')) s.player.flags.push('lawyer');
  for (let i = briefsOnOffer(sim).length; i < 2; i++) localMatter(sim);
  const text = `You have a desk at ${s.law.firm}, and the first files are on it.`;
  log(sim, { kind: 'milestone', title: 'Your own cases', text: `${text} Real people, and what happens to them is partly up to you.`, significance: 3, eventId: 'law_start' });
  return { ok: true, text };
}

/** Nobody is hired in New York before the bar exam, so the first rung there is already qualified. */
const employedRank = (route: LawRoute, level: number) => (route === 'attorney' ? Math.max(1, level) : level);

/** Keep the desk and the job in step: a rise in either is a rise in both, and leaving the job leaves the files. */
function matchJob(sim: Sim): void {
  const s = sim.state;
  const job = lawyerJob(s);
  const law = s.law;
  if (!law?.active) {
    if (job && !s.player.retired && !lawBlocker(sim)) {
      const said = openDesk(sim, defaultRoute(s));
      notice(sim, 'Cases on your desk', `${said.text} They are under Government & law, on the Law page.`, 'good');
    }
    return;
  }
  if (!law.employed) return;
  if (!job) {
    for (const c of law.cases ?? []) releaseCase(s, c);
    law.cases = [];
    law.active = false;
    law.employed = false;
    return;
  }
  const rank = Math.max(law.rank, employedRank(law.route ?? defaultRoute(s), job.level));
  if (rank > law.rank) {
    if (law.rank === 0) law.qualifiedDay = s.day;
    law.rank = rank;
  }
}

/** Studying for the exam at the end of training: once a month, and four good months are about the limit. */
export function studyBlocker(sim: Sim): string | undefined {
  const t = sim.state.law?.training;
  if (!t) return 'There is no exam to sit.';
  return t.study >= 4 ? 'You know it as well as you are going to.' : tooSoon(sim, 'law_study');
}

export function studyLaw(sim: Sim): Said {
  const why = studyBlocker(sim);
  if (why) return no(why);
  pace(sim, 'law_study');
  const t = sim.state.law!.training!;
  t.study += 1;
  return { ok: true, text: ['Contract, evenings and weekends. It is all exceptions.', 'You can recite the leading cases now, and do, to people who did not ask.', 'Past papers against the clock. The clock wins, but only just.', 'You are ready, or as near as anybody gets.'][t.study - 1]! };
}

function sitExam(sim: Sim): void {
  const s = sim.state;
  const law = s.law!;
  const t = law.training!;
  const a = s.player.attributes;
  const def = routeOf(s);
  const chance = clamp(0.35 + (a.analytical + a.memory) * 0.01 + t.study * 0.12, 0.2, 0.96);
  if (!sim.rng.legal.chance(chance)) {
    t.fails += 1;
    t.study = Math.max(0, t.study - 1);
    t.until = s.day + 182;
    notice(sim, `You failed ${def.exam}`, `You failed ${def.exam}. You can sit it again in six months${t.fails > 1 ? `. That is ${t.fails === 2 ? 'twice' : `${t.fails} times`} now` : ''}.`, 'bad');
    return;
  }
  delete law.training;
  law.rank = 1;
  law.qualifiedDay = s.day;
  const text = `You passed ${def.exam}. You are ${withArticle(lawRankName(s, 1).toLowerCase())} at ${law.firm}${law.route === 'barrister' ? ', paid by the case' : ''}.`;
  log(sim, { kind: 'milestone', title: `Qualified as ${withArticle(lawRankName(s, 1).toLowerCase())}`, text, significance: 4, eventId: 'law_qualified' });
  notice(sim, `You passed ${def.exam}`, text, 'good');
}

// ---------------------------------------------------------------------------------------------------------------------
// The court lists

const NPC_CASE_WAIT = 120;

/** What came before the courts here this month. People and places are made up; the kinds of trouble are not. */
export const LOCAL_MATTERS: readonly { kind: IncidentKind; severity: number; summary: string; evidence: readonly [string, string]; from?: number }[] = [
  { kind: 'theft', severity: 2, summary: 'A lorry-load of cigarettes went missing between the depot and the shop. {name} was driving it.', evidence: ['The depot’s log, with one page in a different hand', 'A lad who says he helped unload it'] },
  { kind: 'theft', severity: 2, summary: 'A till was short every Friday for three months. {name} worked Fridays.', evidence: ['The till rolls, kept in a biscuit tin', 'The owner, who has already decided'] },
  { kind: 'violence', severity: 2, summary: 'A fight outside a pub on a Saturday night. One man broke a wrist, and {name} was still there when the police came.', evidence: ['Two statements that disagree about who started it', 'The hospital’s note on the wrist'] },
  { kind: 'violence', severity: 3, summary: 'A landlord was hurt in an argument over the rent. {name} says he fell.', evidence: ['A neighbour who heard it through the wall', 'The doctor’s report'] },
  { kind: 'fraud', severity: 3, summary: 'Eleven people paid a deposit on the same flat. {name} collected all eleven.', evidence: ['Eleven receipts in one handwriting', 'A bank book with the deposits in it'] },
  { kind: 'fraud', severity: 3, summary: 'A charity for injured seamen could not name one injured seaman it had helped. {name} kept the accounts.', evidence: ['Two sets of accounts', 'A former volunteer with a good memory'] },
  { kind: 'negligence', severity: 2, summary: 'A scaffold came down on a wet morning and a man lost his foot. {name} signed it off as safe.', evidence: ['The inspection form, dated the wrong day', 'The foreman, who warned them'] },
  { kind: 'business_misconduct', severity: 3, summary: 'A factory had been running its waste into the canal at night. {name} managed the site.', evidence: ['A night watchman’s diary', 'The samples from the canal'] },
  { kind: 'corruption', severity: 4, summary: 'Three council building contracts in a row went to the same brother-in-law. {name} chaired the committee.', evidence: ['The committee’s minutes', 'A holiday nobody can explain paying for'] },
  { kind: 'theft', severity: 3, summary: 'A house was emptied while the family was at a funeral. {name} was found with the clock.', evidence: ['The clock', 'A dealer who keeps no records, and says so'] },
  { kind: 'fraud', severity: 4, summary: 'An investment club paid everyone very well until the month it paid nobody. {name} ran it from a spare room.', evidence: ['A spreadsheet with a hidden column', 'Letters from forty-one members'], from: 1985 },
  { kind: 'negligence', severity: 3, summary: 'A care home had two staff on for sixty residents the night of the fire. {name} set the rota.', evidence: ['The rota', 'The fire officer’s report'], from: 1970 },
  { kind: 'theft', severity: 2, summary: 'Lead has been going from the church roof a sheet at a time. {name} has a ladder and a van.', evidence: ['A scrap dealer’s receipt', 'The verger, who saw a van but not a face'] },
  { kind: 'theft', severity: 2, summary: 'A lodger moved out, and so did the landlady’s rings. {name} was the lodger.', evidence: ['A pawn ticket', 'The landlady, who liked them and says so'] },
  { kind: 'violence', severity: 2, summary: 'Two neighbours fell out over a fence, and one of them hit the other with a piece of it. {name} says it was the other way about.', evidence: ['A length of fence', 'A photograph of two people with black eyes'] },
  { kind: 'violence', severity: 2, summary: 'A bus conductor was pushed off the platform at a stop. {name} had been arguing with him about the fare.', evidence: ['Nine passengers, with nine versions', 'The conductor’s torn jacket'] },
  { kind: 'violence', severity: 3, summary: 'A wedding ended with the best man in hospital. {name} is the brother of the bride.', evidence: ['A broken bottle with half a fingerprint', 'The band, who kept playing'] },
  { kind: 'fraud', severity: 2, summary: 'A widow paid three times for one roof. {name} did not repair it any of the three times.', evidence: ['Three invoices', 'The roof'] },
  { kind: 'fraud', severity: 2, summary: 'Somebody sold the same second-hand car to two people on one afternoon. {name} signed both papers.', evidence: ['Two signed papers', 'A small advertisement in the local paper'] },
  { kind: 'fraud', severity: 3, summary: 'A payroll clerk had been paying a man who does not exist. {name} was the clerk, and the man had the same address.', evidence: ['Four years of wage slips', 'The bank’s letter'] },
  { kind: 'negligence', severity: 2, summary: 'Thirty people were ill after a christening tea. {name} did the ham.', evidence: ['The council’s report on the ham', 'A cousin who did not eat it and is fine'] },
  { kind: 'negligence', severity: 3, summary: 'A boiler blew in a block of flats, and a tenant was badly burned. {name} had said it could wait until spring.', evidence: ['Two letters from the tenant', 'The engineer’s note, with “spring” on it'] },
  { kind: 'business_misconduct', severity: 3, summary: 'A butcher’s scales had been reading heavy for eleven years. {name} owns the shop.', evidence: ['The scales', 'An inspector who weighed his own chops'] },
  { kind: 'corruption', severity: 3, summary: 'Market pitches were going to whoever left an envelope. {name} gave out the pitches.', evidence: ['A list with ticks on it', 'A stallholder who stopped paying'] },
];

function localMatter(sim: Sim): void {
  const s = sim.state;
  const fits = LOCAL_MATTERS.filter((m) => (m.from ?? 0) <= yearOfDay(s.day) && (s.law!.rank > 0 || m.severity <= 2));
  // Whatever has gone longest unheard: nothing comes round again until most of the others have.
  const heard = (s.incidents ?? []).map((i) => i.summary.slice(0, 24));
  const lastHeard = (m: (typeof fits)[number]) => heard.lastIndexOf(m.summary.slice(0, 24));
  const pool = [...fits].sort((a, b) => lastHeard(a) - lastHeard(b)).slice(0, Math.ceil(fits.length / 3));
  const m = sim.rng.legal.pick(pool);
  const accused = createNpc(sim, sim.rng.npc, { birthDay: birthDayForAge(sim, sim.rng.npc, sim.rng.npc.int(21, 58)), context: 'other', bond: 'acquaintance' });
  accused.tier = 'background';
  const sure = sim.rng.legal.int(20, 70);
  const incident = fileIncident(sim, {
    kind: m.kind,
    place: { where: s.city, neighbourhood: s.player.neighbourhood, country: s.country },
    offenderIds: [accused.id],
    evidence: [
      { kind: 'document', strength: sure, heldBy: 'police', note: m.evidence[0] },
      { kind: 'witness', strength: sim.rng.legal.int(15, 60), heldBy: 'police', note: m.evidence[1] },
    ],
    severity: m.severity,
    summary: m.summary.replace('{name}', fullName(accused)),
  }, { actionId: 'local_matter' });
  investigateIncident(sim, incident.id);
}

const isPlayer = (s: GameState, id: string) => id === 'player' || id === s.player.id;
export const incidentOf = (s: GameState, c: CourtCase): Incident | undefined => s.incidents?.find((i) => i.id === c.incidentId);

function openCases(s: GameState): CourtCase[] {
  return (s.courtCases ?? []).filter((c) => (c.status === 'filed' || c.status === 'pre_trial') && !c.judgeId && !c.defendantIds.some((id) => isPlayer(s, id)));
}

/** How many files one person can carry, and which courts they may stand up in. */
export const caseLimit = (law: LawState): number => (law.rank === 0 ? 1 : law.rank === 1 ? 2 : law.rank === 2 ? 3 : 0);
const mayAppear = (law: LawState, c: CourtCase) => law.rank === 2 || c.court === 'magistrates' || (law.rank === 1 && c.court === 'crown');

/** Briefs that could come to this desk: open, nobody on the side yet, in a court this rank may appear in. */
export function briefsOnOffer(sim: Sim): CourtCase[] {
  const law = lawView(sim.state);
  if (!law || law.rank >= 3 || law.training?.lectures && sim.state.day < law.training.lectures) return [];
  return openCases(sim.state).filter((c) => !c.prosecutorId && !c.defenceId && mayAppear(law, c) && incidentOf(sim.state, c) && sim.state.day - c.filedDay < NPC_CASE_WAIT).slice(-3).reverse();
}

const kindOf = (kind: IncidentKind): LegalCaseKind =>
  kind === 'business_misconduct' ? 'corporate' : kind === 'negligence' ? 'civil' : kind === 'corruption' || kind === 'electoral_fraud' || kind === 'abuse_of_power' ? 'political' : 'criminal';
const stakeOf = (court: CourtCase['court']): LegalCase['stake'] => (court === 'magistrates' ? 'small' : court === 'crown' || court === 'military' ? 'major' : 'high');
const FEE_WEEKS = { small: 1.5, major: 4, high: 10 } as const;

export function takeBlocker(sim: Sim): string | undefined {
  const law = lawView(sim.state);
  if (!law) return 'You are not in practice.';
  if (law.rank >= 3) return 'A judge does not appear for anybody.';
  if (law.suspendedUntil && law.suspendedUntil > sim.state.day) return 'You are suspended.';
  if ((law.cases ?? []).filter((c) => c.stage === 'review').length >= caseLimit(law)) return law.rank === 0 ? 'One file at a time while you are training.' : 'Your desk is full.';
  return undefined;
}

export const feeFor = (sim: Sim, c: CourtCase): Money => weeksMoney(sim, FEE_WEEKS[stakeOf(c.court)] * (lawOf(sim)?.rank === 0 ? 0.2 : 1));

export function takeCase(sim: Sim, courtCaseId: string, side: LegalCase['side']): Said {
  const s = sim.state;
  const why = takeBlocker(sim);
  if (why) return no(why);
  const law = s.law!;
  const c = briefsOnOffer(sim).find((x) => x.id === courtCaseId);
  const incident = c && incidentOf(s, c);
  if (!c || !incident) return no('That case has gone to somebody else.');
  const accusedId = c.defendantIds[0] ?? '';
  const accused = s.npcs[accusedId];
  const against = clamp(18 + evidenceStrength(incident) * 0.5, 15, 85);
  const charge = c.charges[0] ?? incident.kind.replace(/_/g, ' ');
  const opponent = opponentFor(sim, side);
  const file: LegalCase = {
    id: newId(sim, 'casefile'),
    title: cap(charge),
    client: side === 'prosecution' ? byRegion(s.region, { uk: 'the Crown', us: 'the People', de: 'the state' }) : accused ? fullName(accused) : 'the accused',
    ...(accused ? { clientNpcId: accusedId } : {}),
    opponentId: opponent.id,
    kind: kindOf(incident.kind),
    charge,
    stake: stakeOf(c.court),
    evidence: incident.evidence.slice(0, 4).map((e) => ({ id: e.id, label: e.note || `${cap(e.kind)} evidence`, strength: e.strength })),
    merit: Math.round(side === 'prosecution' ? against : 100 - against),
    prep: [],
    notes: [],
    fee: feeFor(sim, c),
    stage: 'review',
    openedDay: s.day,
    hearingDay: s.day + { small: 45, major: 90, high: 170 }[stakeOf(c.court)],
    side,
    courtCaseId: c.id,
    incidentId: incident.id,
  };
  c.hearingDay = file.hearingDay;
  c.status = 'pre_trial';
  if (side === 'prosecution') { c.prosecutorId = s.player.id; c.defenceId = opponent.id; } else { c.defenceId = s.player.id; c.prosecutorId = opponent.id; }
  law.cases = [...(law.cases ?? []).filter((x) => x.stage === 'review'), file];
  return { ok: true, text: side === 'prosecution' ? `You are prosecuting. ${fullName(opponent)} is on the other side.` : `You are acting for ${file.client}. ${fullName(opponent)} is on the other side.` };
}

/** The same few lawyers turn up again and again, and remember how it went last time. */
function opponentFor(sim: Sim, side: LegalCase['side']) {
  const s = sim.state;
  const law = s.law!;
  const known = (law.opponents ?? []).map((id) => s.npcs[id]).filter((n) => n && isAlive(n));
  if (known.length >= 5 || (known.length && sim.rng.legal.chance(0.55))) return sim.rng.legal.pick(known)!;
  const n = createNpc(sim, sim.rng.npc, { birthDay: birthDayForAge(sim, sim.rng.npc, sim.rng.npc.int(31, 60)), context: 'work', bond: 'acquaintance', relationship: 5, occupation: side === 'prosecution' ? 'Defence lawyer' : 'Prosecutor' });
  law.opponents = [...known.map((x) => x!.id), n.id];
  return n;
}

// ---------------------------------------------------------------------------------------------------------------------
// Preparing

const PREP_A_MONTH = 2;

export interface PrepOption { id: LegalPrep; label: string; hint: string; reason?: string; crooked?: boolean }

export function prepLeft(sim: Sim): number {
  const p = sim.state.law?.prep;
  return PREP_A_MONTH - (p && p.month === monthOf(sim.state.day) ? p.done : 0);
}

export function prepOptions(sim: Sim, c: LegalCase): PrepOption[] {
  const s = sim.state;
  const read = c.prep.includes('papers');
  const who = c.clientNpcId ? s.npcs[c.clientNpcId] : undefined;
  const base = c.stage !== 'review' ? 'The case is over.' : prepLeft(sim) <= 0 ? 'There is no time left this month.' : undefined;
  const all: (PrepOption & { needsPapers?: boolean })[] = [
    { id: 'papers', label: 'Read the papers', hint: 'All of them, including the ones at the back.' },
    { id: 'client', label: c.side === 'defence' ? `Go and see ${who?.firstName ?? 'your client'}` : 'See the person who made the complaint', hint: c.side === 'defence' ? 'Hear it from them, and decide what you believe.' : 'They will be asked hard questions. Better from you first.' },
    { id: 'witness', label: 'Find another witness', hint: 'Somebody saw something. They may not want to say so.', needsPapers: true },
    { id: 'expert', label: 'Pay for an expert', hint: `A report from somebody with letters after their name. It comes out of your own pocket.`, needsPapers: true },
    { id: 'lean', label: 'Lean on their witness', hint: 'A quiet visit. You could be reported for it.', needsPapers: true, crooked: true },
    { id: 'bribe', label: 'Pay somebody to lose a page', hint: 'Three weeks’ pay, in cash. It would end your career.', needsPapers: true, crooked: true },
  ];
  return all.map(({ needsPapers, ...o }) => {
    const reason = c.prep.includes(o.id) ? 'Done.' : base ?? (needsPapers && !read ? 'Read the papers first.' : undefined);
    return { ...o, ...(reason ? { reason } : {}) };
  });
}

const caseOf = (sim: Sim, id: string) => (sim.state.law?.cases ?? []).find((c) => c.id === id);

export function prepare(sim: Sim, caseId: string, id: LegalPrep): Said {
  const s = sim.state;
  const law = lawView(s);
  const c = caseOf(sim, caseId);
  if (!law || !c) return no('There is no such file.');
  const option = prepOptions(sim, c).find((o) => o.id === id);
  if (!option || option.reason) return no(option?.reason ?? 'Not now.');
  if (id === 'expert' && !spend(sim, 0.7)) return no('You cannot afford the report.');
  if (id === 'bribe' && !spend(sim, 3)) return no('You do not have that much in cash.');
  const month = monthOf(s.day);
  law.prep = { month, done: PREP_A_MONTH - prepLeft(sim) + 1 };
  c.prep.push(id);
  const who = c.clientNpcId ? s.npcs[c.clientNpcId] : undefined;
  const good = sim.rng.legal.chance(0.65);
  let note: string;
  switch (id) {
    case 'papers':
      note = `You have read everything. ${standingWords(c)}`;
      break;
    case 'client':
      if (c.side === 'defence') {
        note = c.merit < 40 ? `${who?.firstName ?? 'Your client'} did it, more or less, and stops just short of telling you so.` : c.merit < 60 ? `${who?.firstName ?? 'Your client'} has an answer for everything except the one thing you ask twice.` : `You believe ${who?.firstName ?? 'your client'}. That makes it harder to sleep, not easier.`;
        if (who) who.relationship = clamp(who.relationship + 10, -100, 100);
      } else note = c.merit >= 50 ? 'Clear, steady, and angry in the right places. A jury will like them.' : 'They change two details while you are there. You write both versions down.';
      break;
    case 'witness':
      note = good ? 'You find somebody who saw it, and they agree to come.' : 'Three doors, two dogs and one man who saw nothing at all, he says, before you have asked.';
      if (!good) c.noWitness = true;
      break;
    case 'expert':
      note = 'The report runs to forty pages. Page thirty-one is the one you wanted.';
      break;
    case 'lean':
      law.bribeExposure = clamp(law.bribeExposure + 25, 0, 100);
      law.ethics = clamp(law.ethics - 14, 0, 100);
      note = 'You do not threaten anybody. You mention the children’s school. The witness will not be coming.';
      break;
    case 'bribe':
      law.bribeExposure = clamp(law.bribeExposure + 45, 0, 100);
      law.ethics = clamp(law.ethics - 28, 0, 100);
      note = 'An envelope, a clerk, a page that was never in the bundle. Two of you know.';
      break;
  }
  c.notes.push(note);
  return { ok: true, text: note };
}

const PREP_POINTS: Record<LegalPrep, number> = { papers: 8, client: 6, witness: 10, expert: 9, lean: 16, bribe: 28 };

/** Chance of winning at the hearing: the facts, the work, and whoever stands up. Never shown as a number. */
export function caseOdds(sim: Sim, c: LegalCase): number {
  const a = sim.state.player.attributes;
  const work = (Object.keys(PREP_POINTS) as LegalPrep[]).filter((id) => c.prep.includes(id) && !(id === 'witness' && c.noWitness)).reduce((sum, id) => sum + PREP_POINTS[id], 0);
  const skill = ((a.analytical + a.publicSpeaking + a.assertiveness) / 3 - 10) * 1.6;
  return clamp((c.merit * 0.7 + 8 + work + skill + ((sim.state.law?.reputation ?? 50) - 50) * 0.15) / 100, 0.05, 0.95);
}

export function standingWords(c: LegalCase): string {
  if (!c.prep.includes('papers')) return 'You have not read the papers, so you do not know.';
  return c.merit >= 65 ? 'On the facts alone, you should win.' : c.merit >= 50 ? 'The facts lean your way.' : c.merit >= 35 ? 'It could go either way, and the other side knows it.' : 'The facts are against you.';
}

// ---------------------------------------------------------------------------------------------------------------------
// The hearing

export const hearingDue = (s: GameState, c: LegalCase): boolean => c.stage === 'review' && s.day >= c.hearingDay;

/** Why this hearing cannot be fought now; also what the playable session asks (engine/bridges.ts). */
export function hearingBlocker(sim: Sim, caseId: string): string | undefined {
  const c = caseOf(sim, caseId);
  if (!lawView(sim.state) || !c || c.stage !== 'review') return 'There is no such hearing.';
  return hearingDue(sim.state, c) ? undefined : 'The hearing is not until later.';
}

const SENTENCES = { small: [2, 24], major: [26, 150], high: [80, 420] } as const;

export function sentenceText(weeks: number): string {
  if (weeks < 9) return `${weeks} weeks`;
  if (weeks < 52) return `${Math.round(weeks / 4.35)} months`;
  const years = Math.round(weeks / 26) / 2;
  const whole = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][Math.floor(years)] ?? String(Math.floor(years));
  return years === 1 ? 'one year' : `${whole}${Number.isInteger(years) ? '' : ' and a half'} years`;
}

/** Stand up and argue it, agree terms with the other side, or send the junior. */
export function hearing(sim: Sim, caseId: string, how: 'fight' | 'deal' | 'junior', won?: boolean): Said {
  const s = sim.state;
  const why = hearingBlocker(sim, caseId);
  if (why && how !== 'deal') return no(why);
  const c = caseOf(sim, caseId);
  if (!c || c.stage !== 'review') return no('There is no such hearing.');
  if (how === 'deal' && !c.prep.includes('papers')) return no('Read the papers before you offer terms.');
  const law = s.law!;
  const court = s.courtCases?.find((x) => x.id === c.courtCaseId);
  const accused = c.clientNpcId ? s.npcs[c.clientNpcId] : undefined;
  const name = accused ? fullName(accused) : 'The accused';
  const odds = caseOdds(sim, c) - (how === 'junior' ? 0.15 : 0);
  const victory = how === 'deal' ? undefined : won ?? sim.rng.legal.chance(odds);
  const guilty = how === 'deal' ? c.merit < 80 || c.side === 'prosecution' : c.side === 'prosecution' ? victory! : !victory;
  const [lo, hi] = SENTENCES[c.stake];
  const money_ = c.kind === 'civil' || c.kind === 'corporate';
  let weeks = guilty && !money_ ? sim.rng.legal.int(lo, hi) : 0;
  if (how === 'deal') weeks = Math.ceil(weeks / 2);
  const verdict: NonNullable<CourtCase['verdict']> = how === 'deal' ? (money_ ? 'settled' : 'plea') : guilty ? 'guilty' : 'not_guilty';

  c.stage = 'closed';
  c.result = how === 'deal' ? 'settled' : victory ? 'won' : 'lost';
  const size = c.stake === 'high' ? 8 : c.stake === 'major' ? 5 : 3;
  if (how !== 'deal') {
    if (victory) law.wins += 1; else law.losses += 1;
    law.reputation = clamp(law.reputation + (victory ? size : -Math.ceil(size * 0.7)), 0, 100);
  }
  const share = how === 'deal' ? 0.6 : how === 'junior' ? 0.5 : 1;
  const fee = multiply(c.fee, share);
  addMoney(sim, fee);

  const fate = money_
    ? guilty ? `${name} has to pay, and will be paying for some time.` : `${name} pays nothing.`
    : weeks ? `${name} gets ${sentenceText(weeks)}.` : guilty ? `${name} is fined and goes home.` : `${name} goes home.`;
  const lead = how === 'deal'
    ? money_ ? 'You settle it in a corridor, ten minutes before the doors open.' : c.side === 'defence' ? 'They plead to something smaller.' : 'You take a plea to something smaller.'
    : how === 'junior'
      ? victory ? 'Your junior wins it, and is polite about it afterwards.' : 'Your junior loses it. You were not there, which is what the client will remember.'
      : money_ ? (victory ? 'The judge finds for you.' : 'The judge finds against you, at length.')
        : victory ? (c.side === 'defence' ? 'Not guilty.' : 'Guilty.') : c.side === 'defence' ? 'Guilty. You had expected it, and you had not said so.' : 'Not guilty. They walk out past you without a glance.';
  c.outcome = `${lead} ${fate}`;

  if (court) {
    court.verdict = verdict;
    court.status = 'closed';
    court.ruling = `${verdict === 'not_guilty' ? `Acquitted of ${c.charge}.` : verdict === 'settled' ? `Settled on ${c.charge}.` : verdict === 'plea' ? `Pleaded guilty to a lesser charge.` : `Convicted of ${c.charge}.`} ${fate}`;
    const incident = incidentOf(s, court);
    if (incident) incident.status = 'tried';
    if (court.justiceCaseId) setCaseStatus(sim, court.justiceCaseId, guilty ? 'convicted' : 'acquitted', weeks ? { sentenceYears: weeks / 52 } : undefined);
  }
  if (accused) {
    if (c.side === 'defence') {
      accused.relationship = clamp(accused.relationship + (victory ? 45 : how === 'deal' ? 5 : -20), -100, 100);
      if (victory) accused.favour = clamp(accused.favour + 3, 0, 10);
      else if (how !== 'deal' && !c.prep.length) accused.grudge = clamp(accused.grudge + 3, 0, 10);
    } else if (guilty) accused.grudge = clamp(accused.grudge + (c.prep.includes('lean') ? 5 : 2), 0, 10);
  }
  // A lost case nobody prepared is a complaint waiting to be written.
  if (how !== 'deal' && !victory && !c.prep.length) law.bribeExposure = clamp(law.bribeExposure + 15, 0, 100);
  if (c.stake !== 'small' || c.result === 'won') {
    log(sim, { kind: 'milestone', title: `${c.title}: ${c.result === 'won' ? 'won' : c.result === 'lost' ? 'lost' : 'agreed'}`, text: c.outcome, significance: c.stake === 'high' ? 4 : 2, eventId: 'law_verdict', ...(accused ? { npcIds: [accused.id] } : {}) });
  }
  return { ok: true, text: c.outcome };
}

export function clearLawCase(sim: Sim, caseId: string): void {
  const law = sim.state.law;
  if (law?.cases) law.cases = law.cases.filter((c) => c.id !== caseId || c.stage !== 'closed');
}

// ---------------------------------------------------------------------------------------------------------------------
// Complaints

export function answerComplaint(sim: Sim, how: 'admit' | 'fight' | 'ignore'): Said {
  const s = sim.state;
  const law = s.law;
  if (!law?.complaint) return no('Nobody has complained about you.');
  const by = s.npcs[law.complaint.byId];
  const name = by ? fullName(by) : 'The complainant';
  if (how === 'admit') {
    addMoney(sim, neg(weeksMoney(sim, 4)));
    law.suspendedUntil = s.day + 182;
    law.reputation = clamp(law.reputation - 12, 0, 100);
    law.bribeExposure = Math.round(law.bribeExposure / 3);
    delete law.complaint;
    const text = 'You own up. A fine, six months’ suspension, and your name in the back pages of the professional journal.';
    log(sim, { kind: 'milestone', title: 'Suspended from practice', text, significance: 3, eventId: 'law_suspended' });
    return { ok: true, text };
  }
  const chance = clamp(law.bribeExposure / 130 + (how === 'ignore' ? 0.2 : 0), 0.05, 0.85);
  delete law.complaint;
  if (sim.rng.legal.chance(chance)) {
    strikeOff(sim, `${name}’s complaint is upheld.`);
    return { ok: true, text: `The tribunal believes ${name}. You are struck off, and somebody comes for your door pass.` };
  }
  law.bribeExposure = Math.round(law.bribeExposure / 2);
  if (by) by.grudge = clamp(by.grudge + 3, 0, 10);
  return { ok: true, text: `The tribunal does not believe ${name}. You shake hands with your own lawyer and do not look round.` };
}

function strikeOff(sim: Sim, why: string): void {
  const s = sim.state;
  const law = s.law!;
  law.active = false;
  law.employed = false;
  law.disbarred = true;
  if (lawyerJob(s)) s.player.job = undefined;
  for (const c of law.cases ?? []) releaseCase(s, c);
  law.cases = [];
  if (!s.player.flags.includes('disbarred')) s.player.flags.push('disbarred');
  const text = `${s.player.firstName} ${s.player.surname} is struck off. ${why}`;
  (s.headlines ??= []).push({ day: s.day, kind: 'divergence', title: 'Lawyer struck off', text });
  log(sim, { kind: 'milestone', title: 'Struck off', text, significance: 5, eventId: 'law_struck_off' });
}

function releaseCase(s: GameState, c: LegalCase): void {
  const court = s.courtCases?.find((x) => x.id === c.courtCaseId);
  if (!court || c.stage !== 'review') return;
  if (c.side === 'defence') delete court.defenceId; else delete court.prosecutorId;
}

// ---------------------------------------------------------------------------------------------------------------------
// Getting on

export function promotionReady(sim: Sim): { ready: boolean; next: string; needs: string } {
  const s = sim.state;
  const law = s.law;
  if (!law?.active || law.rank === 0 || law.rank >= 3) return { ready: false, next: '', needs: '' };
  const next = lawRankName(s, law.rank + 1);
  const years = law.qualifiedDay === undefined ? 0 : (s.day - law.qualifiedDay) / 365.25;
  const [wantYears, wantWins, wantName] = law.rank === 1 ? [6, 5, 55] : [13, 10, 64];
  const needs =
    law.complaint || (law.suspendedUntil ?? 0) > s.day ? 'Not while there is a complaint against you.'
      : years < wantYears! ? `They will not look at anybody with less than ${wantYears === 6 ? 'six' : 'thirteen'} years behind them.`
        : law.wins < wantWins! ? 'You have not won enough cases that people remember.'
          : law.reputation < wantName! ? 'Your name is not good enough yet.'
            : law.ethics < 45 ? 'There is talk about how you win. Nobody will say it to you directly.' : '';
  return { ready: !needs, next, needs };
}

export function promoteLawyer(sim: Sim): Said {
  const s = sim.state;
  const check = promotionReady(sim);
  if (!check.ready) return no(check.needs || 'There is nothing to apply for.');
  const soon = pace(sim, 'law_promotion', YEAR);
  if (soon) return no(soon);
  const law = s.law!;
  if (!sim.rng.legal.chance(clamp(0.35 + (law.reputation - 50) * 0.012, 0.3, 0.9))) return { ok: true, text: `They thank you for applying to be ${withArticle(check.next)}. The letter is two lines long. You can try again next year.` };
  law.rank += 1;
  const job = law.employed ? lawyerJob(s) : undefined;
  if (job && law.rank === 2 && job.level < 2) Object.assign(job, { level: 2, levelSince: s.day });
  if (law.rank === 3) {
    // The bench pays its own salary, and nobody sits on it from a firm.
    if (job) s.player.job = undefined;
    law.employed = false;
    for (const c of law.cases ?? []) releaseCase(s, c);
    law.cases = [];
  }
  const text = law.rank === 3 ? 'You no longer argue. You decide, and the arguments follow you home.' : 'Bigger cases, better chairs, and people who laugh before you have finished the joke.';
  log(sim, { kind: 'milestone', title: `Made ${check.next}`, text, significance: 4, eventId: 'law_promotion' });
  return { ok: true, text: `You are ${withArticle(check.next)}. ${text}` };
}

// ---------------------------------------------------------------------------------------------------------------------
// The month

/** Pay for a month, or undefined when there is none. Barristers live on their fees, with a little duty work under it. */
export function lawPay(sim: Sim): Money | undefined {
  const law = lawView(sim.state);
  const day = sim.state.day;
  if (!law || law.employed || (law.suspendedUntil ?? 0) > day || (law.training?.lectures ?? 0) > day) return undefined;
  if (law.route === 'attorney' && law.rank === 0) return undefined;
  const weeks = law.route === 'barrister' && law.rank > 0 && law.rank < 3 ? 0.7 : PAY_WEEKS[law.rank]!;
  return weeksMoney(sim, (weeks * 52) / 12);
}

const QUIET: Record<LawRoute, readonly string[]> = {
  solicitor: ['Two house sales, one will, and a boundary dispute about eleven inches of hedge.', 'A month of letters beginning “Further to ours of the 4th”.', 'Duty nights at the police station. Everybody was just walking past.'],
  barrister: ['A month of adjournments. You have read the same novel on six different trains.', 'Three hearings, nine minutes in total.', 'The clerk says things will pick up. The clerk always says that.'],
  attorney: ['Two hundred hours billed, all of it to somebody else’s case.', 'Closings, leases, and lunch at the desk.', 'Document review. You dream in footnotes.'],
  rechtsanwalt: ['Tenancy disputes, mostly about stairwells.', 'A month of deadlines, each with its own stamp.', 'Two inheritances and a parking space.'],
};

/** A letter in the Inbox, through the shared flow. */
function notice(sim: Sim, title: string, text: string, tone: 'neutral' | 'good' | 'bad' | 'warning', caseId?: string): void {
  resolveAction(sim, { system: 'law', kind: 'notice', actor: { type: 'system', name: 'law' }, origin: 'monthly_tick', inputs: { title, text, tone }, stream: 'legal', refs: caseId ? { caseIds: [caseId] } : {} });
}
registerActionHandler('law', 'notice', (_sim, request) => {
  const text = String(request.inputs.text ?? '');
  return { ok: true, outcome: 'notice', text, inbox: { title: String(request.inputs.title ?? ''), text, tone: request.inputs.tone as 'neutral', importance: 4 }, tags: ['law'], ...(request.refs ? { refs: request.refs } : {}) };
});

export function lawMonthly(sim: Sim): void {
  const s = sim.state;
  courtsMonthly(sim);
  matchJob(sim);
  const law = s.law;
  if (!law?.active) return;
  if (s.player.retired) {
    for (const c of law.cases ?? []) releaseCase(s, c);
    law.active = false;
    law.cases = [];
    return;
  }
  if (s.player.paths.crime.busy === 'prison') { strikeOff(sim, 'A lawyer with a prison sentence is not a lawyer.'); return; }
  law.cases ??= [];
  const pay = lawPay(sim);
  if (pay) addMoney(sim, pay);
  if (law.route === 'attorney' && law.training && s.day < (law.training.lectures ?? 0)) addMoney(sim, neg(weeksMoney(sim, TUITION_WEEKS_A_YEAR / 12)));
  if (law.training && s.day >= law.training.until) sitExam(sim);

  for (const c of law.cases) {
    if (c.stage !== 'review') continue;
    if (s.day >= c.hearingDay + 28) {
      const said = hearing(sim, c.id, 'junior');
      notice(sim, `${c.title}: your junior went`, `You were not there on the day. ${said.text}`, c.result === 'won' ? 'neutral' : 'bad', c.courtCaseId);
    } else if (hearingDue(s, c)) notice(sim, `${c.title}: the hearing is now`, c.side === 'defence' ? `${c.client} is waiting outside the court for you.` : 'The court is waiting for you.', 'warning', c.courtCaseId);
  }

  if (law.complaint && s.day >= law.complaint.hearingDay) notice(sim, 'The tribunal met without you', answerComplaint(sim, 'ignore').text, 'bad');
  if (!law.active) return;
  if (!law.complaint && law.bribeExposure >= 12 && sim.rng.legal.chance(law.bribeExposure / 500)) {
    const pool = (law.opponents ?? []).filter((id) => s.npcs[id] && isAlive(s.npcs[id]!));
    if (pool.length) {
      const by = s.npcs[sim.rng.legal.pick(pool)]!;
      law.complaint = { byId: by.id, about: law.bribeExposure >= 40 ? 'interfering with a witness and a missing page' : law.ethics < 70 ? 'a visit to a witness' : 'a client who says you never opened the file', day: s.day, hearingDay: s.day + 90 };
      notice(sim, 'A complaint about you', `${fullName(by)} has reported you over ${law.complaint.about}. The tribunal sits in three months.`, 'bad');
    }
  }

  const studying = (law.training?.lectures ?? 0) > s.day;
  const waiting = law.rank >= 3 ? openCases(s).length : briefsOnOffer(sim).length;
  if (!studying && waiting < 2 && (waiting === 0 && !law.cases.some((c) => c.stage === 'review') || sim.rng.legal.chance(law.rank >= 3 ? 0.7 : 0.45))) localMatter(sim);
  law.note = law.cases.some((c) => c.stage === 'review') || law.rank >= 3 || law.training?.lectures && studying ? undefined : sim.rng.text.pick([...QUIET[routeOf(s).id]]);
  law.reputation = clamp(law.reputation + (law.reputation < 45 ? 0.5 : 0), 0, 100);
}

/** Cases nobody the player knows is arguing are heard without them, on the evidence. */
function courtsMonthly(sim: Sim): void {
  const s = sim.state;
  const mine = new Set((s.law?.active ? s.law.cases ?? [] : []).filter((c) => c.stage === 'review').map((c) => c.courtCaseId));
  for (const c of openCases(s)) {
    if (mine.has(c.id) || s.day - c.filedDay < NPC_CASE_WAIT) continue;
    const incident = incidentOf(s, c);
    const guilty = sim.rng.legal.chance(clamp(0.18 + (incident ? evidenceStrength(incident) : 0) * 0.005, 0.15, 0.85));
    c.verdict = guilty ? 'guilty' : 'not_guilty';
    c.status = 'closed';
    c.ruling = guilty ? `Convicted of ${c.charges[0] ?? 'the charge'}.` : `Acquitted of ${c.charges[0] ?? 'the charge'}.`;
    if (incident) incident.status = 'tried';
    if (c.justiceCaseId) setCaseStatus(sim, c.justiceCaseId, guilty ? 'convicted' : 'acquitted');
  }
}
