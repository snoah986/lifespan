/** Broad, era-aware health conditions. All incident rates and durations are explicitly game tuning, not medical advice. */
import type { ActionOutcome } from '../contracts/actions';
import type { HealthCondition, HealthConditionsPack } from '../content/health';
import { registerActionHandler, resolveAction, type QueuedRequest } from '../engine/actions';
import { yearOfDay, type Day } from '../engine/calendar';
import { systemCard, log } from '../engine/events';
import { addMoney, clamp, playerAge, type Sim } from '../engine/sim';
import { formatMoney, multiply, neg, type Money } from '../engine/money';
import { createRng } from '../engine/rng';
import type { Card, HealthEpisode, HealthModelState } from '../engine/state';
import { byCountry } from '../world/countries';
import { share } from './doctor';

const HEALTH_PACK_ID = 'common_health_1945_present';

const model = (sim: Sim): HealthModelState => (sim.state.healthModel ??= { episodes: [], nextId: 1 });
const packFor = (sim: Sim): HealthConditionsPack | undefined => sim.content.healthConditions.find((pack) => pack.id === HEALTH_PACK_ID) ?? sim.content.healthConditions[0];
const conditionFor = (sim: Sim, id: string): HealthCondition | undefined => {
  const pack = packFor(sim);
  const condition = [...(pack?.injuries ?? []), ...(pack?.illnesses ?? [])].find((item) => item.id === id);
  return condition && (condition.firstYear ?? 1945) <= yearOfDay(sim.state.day) ? condition : undefined;
};
const active = (episode: HealthEpisode): boolean => episode.resolvedDay === undefined;

export function healthEpisodes(sim: Pick<Sim, 'state'>): HealthEpisode[] {
  return sim.state.healthModel?.episodes ?? [];
}

export function healthConditionStopsWork(sim: Pick<Sim, 'state'>): boolean {
  return healthEpisodes(sim).some((episode) => active(episode) && episode.workUntilDay > sim.state.day);
}

export function healthConditionStopsSport(sim: Pick<Sim, 'state'>): boolean {
  return healthEpisodes(sim).some((episode) => active(episode) && episode.sportUntilDay > sim.state.day);
}

export function healthConditionRecoveryDays(sim: Pick<Sim, 'state'>): number {
  return Math.max(0, ...healthEpisodes(sim).filter(active).map((episode) => Math.max(episode.workUntilDay, episode.sportUntilDay) - sim.state.day));
}

export interface HealthConditionRow {
  id: string;
  name: string;
  status: 'recovering' | 'managed long-term' | 'recovered';
  recovery: string;
  workRestricted: boolean;
  sportRestricted: boolean;
  lastingEffect: string;
  treatment?: 'rest' | 'clinic' | 'hospital';
}

const effectWords: Record<HealthEpisode['lastingEffect'], string> = {
  none: 'No lasting change recorded',
  pain: 'Pain may return',
  mobility: 'Movement may stay limited',
  breathing: 'Breathing may stay weaker',
  energy: 'Energy may take longer to return',
  vision: 'Sight may have changed',
  hearing: 'Hearing may have changed',
  sensation: 'Feeling may have changed',
  mood: 'Mood may need ongoing support',
};

/** Plain, safe rows for the Health page: no raw severity score or hidden player trait. */
export function healthConditionRows(sim: Pick<Sim, 'state' | 'content'>): HealthConditionRow[] {
  const pack = sim.content.healthConditions.find((item) => item.id === HEALTH_PACK_ID) ?? sim.content.healthConditions[0];
  const conditions = [...(pack?.injuries ?? []), ...(pack?.illnesses ?? [])];
  return healthEpisodes(sim).map((episode) => {
    const condition = conditions.find((item) => item.id === episode.conditionId);
    const isActive = active(episode);
    const days = Math.max(0, (episode.recoveryDay ?? sim.state.day) - sim.state.day);
    const recovery = !isActive ? 'Recovered' : episode.recoveryDay === undefined ? 'Long-term; managed with care' : days === 0 ? 'Recovery check due' : `About ${Math.ceil(days / 7)} weeks left`;
    return {
      id: episode.id,
      name: condition?.name ?? 'Past health problem',
      status: !isActive ? 'recovered' : condition?.course === 'chronic' && episode.managed ? 'managed long-term' : 'recovering',
      recovery,
      workRestricted: isActive && episode.workUntilDay > sim.state.day,
      sportRestricted: isActive && episode.sportUntilDay > sim.state.day,
      lastingEffect: effectWords[episode.lastingEffect],
      ...(episode.treatment ? { treatment: episode.treatment } : {}),
    };
  });
}

