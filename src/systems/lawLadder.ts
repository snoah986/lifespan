/**
 * The ten steps of a life in the law, from the first petty theft to the highest court, and the work each one brings.
 * A trainee carries the bag at a shoplifting; a KC stands between somebody and a life sentence; a judge at the top
 * decides whether the others got it right. `LawState.rank` (training, qualified, senior, bench) still says which kind of
 * lawyer this is; the step says how far up.
 */
import { dayFromIso, yearOfDay } from '../engine/calendar';
import type { GameState, LawRoute, LawState } from '../engine/state';
import type { IncidentKind } from '../contracts/incidents';
import { byCountry } from '../world/countries';
import { statuteOf } from './statutes';

export type LawStep = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
const RANK: readonly number[] = [0, 1, 1, 1, 2, 2, 3, 3, 3, 3];
/** Where somebody stands who has a rank and no step: lives from before the ladder had ten of them. */
const FIRST: readonly LawStep[] = [0, 1, 4, 7];

export const stepOf = (law: Pick<LawState, 'rank' | 'step'>): LawStep =>
  (law.step !== undefined && RANK[law.step] === law.rank ? law.step : FIRST[law.rank] ?? 1) as LawStep;
export const rankAt = (step: LawStep): number => RANK[step]!;

const TITLES: Record<LawRoute, readonly string[]> = {
  solicitor: ['Trainee solicitor', 'Duty solicitor', 'Solicitor', 'Senior solicitor', 'Partner', 'Senior partner', 'District judge', 'Circuit judge', 'High Court judge', 'Supreme Court justice'],
  barrister: ['Pupil barrister', 'Junior barrister', 'Barrister', 'Leading barrister', 'KC', 'Head of chambers', 'District judge', 'Circuit judge', 'High Court judge', 'Supreme Court justice'],
  attorney: ['Law student', 'Junior associate', 'Associate', 'Senior associate', 'Partner', 'Name partner', 'Criminal Court judge', 'State Supreme Court justice', 'Appellate judge', 'Chief Judge of the state'],
  rechtsanwalt: ['Rechtsreferendar', 'Junior Rechtsanwalt', 'Rechtsanwalt', 'Senior Rechtsanwalt', 'Partner', 'Senior partner', 'Judge at the Amtsgericht', 'Judge at the Landgericht', 'Judge at the Kammergericht', 'Judge at the Federal Court of Justice'],
};

export function stepTitle(s: Pick<GameState, 'day'>, route: LawRoute, step: LawStep): string {
  const name = TITLES[route][step]!;
  const year = yearOfDay(s.day);
  if (name === 'KC') return year >= 1952 && year < 2022 ? 'QC' : name;
  if (route === 'solicitor' || route === 'barrister') {
    if (step === 6 && year < 2000) return 'Stipendiary magistrate';
    if (step === 7 && year < 1972) return 'County court judge';
    if (step === 9 && year < 2009) return 'Law Lord';
  }
  return name;
}

/** What the work is on this step, in a line. */
export const STEP_WORK: readonly string[] = [
  'You carry the files, and stand up for the easy part of small cases.',
  'Small cases, many of them: missing bicycles, market scales, fights over nothing.',
  'Proper cases with somebody’s job or home on the end of them.',
  'Serious trials. Armed robbery, big frauds, people badly hurt.',
  'Murder, and money on a scale that has its own building.',
  'The cases with your name on the front page, and a whole office to feed.',
  'The first court. Forty people a day, each of whom thinks they are the only one.',
  'Trials with a jury. You say how long.',
  'The worst cases there are, and the appeals from everybody below.',
  'The last word. After you there is nobody to ask.',
];

/** The gravest matter each step may touch (1–5), and the smallest worth its while. */
export const GRAVEST: readonly number[] = [2, 2, 3, 4, 5, 5, 3, 4, 5, 5];
export const SLIGHTEST: readonly number[] = [1, 1, 1, 2, 3, 4, 1, 2, 3, 4];

/** Weekly pay in weeks of average earnings. */
export const STEP_PAY: readonly number[] = [0.75, 1.2, 1.6, 2.1, 3.3, 4.5, 3.4, 4.2, 6, 6.8];

