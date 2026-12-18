/**
 * Political offices by country (DESIGN.md §10): who the player can become, what each rung asks for, and what it lets
 * them do. Data and pure reads only — `politics.ts` owns the rolls and the state changes.
 *
 * The ladders follow the real shape of each system: a UK ward seat, then a constituency, then a ministry, then a
 * cabinet post and the leadership; in the United States a district seat, a state seat, a congressional district or
 * City Hall, then a Senate seat or a statehouse, then a cabinet department and the presidency. Cabinet posts are
 * appointments, not elections, so they ask for a sitting rank and party standing rather than votes.
 */
import type { BillArea, BillDirection, GameState, Portfolio } from '../engine/state';

export type { BillArea, BillDirection, Portfolio };

export type PoliticsCountry = 'UK' | 'US' | 'DE';
export type OfficeTier = 'local' | 'national' | 'cabinet' | 'executive';
export type OfficeEntry = 'election' | 'appointment';
export type OfficePower = 'legislator' | 'defence' | 'home' | 'treasury' | 'foreign' | 'executive' | 'war';

export interface OfficeMinimums {
  /** Years of public life behind you, as a 0–100 credibility score. */
  credibility: number;
  /** Standing inside the party (or coalition). */
  party: number;
  /** Public approval. */
  approval: number;
  /** Media reach: fame clout, or a press operation that behaves like it. */
  media: number;
  /** Campaign funds in weeks of average earnings. */
  weeks: number;
  /** Alternative to money: media clout at this level. */
  mediaBacking: number;
  /** Alternative to money and media: street or cartel muscle. */
  underworld: number;
}

export interface PoliticalOffice {
  id: string;
  country: PoliticsCountry;
  /** Full title, as it appears in a headline. */
  title: string;
  /** The word on a ballot or a door. */
  short: string;
  /** What the seat is called where it is fought. */
  seat: string;
  /** 0 local, 1 national, 2 junior ministry, 3 cabinet/senate/governor, 4 leadership. */
  rank: number;
  tier: OfficeTier;
  entry: OfficeEntry;
  powers: OfficePower[];
  portfolio?: Portfolio;
  min: OfficeMinimums;
  /** One line on what the job actually is. */
  note: string;
  /** The office-holders list this seat belongs to (the player then appears in the world summary as its holder). */
  historyOffice?: string;
}

const M = (credibility: number, party: number, approval: number, media: number, weeks: number, mediaBacking: number, underworld: number): OfficeMinimums => ({
  credibility,
  party,
  approval,
  media,
  weeks,
  mediaBacking,
  underworld,
});

