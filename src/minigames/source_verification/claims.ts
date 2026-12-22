/**
 * Source Verification — claim bank.
 *
 * Every claim is fictional (parody institutions and people only). Each has three short exhibits:
 * - `verified` and `false` claims have one decisive exhibit (marked `key: true`);
 * - `unverifiable` claims have no decisive exhibit, so the honest answer is "No source".
 */
export type FindingVerdict = 'verified' | 'false' | 'unverifiable';

export const FINDING_VERDICTS: readonly FindingVerdict[] = ['verified', 'false', 'unverifiable'];

export interface ClaimSourceTemplate {
  readonly title: string;
  readonly text: string;
  readonly key?: boolean;
}

export interface ClaimTemplate {
  readonly id: string;
  readonly statement: string;
  readonly truth: FindingVerdict;
  /** Tied to when a real invention or rule arrived, so its dates never move. */
  readonly pinned?: boolean;
  readonly sources: readonly [ClaimSourceTemplate, ClaimSourceTemplate, ClaimSourceTemplate];
}

export interface VerificationClaim {
  readonly id: string;
  readonly statement: string;
  readonly truth: FindingVerdict;
  /** Three exhibits in display order (A, B, C). */
  readonly sources: readonly { readonly title: string; readonly text: string }[];
  /** Index 0..2 of the decisive exhibit, or -1 when no source settles the claim. */
  readonly keySource: number;
}

