/**
 * Health, vices, paranoia and recovery. A vice buys a quick lift — a good night, a steadier hand, a faster body — and
 * charges for it later in addiction, health, failed tests and leaks. Paranoia is computed from the life being lived:
 * police heat, public heat, open cases, overwork and the things already leaked about you.
 */
import { pace, tooSoon } from '../engine/pace';
import { ageRuleReason } from '../engine/ageRules';
import { log } from '../engine/events';
import { addMoney, clamp, playerAge, type Sim } from '../engine/sim';
import { multiply, neg, type Money } from '../engine/money';
import type { ViceId, ViceState } from '../engine/state';
import { paths } from '../paths/paths';
import { athleteForm } from './footballPay';

const awe = (sim: Sim): Money => sim.economy.convert(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), sim.state.player.money.currency, sim.state.day);

export interface ViceDef {
  label: string;
  hint: string;
  costWeeks: number;
  stress: number;
  happiness: number;
  risk: number;
}

export const VICE_DEFS: Record<ViceId, ViceDef> = {
  party: { label: 'A big night out', hint: 'Bottle service, a private room and a taxi home at dawn.', costWeeks: 0.8, stress: -12, happiness: 5, risk: 0.06 },
  drink: { label: 'Drink the week away', hint: 'The pub, then the other pub. Cheap, effective, corrosive.', costWeeks: 0.2, stress: -6, happiness: 3, risk: 0.05 },
  gamble: { label: 'A serious flutter', hint: 'A private table and a stake that would pay a deposit. It might pay twice.', costWeeks: 1.2, stress: -4, happiness: 2, risk: 0.18 },
  pills: { label: 'Something to keep going', hint: 'A pill from a person you would not name in daylight. The week gets shorter.', costWeeks: 0.35, stress: -14, happiness: 1, risk: 0.12 },
  peds: { label: 'A course of PEDs', hint: 'Drugs that build muscle and speed recovery. They can also put your name on a failed test.', costWeeks: 1.5, stress: -2, happiness: 1, risk: 0.1 },
};

