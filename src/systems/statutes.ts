/**
 * The statute book: the laws a player can really set, what each setting does, and the one place every other system
 * asks what the law is. Only plain look-ups live here, so wages, courts, doctors and borders can all read it; passing,
 * decreeing and undoing laws is in lawmaking.ts.
 */
import type { BillArea, BillDirection, GameState } from '../engine/state';

export type StatuteId =
  | 'rent' | 'income_tax' | 'lowest_pay' | 'basic_income' | 'pension_age'
  | 'drugs' | 'death_penalty' | 'sentences' | 'police'
  | 'drink' | 'betting' | 'press' | 'marriage'
  | 'health_care' | 'university' | 'service' | 'borders' | 'water' | 'machines' | 'power';

export type StatuteGroup = 'money' | 'crime' | 'life' | 'state';
type Mods = Partial<GameState['policyModifiers']>;

export interface StatuteOption {
  readonly id: string;
  readonly label: string;
  /** What it changes, in words a voter would use. Every line here is something the simulation does. */
  readonly does: string;
  readonly mods?: Mods;
  /** What the public makes of it. */
  readonly approval?: number;
  /** How hard it is to get past a vote, 0 easy to 0.5 close to impossible. */
  readonly bold?: number;
  readonly winners?: string;
  readonly losers?: string;
  /** The older bill families, for lobbying and the back rooms. */
  readonly area?: BillArea;
  readonly direction?: BillDirection;
}
export interface Statute { readonly id: StatuteId; readonly group: StatuteGroup; readonly title: string; readonly bill: string; readonly local?: boolean; readonly executive?: boolean; /** Nobody would have thought of it before this year. */ readonly from?: number; readonly options: readonly StatuteOption[] }

export const STATUTE_GROUPS: readonly { id: StatuteGroup; label: string }[] = [
  { id: 'money', label: 'Money and homes' }, { id: 'crime', label: 'Crime and punishment' }, { id: 'life', label: 'How people live' }, { id: 'state', label: 'The state' },
];

const asIs = (does: string): StatuteOption => ({ id: 'as_is', label: 'Leave it as it is', does });