export const CLAIM_BANK: readonly ClaimTemplate[] = [
  {
    id: 'caldwell_branch_1928',
    statement: 'Caldwell Mutual opened its first branch in Ashby in 1928.',
    truth: 'verified',
    sources: [
      { title: 'Minute book, 3 May 1928', text: 'The Ashby branch opened for business at nine o’clock; no earlier branch is recorded.', key: true },
      { title: 'Branch advert, 1931', text: 'Caldwell Mutual now serves Ashby from two counters on Market Street.' },
      { title: 'Retired clerk, 1972', text: 'I joined after the war; the Market Street office was already busy.' },
    ],
  },
  {
    id: 'orrin_soup_recall_1964',
    statement: 'Orrin Foods recalled its tinned soup in March 1964.',
    truth: 'verified',
    sources: [
      { title: 'Trade notice, 12 March 1964', text: 'Orrin Foods withdraws all batches of tinned soup from sale at once.', key: true },
      { title: 'Shop advert, April 1964', text: 'Orrin soups are back on the shelf, fresh from the kitchen.' },
      { title: 'Depot ledger, May 1964', text: 'Three crates of tinned soup returned to Orrin Foods.' },
    ],
  },
  {
    id: 'hollis_strike_1971',
    statement: 'The Hollis Bank strike ended after eleven days.',
    truth: 'verified',
    sources: [
      { title: 'Staff ledger, 19 September 1971', text: 'Counters reopened on day twelve after an eleven-day stoppage.', key: true },
      { title: 'Bank notice, 8 September 1971', text: 'The bank regrets that counters remain closed while talks continue.' },
      { title: 'Local paper, 20 September 1971', text: 'Queues formed as Hollis Bank reopened this morning.' },
    ],
  },
  {
    id: 'marlowe_mail_1956',
    statement: 'Marlowe Freight carried the first mail by road between Ashby and Fordham in 1956.',
    truth: 'verified',
    sources: [
      { title: 'Post Office contract, 1956', text: 'Marlowe Freight is to carry mail by road from Ashby to Fordham; none has gone by road before.', key: true },
      { title: 'Rail timetable, 1956', text: 'Daily mail train calls at Ashby and Fordham.' },
      { title: 'Driver memoir, 1981', text: 'I drove the Fordham road run for Marlowe in the fifties, mostly parcels.' },
    ],
  },
  {
    id: 'brightwell_bottles_1982',
    statement: 'Brightwell Dairies delivered milk in glass bottles until 1982.',
    truth: 'verified',
    sources: [
      { title: 'Plant log, 24 December 1982', text: 'Last glass-bottle run completed; bottles withdrawn from January.', key: true },
      { title: 'Price list, January 1982', text: 'Glass bottles supplied on returnable deposit.' },
      { title: 'Manager memoir, 1990', text: 'We ran glass for years, and the plant was always busy.' },
    ],
  },
  {
    id: 'kestrel_news_1994',
    statement: 'Kestrel Radio moved its evening news to nine o’clock in 1994.',
    truth: 'verified',
    sources: [
      { title: 'Autumn schedule, 1994', text: 'Evening bulletin moves from eight to nine o’clock from 3 October.', key: true },
      { title: 'Schedule, spring 1994', text: 'Evening bulletin at eight o’clock, followed by dance music.' },
      { title: 'Listener letter, 1992', text: 'The eight o’clock news is the best part of my evening.' },
    ],
  },
  {
    id: 'drayton_loom_1911',
    statement: 'Drayton Mills installed its first electric loom in 1911.',
    truth: 'verified',
    pinned: true,
    sources: [
      { title: 'Works log, 4 February 1911', text: 'Electric loom fitted and running in shed B, the first in the works.', key: true },
      { title: 'Catalogue, 1920', text: 'Drayton Mills operates forty looms, all electric.' },
      { title: 'Local paper, 1912', text: 'Drayton Mills reports a good year for cloth.' },
    ],
  },
  {
    id: 'pelham_smoking_1980',
    statement: 'Pelham Council banned smoking in its offices in 1980.',
    truth: 'verified',
    pinned: true,
    sources: [
      { title: 'Council minute, 7 October 1980', text: 'Smoking prohibited in all council offices from 1 November 1980.', key: true },
      { title: 'Health leaflet, 1979', text: 'Staff are advised to think carefully about smoking.' },
      { title: 'Councillor diary, 1978', text: 'Long meetings, endless papers and far too much smoke.' },
    ],
  },
  {
    id: 'sable_loss_1974',
    statement: 'Sable Motors made a profit in 1974.',
    truth: 'false',
    sources: [
      { title: 'Company accounts, 1974', text: 'Trading loss of £48,000 after tax; no dividend paid.', key: true },
      { title: 'Sales advert, 1974', text: 'Sable Motors sold more cars than ever this year.' },
      { title: 'Trade review, 1975', text: 'Sable’s new saloon drew crowds to the showroom.' },
    ],
  },
  {
    id: 'quill_founded_1946',
    statement: 'Quill & Co was founded in 1952.',
    truth: 'false',
    sources: [
      { title: 'Partnership deed, 1946', text: 'Quill & Co is formed in Leeds by two partners.', key: true },
      { title: 'Anniversary booklet, 1972', text: 'Quill & Co marks twenty years of trading this spring.' },
      { title: 'Letterhead, 1960', text: 'Quill & Co, stationers, Leeds.' },
    ],
  },
  {
    id: 'ashby_tram_1901',
    statement: 'Ashby’s first tram line ran in 1902.',
    truth: 'false',
    pinned: true,
    sources: [
      { title: 'Town gazette, 14 October 1901', text: 'The first tram car ran from the depot to the market place today.', key: true },
      { title: 'Centenary booklet, 2002', text: 'Ashby celebrates a hundred years of trams.' },
      { title: 'Street map, 1902', text: 'Tram line marked along High Street.' },
    ],
  },
  {
    id: 'tanner_staff_1970',
    statement: 'Tanner & Co doubled its staff between 1965 and 1970.',
    truth: 'false',
    sources: [
      { title: 'Payroll, 1970', text: '62 staff on the books; the 1965 return listed 41.', key: true },
      { title: 'Manager interview, 1971', text: 'We have grown enormously since the sixties.' },
      { title: 'Trade press, 1969', text: 'Tanner & Co takes on extra hands for the busy season.' },
    ],
  },
  {
    id: 'ravenswood_beds_2001',
    statement: 'Ravenswood Clinic opened with forty beds in 2001.',
    truth: 'false',
    sources: [
      { title: 'Inspection report, 2001', text: 'The clinic is registered for 28 beds; all were in use on opening day.', key: true },
      { title: 'Opening brochure, 2001', text: 'Room for forty patients in our bright new wards.' },
      { title: 'Newspaper report, 2001', text: 'The new clinic promises space for forty beds.' },
    ],
  },
  {
    id: 'lamplight_sound_1931',
    statement: 'Lamplight Cinema was the first in Ashby to show sound films.',
    truth: 'false',
    pinned: true,
    sources: [
      { title: 'Cinema licence, 1931', text: 'The Regent showed sound films from January 1931; Lamplight’s sound licence was granted in November 1931.', key: true },
      { title: 'Lamplight advert, 1932', text: 'Lamplight presents talking pictures every night.' },
      { title: 'Projectionist memoir, 1968', text: 'The Lamplight crowd loved the talkies.' },
    ],
  },
  {
    id: 'orrin_longest_strike',
    statement: 'The 1966 Orrin Foods strike was the longest in the county.',
    truth: 'unverifiable',
    sources: [
      { title: 'Union newsletter, 1966', text: 'Our members at Orrin are fighting the longest dispute we can remember.' },
      { title: 'Trade directory, 1966', text: 'Two food firms are listed in Ashby: Orrin Foods and Brightwell Dairies.' },
      { title: 'Local paper, 1966', text: 'The Orrin dispute continues; no settlement is in sight.' },
    ],
  },
  {
    id: 'alder_equal_pay_1955',
    statement: 'Alder Press paid its women staff the same as men from 1955.',
    truth: 'unverifiable',
    sources: [
      { title: 'Staff handbook, 1955', text: 'Pay grades are set out without rates; questions go to the manager.' },
      { title: 'Retired editor, 1989', text: 'I believe the women were paid fairly, though I never saw the books.' },
      { title: 'Union circular, 1955', text: 'Printing wages are low across the trade, and many members are angry.' },
    ],
  },
  {
    id: 'marlowe_parcel_record_1972',
    statement: 'Marlowe Freight lost fewer parcels than any rival in 1972.',
    truth: 'unverifiable',
    sources: [
      { title: 'Marlowe annual report, 1972', text: 'The board notes an excellent record on parcel losses, without giving figures.' },
      { title: 'Parcel trade journal, 1972', text: 'Loss figures are not published, so comparisons between carriers cannot be made.' },
      { title: 'Customer letter, 1972', text: 'Our parcels arrived safely, and the driver was most helpful.' },
    ],
  },
  {
    id: 'pelham_library_fire_1985',
    statement: 'The 1985 Pelham library fire started in the basement.',
    truth: 'unverifiable',
    sources: [
      { title: 'Fire officer report, 1985', text: 'The cause was undetermined; the basement was inspected and cleared.' },
      { title: 'Librarian memoir, 1994', text: 'I smelled smoke from below and ran for the stairs.' },
      { title: 'Insurance assessor note, 1985', text: 'Damage is heaviest on the lower floor.' },
    ],
  },
  {
    id: 'kestrel_all_night_1987',
    statement: 'Kestrel Radio was the first station in the region to broadcast all night in 1987.',
    truth: 'unverifiable',
    sources: [
      { title: 'Kestrel schedule, 1987', text: 'Overnight music from one until five, introduced this autumn.' },
      { title: 'Rival station schedule, 1988', text: 'Overnight music from midnight, new for 1988.' },
      { title: 'Local paper interview, 1987', text: 'The new night service at Kestrel has been a bold experiment.' },
    ],
  },
  {
    id: 'drayton_largest_1930',
    statement: 'Drayton Mills was the largest employer in Ashby in 1930.',
    truth: 'unverifiable',
    sources: [
      { title: 'Mills trade directory, 1930', text: 'Drayton Mills is described as a leading works in the town.' },
      { title: 'Census summary, 1930', text: 'Total manufacturing employment is given by district, with no employer names.' },
      { title: 'Oral history, 1974', text: 'Almost everyone I knew seemed to work at Drayton at one time.' },
    ],
  },
];

export function findClaimTemplate(id: string): ClaimTemplate | undefined {
  return CLAIM_BANK.find((claim) => claim.id === id);
}
