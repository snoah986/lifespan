/** Dated lookups for sourced world-rule packs. A missing era keeps the caller's existing fallback. */
import type { Country, City } from './historyTypes';
import type {
  ElectionRulesPack,
  MilitaryRanksPack,
  SanctionsRegimesPack,
  SectorSeedsPack,
  SpySettingsPack,
  WarAnchorsPack,
} from '../contracts/worldPacks';

export function electionRuleAt(packs: readonly ElectionRulesPack[], country: Country, year: number) {
  return packs.find((pack) => pack.country === country)?.rules.find((rule) => rule.from <= year && (rule.to === undefined || year <= rule.to));
}

export function militaryLadderAt(packs: readonly MilitaryRanksPack[], country: Country, branch: MilitaryRanksPack['ladders'][number]['branch'], year: number) {
  return packs.find((pack) => pack.country === country)?.ladders.find((ladder) => ladder.branch === branch && ladder.from <= year && (ladder.to === undefined || year <= ladder.to));
}

export function militaryServiceRuleAt(packs: readonly MilitaryRanksPack[], country: Country, year: number) {
  return packs.find((pack) => pack.country === country)?.serviceRules.find((rule) => rule.from <= year && (rule.to === undefined || year <= rule.to));
}

export function warAnchorAt(packs: readonly WarAnchorsPack[], id: string, country: Country, year: number) {
  return packs.flatMap((pack) => pack.wars).find((war) => war.id === id && war.from <= year && (war.to === undefined || year <= war.to) && war.involves[country] !== undefined);
}

export function warAnchorDefinition(packs: readonly WarAnchorsPack[], id: string, country: Country) {
  return packs.flatMap((pack) => pack.wars).find((war) => war.id === id && war.involves[country] !== undefined);
}

export function activeSanctionsAt(packs: readonly SanctionsRegimesPack[], year: number) {
  return packs.flatMap((pack) => pack.regimes).filter((regime) => regime.from <= year && (regime.to === undefined || year <= regime.to));
}

export function spySettingsAt(packs: readonly SpySettingsPack[], country: Country, year: number) {
  return packs.flatMap((pack) => pack.settings).filter((setting) => setting.services.includes(country) && setting.from <= year && (setting.to === undefined || year <= setting.to));
}

export interface SectorSeedAt {
  jobsShareBp: number;
  outputBp?: number;
  wageBp?: number;
  confidence0to100?: number;
}

/** Linear interpolation between the nearest sourced city-sector observations. */
export function sectorSeedAt(packs: readonly SectorSeedsPack[], city: City, sector: SectorSeedsPack['seeds'][number]['sector'], year: number): SectorSeedAt | undefined {
  const rows = packs.filter((pack) => pack.city === city).flatMap((pack) => pack.seeds).filter((row) => row.sector === sector).sort((a, b) => a.year - b.year);
  if (!rows.length) return undefined;
  const prior = [...rows].reverse().find((row) => row.year <= year) ?? rows[0]!;
  const next = rows.find((row) => row.year >= year) ?? rows.at(-1)!;
  if (prior.year === next.year) return prior;
  const t = (year - prior.year) / (next.year - prior.year);
  const interp = (a: number | undefined, b: number | undefined) => a === undefined || b === undefined ? a ?? b : Math.round(a + (b - a) * t);
  return {
    jobsShareBp: interp(prior.jobsShareBp, next.jobsShareBp) ?? prior.jobsShareBp,
    ...(interp(prior.outputBp, next.outputBp) !== undefined ? { outputBp: interp(prior.outputBp, next.outputBp) } : {}),
    ...(interp(prior.wageBp, next.wageBp) !== undefined ? { wageBp: interp(prior.wageBp, next.wageBp) } : {}),
    ...(interp(prior.confidence0to100, next.confidence0to100) !== undefined ? { confidence0to100: interp(prior.confidence0to100, next.confidence0to100) } : {}),
  };
}

export function cityUnemploymentAt(packs: readonly SectorSeedsPack[], city: City, year: number): number | undefined {
  const rows = packs.filter((pack) => pack.city === city).flatMap((pack) => pack.unemployment).sort((a, b) => a.year - b.year);
  if (!rows.length) return undefined;
  const prior = [...rows].reverse().find((row) => row.year <= year) ?? rows[0]!;
  const next = rows.find((row) => row.year >= year) ?? rows.at(-1)!;
  if (prior.year === next.year) return prior.rateBp;
  return Math.round(prior.rateBp + (next.rateBp - prior.rateBp) * ((year - prior.year) / (next.year - prior.year)));
}