interface Climb { years: number; wins: number; name: number }
/** What it takes to reach a step: years since qualifying, wins (or rulings, on the bench) and a good name. */
export const CLIMB: Readonly<Record<number, Climb>> = {
  2: { years: 1.5, wins: 2, name: 46 }, 3: { years: 4, wins: 4, name: 52 }, 4: { years: 8, wins: 8, name: 60 }, 5: { years: 13, wins: 14, name: 70 },
  6: { years: 10, wins: 8, name: 60 }, 7: { years: 14, wins: 10, name: 64 }, 8: { years: 19, wins: 12, name: 72 }, 9: { years: 25, wins: 20, name: 82 },
};

/** Where the next step can lead: up the firm, or across to the bench. */
export function nextSteps(step: LawStep): LawStep[] {
  return ({ 1: [2], 2: [3], 3: [4], 4: [5, 6], 5: [7], 6: [7], 7: [8], 8: [9] } as Partial<Record<number, LawStep[]>>)[step] ?? [];
}

/** Whether a killing costs the killer their life if the trial is lost: the law of the day, or one the player brought in. */
export function gallows(s: Pick<GameState, 'country' | 'day' | 'statutes'>): boolean {
  if (statuteOf(s, 'death_penalty') !== 'as_is') return true;
  // Britain hanged nobody for murder after the Act of 8 November 1965. New York's last execution was on 15 August 1963
  // (deathpenaltyinfo.org/state-and-federal-info/state-by-state/new-york).
  return s.day < byCountry(s.country, { UK: dayFromIso('1965-01-01'), US: dayFromIso('1963-08-16'), DE: 0 });
}

/**
 * New York again, from the law of 1995 until its highest court struck it down on 24 June 2004 (People v. LaValle). A few
 * people were sentenced to death. Nobody was executed, and the last of them had a life sentence by 2007 (same source).
 * ASSUMED: the start of the law on 1 September 1995, and how often a jury chose it.
 */
export const deathRow = (s: Pick<GameState, 'country' | 'day'>): boolean =>
  byCountry(s.country, { UK: false, US: s.day >= dayFromIso('1995-09-01') && s.day < dayFromIso('2004-06-24'), DE: false });

export interface Matter { kind: IncidentKind; severity: number; summary: string; evidence: readonly [string, string]; from?: number; charge?: string; until?: number }