const UK_OFFICES: readonly PoliticalOffice[] = [
  {
    id: 'uk_councillor',
    country: 'UK',
    title: 'Local councillor',
    short: 'Councillor',
    seat: 'ward',
    rank: 0,
    tier: 'local',
    entry: 'election',
    powers: ['legislator'],
    min: M(0, 0, 0, 0, 0, 0, 0),
    note: 'A ward seat, a weekly surgery and a vote on the bins, the buses and the planning committee.',
  },
  {
    id: 'uk_mp',
    country: 'UK',
    title: 'Member of Parliament',
    short: 'MP',
    seat: 'constituency',
    rank: 1,
    tier: 'national',
    entry: 'election',
    powers: ['legislator'],
    min: M(20, 25, 35, 10, 8, 15, 30),
    note: 'Westminster, a constituency office, and a vote that is occasionally decisive.',
  },
  {
    id: 'uk_minister',
    country: 'UK',
    title: 'Minister of State',
    short: 'Minister',
    seat: 'government',
    rank: 2,
    tier: 'national',
    entry: 'appointment',
    powers: ['legislator'],
    min: M(35, 45, 40, 20, 12, 25, 40),
    note: 'A red box, a departmental brief and the first real say over how something is run.',
  },
  {
    id: 'uk_defence',
    country: 'UK',
    title: 'Defence Secretary',
    short: 'Defence',
    seat: 'cabinet',
    rank: 3,
    tier: 'cabinet',
    entry: 'appointment',
    powers: ['defence', 'legislator'],
    portfolio: 'defence',
    min: M(45, 55, 40, 30, 15, 35, 55),
    note: 'The forces, the procurement budget and the loyalty of people who carry rifles for a living.',
  },
  {
    id: 'uk_home',
    country: 'UK',
    title: 'Home Secretary',
    short: 'Home',
    seat: 'cabinet',
    rank: 3,
    tier: 'cabinet',
    entry: 'appointment',
    powers: ['home', 'legislator'],
    portfolio: 'home',
    min: M(45, 55, 40, 30, 15, 35, 55),
    note: 'Police, prisons, borders and the part of the state that knocks on doors at five in the morning.',
  },
  {
    id: 'uk_treasury',
    country: 'UK',
    title: 'Chancellor of the Exchequer',
    short: 'Treasury',
    seat: 'cabinet',
    rank: 3,
    tier: 'cabinet',
    entry: 'appointment',
    powers: ['treasury', 'legislator'],
    portfolio: 'treasury',
    min: M(50, 60, 40, 35, 25, 40, 60),
    note: 'The fiscal event, the bond market and every promise anyone in the party has ever made.',
  },
  {
    id: 'uk_foreign',
    country: 'UK',
    title: 'Foreign Secretary',
    short: 'Foreign',
    seat: 'cabinet',
    rank: 3,
    tier: 'cabinet',
    entry: 'appointment',
    powers: ['foreign', 'legislator'],
    portfolio: 'foreign',
    min: M(45, 55, 40, 40, 15, 40, 55),
    note: 'Allies, embassies, sanctions and the phone call that comes at three in the morning.',
  },
  {
    id: 'uk_pm',
    country: 'UK',
    title: 'Prime Minister',
    short: 'PM',
    seat: 'party leadership',
    rank: 4,
    tier: 'executive',
    entry: 'election',
    powers: ['executive', 'war', 'legislator'],
    min: M(60, 70, 45, 45, 30, 50, 70),
    historyOffice: 'uk_prime_minister',
    note: 'The door of Number 10, a party that wants something from you, and the power to take the country to war.',
  },
];

