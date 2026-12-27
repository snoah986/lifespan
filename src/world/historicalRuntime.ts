/** Date-resolved adapters for the historical education, sport, justice and media packs. */
import type { Country, CountryCode, EducationPack, JusticePack, Law, MediaRulesPack, SportsPathwayPack } from './historyTypes';

export interface HistoricalPacks {
  education: readonly EducationPack[];
  sportsPathways: readonly SportsPathwayPack[];
  justice: readonly JusticePack[];
  laws: Iterable<Law>;
  mediaRules: readonly MediaRulesPack[];
}

function stamp(value: string): number {
  const [year = 0, month = 1, day = 1] = value.split('-').map(Number);
  return year * 10_000 + month * 100 + day;
}

/** Most recent funding point on or before the requested year. */
export function educationFinanceAt(packs: readonly EducationPack[], country: Country, year: number) {
  const pack = packs.find((candidate) => candidate.country === country);
  if (!pack) return undefined;
  return [...pack.finance].filter((point) => point.year <= year).sort((a, b) => b.year - a.year)[0];
}

/** Highest age-appropriate sports stage whose entry threshold the player meets. */
export function sportsStageAt(packs: readonly SportsPathwayPack[], country: Country, sportId: string, age: number, score: number) {
  const sport = packs.find((pack) => pack.country === country)?.sports.find((item) => item.id === sportId);
  if (!sport) return undefined;
  return [...sport.stages].reverse().find((stage) => age >= stage.age.min && age <= stage.age.max && score >= stage.entryThreshold);
}

/** Dated law activation, including player overrides and broken-anchor clauses. `to` is exclusive. */
export function activeHistoricalLaws(
  laws: Iterable<Law>,
  country: Country,
  date: string,
  jurisdiction: string,
  overrides: Readonly<Record<string, 'on' | 'off'>> = {},
  brokenAnchors: readonly string[] = [],
): string[] {
  const at = stamp(date);
  const matching = [...laws].filter((law) => law.country === country && law.jurisdiction === jurisdiction);
  return matching.filter((law) => {
    const end = law.repealed === undefined ? Infinity : stamp(law.repealed);
    if (at >= end) return false;
    const override = overrides[law.id];
    if (override === 'off') return false;
    if (override === 'on') return true;
    const start = stamp(law.inForce ?? law.enacted);
    const diverged = law.divergence.mode === 'conditional' && brokenAnchors.includes(law.divergence.anchor);
    return at >= start && !diverged;
  }).map((law) => law.id);
}

/** Active justice statutes for the jurisdiction, with conservative combined safeguards and barriers. */
export function justiceRulesAt(packs: readonly JusticePack[], country: Country, date: string, jurisdiction: JusticePack['systems'][number]['jurisdiction']) {
  const at = stamp(date);
  return packs.flatMap((pack) => pack.systems).filter((rule) => rule.country === country && rule.jurisdiction === jurisdiction
    && stamp(rule.from) <= at && (rule.to === undefined || at < stamp(rule.to)));
}

/** Current broadcast/press regime for each medium; the latest matching regime wins. */
export function mediaRegimesAt(packs: readonly MediaRulesPack[], country: Country, date: string) {
  const at = stamp(date);
  const active = packs.flatMap((pack) => pack.regimes).filter((rule) => rule.country === country && stamp(rule.from) <= at
    && (rule.to === undefined || at < stamp(rule.to)));
  return [...new Map(active.map((rule) => [rule.medium, rule])).values()];
}

/** Distribution limits and regulatory obligations for a chosen outlet. */
export function mediaDistributionAt(packs: readonly MediaRulesPack[], country: Country, medium: MediaRulesPack['regimes'][number]['medium'], date: string, licensed = true) {
  const regime = mediaRegimesAt(packs, country, date).find((candidate) => candidate.medium === medium);
  if (!regime) return undefined;
  return {
    regime,
    audienceReachBp: regime.effects.licenseRequired && !licensed ? 0 : regime.effects.audienceReachBp,
    royaltyOpportunityBp: regime.effects.licenseRequired && !licensed ? 0 : regime.effects.royaltyOpportunityBp,
    pressHeatBp: regime.effects.pressHeatBp,
    defamationRiskBp: regime.effects.defamationRiskBp,
    disclosureRequired: regime.effects.disclosureRequired,
    licenseRequired: regime.effects.licenseRequired,
    censored: regime.effects.licenseRequired && !licensed,
  };
}

/** Media timeline hooks falling in (after, through] the requested date range. */
/**
 * Media hooks dated in (after, through]. With a country, only hooks whose regime or law belongs to that country are
 * returned, so a New York cable ruling never reaches a life in London or Berlin.
 */
export function mediaHooksBetween(packs: readonly MediaRulesPack[], after: string, through: string, country?: CountryCode, laws?: ReadonlyMap<string, Law>) {
  const start = stamp(after), end = stamp(through);
  const regimeCountry = new Map(packs.flatMap((pack) => pack.regimes.map((regime) => [regime.id, regime.country] as const)));
  const hookCountry = (hook: MediaRulesPack['timelineHooks'][number]): CountryCode | undefined =>
    (hook.regimeId ? regimeCountry.get(hook.regimeId) : undefined) ?? (hook.lawId ? laws?.get(hook.lawId)?.country : undefined);
  return packs.flatMap((pack) => pack.timelineHooks).filter((hook) => {
    if (!(stamp(hook.date) > start && stamp(hook.date) <= end)) return false;
    if (country === undefined) return true;
    const owner = hookCountry(hook);
    return owner === undefined || owner === country;
  });
}
