/**
 * Habits, injuries and nerves. A habit is not picked from a menu: nights out, story cards and long bad months feed one,
 * and once it has hold it costs money, health and people until something is done about it. Paranoia is computed from the
 * life being lived: police heat, public heat, open cases, overwork and the things already leaked about you.
 */
import { habitFactor } from './statutes';
import { pace, tooSoon } from '../engine/pace';
import { ageRuleReason } from '../engine/ageRules';
import { log } from '../engine/events';
import { createRng } from '../engine/rng';
import { addMoney, clamp, type Sim } from '../engine/sim';
import { multiply, neg, type Money } from '../engine/money';
import type { Habit, HabitId, ViceState } from '../engine/state';
import { paths } from '../paths/paths';

const awe = (sim: Sim): Money => sim.economy.convert(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), sim.state.player.money.currency, sim.state.day);

export const HABIT_IDS: readonly HabitId[] = ['drink', 'gamble', 'pills'];

/** What each habit is called, and what living with it looks like as it gets worse. */
export const HABITS: Record<HabitId, { label: string; lines: readonly [string, string, string]; weekCost: number }> = {
  drink: { label: 'Drinking', weekCost: 0.12, lines: ['Most evenings now, and you count the days you miss.', 'Every day, and it starts earlier than it did.', 'You cannot get through a morning without it.'] },
  gamble: { label: 'Gambling', weekCost: 0.25, lines: ['It was Saturdays. Now it is Tuesdays as well.', 'You know what you have lost, and nobody else does.', 'The rent is a stake you have not placed yet.'] },
  pills: { label: 'Pills', weekCost: 0.15, lines: ['One to sleep, one to get up.', 'You buy them from someone whose surname you do not know.', 'You count them before you count your money.'] },
};

export function viceState(sim: Sim): ViceState {
  const vice = (sim.state.vice ??= { addiction: 0, paranoia: 0, injuries: [], failedTests: 0, rehabLeaks: 0 });
  // Older saves kept one number for every habit: it becomes the one used last.
  if (!vice.habits) {
    vice.habits = {};
    const last = HABIT_IDS.filter((id) => vice.lastUse?.[id] !== undefined).sort((a, b) => vice.lastUse![b]! - vice.lastUse![a]!)[0];
    if (vice.addiction >= HOLD) vice.habits[last ?? 'drink'] = { level: vice.addiction, since: vice.lastUse?.[last ?? 'drink'] ?? sim.state.day };
  }
  return vice;
}

export function computeParanoia(sim: Sim): number {
  const s = sim.state;
  const crime = paths(sim).crime;
  const fame = s.player.paths.fame;
  const openCases = (s.justiceLedger ?? []).filter((item) => item.status === 'investigating' || item.status === 'charged').length;
  let value = crime.heat * 0.5 + (fame.active ? fame.heat * 0.3 : 0) + openCases * 7;
  if (s.player.stress > 60) value += (s.player.stress - 60) * 0.45;
  if (s.player.flags.includes('leaked_tape')) value += 10;
  if (s.player.flags.includes('party_raid')) value += 8;
  if (crime.prison) value *= 0.7;
  return clamp(Math.round(value), 0, 100);
}

export function refreshParanoia(sim: Sim): number {
  const state = viceState(sim);
  state.paranoia = computeParanoia(sim);
  return state.paranoia;
}

/** The habits this life has, worst first. */
export function habitsOf(sim: Sim): { id: HabitId; habit: Habit; line: string }[] {
  const habits = viceState(sim).habits ?? {};
  return HABIT_IDS.filter((id) => (habits[id]?.level ?? 0) >= HOLD)
    .map((id) => ({ id, habit: habits[id]!, line: HABITS[id].lines[habits[id]!.level >= 75 ? 2 : habits[id]!.level >= 45 ? 1 : 0] }))
    .sort((a, b) => b.habit.level - a.habit.level);
}

/** Below this it is a good night out, not a habit, and it fades by itself. */
const HOLD = 20;

const worst = (vice: ViceState): number => Math.max(0, ...HABIT_IDS.map((id) => vice.habits?.[id]?.level ?? 0));

/** A night, a tip or a bad month feeds a habit. Nights out and story cards call this; there is no menu for it. */
export function feedHabit(sim: Sim, id: HabitId, amount: number): void {
  if (ageRuleReason(sim, 'vices')) return;
  const vice = viceState(sim);
  const habits = (vice.habits ??= {});
  const before = habits[id]?.level ?? 0;
  const pull = 0.7 + (sim.state.player.attributes.addictionVulnerability ?? 10) / 33;
  const habit = (habits[id] ??= { level: 0, since: sim.state.day });
  habit.level = clamp(before + amount * pull * habitFactor(sim.state, id), 0, 100);
  if (before < HOLD && habit.level >= HOLD) {
    habit.since = sim.state.day;
    log(sim, { kind: 'milestone', title: `${HABITS[id].label} has become a habit`, text: HABITS[id].lines[0], significance: 3, eventId: `habit_${id}` });
  }
  vice.addiction = worst(vice);
}