const US_OFFICES: readonly PoliticalOffice[] = [
  {
    id: 'us_council',
    country: 'US',
    title: 'City council member',
    short: 'Council',
    seat: 'district',
    rank: 0,
    tier: 'local',
    entry: 'election',
    powers: ['legislator'],
    min: M(0, 0, 0, 0, 0, 0, 0),
    note: 'A district seat, a zoning variance and a phone that rings about rubbish collection.',
  },
  {
    id: 'us_state_rep',
    country: 'US',
    title: 'State Assembly member',
    short: 'Assembly',
    seat: 'state district',
    rank: 1,
    tier: 'national',
    entry: 'election',
    powers: ['legislator'],
    min: M(20, 20, 35, 10, 6, 15, 30),
    note: 'Albany or Trenton: a state budget, a committee and a district that expects you home at weekends.',
  },
  {
    id: 'us_mayor',
    country: 'US',
    title: 'Mayor of New York City',
    short: 'Mayor',
    seat: 'citywide',
    rank: 2,
    tier: 'national',
    entry: 'election',
    powers: ['executive', 'legislator'],
    min: M(30, 25, 40, 20, 20, 30, 45),
    historyOffice: 'nyc_mayor',
    note: 'City Hall, the police commissioner, the schools and every camera in the five boroughs.',
  },
  {
    id: 'us_congress',
    country: 'US',
    title: 'U.S. Representative',
    short: 'Congress',
    seat: 'congressional district',
    rank: 2,
    tier: 'national',
    entry: 'election',
    powers: ['legislator'],
    min: M(30, 30, 38, 20, 12, 25, 40),
    note: 'A House seat, a committee assignment and a fundraising call every fifteen minutes.',
  },
  {
    id: 'us_senator',
    country: 'US',
    title: 'U.S. Senator',
    short: 'Senator',
    seat: 'state',
    rank: 3,
    tier: 'national',
    entry: 'election',
    powers: ['legislator'],
    min: M(45, 45, 40, 35, 25, 40, 55),
    note: 'Six years, two hundred staff, and a vote that can stop a nomination dead.',
  },
  {
    id: 'us_governor',
    country: 'US',
    title: 'Governor',
    short: 'Governor',
    seat: 'state',
    rank: 3,
    tier: 'national',
    entry: 'election',
    powers: ['executive', 'legislator'],
    min: M(45, 45, 40, 30, 20, 35, 55),
    note: 'A statehouse, a National Guard and the kind of power that makes a presidential run possible.',
  },
  {
    id: 'us_defence',
    country: 'US',
    title: 'Secretary of Defense',
    short: 'Defense',
    seat: 'cabinet',
    rank: 3,
    tier: 'cabinet',
    entry: 'appointment',
    powers: ['defence', 'legislator'],
    portfolio: 'defence',
    min: M(45, 50, 40, 25, 20, 30, 55),
    note: 'The Pentagon, the procurement line and the ladder that decides which officers become generals.',
  },
  {
    id: 'us_attorney',
    country: 'US',
    title: 'Attorney General',
    short: 'Attorney General',
    seat: 'cabinet',
    rank: 3,
    tier: 'cabinet',
    entry: 'appointment',
    powers: ['home', 'legislator'],
    portfolio: 'home',
    min: M(45, 50, 40, 25, 20, 30, 55),
    note: 'The Justice Department, the federal prosecutions and the discretion to look the other way.',
  },
  {
    id: 'us_treasury',
    country: 'US',
    title: 'Treasury Secretary',
    short: 'Treasury',
    seat: 'cabinet',
    rank: 3,
    tier: 'cabinet',
    entry: 'appointment',
    powers: ['treasury', 'legislator'],
    portfolio: 'treasury',
    min: M(50, 55, 40, 30, 30, 40, 60),
    note: 'The bond auction, the dollar and the phone calls that begin with the word “market”.',
  },
  {
    id: 'us_state_dept',
    country: 'US',
    title: 'Secretary of State',
    short: 'State',
    seat: 'cabinet',
    rank: 3,
    tier: 'cabinet',
    entry: 'appointment',
    powers: ['foreign', 'legislator'],
    portfolio: 'foreign',
    min: M(45, 50, 40, 40, 20, 40, 55),
    note: 'Treaties, sanctions and the careful language that precedes a carrier group.',
  },
  {
    id: 'us_president',
    country: 'US',
    title: 'President of the United States',
    short: 'President',
    seat: 'national ticket',
    rank: 4,
    tier: 'executive',
    entry: 'election',
    powers: ['executive', 'war', 'legislator'],
    min: M(60, 65, 45, 50, 40, 55, 75),
    historyOffice: 'us_president',
    note: 'The Oval Office, the nuclear football and a constitution that is only as strong as the people holding it.',
  },
];

/**
 * Germany, from a West Berlin start: a district assembly seat, the city's House of Representatives, the Bundestag
 * (before 1990 West Berlin sent 22 non-voting members chosen by the House), a parliamentary state secretaryship
 * (created 1967), the Governing Mayor's office, a federal ministry and the chancellorship, which the Bundestag elects.
 * Sources: de.wikipedia "Bezirksverordnetenversammlung", "Abgeordnetenhaus von Berlin", "Parlamentarischer
 * Staatssekretär"; en.wikipedia "West Berlin", "Chancellor of Germany", "Constructive vote of no confidence".
 */