export const STATUTES: readonly Statute[] = [
  { id: 'rent', group: 'money', title: 'Rents', bill: 'Rents Bill', local: true, options: [
    asIs('Landlords ask what the area will pay.'),
    { id: 'capped', label: 'Cap them', does: 'Rents drop by a tenth, yours and your tenants’ included, and homes sell for less. Deposits get easier.', mods: { housingCostBp: -600, housingAccessBp: 300, unrestBp: -120 }, approval: 5, bold: 0.04, winners: 'renters', losers: 'landlords', area: 'housing', direction: 'tenants' },
    { id: 'slashed', label: 'Cut them by 40%', does: 'Every rent falls by two-fifths, and so does what a home will sell for. Good if you rent, bad if you own.', mods: { housingCostBp: -2500, housingAccessBp: -500, unrestBp: -250, marketBp: -300 }, approval: 9, bold: 0.28, winners: 'renters', losers: 'anyone who owns a second home', area: 'housing', direction: 'tenants' },
    { id: 'free', label: 'No limits', does: 'Rents rise by a fifth, and so do house prices. Good for whoever owns the building.', mods: { housingCostBp: 1250, housingAccessBp: -200, unrestBp: 250, marketBp: 120 }, approval: -7, bold: 0.12, winners: 'landlords', losers: 'renters', area: 'housing', direction: 'landlords' },
  ] },
  { id: 'income_tax', group: 'money', title: 'Income tax', bill: 'Finance Bill', options: [
    asIs('People pay what they pay now.'),
    { id: 'none', label: 'Abolish it', does: 'Every household keeps a fifth more. Hospitals and benefits are cut to pay for it.', mods: { welfareBp: -2000, healthBp: -2000, marketBp: 300, unrestBp: 250 }, approval: 4, bold: 0.3, winners: 'everyone with a wage', losers: 'patients and the poor', area: 'economy', direction: 'growth' },
    { id: 'low', label: 'Cut it', does: 'Every household keeps 7% more. Services get a little worse.', mods: { welfareBp: -500, healthBp: -500, marketBp: 120 }, approval: 4, bold: 0.04, winners: 'everyone with a wage', losers: 'public services', area: 'economy', direction: 'growth' },
    { id: 'high', label: 'Raise it', does: 'Every household loses 8% of what it earns. Hospitals and benefits improve.', mods: { incomeTaxBp: 800, healthBp: 900, welfareBp: 900, marketBp: -120 }, approval: -5, bold: 0.08, winners: 'patients and the poor', losers: 'everyone with a wage', area: 'economy', direction: 'redistribute' },
    { id: 'crushing', label: 'Take a third', does: 'A third of all pay goes to the state. The hospitals gleam. People with money start looking at maps.', mods: { incomeTaxBp: 3300, healthBp: 2200, welfareBp: 2200, marketBp: -700, unrestBp: 500 }, approval: -14, bold: 0.35, winners: 'the hospitals', losers: 'everyone with a wage', area: 'economy', direction: 'redistribute' },
  ] },
  { id: 'lowest_pay', group: 'money', title: 'The lowest wage', bill: 'Low Pay Bill', options: [
    asIs('Employers pay what they can get away with.'),
    { id: 'fair', label: 'Half the average wage', does: 'Nobody in work earns less than half the average. Companies pay more to run.', mods: { businessCostBp: 300, employmentAccessBp: -150, unrestBp: -120 }, approval: 6, bold: 0.06, winners: 'the low paid', losers: 'small employers', area: 'economy', direction: 'redistribute' },
    { id: 'high', label: 'Four-fifths of the average', does: 'A cleaner takes home nearly what a clerk does. Companies pay a lot more, and jobs are harder to find.', mods: { businessCostBp: 1300, employmentAccessBp: -1000, unrestBp: -100, marketBp: -200 }, approval: 7, bold: 0.22, winners: 'the low paid', losers: 'employers and people looking for work', area: 'economy', direction: 'redistribute' },
  ] },
  { id: 'basic_income', group: 'money', title: 'Money for everyone', bill: 'Citizen’s Income Bill', options: [
    asIs('You get help if you can prove you need it.'),
    { id: 'yes', label: 'Pay every adult', does: 'Every adult gets a sixth of the average wage each week, you included. Tax goes up by 6% to cover it.', mods: { incomeTaxBp: 600, welfareBp: 1500, unrestBp: -400 }, approval: 7, bold: 0.25, winners: 'everyone without much', losers: 'the Treasury', area: 'health', direction: 'invest' },
  ] },
  { id: 'pension_age', group: 'money', title: 'When people retire', bill: 'Pensions Bill', options: [
    asIs('The usual age.'),
    { id: 'early', label: 'At 55', does: 'Everyone stops at 55, you included, and draws the pension. Jobs open up behind them.', mods: { incomeTaxBp: 400, employmentAccessBp: 500, unrestBp: -120 }, approval: 7, bold: 0.18, winners: 'anyone over fifty', losers: 'taxpayers', area: 'health', direction: 'invest' },
    { id: 'late', label: 'At 72', does: 'Everyone works until 72, you included. The books balance and the buses are full of tired people.', mods: { incomeTaxBp: -200, employmentAccessBp: -300, unrestBp: 350 }, approval: -11, bold: 0.2, winners: 'the Treasury', losers: 'anyone over fifty', area: 'health', direction: 'austerity' },
  ] },

  { id: 'drugs', group: 'crime', title: 'Drugs', bill: 'Controlled Substances Bill', options: [
    asIs('Against the law, more or less.'),
    { id: 'legal', label: 'Legal and taxed', does: 'Shops sell it. No one is jailed for dealing, and a street dealer’s takings fall to a third.', mods: { policeHeatBp: -500, unrestBp: 80 }, approval: -3, bold: 0.18, winners: 'users and shopkeepers', losers: 'dealers', area: 'policing', direction: 'reform' },
    { id: 'harsh', label: 'Ten years for dealing', does: 'Any adult convicted of dealing gets at least ten years. The street price goes up by half.', mods: { policeHeatBp: 600 }, approval: 3, bold: 0.08, winners: 'worried parents', losers: 'dealers and their mothers', area: 'policing', direction: 'tough' },
  ] },
  { id: 'death_penalty', group: 'crime', title: 'The death penalty', bill: 'Capital Punishment Bill', options: [
    asIs('Whatever the courts do now.'),
    { id: 'killing', label: 'For killing', does: 'Fight a killing charge in court and lose, and you die for it. Plead guilty and you live.', mods: { policeHeatBp: 200, unrestBp: 150 }, approval: -2, bold: 0.28, winners: 'nobody who says so out loud', losers: 'the wrongly convicted', area: 'policing', direction: 'tough' },
    { id: 'treason', label: 'For killing and treason', does: 'As above, and for plotting against the state. Anyone thrown out of power faces it too, and one day that may be you.', mods: { policeHeatBp: 300, unrestBp: 400 }, approval: -6, bold: 0.36, winners: 'whoever is in power', losers: 'whoever is not', area: 'policing', direction: 'tough' },
  ] },
  { id: 'sentences', group: 'crime', title: 'Prison sentences', bill: 'Sentencing Bill', options: [
    asIs('The judges decide.'),
    { id: 'short', label: 'Halve them', does: 'Every new prison sentence is half as long, including yours.', mods: { unrestBp: 60 }, approval: -4, bold: 0.08, winners: 'prisoners and their families', losers: 'the tabloids', area: 'policing', direction: 'reform' },
    { id: 'long', label: 'Nearly double them', does: 'Every new prison sentence is almost twice as long, including yours.', mods: { unrestBp: -60 }, approval: 4, bold: 0.06, winners: 'the tabloids', losers: 'prisoners and their families', area: 'policing', direction: 'tough' },
  ] },
  { id: 'police', group: 'crime', title: 'Police powers', bill: 'Police Powers Bill', local: true, options: [
    asIs('As they are.'),
    { id: 'limited', label: 'Rein them in', does: 'Far fewer people are stopped and searched. Crimes take longer to come back to anybody.', mods: { policeHeatBp: -1500, unrestBp: -60 }, approval: -2, bold: 0.05, winners: 'young people on corners', losers: 'the police federation', area: 'policing', direction: 'reform' },
    { id: 'total', label: 'Stop anyone, any time', does: 'Stop and search more than doubles, and every crime draws more attention. People feel watched.', mods: { policeHeatBp: 2500, unrestBp: 300 }, approval: 1, bold: 0.14, winners: 'the police federation', losers: 'young people on corners', area: 'policing', direction: 'tough' },
  ] },

  { id: 'drink', group: 'life', title: 'Alcohol', bill: 'Licensing Bill', local: true, options: [
    asIs('Sold to adults, regretted by them.'),
    { id: 'banned', label: 'Ban it', does: 'Pubs, bars and restaurants lose nearly half their trade. Drinking habits barely form. Street dealers make half as much again selling it.', mods: { healthBp: 500, policeHeatBp: 300, unrestBp: 500 }, approval: -12, bold: 0.36, winners: 'smugglers and livers', losers: 'every pub in the country', area: 'health', direction: 'invest' },
  ] },
  { id: 'betting', group: 'life', title: 'Betting', bill: 'Gaming Bill', local: true, options: [
    asIs('A shop on every high street.'),
    { id: 'banned', label: 'Ban it', does: 'Gambling habits barely form, and the ones people have cost them less.', mods: { welfareBp: 400, unrestBp: 80 }, approval: -2, bold: 0.12, winners: 'the families of gamblers', losers: 'bookmakers', area: 'health', direction: 'invest' },
  ] },
  { id: 'press', group: 'life', title: 'The newspapers', bill: 'Press Bill', options: [
    asIs('They print what they like and you hear about it at breakfast.'),
    { id: 'licensed', label: 'Make them ask for a licence', does: 'Stories about you fade faster while you hold office. Editors learn to telephone first.', mods: { unrestBp: 200 }, approval: -5, bold: 0.18, winners: 'politicians', losers: 'readers', area: 'policing', direction: 'tough' },
    { id: 'state', label: 'The state runs them', does: 'While you are in power no scandal about you is printed, and the front page is written in your building.', mods: { unrestBp: 600, marketBp: -100 }, approval: -10, bold: 0.42, winners: 'whoever is in power', losers: 'the truth', area: 'policing', direction: 'tough' },
  ] },
  { id: 'marriage', group: 'life', title: 'Who can marry', bill: 'Marriage Bill', options: [
    asIs('The law of the day.'),
    { id: 'anyone', label: 'Any two adults', does: 'Two people of the same sex can marry, whatever the year.', mods: { unrestBp: 40 }, approval: 0, bold: 0.16, winners: 'couples who have waited', losers: 'nobody, though some will say so', area: 'health', direction: 'invest' },
    { id: 'narrow', label: 'A man and a woman only', does: 'Two people of the same sex cannot marry. Couples already married stay married.', mods: { unrestBp: 150 }, approval: -2, bold: 0.14, winners: 'nobody', losers: 'couples who were planning a wedding', area: 'policing', direction: 'tough' },
  ] },

  { id: 'health_care', group: 'state', title: 'Seeing a doctor', bill: 'Health Services Bill', options: [
    asIs('Paid for the way it is now.'),
    { id: 'free', label: 'Free for everyone', does: 'No bill for a doctor or a hospital, whether or not you have a job.', mods: { healthBp: 1800, incomeTaxBp: 400, unrestBp: -200 }, approval: 7, bold: 0.14, winners: 'anyone who gets ill', losers: 'insurers', area: 'health', direction: 'invest' },
    { id: 'paid', label: 'Everyone pays their own', does: 'Every visit is a bill, in full, for everyone. You included.', mods: { healthBp: -2500, incomeTaxBp: -400, unrestBp: 500 }, approval: -13, bold: 0.3, winners: 'insurers', losers: 'anyone who gets ill', area: 'health', direction: 'austerity' },
  ] },
  { id: 'university', group: 'state', title: 'University', bill: 'Higher Education Bill', options: [
    asIs('Paid for the way it is now.'),
    { id: 'free', label: 'Free, with a grant', does: 'No fees and no loans for anyone who gets in from now on.', mods: { incomeTaxBp: 150, employmentAccessBp: 100 }, approval: 5, bold: 0.08, winners: 'students', losers: 'taxpayers', area: 'health', direction: 'invest' },
    { id: 'paid', label: 'Students borrow the lot', does: 'Everyone who gets in from now on takes a loan for all of it.', mods: { incomeTaxBp: -150, unrestBp: 200 }, approval: -6, bold: 0.1, winners: 'taxpayers', losers: 'students', area: 'health', direction: 'austerity' },
  ] },
  { id: 'service', group: 'state', title: 'National service', bill: 'National Service Bill', options: [
    asIs('Whatever the army does now.'),
    { id: 'none', label: 'Nobody is called up', does: 'No young person gets the envelope, whatever the year.', mods: { unrestBp: -60 }, approval: 3, bold: 0.1, winners: 'the young', losers: 'the generals', area: 'policing', direction: 'reform' },
    { id: 'men', label: 'Every young man', does: 'Eighteen months in uniform at eighteen. That includes your sons, and they go where the war is.', mods: { employmentAccessBp: 200, unrestBp: 250 }, approval: -5, bold: 0.16, winners: 'the generals', losers: 'young men and their parents', area: 'policing', direction: 'tough' },
    { id: 'everyone', label: 'Every young person', does: 'Eighteen months in uniform at eighteen. That includes your sons and daughters, and they go where the war is.', mods: { employmentAccessBp: 300, unrestBp: 350 }, approval: -8, bold: 0.24, winners: 'the generals', losers: 'the young and their parents', area: 'policing', direction: 'tough' },
  ] },
  { id: 'borders', group: 'state', title: 'Leaving the country', bill: 'Borders Bill', options: [
    asIs('Anyone with a passport and a fare.'),
    { id: 'closed', label: 'Nobody leaves', does: 'No one can move abroad. The exceptions are whoever runs the country and their luggage.', mods: { employmentAccessBp: -150, marketBp: -300, unrestBp: 500 }, approval: -11, bold: 0.4, winners: 'whoever is in power', losers: 'anyone with a sister abroad', area: 'policing', direction: 'tough' },
  ] },
  { id: 'water', group: 'state', title: 'Rising water', bill: 'Flood Defence Bill', local: true, from: 2010, options: [
    asIs('Sandbags, and a sympathetic visit.'),
    { id: 'walls', label: 'Build barriers now', does: 'Barriers and marshes go in along the river. It costs 3% on tax and decides what the riverside looks like after 2030.', mods: { incomeTaxBp: 300, employmentAccessBp: 200, businessCostBp: 100 }, approval: 1, bold: 0.12, winners: 'anyone near the river', losers: 'taxpayers on a hill', area: 'economy', direction: 'invest' },
    { id: 'retreat', label: 'Pay people to move uphill', does: 'The lowest streets are bought up and given back to the water. Cheaper than a wall. Homes get harder to find.', mods: { incomeTaxBp: 120, housingAccessBp: -350, unrestBp: 150 }, approval: -5, bold: 0.14, winners: 'the next generation', losers: 'people who like their street', area: 'housing', direction: 'invest' },
  ] },
  { id: 'machines', group: 'state', title: 'Machines at work', bill: 'Automated Work Bill', from: 2015, options: [
    asIs('Firms buy what they like and let people go.'),
    { id: 'open', label: 'Let them rip', does: 'Tax breaks for any firm that swaps people for machines. Markets rise and jobs get harder to find.', mods: { marketBp: 400, businessCostBp: -400, employmentAccessBp: -500, unrestBp: 150 }, approval: -4, bold: 0.08, winners: 'whoever owns the machines', losers: 'whoever they replace', area: 'economy', direction: 'growth' },
    { id: 'shared', label: 'Tax the machines, share it out', does: 'A firm pays for every job it automates, and the money goes to everybody. The machines still come.', mods: { businessCostBp: 350, welfareBp: 600, unrestBp: -250 }, approval: 5, bold: 0.16, winners: 'people whose jobs are going', losers: 'the firms that built them', area: 'economy', direction: 'redistribute' },
    { id: 'slow', label: 'No machine without a vote of the staff', does: 'The people who do the job decide whether a machine does it. Jobs are safer and pay stands still.', mods: { employmentAccessBp: 450, wageBp: -150, marketBp: -300 }, approval: 3, bold: 0.14, winners: 'anyone doing a job now', losers: 'anyone wanting it cheaper', area: 'economy', direction: 'tenants' },
  ] },
  { id: 'power', group: 'state', title: 'Emergency powers', bill: 'Emergency Powers Bill', executive: true, options: [
    asIs('Votes, courts and an opposition.'),
    { id: 'total', label: 'Give all of it to me', does: 'Parliament votes itself out of a job. No more elections and no more votes: you rule by decree.', approval: -8, bold: 0.45, winners: 'you', losers: 'everyone else, eventually', area: 'policing', direction: 'tough' },
  ] },
];

