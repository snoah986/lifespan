/**
 * The countries a leader runs: their regions, what the money is spent on, what can be built, and who else is out there.
 * Shares, costs and people counts are modelled round numbers for play, not statistics. Other leaders are invented.
 */
import type { Country } from '../world/historyTypes';
import type { Dept, NationId, ProjectId } from '../systems/realmTypes';

export interface RegionDef {
  id: string; name: string;
  /** Share of the people, in hundredths. */
  people: number;
  /** What they judge you on first. */
  cares: Dept | 'jobs';
  /** How work and crime usually run there against the rest. */
  jobs: number; crime: number;
  /** Not part of the country before this year. */
  from?: number;
}
export const REGIONS: Readonly<Record<Country, readonly RegionDef[]>> = {
  UK: [
    { id: 'scotland', name: 'Scotland', people: 9, cares: 'health', jobs: -3, crime: 2 }, { id: 'ulster', name: 'Northern Ireland', people: 3, cares: 'police', jobs: -8, crime: 8 },
    { id: 'wales', name: 'Wales', people: 5, cares: 'jobs', jobs: -8, crime: 0 }, { id: 'north', name: 'The North', people: 13, cares: 'jobs', jobs: -7, crime: 4 },
    { id: 'north_west', name: 'The North West', people: 12, cares: 'health', jobs: -4, crime: 6 }, { id: 'midlands', name: 'The Midlands', people: 16, cares: 'works', jobs: 0, crime: 3 },
    { id: 'east', name: 'The East', people: 9, cares: 'schools', jobs: 4, crime: -5 }, { id: 'london', name: 'London', people: 12, cares: 'police', jobs: 8, crime: 10 },
    { id: 'south_east', name: 'The South East', people: 13, cares: 'schools', jobs: 8, crime: -6 }, { id: 'south_west', name: 'The South West', people: 8, cares: 'army', jobs: 1, crime: -7 },
  ],
  US: [
    { id: 'northeast', name: 'The Northeast', people: 17, cares: 'schools', jobs: 5, crime: 2 }, { id: 'lakes', name: 'The Great Lakes', people: 15, cares: 'jobs', jobs: -5, crime: 5 },
    { id: 'plains', name: 'The Plains', people: 7, cares: 'works', jobs: 2, crime: -7 }, { id: 'south', name: 'The South', people: 21, cares: 'health', jobs: -5, crime: 5 },
    { id: 'florida', name: 'Florida', people: 6, cares: 'health', jobs: 1, crime: 4 }, { id: 'texas', name: 'Texas and Oklahoma', people: 9, cares: 'army', jobs: 5, crime: 3 },
    { id: 'mountains', name: 'The Mountains', people: 8, cares: 'police', jobs: 1, crime: -3 }, { id: 'california', name: 'California', people: 12, cares: 'schools', jobs: 5, crime: 6 },
    { id: 'northwest', name: 'The Northwest', people: 5, cares: 'works', jobs: 3, crime: -2 },
  ],
  DE: [
    { id: 'north', name: 'The North', people: 17, cares: 'works', jobs: 0, crime: 1 }, { id: 'ruhr', name: 'The Ruhr and Rhineland', people: 22, cares: 'jobs', jobs: -3, crime: 4 },
    { id: 'rhine', name: 'Hesse and the Palatinate', people: 14, cares: 'schools', jobs: 4, crime: 0 }, { id: 'south_west', name: 'The South West', people: 13, cares: 'schools', jobs: 7, crime: -5 },
    { id: 'bavaria', name: 'Bavaria', people: 15, cares: 'police', jobs: 6, crime: -7 }, { id: 'berlin', name: 'Berlin', people: 4, cares: 'police', jobs: -5, crime: 9 },
    { id: 'north_east', name: 'The North East', people: 5, cares: 'jobs', jobs: -9, crime: 1, from: 1990 }, { id: 'saxony', name: 'Saxony and Thuringia', people: 10, cares: 'health', jobs: -7, crime: 0, from: 1990 },
  ],
};
export const regionsIn = (country: Country, year: number): readonly RegionDef[] => REGIONS[country].filter((r) => (r.from ?? 0) <= year);

export interface DeptDef { id: Dept; name: string; minister: string; share: number; does: string; poor: string; good: string; past: string }
export const DEPTS: readonly DeptDef[] = [
  { id: 'health', name: 'Hospitals', minister: 'Health', share: 26, does: 'People get well, and thank you for it.', poor: 'the hospitals are full', good: 'the hospitals are good', past: 'ran a hospital' },
  { id: 'schools', name: 'Schools', minister: 'Schools', share: 18, does: 'Slow, and then it helps with everything.', poor: 'the schools are falling apart', good: 'the schools are good', past: 'ran a school' },
  { id: 'police', name: 'Police', minister: 'Home', share: 11, does: 'Less crime.', poor: 'nobody feels safe', good: 'the streets are safe', past: 'ran a police force' },
  { id: 'army', name: 'Army', minister: 'Defence', share: 15, does: 'Stronger in a war, and more loyal to you.', poor: 'the bases are a disgrace', good: 'the bases are busy', past: 'commanded a brigade' },
  { id: 'works', name: 'Building', minister: 'Works', share: 14, does: 'More jobs, and big projects finish on time.', poor: 'nothing gets built', good: 'things are being built', past: 'ran a building firm' },
];
export const deptOf = (id: Dept): DeptDef => DEPTS.find((d) => d.id === id)!;
/** Pensions, interest nobody mentions, and the lights. */
export const FIXED = 16;
export const LEVELS: readonly { label: string; cost: number; target: number }[] = [
  { label: 'Starve it', cost: 0.5, target: 14 }, { label: 'Tight', cost: 0.76, target: 34 }, { label: 'Normal', cost: 1, target: 52 }, { label: 'Generous', cost: 1.32, target: 69 }, { label: 'Lavish', cost: 1.8, target: 84 },
];
/** What each setting of the income tax law brings in, against an ordinary month. */
export const TAX: Readonly<Record<string, { take: number; mood: number; jobs: number }>> = {
  none: { take: 0.62, mood: 5, jobs: 4 }, low: { take: 0.9, mood: 3, jobs: 2 }, as_is: { take: 1, mood: 0, jobs: 0 }, high: { take: 1.13, mood: -5, jobs: -3 }, crushing: { take: 1.36, mood: -14, jobs: -13 },
};