const DE_OFFICES: readonly PoliticalOffice[] = [
  {
    id: 'de_bvv',
    country: 'DE',
    title: 'District councillor (Bezirksverordneter)',
    short: 'District councillor',
    seat: 'district assembly',
    rank: 0,
    tier: 'local',
    entry: 'election',
    powers: ['legislator'],
    min: M(0, 0, 0, 0, 0, 0, 0),
    note: 'A seat in the district assembly: questions to the Bezirksamt, the planning list and the playground budget.',
  },
  {
    id: 'de_mda',
    country: 'DE',
    title: 'Member of the Abgeordnetenhaus',
    short: 'MdA',
    seat: 'Berlin constituency',
    rank: 1,
    tier: 'national',
    entry: 'election',
    powers: ['legislator'],
    min: M(20, 25, 35, 10, 6, 15, 30),
    note: 'The city-state’s parliament: police, schools and housing are decided a few streets from your flat.',
  },
  {
    id: 'de_mdb',
    country: 'DE',
    title: 'Member of the Bundestag',
    short: 'MdB',
    seat: 'Bundestag seat',
    rank: 2,
    tier: 'national',
    entry: 'election',
    powers: ['legislator'],
    min: M(30, 35, 38, 20, 12, 25, 40),
    note: 'The federal parliament. Before 1990 West Berlin’s members were chosen by the House and could not vote in plenary.',
  },
  {
    id: 'de_state_secretary',
    country: 'DE',
    title: 'Parliamentary State Secretary',
    short: 'State Secretary',
    seat: 'government',
    rank: 2,
    tier: 'national',
    entry: 'appointment',
    powers: ['legislator'],
    min: M(35, 45, 40, 20, 12, 25, 40),
    note: 'A ministry’s voice in the Bundestag and the usual waiting room for a minister’s chair.',
  },
  {
    id: 'de_governing_mayor',
    country: 'DE',
    title: 'Governing Mayor of Berlin',
    short: 'Governing Mayor',
    seat: 'Rotes Rathaus',
    rank: 3,
    tier: 'national',
    entry: 'election',
    powers: ['executive', 'legislator'],
    min: M(45, 50, 42, 35, 25, 40, 55),
    historyOffice: 'berlin_mayor',
    note: 'Head of the Senate: a city, a state and, for most of the century, a front line.',
  },
  {
    id: 'de_defence',
    country: 'DE',
    title: 'Federal Minister of Defence',
    short: 'Defence',
    seat: 'cabinet',
    rank: 3,
    tier: 'cabinet',
    entry: 'appointment',
    powers: ['defence', 'legislator'],
    portfolio: 'defence',
    min: M(45, 55, 40, 30, 15, 35, 55),
    note: 'Command of the Bundeswehr in peacetime, and a parliament that must mandate every deployment.',
  },
  {
    id: 'de_interior',
    country: 'DE',
    title: 'Federal Minister of the Interior',
    short: 'Interior',
    seat: 'cabinet',
    rank: 3,
    tier: 'cabinet',
    entry: 'appointment',
    powers: ['home', 'legislator'],
    portfolio: 'home',
    min: M(45, 55, 40, 30, 15, 35, 55),
    note: 'Federal police, the Verfassungsschutz and the borders; the states keep the rest and remind you of it.',
  },
  {
    id: 'de_finance',
    country: 'DE',
    title: 'Federal Minister of Finance',
    short: 'Finance',
    seat: 'cabinet',
    rank: 3,
    tier: 'cabinet',
    entry: 'appointment',
    powers: ['treasury', 'legislator'],
    portfolio: 'treasury',
    min: M(50, 60, 40, 35, 25, 40, 60),
    note: 'The federal budget, the tax share with the states and a central bank that does not take your calls.',
  },
  {
    id: 'de_foreign',
    country: 'DE',
    title: 'Federal Foreign Minister',
    short: 'Foreign',
    seat: 'cabinet',
    rank: 3,
    tier: 'cabinet',
    entry: 'appointment',
    powers: ['foreign', 'legislator'],
    portfolio: 'foreign',
    min: M(45, 55, 40, 40, 15, 40, 55),
    note: 'Allies, the European capitals and, until 1990, the question of the other Germany.',
  },
  {
    id: 'de_chancellor',
    country: 'DE',
    title: 'Federal Chancellor',
    short: 'Chancellor',
    seat: 'Bundestag majority',
    rank: 4,
    tier: 'executive',
    entry: 'election',
    powers: ['executive', 'war', 'legislator'],
    min: M(60, 70, 45, 45, 30, 50, 70),
    historyOffice: 'de_chancellor',
    note: 'Elected by the Bundestag and removable only by electing someone else; command passes to you only in a state of defence.',
  },
];

