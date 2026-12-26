/**
 * The living economy (world state): a macro cycle that moves wages, rates, property, markets, business margins, police
 * heat and confidence, and the world events that force it (wars, sanctions, unrest, a taste for risk).
 *
 * Up to the end of the record the cycle is read from the sourced wage and price series, not rolled: good and bad years
 * fall when they fell. Dice only start where the record stops. A war the player's world is fighting overrides both.
 *
 * The cycle ticks once a year on its own `macro` stream, so a background recession can never shift an event draw or a
 * crime roll. Everything else reads the numbers through `macroState`/`policyRateBp`; nothing here needs a UI.
 */
import { yearOfDay } from '../engine/calendar';
import type { MacroCycle, MacroState } from '../engine/state';
import type { Sim } from '../engine/sim';

export const CYCLE_LABELS: Record<MacroCycle, string> = {
  boom: 'Boom',
  inflation: 'Inflation',
  recession: 'Recession',
  crash: 'Crash',
  wartime: 'Wartime economy',
  recovery: 'Recovery',
};

export const CYCLE_NOTES: Record<MacroCycle, string> = {
  boom: 'Hiring is easy, money is loose and everyone is a genius.',
  inflation: 'Prices outrun pay. The bank moves against you and nobody thanks it.',
  recession: 'Vacancies thin out, margins compress and the police have time on their hands.',
  crash: 'Credit stops. Property is a liability and the market finds a new floor.',
  wartime: 'Full order books, empty shelves, and a budget that no longer adds up.',
  recovery: 'Rates come down first, hiring second. The cautious make their money here.',
};

const EFFECTS: Record<MacroCycle, Pick<MacroState, 'rateBp' | 'wageBp' | 'propertyBp' | 'marketBp' | 'businessBp' | 'heatBp'>> = {
  boom: { rateBp: 0, wageBp: 80, propertyBp: 80, marketBp: 120, businessBp: 100, heatBp: 0 },
  inflation: { rateBp: 200, wageBp: 150, propertyBp: 120, marketBp: -80, businessBp: -60, heatBp: 30 },
  recession: { rateBp: -100, wageBp: -120, propertyBp: -180, marketBp: -150, businessBp: -160, heatBp: 120 },
  crash: { rateBp: -150, wageBp: -200, propertyBp: -300, marketBp: -300, businessBp: -250, heatBp: 200 },
  wartime: { rateBp: 100, wageBp: 120, propertyBp: -80, marketBp: -100, businessBp: -80, heatBp: 80 },
  recovery: { rateBp: -50, wageBp: 0, propertyBp: 20, marketBp: 40, businessBp: 20, heatBp: 0 },
};

function fresh(cycle: MacroCycle, sinceDay: number): MacroState {
  return { cycle, sinceDay, confidence: 60, ...EFFECTS[cycle] };
}

/** The cycle now, defaulted for a legacy save that has never ticked it. */
export function macroState(state: { world?: { economy?: MacroState } }): MacroState {
  const saved = state.world?.economy;
  return saved ? { ...fresh(saved.cycle, saved.sinceDay), ...saved } : fresh('boom', 0);
}

export function macroOf(sim: Sim): MacroState {
  return macroState(sim.state);
}

/** The live bank rate: the historical series plus whatever the cycle is doing to it. */
export function policyRateBp(sim: Sim): number {
  const base = sim.economy.rateBp(sim.state.country, 'bank_rate', sim.state.day) ?? 500;
  return Math.max(10, base + macroState(sim.state).rateBp);
}

/** Rising prices and lost jobs wear people down; nobody stays cheerful through them. */
const CYCLE_DRAG: Partial<Record<MacroCycle, number>> = { inflation: 9, recession: 2 };

/** The most cheerful the public gets in a bad year, however calm the streets are (playtest bug 39). */
const CONFIDENCE_CEILING: Partial<Record<MacroCycle, number>> = { inflation: 64, recession: 60, crash: 40 };

/** Confidence, from unrest, a war and the mood of the street. */
function confidenceNow(sim: Sim): number {
  const s = sim.state;
  const world = (s.world ??= {});
  const saved = world.economy?.confidence ?? 60;
  const war = (world.wars ?? []).some((entry) => entry.endedDay === undefined);
  const drift = sim.rng.macro.int(-8, 8);
  const unrest = s.policyModifiers.unrestBp / 120;
  return Math.round(Math.max(0, Math.min(100, saved * 0.72 + 18 + drift - unrest - (war ? 18 : 0) - (CYCLE_DRAG[world.economy?.cycle ?? 'recovery'] ?? 0))));
}

