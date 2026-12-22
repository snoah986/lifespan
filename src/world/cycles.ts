/**
 * The living economy (world state): a macro cycle that moves wages, rates, property, markets, business margins, police
 * heat and confidence, and the world events that force it (wars, sanctions, unrest, a taste for risk).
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
  return Math.max(50, base + macroState(sim.state).rateBp);
}

/** Rising prices and lost jobs wear people down; nobody stays cheerful through them. */
const CYCLE_DRAG: Partial<Record<MacroCycle, number>> = { inflation: 9, recession: 2 };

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
  if (current === 'boom' && confidence < 38 && rng.chance(0.4)) return 'recession';
  return current;
}

/** One year of economic weather. Returns a plain note for the log when the cycle turns. */
export function tickMacro(sim: Sim): string[] {
  const s = sim.state;
  const world = (s.world ??= {});
  const before = macroState(s);
  const confidence = confidenceNow(sim);
  const atWar = (world.wars ?? []).some((entry) => entry.endedDay === undefined);
  const cycle = nextCycle(before.cycle, confidence, atWar, sim.rng.macro);
  const changed = cycle !== before.cycle;
  world.economy = {
    ...fresh(cycle, changed ? s.day : before.sinceDay),
    confidence,
    ...EFFECTS[cycle],
  };
  if (!changed) return [];
  const note = `${CYCLE_LABELS[cycle]}: ${CYCLE_NOTES[cycle]}`;
  s.headlines ??= [];
  s.headlines.push({ day: s.day, kind: 'divergence', title: `The economy: ${CYCLE_LABELS[cycle].toLowerCase()}`, text: note });
  return [note];
}

/** The year a cycle began, for the panel's "since" line. */
export function cycleYearStarted(sim: Sim): number {
  return yearOfDay(macroState(sim.state).sinceDay);
}