export const POLITICAL_OFFICES: readonly PoliticalOffice[] = [...UK_OFFICES, ...US_OFFICES, ...DE_OFFICES];

export function officeLadder(country: PoliticsCountry): readonly PoliticalOffice[] {
  return POLITICAL_OFFICES.filter((office) => office.country === country).sort((a, b) => a.rank - b.rank);
}

export function officeById(id: string | undefined): PoliticalOffice | undefined {
  return id === undefined ? undefined : POLITICAL_OFFICES.find((office) => office.id === id);
}

/** Resolve an office from a title too, so older saves and observer scripts still name a real seat. */
export function officeByTitle(country: PoliticsCountry, title: string): PoliticalOffice | undefined {
  const exact = officeLadder(country).find((office) => office.title === title || office.short === title);
  if (exact) return exact;
  return POLITICAL_OFFICES.find((office) => office.title === title || office.short === title);
}

/** Where a player stands when checking a gate. Built by `politicsContext` in politics.ts. */
export interface PoliticsContext {
  country: PoliticsCountry;
  /** Highest rank ever held (terms served count, even after losing the seat). */
  heldRank: number;
  standing: { credibility: number; approval: number; party: number; scandal: number; rivals: number };
  /** Weeks of average earnings the household could put into a campaign. */
  weeks: number;
  /** Fame clout, 0–100. */
  media: number;
  /** Crime tier index and standing, the street/cartel route to influence. */
  crimeTier: number;
  crimeStanding: number;
}

export interface GateCheck {
  label: string;
  ok: boolean;
  detail: string;
}

export interface OfficeGate {
  office: PoliticalOffice;
  open: boolean;
  checks: GateCheck[];
  blockers: string[];
}

const weeksWord = (weeks: number): string => (weeks <= 0 ? 'not needed' : `${weeks} weeks of earnings`);

export function officeGate(office: PoliticalOffice, ctx: PoliticsContext): OfficeGate {
  const checks: GateCheck[] = [];
  if (office.rank > 0) {
    const needed = office.rank - 1;
    checks.push({
      label: office.entry === 'appointment' ? 'Sitting rank' : 'Prior rank',
      ok: ctx.heldRank >= needed,
      detail: ctx.heldRank >= needed ? `Rung ${ctx.heldRank} reached` : `Reach rung ${needed} first`,
    });
  }
  if (office.min.credibility > 0) {
    checks.push({
      label: 'Credibility',
      ok: ctx.standing.credibility >= office.min.credibility,
      detail: `${Math.round(ctx.standing.credibility)} / ${office.min.credibility}`,
    });
  }
  if (office.min.party > 0) {
    checks.push({
      label: 'Party standing',
      ok: ctx.standing.party >= office.min.party,
      detail: `${Math.round(ctx.standing.party)} / ${office.min.party}`,
    });
  }
  if (office.min.approval > 0) {
    checks.push({
      label: 'Approval',
      ok: ctx.standing.approval >= office.min.approval,
      detail: `${Math.round(ctx.standing.approval)} / ${office.min.approval}`,
    });
  }
  if (office.min.media > 0) {
    checks.push({
      label: 'Media',
      ok: ctx.media >= office.min.media,
      detail: `${Math.round(ctx.media)} / ${office.min.media}`,
    });
  }
  const muscle = ctx.crimeTier >= 2 && ctx.crimeStanding >= office.min.underworld;
  const backingOk = ctx.weeks >= office.min.weeks || ctx.media >= office.min.mediaBacking || muscle;
  if (office.min.weeks > 0 || office.min.mediaBacking > 0) {
    checks.push({
      label: 'Backing',
      ok: backingOk,
      detail: backingOk
        ? ctx.weeks >= office.min.weeks
          ? `Funded: ${weeksWord(office.min.weeks)}`
          : ctx.media >= office.min.mediaBacking
            ? `Media and donors behind you`
            : `Street money and muscle behind you`
        : `Need ${weeksWord(office.min.weeks)}, media ${office.min.mediaBacking}, or a crew of scale`,
    });
  }
  const blockers = checks.filter((check) => !check.ok).map((check) => check.label);
  return { office, open: blockers.length === 0, checks, blockers };
}