/** Story choices that feed a habit. */
const CHOICE_HABITS: Record<string, [HabitId, number]> = {
  'pub_dead_cert_tip:put_money_in': ['gamble', 12],
  'life_old_flame:drink': ['drink', 4],
  'life_work_trip:one_more': ['drink', 12],
};
export function habitFromChoice(sim: Sim, eventId: string, choiceId: string): void {
  const fed = CHOICE_HABITS[`${eventId}:${choiceId}`];
  if (fed) feedHabit(sim, ...fed);
}

export type HabitEffort = 'cut' | 'stop' | 'group' | 'away';

/** Try to do something about a habit. Cutting down is slow; stopping is hard; both can go wrong. */
export function tackleHabit(sim: Sim, id: HabitId, effort: HabitEffort): string {
  const vice = viceState(sim);
  const habit = vice.habits?.[id];
  if (!habit) return 'There is nothing to give up.';
  if (effort === 'group') {
    habit.group = true;
    habit.effort ??= 'stop';
    return 'A church hall, twelve chairs and an urn. You say your first name out loud, and nobody is surprised.';
  }
  if (effort === 'away') return goAway(sim, id, habit);
  habit.effort = effort;
  return effort === 'cut' ? 'You make a rule about weekdays. You tell nobody, in case.' : 'You pour it all away, so to speak, and look at the clock.';
}

/** Weeks of average pay for six weeks in a clinic. */
export const CLINIC_WEEKS = 6;
export const clinicCost = (sim: Sim): Money => multiply(awe(sim), CLINIC_WEEKS);

export function awayBlocker(sim: Sim): string | undefined {
  if ((sim.state.care?.awayUntil ?? 0) > sim.state.day) return 'You are already away.';
  if (sim.state.player.money.units < clinicCost(sim).units) return 'You cannot pay for it.';
  return tooSoon(sim, 'recovery:rehab', 180);
}

function goAway(sim: Sim, id: HabitId, habit: Habit): string {
  const why = awayBlocker(sim);
  if (why) return why;
  const s = sim.state;
  const vice = viceState(sim);
  pace(sim, 'recovery:rehab', 180);
  addMoney(sim, neg(clinicCost(sim)));
  (s.care ??= { past: {} }).awayUntil = s.day + 42;
  habit.level = clamp(habit.level - 45, 0, 100);
  habit.effort = 'stop';
  vice.addiction = worst(vice);
  s.player.stress = clamp(s.player.stress - 12, 0, 100);
  let text = 'Six weeks of plastic chairs and honest sentences. Work has been told you are ill, which is true.';
  if (s.player.paths.fame.active && sim.rng.events.chance(0.3)) {
    vice.rehabLeaks += 1;
    s.player.flags.push('rehab_leak');
    s.player.paths.fame.reputation = clamp((s.player.paths.fame.reputation ?? 50) - 8, 0, 100);
    text += ' Somebody sells a photograph of you at the gate.';
  }
  log(sim, { kind: 'milestone', title: 'Six weeks away', text, significance: 3, eventId: `habit_away_${id}` });
  return text;
}

/** What a month does to each habit. Rolls come from a stream of their own, so they never move the rest of the life. */
function habitsMonthly(sim: Sim): void {
  const s = sim.state;
  const vice = viceState(sim);
  if (ageRuleReason(sim, 'vices')) return;
  const rng = createRng(`${s.seed}:habit:${s.day}`, 'health');
  // A long bad patch is where most drinking starts.
  if (s.player.stress >= 70 && rng.chance(0.12)) feedHabit(sim, 'drink', 9);
  for (const id of HABIT_IDS) {
    const habit = vice.habits?.[id];
    if (!habit) continue;
    const name = HABITS[id].label.toLowerCase();
    if (habit.level < HOLD && !habit.effort) {
      habit.level -= 2;
      if (habit.level <= 0) delete vice.habits![id];
      continue;
    }
    if (!habit.effort) {
      habit.level = clamp(habit.level + 1, 0, 100);
      s.player.stress = clamp(s.player.stress - 2, 0, 100);
    } else {
      habit.level -= habit.effort === 'cut' ? 4 : 9;
      if (habit.effort === 'stop') s.player.stress = clamp(s.player.stress + 2, 0, 100);
      if (habit.level < 5) {
        delete vice.habits![id];
        log(sim, { kind: 'milestone', title: 'You stopped', text: `The ${name} is behind you. You still know the date.`, significance: 3, eventId: `habit_over_${id}` });
        continue;
      }
      const slip = (habit.effort === 'cut' ? 0.1 : 0.2) + (s.player.stress > 65 ? 0.08 : 0) - (habit.group ? 0.1 : 0);
      if (rng.chance(Math.max(0.03, slip))) {
        habit.level = clamp(habit.level + 14, 0, 100);
        habit.effort = undefined;
        log(sim, { kind: 'event', title: 'A slip', text: `One bad evening, and the ${name} is back as if it had never left.`, significance: 2, eventId: `habit_slip_${id}` });
      }
    }
    addMoney(sim, neg(multiply(awe(sim), HABITS[id].weekCost * 4 * (habit.level / 100) * (id === 'gamble' ? Math.max(0.5, habitFactor(sim.state, id)) : 1))));
  }
  vice.addiction = worst(vice);
}

