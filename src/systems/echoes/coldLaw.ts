/**
 * What makes an old case possible, by country and year. Researched 25 December 2026 for docs/CASES_REDESIGN.md.
 *
 * Time limits
 * - England and Wales: none for indictable offences, which everything serious here is. Written answer, HC Deb 19 June
 *   2000 (api.parliament.uk/historic-hansard/written_answers/2000/jun/19/road-accidents); the six months in the
 *   Magistrates' Courts Act 1980 s.127 is for summary offences only. Confidence: high.
 * - New York: class A felonies (murder) at any time, other felonies five years. CPL 30.10
 *   (nysenate.gov/legislation/laws/CPL/30.10). Confidence: high for today, medium for the early decades.
 * - Germany: StGB §78 (gesetze-im-internet.de/stgb/__78.html): twenty, ten or five years by the greatest sentence.
 *   Murder: twenty years, thirty from 26 June 1969, no limit from the vote of 3 July 1979
 *   (bpb.de/kurz-knapp/hintergrund-aktuell/293285). Confidence: high; the sorting of game offences is ours.
 * War crimes are treated as having no limit anywhere. ASSUMED before 1979 in Germany.
 *
 * DNA
 * - First convictions: England, January 1988 (nlm.nih.gov/visibleproofs/galleries/cases/jeffreys.html); United States,
 *   1987 or 1988, sources differ; Germany, accepted in a criminal trial from 1988 (low confidence).
 * - Databases, which is when old boxes start to be opened: England and Wales, April 1995 (HC Deb 18 December 1995);
 *   New York, 1996 (criminaljustice.ny.gov/forensic); Germany, 17 April 1998 (Bundestag 14/1029).
 */
import type { Incident } from '../../contracts/incidents';
import { yearOfDay } from '../../engine/calendar';
import { isAlive, type Sim } from '../../engine/sim';
import type { Country } from '../../world/historyTypes';
import { byCountry } from '../../world/countries';

export const DATABASE_YEAR = (sim: Sim): number => byCountry(sim.state.country, { UK: 1995, US: 1996, DE: 1998 });

/** Did somebody die of it? Within the season, and named as a victim. */
export const wasKilling = (sim: Sim, x: Incident): boolean =>
  x.kind === 'violence' && x.victimIds.some((id) => { const n = sim.state.npcs[id]; return n !== undefined && !isAlive(n) && n.deathDay !== undefined && n.deathDay >= x.day && n.deathDay - x.day < 120; });

/** Years after which nobody can be tried for it; undefined = never too late. */
export function limitYears(sim: Sim, x: Incident): number | undefined {
  if (x.kind === 'war_crime') return undefined;
  const killing = wasKilling(sim, x);
  const now = yearOfDay(sim.state.day);
  const limits: Record<Country, number | undefined> = {
    UK: undefined,
    US: killing ? undefined : 5,
    DE: killing ? (now >= 1980 ? undefined : now >= 1970 ? 30 : 20) : x.kind === 'robbery' ? 20 : x.kind === 'violence' ? 10 : 5,
  };
  // Incidents abroad name the country in full; those are judged where you live.
  return x.place.country && x.place.country in limits ? limits[x.place.country as Country] : limits[sim.state.country];
}

export function tooLate(sim: Sim, x: Incident): boolean {
  const limit = limitYears(sim, x);
  return limit !== undefined && sim.state.day - x.day > limit * 365.25;
}