// ---------------------------------------------------------------------------------------------------------------------
// Bills: each one changes a live system, not just a number in the chamber

export type PolicyModifiers = GameState['policyModifiers'];
export const POLICY_KEYS = [
  'housingCostBp',
  'incomeTaxBp',
  'wageBp',
  'employmentAccessBp',
  'housingAccessBp',
  'unrestBp',
  'policeHeatBp',
  'sentencingBp',
  'businessCostBp',
  'marketBp',
  'healthBp',
  'welfareBp',
] as const satisfies readonly (keyof PolicyModifiers)[];

const POLICY_LABELS: Record<keyof PolicyModifiers, string> = {
  housingCostBp: 'Rent & prices',
  incomeTaxBp: 'Income tax',
  wageBp: 'Wages',
  employmentAccessBp: 'Jobs access',
  housingAccessBp: 'Deposit help',
  unrestBp: 'Unrest',
  policeHeatBp: 'Police heat',
  sentencingBp: 'Sentences',
  businessCostBp: 'Business costs',
  marketBp: 'Markets',
  healthBp: 'Health recovery',
  welfareBp: 'Stress relief',
};

export interface BillOption {
  area: BillArea;
  direction: BillDirection;
  label: string;
  hint: string;
}

export const BILL_OPTIONS: readonly BillOption[] = [
  { area: 'housing', direction: 'tenants', label: 'Housing: tenants', hint: 'Rent caps, longer tenancies, a deposit guarantee. Renters gain, landlords and developers lose.' },
  { area: 'housing', direction: 'landlords', label: 'Housing: landlords', hint: 'Planning liberalisation and a lighter regulatory load. Developers gain, renters lose.' },
  { area: 'policing', direction: 'tough', label: 'Policing: tough', hint: 'More powers, longer sentences. Your own heat rises with everyone else’s.' },
  { area: 'policing', direction: 'reform', label: 'Policing: reform', hint: 'Oversight, bail reform, shorter sentences. The street breathes; the tabloids do not.' },
  { area: 'economy', direction: 'redistribute', label: 'Economy: redistribute', hint: 'Higher tax, higher wages, more business cost. Unions gain, donors and markets do not.' },
  { area: 'economy', direction: 'growth', label: 'Economy: growth', hint: 'Lower tax and lighter costs. Investors gain, wages and services are squeezed.' },
  { area: 'health', direction: 'invest', label: 'Health: invest', hint: 'Health and welfare spending. Recovery improves; the Treasury complains.' },
  { area: 'health', direction: 'austerity', label: 'Health: austerity', hint: 'Cuts to health and welfare. Tax falls; hospitals and unions do not forget.' },
];

export interface BillEffect {
  modifiers: Partial<PolicyModifiers>;
  approval: number;
  party: number;
  /** Immediate police heat for the player's own operation. */
  heat: number;
  winners: string;
  losers: string;
}