/** Add an injury or illness from the pack. Used by story and scene aftermaths as well as the monthly illness roll. */
export function startHealthCondition(sim: Sim, conditionId: string): HealthEpisode | undefined {
  const condition = conditionFor(sim, conditionId);
  if (!condition) return undefined;
  const state = model(sim);
  if (state.episodes.some((episode) => episode.conditionId === conditionId && active(episode))) return undefined;
  const episode: HealthEpisode = {
    id: `health_${state.nextId++}`,
    conditionId,
    startedDay: sim.state.day,
    ...(condition.recoveryDays === null ? {} : { recoveryDay: sim.state.day + condition.recoveryDays }),
    workUntilDay: sim.state.day + condition.workDaysOff,
    sportUntilDay: sim.state.day + condition.sportDaysOff,
    managed: false,
    lastingEffect: condition.lastingEffect,
  };
  state.episodes.push(episode);
  // Keep a useful save history without allowing an 80-year life to grow without bound.
  if (state.episodes.length > 120) state.episodes.splice(0, state.episodes.length - 120);
  sim.state.player.health = clamp(sim.state.player.health - condition.severity * 3, 1, 100);
  return episode;
}

function currentEpisode(sim: Sim, id: string): HealthEpisode | undefined {
  return model(sim).episodes.find((episode) => episode.id === id && active(episode));
}

export function healthCareWaitDays(sim: Sim): number {
  const year = yearOfDay(sim.state.day);
  // A broad access model, not a historical waiting-time dataset. Coverage and local year affect access separately.
  return byCountry(sim.state.country, {
    UK: year < 1948 ? 35 : year < 1990 ? 28 : year < 2010 ? 56 : 84,
    US: 14,
    DE: 28,
  });
}

function weeklyAverage(sim: Sim): Money {
  return sim.economy.convert(
    sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day),
    sim.state.player.money.currency,
    sim.state.day,
  );
}

export function healthTreatmentCost(sim: Sim, treatment: 'clinic' | 'hospital'): Money {
  const weeks = treatment === 'clinic' ? 0.15 : 8;
  return multiply(weeklyAverage(sim), weeks * share(sim));
}

const priceWords = (sim: Sim, t: 'clinic' | 'hospital'): string => { const cost = healthTreatmentCost(sim, t); return cost.units > 0n ? `It costs about ${formatMoney(cost, { date: sim.state.day })}.` : 'It is free.'; };

export function healthConditionCard(sim: Sim, episode: HealthEpisode): Card | undefined {
  const condition = conditionFor(sim, episode.conditionId);
  if (!condition) return undefined;
  const card = systemCard(sim, 'health_condition', {
    title: condition.name,
    body: `${condition.treatment} ${condition.recoveryDays === null ? 'It does not go away, but it can be looked after.' : `It usually takes about ${condition.recoveryDays < 21 ? `${condition.recoveryDays} days` : `${Math.round(condition.recoveryDays / 7)} weeks`}.`}`,
    category: 'health',
    interrupt: condition.severity >= 4 ? 'danger' : 'people',
    significance: condition.severity >= 4 ? 4 : 2,
    choices: [
      { id: 'rest', label: 'Rest and recover', hint: 'No bill. Keep the recovery time already advised.' },
      { id: 'clinic', label: 'Ask a clinic', hint: `${priceWords(sim, 'clinic')} There is a wait of about ${Math.round(healthCareWaitDays(sim) / 7)} weeks.` },
      ...(condition.severity >= 4 ? [{ id: 'hospital', label: 'Go to hospital', hint: `Specialist care. ${priceWords(sim, 'hospital')}` }] : []),
    ],
  });
  card.eventId = `health_condition_${episode.id}`;
  return card;
}