/** Pay to have an injury mended properly: it heals in half the time left. */
const PHYSIO_WEEKS = 0.8;
export const physioCost = (sim: Sim): Money => multiply(awe(sim), PHYSIO_WEEKS);
export function physioBlocker(sim: Sim): string | undefined {
  return sim.state.player.money.units < physioCost(sim).units ? 'You cannot pay for it.' : tooSoon(sim, 'recovery:physio', 28);
}
export function seePhysio(sim: Sim, injuryId: string): string {
  const injury = activeInjuries(sim).find((x) => x.id === injuryId);
  if (!injury) return 'It has mended by itself.';
  const why = physioBlocker(sim);
  if (why) return why;
  pace(sim, 'recovery:physio', 28);
  addMoney(sim, neg(physioCost(sim)));
  injury.untilDay = sim.state.day + Math.ceil((injury.untilDay - sim.state.day) / 2);
  return 'It hurts more than the injury did. You leave with a sheet of exercises and, this time, you do them.';
}

export function addInjury(sim: Sim, label: string, severity: 1 | 2 | 3, days = 30 * severity): void {
  const vice = viceState(sim);
  vice.injuries.push({ id: `injury-${sim.state.nextId++}`, label, untilDay: sim.state.day + days, severity });
  sim.state.player.health = clamp(sim.state.player.health - severity * 8, 0, 100);
}

export function activeInjuries(sim: Sim): ViceState['injuries'] {
  const vice = viceState(sim);
  vice.injuries = vice.injuries.filter((injury) => injury.untilDay > sim.state.day);
  return vice.injuries;
}

/** Monthly consequences: withdrawal, health, burnout and fresh paranoia. */
export function tickVices(sim: Sim): void {
  const s = sim.state;
  const vice = viceState(sim);
  if (vice.lastTickDay !== undefined && s.day - vice.lastTickDay < 28) return;
  vice.lastTickDay = s.day;
  habitsMonthly(sim);
  if (vice.addiction >= 60) {
    const damage = vice.addiction >= 85 ? 3 : 1;
    s.player.health = clamp(s.player.health - damage, 0, 100);
    s.player.stress = clamp(s.player.stress + 2, 0, 100);
  }
  if (s.player.stress >= 92 && sim.rng.events.chance(0.25)) {
    s.player.health = clamp(s.player.health - 6, 0, 100);
    s.player.stress = clamp(s.player.stress - 10, 0, 100);
    log(sim, { kind: 'system', title: 'Burned out', text: 'The body sends the invoice before the mind agrees to stop. A week disappears.', significance: 3, eventId: 'burnout' });
  }
  activeInjuries(sim);
  vice.paranoia = computeParanoia(sim);
  // Only draw when there is a real chance of a spill: a low-paranoia life must not shift the event RNG.
  if (vice.paranoia >= 55) paranoiaSpill(sim, sim.rng.events.next());
}

/** A drop in public standing when paranoia spills out (interview outbursts, snapping at the crew). */
export function paranoiaSpill(sim: Sim, roll: number): boolean {
  const vice = viceState(sim);
  if (vice.paranoia < 55) return false;
  if (roll > (vice.paranoia - 40) / 100) return false;
  const s = sim.state;
  s.player.stress = clamp(s.player.stress + 6, 0, 100);
  if (s.player.paths.fame.active) {
    s.player.paths.fame.reputation = clamp((s.player.paths.fame.reputation ?? 50) - 4, 0, 100);
    log(sim, { kind: 'system', title: 'An interview goes wrong', text: 'A harmless question gets a response that ends up clipped and shared. You apologise to people you do not like.', significance: 2, eventId: 'paranoia_spill' });
    return true;
  }
  const close = Object.values(s.npcs).find((npc) => npc.deathDay === undefined && npc.relationship >= 40);
  if (close) {
    close.relationship = clamp(close.relationship - 8, -100, 100);
    log(sim, { kind: 'system', title: `Snapped at ${close.firstName}`, text: 'A small question gets a big answer. They do not call for a while.', significance: 2, npcIds: [close.id], eventId: 'paranoia_spill' });
    return true;
  }
  return false;
}