/** What came before the courts here. People and places are made up; the kinds of trouble are not. */
export const LOCAL_MATTERS: readonly Matter[] = [
  // 1: small enough to be over by lunch
  { kind: 'theft', severity: 1, summary: 'A bicycle left a railing in broad daylight. {name} says it looked like {name}’s own.', evidence: ['The bicycle, which has a child’s seat on it', 'A greengrocer who saw the whole thing'] },
  { kind: 'theft', severity: 1, summary: 'Two tins of salmon and a bar of chocolate went out of a shop under a coat. The coat was {name}’s.', evidence: ['The salmon', 'A shop assistant who did not want to call anybody'] },
  { kind: 'violence', severity: 1, summary: 'Words in a bus queue became a push, and the push became a bruise. {name} says the other one pushed first.', evidence: ['A photograph of the bruise', 'A queue of eleven people looking the other way'] },
  { kind: 'negligence', severity: 1, summary: 'A dog called Duke has bitten its third postman. {name} says Duke is a lovely dog.', evidence: ['Three pairs of trousers', 'Duke'] },
  { kind: 'fraud', severity: 1, summary: '{name} rode the trains for a year on a season ticket with somebody else’s name on it.', evidence: ['The ticket', 'An inspector with a long memory'] },
  { kind: 'other', severity: 1, summary: '{name} sang under a neighbour’s window from midnight to four, and then hit the constable’s hat.', evidence: ['The hat', 'Seven neighbours, all awake'], charge: 'drunk and disorderly conduct' },
  { kind: 'business_misconduct', severity: 1, summary: 'A café was selling yesterday’s pies as today’s. {name} did the labels.', evidence: ['A pie', 'A roll of labels with the dates cut off'] },
  { kind: 'theft', severity: 1, summary: 'The Christmas club money was short by the price of a coat. {name} looked after the tin.', evidence: ['The tin', 'A new coat'] },
  // 2
  { kind: 'theft', severity: 2, summary: 'A lorry-load of cigarettes went missing between the depot and the shop. {name} was driving it.', evidence: ['The depot’s log, with one page in a different hand', 'A lad who says he helped unload it'] },
  { kind: 'theft', severity: 2, summary: 'A till was short every Friday for three months. {name} worked Fridays.', evidence: ['The till rolls, kept in a biscuit tin', 'The owner, who has already decided'] },
  { kind: 'violence', severity: 2, summary: 'A fight outside a pub on a Saturday night. One man broke a wrist, and {name} was still there when the police came.', evidence: ['Two statements that disagree about who started it', 'The hospital’s note on the wrist'] },
  { kind: 'negligence', severity: 2, summary: 'A scaffold came down on a wet morning and a man lost his foot. {name} signed it off as safe.', evidence: ['The inspection form, dated the wrong day', 'The foreman, who warned them'] },
  { kind: 'theft', severity: 2, summary: 'Lead has been going from the church roof a sheet at a time. {name} has a ladder and a van.', evidence: ['A scrap dealer’s receipt', 'The verger, who saw a van but not a face'] },
  { kind: 'theft', severity: 2, summary: 'A lodger moved out, and so did the landlady’s rings. {name} was the lodger.', evidence: ['A pawn ticket', 'The landlady, who liked them and says so'] },
  { kind: 'violence', severity: 2, summary: 'Two neighbours fell out over a fence, and one of them hit the other with a piece of it. {name} says it was the other way about.', evidence: ['A length of fence', 'A photograph of two people with black eyes'] },
  { kind: 'violence', severity: 2, summary: 'A bus conductor was pushed off the platform at a stop. {name} had been arguing with him about the fare.', evidence: ['Nine passengers, with nine versions', 'The conductor’s torn jacket'], until: 2005 },
  { kind: 'fraud', severity: 2, summary: 'A widow paid three times for one roof. {name} did not repair it any of the three times.', evidence: ['Three invoices', 'The roof'] },
  { kind: 'fraud', severity: 2, summary: 'Somebody sold the same second-hand car to two people on one afternoon. {name} signed both papers.', evidence: ['Two signed papers', 'A small advertisement in the local paper'] },
  { kind: 'negligence', severity: 2, summary: 'Thirty people were ill after a christening tea. {name} did the ham.', evidence: ['The council’s report on the ham', 'A cousin who did not eat it and is fine'] },
  // 3
  { kind: 'violence', severity: 3, summary: 'A landlord was hurt in an argument over the rent. {name} says he fell.', evidence: ['A neighbour who heard it through the wall', 'The doctor’s report'] },
  { kind: 'fraud', severity: 3, summary: 'Eleven people paid a deposit on the same flat. {name} collected all eleven.', evidence: ['Eleven receipts in one handwriting', 'A bank book with the deposits in it'] },
  { kind: 'fraud', severity: 3, summary: 'A charity for injured seamen could not name one injured seaman it had helped. {name} kept the accounts.', evidence: ['Two sets of accounts', 'A former volunteer with a good memory'] },
  { kind: 'business_misconduct', severity: 3, summary: 'A factory had been running its waste into the canal at night. {name} managed the site.', evidence: ['A night watchman’s diary', 'The samples from the canal'] },
  { kind: 'theft', severity: 3, summary: 'A house was emptied while the family was at a funeral. {name} was found with the clock.', evidence: ['The clock', 'A dealer who keeps no records, and says so'] },
  { kind: 'negligence', severity: 3, summary: 'A care home had two staff on for sixty residents the night of the fire. {name} set the rota.', evidence: ['The rota', 'The fire officer’s report'], from: 1970 },
  { kind: 'violence', severity: 3, summary: 'A wedding ended with the best man in hospital. {name} is the brother of the bride.', evidence: ['A broken bottle with half a fingerprint', 'The band, who kept playing'] },
  { kind: 'fraud', severity: 3, summary: 'A payroll clerk had been paying a man who does not exist. {name} was the clerk, and the man had the same address.', evidence: ['Four years of wage slips', 'The bank’s letter'] },
  { kind: 'negligence', severity: 3, summary: 'A boiler blew in a block of flats, and a tenant was badly burned. {name} had said it could wait until spring.', evidence: ['Two letters from the tenant', 'The engineer’s note, with “spring” on it'] },
  { kind: 'business_misconduct', severity: 3, summary: 'A butcher’s scales had been reading heavy for eleven years. {name} owns the shop.', evidence: ['The scales', 'An inspector who weighed his own chops'] },
  { kind: 'corruption', severity: 3, summary: 'Market pitches were going to whoever left an envelope. {name} gave out the pitches.', evidence: ['A list with ticks on it', 'A stallholder who stopped paying'] },
  // 4: people badly hurt, money that ruins hundreds
  { kind: 'corruption', severity: 4, summary: 'Three council building contracts in a row went to the same brother-in-law. {name} chaired the committee.', evidence: ['The committee’s minutes', 'A holiday nobody can explain paying for'] },
  { kind: 'fraud', severity: 4, summary: 'An investment club paid everyone very well until the month it paid nobody. {name} ran it from a spare room.', evidence: ['A ledger with a second ledger inside it', 'Letters from forty-one members'] },
  { kind: 'robbery', severity: 4, summary: 'A wages van was stopped on a bridge by men with a shotgun. {name} had hired the car they left in.', evidence: ['A hire form', 'A guard who remembers a voice'], charge: 'armed robbery' },
  { kind: 'robbery', severity: 4, summary: 'A post office was held up ten minutes before closing. The postmistress says it was {name}, whom she taught to read.', evidence: ['The postmistress', 'A glove'], charge: 'armed robbery' },
  { kind: 'negligence', severity: 4, summary: 'A coach went off the road with a football club on board, and two did not come home. {name} had been driving for nineteen hours.', evidence: ['The log book, filled in with one pen', 'The other driver, who refused the shift'], charge: 'causing death by dangerous driving' },
  { kind: 'violence', severity: 4, summary: 'A warehouse burned with the night watchman in it. He lived. {name} owned the warehouse and had just doubled the insurance.', evidence: ['A petrol can', 'The watchman, who smelled it first'], charge: 'arson' },
  { kind: 'violence', severity: 4, summary: 'A pub argument about nothing ended with one push and a kerb. The man died on the Tuesday. {name} pushed him.', evidence: ['Four drinkers who all looked down at the wrong moment', 'The pathologist’s two pages'], charge: 'manslaughter' },
  { kind: 'drugs', severity: 4, summary: 'Customs opened a crate of tinned tomatoes and found it lighter than tomatoes. {name} signed for the crate.', evidence: ['One tin', 'A shipping clerk who has moved away'], charge: 'smuggling drugs', from: 1965 },
  // 5: a life at the end of it
  { kind: 'violence', severity: 5, summary: 'A shopkeeper was found behind his own counter on a Monday morning. {name} owed him money, and had said so in the pub.', evidence: ['A receipt book with one page torn out', 'A cleaner who saw a light on'], charge: 'murder' },
  { kind: 'violence', severity: 5, summary: 'A man went into the river on New Year’s Eve with his hands tied. {name} was his business partner.', evidence: ['A length of cord from a particular shop', 'A taxi driver who took one passenger home, not two'], charge: 'murder' },
  { kind: 'violence', severity: 5, summary: 'An heiress died of something in her tea. {name} made the tea, and was in the will.', evidence: ['The cup, washed', 'A chemist’s poison register'], charge: 'murder' },
  { kind: 'violence', severity: 5, summary: 'A husband who hit his wife for twenty years was found at the bottom of the stairs. {name} is the wife’s only child.', evidence: ['A hospital record going back to the wedding', 'A neighbour who says good'], charge: 'murder' },
  { kind: 'violence', severity: 5, summary: 'Two men went into a lock-up and one came out. {name} says there was a third.', evidence: ['A boot print nobody has matched', 'A man who will say anything for a shorter sentence'], charge: 'murder' },
  { kind: 'violence', severity: 5, summary: 'A constable was shot chasing somebody over the rooftops. {name} was on a roof that night and will not say why.', evidence: ['A cartridge', 'An alibi that would end a marriage'], charge: 'murder' },
  { kind: 'fraud', severity: 5, summary: 'A pension fund had four hundred million in it on Friday, on paper. {name} was chairman of the paper.', evidence: ['Nine boxes of accounts', 'Two thousand letters from pensioners'], charge: 'fraud and false accounting', from: 1975 },
  { kind: 'negligence', severity: 5, summary: 'A ferry sailed with its bow doors open. {name} ran the company, and had been sent five memos about the doors.', evidence: ['Five memos', 'The assistant who typed the replies'], charge: 'manslaughter', from: 1975 },
  { kind: 'corruption', severity: 5, summary: 'A minister’s house was built free of charge by a firm that then built eleven hospitals. {name} was the minister.', evidence: ['The architect’s bill, marked “paid”, by nobody', 'A driver who kept a diary'], charge: 'corruption in public office' },
];