function nextCycle(current: MacroCycle, confidence: number, atWar: boolean, rng: Sim['rng']['macro']): MacroCycle {
  if (atWar) return 'wartime';
  if (current === 'wartime') return 'recovery';
  if (current === 'boom' && confidence >= 68 && rng.chance(0.32)) return 'inflation';
  if (current === 'inflation' && confidence < 46 && rng.chance(0.45)) return 'recession';
  // Prices do not run for ever: rates bite, and it ends softly or in a slump. Two or three years on average (this runs yearly).
  if (current === 'inflation' && rng.chance(0.4)) return confidence < 62 ? 'recession' : 'recovery';
  if (current === 'recession' && confidence < 26 && rng.chance(0.35)) return 'crash';
  if (current === 'recession' && confidence > 52) return 'recovery';
  if (current === 'crash' && confidence > 34) return 'recovery';
  if (current === 'recovery' && confidence >= 64) return 'boom';
  // No boom lasts for ever: prices run away or the orders stop.
  if (current === 'boom' && rng.chance(0.14)) return confidence >= 60 ? 'inflation' : 'recession';
  if (current === 'boom' && confidence < 38 && rng.chance(0.4)) return 'recession';
  return current;
}

/** The last year the wage and price series describe. After it, the economy is rolled. */
export const RECORD_ENDS = 2025;
const INFLATION_AT = 0.07;

/** What the record says about the year just gone (undefined = no record to read). */
export function recordedCycle(sim: Sim, before: MacroCycle): MacroCycle | undefined {
  const { day, country } = sim.state;
  if (yearOfDay(day) > RECORD_ENDS) return undefined;
  const last = day - 365;
  const now = sim.economy.priceIndex(country, day);
  const then = sim.economy.priceIndex(country, last);
  if (!now || !then) return undefined;
  const prices = now / then - 1;
  const pay = Number(sim.economy.averageWeeklyEarnings(country, day).units) / Number(sim.economy.averageWeeklyEarnings(country, last).units) - 1;
  if (prices >= INFLATION_AT) return 'inflation';
  // Pay that buys less than last year is what a slump feels like from a kitchen table.
  if (pay - prices < -0.005) return 'recession';
  if (pay - prices >= 0.02) return 'boom';
  return before === 'boom' && pay - prices >= 0.012 ? 'boom' : 'recovery';
}

/** How the papers put it. */
const TURN_HEADLINES: Record<MacroCycle, string> = {
  boom: 'Good times, says everyone selling something',
  inflation: 'Prices up again',
  recession: 'Pay packets shrink',
  crash: 'Banks close their doors early',
  wartime: 'The country goes on a war footing',
  recovery: 'The worst may be over',
};

/** What a year of each does to house prices. Easy money lifts them, dear money and lost jobs bring them down. */
const HOME_YEAR: Record<MacroCycle, number> = { boom: 500, recovery: 150, inflation: -100, recession: -600, crash: -1_800, wartime: -400 };

/** One year of economic weather. Returns a plain note for the log when the cycle turns. */
export function tickMacro(sim: Sim): string[] {
  const s = sim.state;
  const world = (s.world ??= {});
  const before = macroState(s);
  const confidence = confidenceNow(sim);
  const atWar = (world.wars ?? []).some((entry) => entry.endedDay === undefined);
  const cycle = atWar ? 'wartime' : recordedCycle(sim, before.cycle) ?? nextCycle(before.cycle, confidence, atWar, sim.rng.macro);
  // Wages, house prices and interest rates of recorded years are already in the record: do not count them twice.
  const recorded = !atWar && yearOfDay(s.day) <= RECORD_ENDS;
  const changed = cycle !== before.cycle;
  const homeBp = recorded ? 0 : Math.max(-3_500, Math.min(3_500, Math.round((before.homeBp ?? 0) * 0.85) + HOME_YEAR[cycle]));
  world.economy = {
    ...fresh(cycle, changed ? s.day : before.sinceDay),
    confidence: Math.min(confidence, CONFIDENCE_CEILING[cycle] ?? 100),
    ...EFFECTS[cycle],
    ...(recorded ? { wageBp: 0, propertyBp: 0, rateBp: 0 } : {}),
    homeBp,
  };
  if (!changed) return [];
  const note = `${CYCLE_LABELS[cycle]}: ${CYCLE_NOTES[cycle]}`;
  s.headlines ??= [];
  s.headlines.push({ day: s.day, kind: 'divergence', title: TURN_HEADLINES[cycle], text: CYCLE_NOTES[cycle] });
  return [note];
}

/** The money pages' one line. A recovery that has gone on for years is just how things are. */
export function economyLine(sim: Pick<Sim, 'state'>): string {
  const now = macroState(sim.state);
  if (now.cycle === 'recovery' && sim.state.day - now.sinceDay > 3 * 365) return 'Steady. Nobody is getting rich, most people are getting by, and the jobs pages are neither fat nor thin.';
  return CYCLE_NOTES[now.cycle];
}

/** The year a cycle began, for the panel's "since" line. */
export function cycleYearStarted(sim: Sim): number {
  return yearOfDay(macroState(sim.state).sinceDay);
}