export function viceState(sim: Sim): ViceState {
  return (sim.state.vice ??= { addiction: 0, paranoia: 0, injuries: [], failedTests: 0, rehabLeaks: 0 });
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

export function addictionLabel(value: number): string {
  if (value >= 75) return 'dependent';
  if (value >= 45) return 'heavy';
  if (value >= 20) return 'creeping';
  return 'clear';
}

/** Take a vice. Returns a readable outcome; the risk is in what follows, not in the refusal. */
export function useVice(sim: Sim, id: ViceId): string {
  const s = sim.state;
  const def = VICE_DEFS[id];
  if (ageRuleReason(sim, 'vices')) return 'Not yet. The door staff are not stupid.';
  if (s.player.health < 20) return 'You are too ill for that tonight. A doctor would say the same, louder.';
  const cost = multiply(awe(sim), def.costWeeks);
  if (s.player.money.units < cost.units) return 'You cannot cover it this week.';
  addMoney(sim, neg(cost));
  const vice = viceState(sim);
  vice.lastUse = { ...(vice.lastUse ?? {}), [id]: s.day };
  vice.addiction = clamp(vice.addiction + (id === 'party' ? 4 : id === 'drink' ? 7 : id === 'peds' ? 10 : 8), 0, 100);
  s.player.stress = clamp(s.player.stress + def.stress, 0, 100);
  s.player.happiness = clamp(s.player.happiness + def.happiness, 0, 100);
  let text = `${def.label}: ${id === 'gamble' ? 'the table takes your money and gives you a story' : 'the week goes quiet for a few hours'}.`;
  if (id === 'gamble') {
    if (sim.rng.events.chance(0.42)) {
      const win = multiply(cost, 2.4);
      addMoney(sim, win);
      text = 'The table turns. You walk out with more than you brought and a story you will tell badly.';
    } else {
      text = 'The table takes it. You tell yourself it was the last hand, and mean it for almost a week.';
    }
  }
  if (id === 'peds') {
    s.player.attributes.fitness = clamp(s.player.attributes.fitness + 1, 1, 20);
    s.player.attributes.stamina = clamp(s.player.attributes.stamina + 1, 1, 20);
    const athlete = athleteForm(s) !== undefined || s.player.job?.careerId === 'coach' || (s.player.paths.fame.active && s.player.paths.fame.lane === 'sports');
    if (athlete && sim.rng.events.chance(0.32)) {
      vice.failedTests += 1;
      s.player.flags.push('failed_drug_test');
      s.player.paths.fame.reputation = clamp((s.player.paths.fame.reputation ?? 50) - 15, 0, 100);
      s.player.paths.fame.heat = clamp(s.player.paths.fame.heat + 20, 0, 100);
      text = 'The test comes back positive. A provisional suspension lands before the excuse does.';
    }
  }
  if (sim.rng.events.chance(def.risk + vice.addiction / 900)) {
    if (id === 'pills' || id === 'peds' || id === 'drink') {
      s.player.health = clamp(s.player.health - 14, 0, 100);
      const bill = multiply(awe(sim), 1.2);
      addMoney(sim, neg(bill));
      text += ' Then your heart goes strange and an ambulance takes you to a bright room.';
    } else {
      s.player.stress = clamp(s.player.stress + 10, 0, 100);
      text += ' The bill and the regret arrive together.';
    }
  }
  refreshParanoia(sim);
  log(sim, { kind: 'system', title: def.label, text, significance: 1, eventId: `vice_${id}` });
  return text;
}

const RECOVERY: Record<'rehab' | 'clinic' | 'physio', { label: string; weeks: number; hint: string }> = {
  rehab: { label: 'Check into rehab', weeks: 6, hint: 'Six weeks away from everything, in a room with other people who mean it.' },
  clinic: { label: 'Private surgery & stem cells', weeks: 26, hint: 'A surgeon, a private wing and a stem-cell course. You buy back health and a little of your prime.' },
  physio: { label: 'Private physio', weeks: 3, hint: 'A specialist who works weekends. Injuries mend faster than they would in the queue.' },
};

export function recoveryOptions(): typeof RECOVERY {
  return RECOVERY;
}

export function seekRecovery(sim: Sim, kind: keyof typeof RECOVERY): string {
  const s = sim.state;
  const vice = viceState(sim);
  const option = RECOVERY[kind];
  const cost = multiply(awe(sim), option.weeks);
  if (s.player.money.units < cost.units) return `${option.label} costs ${option.weeks} weeks of average pay. You do not have it.`;
  const worst = [...vice.injuries].sort((a, b) => b.severity - a.severity)[0];
  if (kind === 'physio' && !worst) return 'Nothing to treat. Save the money.';
  const wait = kind === 'clinic' ? 180 : kind === 'rehab' ? 90 : 14;
  const soon = tooSoon(sim, `recovery:${kind}`, wait);
  if (soon) return soon;
  pace(sim, `recovery:${kind}`, wait);
  addMoney(sim, neg(cost));
  let text: string;
  if (kind === 'rehab') {
    vice.addiction = clamp(vice.addiction - 45, 0, 100);
    s.player.health = clamp(s.player.health + 4, 0, 100);
    s.player.stress = clamp(s.player.stress - 12, 0, 100);
    text = 'Six weeks of plastic chairs and honest sentences. The craving does not vanish; it stops steering.';
    if (sim.rng.events.chance(0.2 + vice.addiction / 400)) {
      vice.rehabLeaks += 1;
      s.player.flags.push('rehab_leak');
      if (s.player.paths.fame.active) s.player.paths.fame.reputation = clamp((s.player.paths.fame.reputation ?? 50) - 8, 0, 100);
      text += ' A tabloid runs a photograph of the gate. Your privacy is now a story about your privacy.';
    }
  } else if (kind === 'clinic') {
    s.player.health = clamp(s.player.health + 20, 0, 100);
    s.player.stress = clamp(s.player.stress - 15, 0, 100);
    vice.paranoia = clamp(vice.paranoia - 10, 0, 100);
    vice.injuries = [];
    if (playerAge(sim) < 40) s.player.attributes.fitness = clamp(s.player.attributes.fitness + 1, 1, 20);
    s.player.flags.push('prime_extended');
    text = 'A private wing, a surgeon who uses your first name, and a stem-cell course nobody will ever read about. You come out younger than you went in.';
  } else {
    vice.injuries = vice.injuries.filter((injury) => injury !== worst);
    s.player.health = clamp(s.player.health + 8, 0, 100);
    s.player.attributes.fitness = clamp(s.player.attributes.fitness + 1, 1, 20);
    text = `The physio gets you moving again. ${worst!.label} is behind you.`;
  }
  refreshParanoia(sim);
  log(sim, { kind: 'system', title: option.label, text, significance: 2, eventId: `recovery_${kind}` });
  return text;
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
  const lastAny = Math.max(0, ...Object.values(vice.lastUse ?? {}).filter((day): day is number => day !== undefined));
  const clean = s.day - lastAny > 35;
  vice.addiction = clamp(vice.addiction + (clean ? -3 : 1), 0, 100);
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

