/**
 * Office holders (DESIGN.md §10): who holds an office on a given historical date, straight from content packs.
 *
 * Pure and headless. Dates are HistoricalDate strings (YYYY, YYYY-MM or YYYY-MM-DD); a term's `from` is inclusive
 * and its `to` is exclusive, matching the PM pack where one term ends the day the next begins.
 */
import type { OfficeHolder, OfficeHoldersPack } from './historyTypes';

export const UK_PRIME_MINISTER = 'uk_prime_minister';

/** YYYY-MM-DD-ish string → sortable number; missing month/day count from the start of the period. */
function stamp(date: string): number {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
  return y * 10000 + m * 100 + d;
}

export function holderOn(
  packs: readonly OfficeHoldersPack[],
  office: string,
  date: string,
): OfficeHolder | undefined {
  const at = stamp(date);
  for (const pack of packs) {
    if (pack.office !== office) continue;
    for (const holder of pack.holders) {
      if (stamp(holder.from) > at) continue;
      if (holder.to !== undefined && stamp(holder.to) <= at) continue;
      return holder;
    }
  }
  return undefined;
}

/** The sitting UK Prime Minister on a date, or undefined when the packs do not cover it. */
export function primeMinisterOn(packs: readonly OfficeHoldersPack[], date: string): OfficeHolder | undefined {
  return holderOn(packs, UK_PRIME_MINISTER, date);
}