function resolveTreatment(sim: Sim, request: QueuedRequest): ActionOutcome {
  const episode = currentEpisode(sim, String(request.inputs.episodeId ?? ''));
  const condition = episode && conditionFor(sim, episode.conditionId);
  const treatment = String(request.inputs.treatment ?? '');
  if (!episode || !condition || !['rest', 'clinic', 'hospital'].includes(treatment)) {
    return { ok: false, outcome: 'health_condition_missing', text: 'That appointment has passed.' };
  }
  if (treatment === 'hospital' && condition.severity < 4) return { ok: false, outcome: 'hospital_not_needed', text: 'A hospital visit is not needed for this one.' };

  if (treatment === 'rest') {
    episode.treatment = 'rest';
    episode.managed = true;
    sim.state.player.stress = clamp(sim.state.player.stress - 2, 0, 100);
    return {
      ok: true,
      outcome: 'rest_started',
      text: 'You clear some space to rest. The recovery still takes the time it takes.',
      inbox: { title: 'Time to recover', text: 'You are taking the recovery time seriously.', tone: 'neutral', importance: 2 },
      tags: ['health', 'recovery'],
    };
  }

  const type = treatment as 'clinic' | 'hospital';
  const cost = healthTreatmentCost(sim, type);
  if (sim.state.player.money.units < cost.units) {
    return { ok: false, outcome: 'care_unaffordable', text: 'You cannot cover that visit right now. Rest remains available.' };
  }
  addMoney(sim, neg(cost));
  episode.treatment = type;
  episode.managed = true;
  const wait = healthCareWaitDays(sim);
  if (episode.recoveryDay !== undefined) {
    const remaining = Math.max(0, episode.recoveryDay - sim.state.day);
    const multiplier = type === 'hospital' ? 0.55 : 0.75;
    episode.recoveryDay = sim.state.day + wait + Math.ceil(remaining * multiplier);
  }
  const factor = type === 'hospital' ? 0.55 : 0.75;
  episode.workUntilDay = Math.max(sim.state.day, sim.state.day + wait + Math.ceil(Math.max(0, episode.workUntilDay - sim.state.day) * factor));
  episode.sportUntilDay = Math.max(sim.state.day, sim.state.day + wait + Math.ceil(Math.max(0, episode.sportUntilDay - sim.state.day) * factor));
  sim.state.player.health = clamp(sim.state.player.health + (type === 'hospital' ? 8 : 3), 0, 100);
  return {
    ok: true,
    outcome: `${type}_care_started`,
    text: type === 'hospital' ? `The hospital makes a plan. There is a wait of about ${wait} days, then a slower route back to normal.` : `The clinic checks you and gives you a plan. The wait is about ${wait} days.`,
    inbox: { title: type === 'hospital' ? 'Hospital care arranged' : 'Clinic care arranged', text: 'The care plan and estimated wait are in your health record.', tone: 'good', importance: condition.severity >= 4 ? 3 : 2 },
    tags: ['health', 'care'],
  };
}

registerActionHandler('life', 'health_condition_choice', resolveTreatment);

export function resolveHealthConditionChoice(sim: Sim, card: Card, choiceId: string): string | undefined {
  const prefix = 'health_condition_';
  if (!card.eventId.startsWith(prefix)) return undefined;
  const episodeId = card.eventId.slice(prefix.length);
  return resolveAction(sim, {
    system: 'life', kind: 'health_condition_choice', actor: { type: 'player' }, origin: 'story_card',
    inputs: { episodeId, treatment: choiceId }, stream: 'health',
  }).outcome?.text ?? '';
}

