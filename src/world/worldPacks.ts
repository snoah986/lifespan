/** Dated lookups for sourced world-rule packs. A missing era keeps the caller's existing fallback. */
import type { Country } from './historyTypes';
import type {
  ElectionRulesPack,
  MilitaryRanksPack,
  SanctionsRegimesPack,
  SpySettingsPack,
  WarAnchorsPack,
} from '../contracts/worldPacks';

export function electionRuleAt(packs: readonly ElectionRulesPack[], country: Country, year: number) {
  return packs.find((pack) => pack.country === country)?.rules.find((rule) => rule.from <= year && (rule.to === undefined || year <= rule.to));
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