export const statuteById = (id: string): Statute | undefined => STATUTES.find((x) => x.id === id);
export const statuteOption = (id: string, option: string): StatuteOption | undefined => statuteById(id)?.options.find((x) => x.id === option);

/** What the player's laws say here. `as_is` where nothing was changed. Laws stay in the country that passed them. */
export const statuteOf = (s: Pick<GameState, 'statutes' | 'country'>, id: StatuteId): string => s.statutes?.[s.country]?.[id]?.to ?? 'as_is';

/** What rents move to, against no law at all. Signed tenancies follow it the day the law changes. */
export const rentFactor = (to: string): number => ({ capped: 0.9, slashed: 0.6, free: 1.2 } as Record<string, number>)[to] ?? 1;

export const ruling = (s: Pick<GameState, 'politics'>): boolean => Boolean(s.politics?.regime);
/** Holding any office, or the whole country. */
export const inPower = (s: Pick<GameState, 'politics'>): boolean => ruling(s) || Boolean(s.politics?.office);

// ---------------------------------------------------------------------------------------------------------------------
// What each system asks

/** The share of the weekly income a tax cut gives back. */
export const taxCutShare = (s: GameState): number => ({ none: 0.2, low: 0.07 } as Record<string, number>)[statuteOf(s, 'income_tax')] ?? 0;
/** The least a full-time job may pay, as a share of the average wage. */
export const wageFloor = (s: GameState): number => ({ fair: 0.5, high: 0.8 } as Record<string, number>)[statuteOf(s, 'lowest_pay')] ?? 0;
export const basicIncomeShare = (s: GameState): number => (statuteOf(s, 'basic_income') === 'yes' ? 1 / 6 : 0);
export const lawfulRetirement = (s: GameState): number | undefined => ({ early: 55, late: 72 } as Record<string, number>)[statuteOf(s, 'pension_age')];
/** What selling on the street earns against the usual. Shops undercut it; a ban on drink gives it a second line. */
export const streetTrade = (s: GameState): number => (({ legal: 0.33, harsh: 1.5 } as Record<string, number>)[statuteOf(s, 'drugs')] ?? 1) * (statuteOf(s, 'drink') === 'banned' ? 1.5 : 1);
export const searchFactor = (s: GameState): number => ({ limited: 0.3, total: 2.4 } as Record<string, number>)[statuteOf(s, 'police')] ?? 1;
export const sentenceFactor = (s: GameState): number => ({ short: 0.5, long: 1.8 } as Record<string, number>)[statuteOf(s, 'sentences')] ?? 1;
export const pubTrade = (s: GameState): number => (statuteOf(s, 'drink') === 'banned' ? 0.55 : 1);
export const habitFactor = (s: GameState, habit: string): number => ((habit === 'drink' && statuteOf(s, 'drink') === 'banned') || (habit === 'gamble' && statuteOf(s, 'betting') === 'banned') ? 0.25 : 1);
/** How much faster a story about you dies, in points a month. */
export const pressMercy = (s: GameState): number => (!inPower(s) ? 0 : ({ licensed: 12, state: 100 } as Record<string, number>)[statuteOf(s, 'press')] ?? 0);
export const bordersClosedTo = (s: GameState): boolean => statuteOf(s, 'borders') === 'closed' && !ruling(s);

const KILLING = new Set(['murder', 'joint_enterprise', 'knife_attack']);
/** Whether losing this case in court would cost the accused their life. */
export function capital(s: GameState, crimeType: string, age: number): boolean {
  const law = statuteOf(s, 'death_penalty');
  if (age < 18 || law === 'as_is') return false;
  if (crimeType === 'treason') return law === 'treason';
  // A stabbing is only a killing when somebody died of it.
  if (crimeType === 'knife_attack') return (s.streets?.knife?.victims ?? []).some((v) => v.died && v.by === 'player');
  return KILLING.has(crimeType);
}