export interface ProjectDef {
  id: ProjectId; name: string; line: string; does: string;
  /** Months of work, and hundredths of a month's income each one costs. */
  months: number; cost: number;
  from: number; to?: number; region?: boolean;
  /** Only somebody who asks nobody. */
  ruler?: boolean;
  not?: readonly Country[];
}
export const PROJECTS: readonly ProjectDef[] = [
  { id: 'motorway', name: 'A great road', line: 'Six lanes, from somewhere to somewhere else.', does: 'Work for that region, for good.', months: 30, cost: 5, from: 1945, region: true },
  { id: 'dam', name: 'A power station', line: 'It lights a million kitchens, and you can see it from space.', does: 'More work everywhere, and most where it stands.', months: 44, cost: 7, from: 1945, region: true },
  { id: 'homes', name: 'A new town', line: 'Forty thousand front doors, all the same colour.', does: 'That region is happier for years, and has more work.', months: 34, cost: 6, from: 1945, region: true },
  { id: 'rail', name: 'A fast railway', line: 'It will be late, and it will be over budget, and people will love it.', does: 'More work in every region.', months: 72, cost: 7, from: 1964 },
  { id: 'network', name: 'Fast internet for everyone', line: 'A cable down every lane, including the ones with one house.', does: 'More work in the poorest regions.', months: 36, cost: 6, from: 1998 },
  { id: 'space', name: 'A space programme', line: 'Somebody from here, up there, waving.', does: 'The whole country is proud for years. It can blow up.', months: 60, cost: 9, from: 1958 },
  { id: 'bomb', name: 'The bomb', line: 'Nobody will say its name in a meeting.', does: 'Nobody will dare invade you. Everybody will trust you less.', months: 50, cost: 9, from: 1946, not: ['US'] },
  { id: 'capital', name: 'A new capital', line: 'Your name on the railway station.', does: 'Work, a parade ground, and a great many people laughing quietly.', months: 60, cost: 12, from: 1945, region: true, ruler: true },
];
export const projectDef = (id: ProjectId): ProjectDef => PROJECTS.find((p) => p.id === id)!;

export interface NationDef { id: NationId; name: (year: number) => string; own?: Country; title: (year: number) => string; might: number; names: readonly string[]; base: Readonly<Record<Country, number>> }
export const NATIONS: readonly NationDef[] = [
  { id: 'us', name: () => 'The United States', own: 'US', title: () => 'President', might: 95, names: ['Hartwell', 'Brannigan', 'Oakes', 'Delacroix', 'Whitcomb', 'Reyes', 'Stroud'], base: { UK: 38, US: 0, DE: 32 } },
  { id: 'uk', name: () => 'Britain', own: 'UK', title: () => 'Prime Minister', might: 62, names: ['Ashcombe', 'Pell', 'Thornley', 'Marchbanks', 'Duffy', 'Okafor', 'Lyle'], base: { UK: 0, US: 40, DE: 20 } },
  { id: 'france', name: () => 'France', title: () => 'President', might: 62, names: ['Moreau', 'Vasseur', 'Lacombe', 'Delmas', 'Perrin', 'Aubry', 'Castel'], base: { UK: 18, US: 18, DE: 28 } },
  { id: 'germany', name: (y) => (y < 1990 ? 'West Germany' : 'Germany'), own: 'DE', title: () => 'Chancellor', might: 58, names: ['Reinholt', 'Kessler', 'Brandner', 'Voss', 'Lindau', 'Harms', 'Seidel'], base: { UK: 18, US: 28, DE: 0 } },
  { id: 'russia', name: (y) => (y < 1992 ? 'The Soviet Union' : 'Russia'), title: (y) => (y < 1992 ? 'General Secretary' : 'President'), might: 88, names: ['Voronin', 'Lebedenko', 'Sokolsky', 'Marchenkov', 'Zhdanin', 'Orlovsky', 'Belyakov'], base: { UK: -28, US: -38, DE: -22 } },
  { id: 'china', name: () => 'China', title: () => 'Chairman', might: 80, names: ['Shen', 'Luo', 'Fang', 'Gao', 'Xu', 'Tan', 'Meng'], base: { UK: -6, US: -14, DE: -4 } },
  { id: 'india', name: () => 'India', title: () => 'Prime Minister', might: 55, names: ['Raghavan', 'Mehra', 'Banerji', 'Saxena', 'Kulkarni', 'Iyengar', 'Dhillon'], base: { UK: 8, US: 6, DE: 10 } },
  { id: 'japan', name: () => 'Japan', title: () => 'Prime Minister', might: 56, names: ['Hoshino', 'Kitamura', 'Sakai', 'Morikawa', 'Endo', 'Yasuda', 'Okabe'], base: { UK: 10, US: 26, DE: 12 } },
];
export const nationsFor = (country: Country): readonly NationDef[] => NATIONS.filter((n) => n.own !== country);