function monthlyHealthCheck(sim: Sim, request: QueuedRequest): ActionOutcome {
  const state = model(sim);
  const day = sim.state.day;
  const period = Number(request.inputs.period);
  for (const episode of state.episodes) {
    if (!active(episode)) continue;
    if (episode.recoveryDay !== undefined && day >= episode.recoveryDay) {
      episode.resolvedDay = day;
      log(sim, { kind: 'milestone', title: 'Getting back to normal', text: `The worst of ${conditionFor(sim, episode.conditionId)?.name.toLowerCase() ?? 'the condition'} has passed. You still remember the weeks it took.`, eventId: `health_recovered_${episode.id}`, significance: 2 });
      continue;
    }
    const condition = conditionFor(sim, episode.conditionId);
    if (condition && condition.severity >= 3 && !episode.managed) {
      sim.state.player.health = clamp(sim.state.player.health - 1, 1, 100);
      sim.state.player.stress = clamp(sim.state.player.stress + 1, 0, 100);
    }
  }

  const alreadyIll = state.episodes.some((episode) => active(episode) && !episode.managed);
  if (alreadyIll) return { ok: true, outcome: 'health_checked', text: '' };
  const pack = packFor(sim);
  const year = yearOfDay(day);
  const illnesses = (pack?.illnesses ?? []).filter((condition) => (condition.firstYear ?? 1945) <= year);
  if (!illnesses.length) return { ok: true, outcome: 'health_checked', text: '' };

  // A private keyed roll means this new system cannot shift the existing death, illness or event streams.
  const rng = createRng(`${sim.state.seed}:health-check:${period}`, 'health');
  const age = playerAge(sim);
  const player = sim.state.player;
  const riskBp = Math.min(360, 18 + Math.floor(age * 0.7) + Math.floor(player.stress * 0.55) + Math.max(0, 55 - player.health) * 2);
  if (rng.int(0, 9_999) >= riskBp) return { ok: true, outcome: 'health_checked', text: '' };

  const selected = rng.weighted(illnesses.map((condition) => ({
    item: condition,
    weight: Math.max(1, 7 - condition.severity) + (age >= 60 && condition.course === 'chronic' ? 3 : 0),
  })));
  const episode = startHealthCondition(sim, selected.id);
  if (!episode) return { ok: true, outcome: 'health_checked', text: '' };
  return {
    ok: true,
    outcome: `condition_found:${episode.id}`,
    text: selected.name,
    inbox: { title: 'A health check', text: 'Something has made you slow down. You can rest or ask for care.', tone: selected.severity >= 4 ? 'warning' : 'neutral', importance: selected.severity >= 4 ? 3 : 2 },
    tags: ['health', selected.kind],
    refs: { places: [sim.state.player.neighbourhood] },
  };
}

registerActionHandler('life', 'health_monthly_check', monthlyHealthCheck);

/** Monthly, seeded illness checks and natural recovery. Returns only genuine decisions for the life UI to show. */
export function tickHealthConditions(sim: Sim): Card[] {
  const state = model(sim);
  if (state.lastCheckDay !== undefined && sim.state.day - state.lastCheckDay < 28) return [];
  state.lastCheckDay = sim.state.day;
  const result = resolveAction(sim, {
    system: 'life', kind: 'health_monthly_check', actor: { type: 'system', name: 'health' }, origin: 'monthly_tick',
    inputs: { period: Math.floor(sim.state.day / 28) }, stream: 'health',
  });
  const episodeId = result.outcome?.outcome.startsWith('condition_found:') ? result.outcome.outcome.slice('condition_found:'.length) : '';
  const episode = episodeId ? state.episodes.find((item) => item.id === episodeId) : undefined;
  const card = episode && healthConditionCard(sim, episode);
  return card ? [card] : [];
}