const EFFECTS: Record<BillArea, Partial<Record<BillDirection, BillEffect>>> = {
  housing: {
    tenants: {
      modifiers: { housingCostBp: -350, housingAccessBp: 450, unrestBp: -120 },
      approval: 4, party: -2, heat: 0,
      winners: 'renters and tenants', losers: 'landlords and developers',
    },
    landlords: {
      modifiers: { housingCostBp: 300, housingAccessBp: -200, businessCostBp: 100, employmentAccessBp: 120 },
      approval: -4, party: 2, heat: 0,
      winners: 'landlords, developers and builders', losers: 'renters and first-time buyers',
    },
  },
  policing: {
    tough: {
      modifiers: { policeHeatBp: 1200, sentencingBp: 1500, unrestBp: -100 },
      approval: 5, party: 3, heat: 6,
      winners: 'homeowners, the tabloids and the police federation', losers: 'the street, the cartel and anyone on remand',
    },
    reform: {
      modifiers: { policeHeatBp: -1200, sentencingBp: -1500, unrestBp: 80 },
      approval: -2, party: -2, heat: -4,
      winners: 'defendants, civil liberties groups and the crew', losers: 'the police federation and the crime correspondents',
    },
  },
  economy: {
    redistribute: {
      modifiers: { incomeTaxBp: 450, wageBp: 250, businessCostBp: 150, marketBp: -120, unrestBp: -150 },
      approval: 3, party: -1, heat: 0,
      winners: 'unions, low earners and the public sector', losers: 'donors, the City and the party’s finance committee',
    },
    growth: {
      modifiers: { incomeTaxBp: -400, businessCostBp: -250, marketBp: 180, wageBp: -60, unrestBp: 90 },
      approval: -2, party: 2, heat: 0,
      winners: 'business, investors and the donor list', losers: 'unions, wages and public services',
    },
  },
  health: {
    invest: {
      modifiers: { healthBp: 1400, welfareBp: 1400, incomeTaxBp: 200, unrestBp: -120 },
      approval: 4, party: -1, heat: 0,
      winners: 'patients, carers and health workers', losers: 'taxpayers and the fiscal hawks',
    },
    austerity: {
      modifiers: { healthBp: -1200, welfareBp: -1200, incomeTaxBp: -250, businessCostBp: -60, unrestBp: 220 },
      approval: -5, party: 1, heat: 0,
      winners: 'taxpayers and donors', losers: 'patients, carers and public-sector unions',
    },
  },
};

export function billEffect(area: BillArea, direction: BillDirection): BillEffect {
  const effect = EFFECTS[area][direction];
  if (!effect) throw new Error(`No bill effect for ${area}/${direction}`);
  return effect;
}

export function billOption(area: BillArea, direction: BillDirection): BillOption {
  return BILL_OPTIONS.find((option) => option.area === area && option.direction === direction) ?? BILL_OPTIONS[0]!;
}

/** The tag shown on a bill: what actually moves, in percent, for one unit of weight. */
export function modifierTags(modifiers: Partial<PolicyModifiers>, weight = 1): string[] {
  return POLICY_KEYS.flatMap((key) => {
    const bp = modifiers[key];
    if (!bp) return [];
    const pct = (bp * weight) / 100;
    const sign = pct > 0 ? '+' : '−';
    return [`${POLICY_LABELS[key]} ${sign}${Math.abs(pct).toFixed(1)}%`];
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// War: the countries a life can be asked to fight

export interface WarTarget {
  id: string;
  name: string;
  /** Relative military weight, 0–100. */
  strength: number;
  /** The power that will object loudest to an attack on it. */
  patron?: string;
}

export const WAR_TARGETS: readonly WarTarget[] = [
  { id: 'argentina', name: 'Argentina', strength: 38 },
  { id: 'iraq', name: 'Iraq', strength: 30, patron: 'the United States' },
  { id: 'gulf_state', name: 'a Gulf state', strength: 46, patron: 'the United States' },
  { id: 'balkan_state', name: 'a Balkan state', strength: 34, patron: 'NATO' },
  { id: 'continental_power', name: 'a continental power', strength: 72, patron: 'the European Union' },
  { id: 'pacific_power', name: 'a Pacific power', strength: 84, patron: 'the United Nations' },
];

export function warTarget(id: string): WarTarget | undefined {
  return WAR_TARGETS.find((target) => target.id === id);
}

/** Short tags for an office's real powers, shown next to the title in the panel. */
export function officePowerTags(office: PoliticalOffice): string[] {
  return office.powers.map((power) => {
    switch (power) {
      case 'legislator':
        return 'Bills';
      case 'defence':
        return 'Defence orders';
      case 'home':
        return 'Police & justice';
      case 'treasury':
        return 'Fiscal policy';
      case 'foreign':
        return 'Diplomacy';
      case 'executive':
        return 'Executive power';
      case 'war':
        return 'War powers';
    }
  });
}
