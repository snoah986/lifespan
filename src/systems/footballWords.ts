/**
 * What football calls things, here and at the time: age brackets, rungs, and what each rung pays. Also the one place
 * that knows when the women's ladder was shut.
 *
 * Pure.
 */
import { yearOfDay } from '../engine/calendar';
import { currencySymbol } from '../engine/money';
import { clamp, playerAge, type Sim } from '../engine/sim';
import type { FootballLife } from '../engine/state';
import { byRegion, currencyOfCountry } from '../world/countries';

export type FootballTier = FootballLife['tier'];

const year = (sim: Sim) => yearOfDay(sim.state.day);
const female = (sim: Sim) => sim.state.player.sex === 'female';

/**
 * Before 1971 the FA barred women's teams from its members' grounds; before Title IX (1972) American schools and
 * colleges had almost no girls' or women's soccer. A girl can play and shine, but there is no ladder above the best
 * local side. A structural fact of the era, not a rating penalty.
 */
export function closedLadder(sim: Sim): boolean {
  return female(sim) && year(sim) < byRegion(sim.state.region, { us: 1972, uk: 1971, de: 1971 });
}

export function ladderNote(sim: Sim): string | undefined {
  if (!closedLadder(sim)) return undefined;
  return byRegion(sim.state.region, {
    us: 'No school or college soccer for girls yet. Title IX arrives in 1972.',
    uk: 'The FA bars women’s teams from league grounds until 1971. The best local side is as far as it goes, for now.',
    de: 'Since 1955 the DFB has barred its clubs from fielding women’s teams; the ban lasts until October 1970. The best informal side is as far as it goes, for now.',
  });
}

/** "U9", "U14", "Senior". */
export function ageBracket(age: number): string {
  return age >= 18 ? 'Senior' : `U${clamp(age + 1, 6, 18)}`;
}

/** What a professional club calls its youth side: "Academy", "Youth". */
export function academyName(sim: Sim): string {
  const y = year(sim);
  return y >= byRegion(sim.state.region, { us: 2007, uk: 1998, de: 2002 }) ? 'Academy' : 'Youth';
}

/** What a tier is called for this player, here and now. */
export function tierLabel(sim: Sim, tier: FootballTier): string {
  const y = year(sim);
  switch (tier) {
    case 0:
      return byRegion(sim.state.region, { us: 'Rec league', uk: 'Grassroots', de: 'Kreisliga' });
    case 1:
      return byRegion(sim.state.region, { us: 'Travel team', uk: 'Top grassroots', de: 'Top amateur side' });
    case 2:
      return byRegion(sim.state.region, { us: 'Semi-pro', uk: 'Non-league', de: 'Oberliga' });
    case 3:
      if (female(sim)) return byRegion(sim.state.region, { us: y >= 1990 ? 'Elite girls’ club' : 'Regional girls’ squad', uk: y >= 1998 ? 'Girls’ centre of excellence' : 'County girls’ squad', de: 'Regional girls’ squad' });
      return byRegion(sim.state.region, { us: y >= 2007 ? 'Pro academy' : 'Development squad', uk: y >= 1998 ? 'Academy' : 'Schoolboy forms', de: y >= 2002 ? 'Youth academy (NLZ)' : 'Youth team' });
    case 4:
      return 'Professional';
  }
}

/** Weekly pay as a share of average earnings, and the plain-words line for it. */
export function tierPay(sim: Sim, tier: FootballTier, age = playerAge(sim)): { share: number; line: string } {
  const y = year(sim);
  const proWomen = y >= byRegion(sim.state.region, { us: 2013, uk: 2018, de: 1990 });
  const sym = currencySymbol(currencyOfCountry(sim.state.country), sim.state.day);
  const zero = sym.length > 1 ? `${sym} 0` : `${sym}0`;
  if (tier <= 1) return { share: 0, line: age < 12 ? `${zero} · free kit and lifts to away games` : `${zero} · kit and match fees covered` };
  if (tier === 2) {
    if (age < 16) return { share: 0, line: `${zero} · travel paid` };
    if (age < 18) return { share: 0.03, line: 'Travel expenses' };
    return female(sim) && !proWomen ? { share: 0.02, line: 'Expenses only, as the women’s game paid then' } : { share: 0.12, line: 'Part-time wage, cash on a Saturday' };
  }
  if (tier === 3) {
    if (age < 12) return { share: 0, line: `${zero} · kit, boots and travel covered` };
    if (age < 16) return { share: 0.02, line: 'Pocket money · kit and travel covered' };
    if (sim.state.region === 'us') return { share: 0.02, line: 'Expenses · college scouts at every game' };
    return female(sim) && !proWomen ? { share: 0.02, line: 'Expenses · no scholarship wage yet in the women’s game' } : { share: 0.18, line: y >= 1983 ? 'Scholarship stipend, weekly' : 'Apprentice wage, weekly' };
  }
  return { share: 0, line: female(sim) && !proWomen ? 'Semi-pro terms · a day job still needed' : 'Professional contract' };
}
