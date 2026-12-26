/**
 * Event engine: eligibility, NPC role casting, card creation, choice resolution and effects.
 */
import { crossLaws, endRule } from '../systems/lawmaking';
import { followUps } from '../content/followUps';
import { applyStat } from './domainHooks';
import { createRngSet } from './rng';
import { addMonths, addYears, dayFromIso, isoFromDay, ymdFromDay, yearOfDay, yearsBetween, type Day } from './calendar';
import type { Effect, EventDef, LifeStage, Role } from './eventTypes';
import type { Law } from '../world/historyTypes';
import { formatMoney, fromContent, money, multiply, neg, zero as zeroMoney, type Money } from './money';
import {
  addMoney,
  birthDayForAge,
  check,
  clamp,
  createNpc,
  fullName,
  isAlive,
  newId,
  playerAge,
  weeklyWage,
  write,
  ageOf,
  type Sim,
} from './sim';
import { playerGeneration, type Card, type LogEntry, type Npc } from './state';
import { addCorrespondence, correspondenceKind } from './desk';
import { applyLegacyLifePath, applyPathEffect } from '../paths/effects';
import { ATTRIBUTES } from './attributes';
import { breakAnchor } from './anchors';
import { ensureWill, makeWill } from '../systems/estate';
import { anchorWeightBoost } from './worldView';
import { cityName, cityProfile, countryOfCity, countryProfile, currencyOfCountry, lawAppliesIn, neighbourhoodsOf, regionOfCountry } from '../world/countries';
import type { City } from '../world/historyTypes';
import { assessMigration, establishMigration } from '../world/migration';
import { activeHistoricalLaws } from '../world/historicalRuntime';
import { registerActionHandler, resolveAction, type QueuedRequest } from './actions';
import type { ActionOutcome } from '../contracts/actions';
import { businessStoryChoice } from '../world/business';
import { movePlayerHome as rehouse } from '../systems/homeRelocate';
import { applyPolicyModifierShock } from '../systems/economy';


// ---------------------------------------------------------------------------------------------------------------------
// Life stages and time steps (DESIGN.md §4.1)

export function stageForAge(age: number): LifeStage {
  if (age <= 5) return 'early_childhood';
  if (age <= 12) return 'childhood';
  if (age <= 17) return 'adolescence';
  if (age <= 64) return 'adulthood';
  return 'old_age';
}

/** Most days one step can cover for each stage (calendar steps never exceed this). */
export const STEP_DAYS: Record<LifeStage, number> = {
  early_childhood: 92, // a season: three calendar months
  childhood: 123, // a school term: four calendar months
  adolescence: 31, // a calendar month
  adulthood: 7, // a week
  old_age: 92, // a season: three calendar months
};

/** Plain words for the step length, for the clock and tests. */
export const STEP_LABEL: Record<LifeStage, string> = {
  early_childhood: '3 months (a season)',
  childhood: '4 months (a school term)',
  adolescence: '1 month',
  adulthood: '1 week',
  old_age: '3 months (a season)',
};

/**
 * The next step end date. Calendar steps are anchored on the birth date's day of the month, so the same day never
 * drifts (15 Dec stays the 15th); a step is capped at the next birthday so birthdays land on the exact date each year.
 */
export function nextStepDay(from: Day, birthDay: Day, age: number, stage: LifeStage): Day {
  let to: Day;
  if (stage === 'adulthood') {
    to = from + 7;
  } else {
    const months = stage === 'early_childhood' ? 3 : stage === 'childhood' ? 4 : stage === 'adolescence' ? 1 : 3;
    let k = 1;
    while (k < 6000 && addMonths(birthDay, k * months) <= from) k++;
    to = addMonths(birthDay, k * months);
  }
  let birthday = addYears(birthDay, age + 1);
  while (birthday <= from) birthday = addYears(birthday, 1);
  if (birthday > from && birthday < to) return birthday;
  return Math.max(from + 1, to);
}

/**
 * Seasonal events only fire in their season. The window comes from the event's own words (id and title); events with
 * no seasonal words fire all year.
 */
export function inSeasonalWindow(id: string, title: string, day: Day): boolean {
  // IDs use underscores as word separators too: christmas_eve is seasonal, but adventure is not Advent.
  const text = `${id} ${title}`.toLowerCase().replace(/[_-]+/g, ' ');
  const { month, day: dom } = ymdFromDay(day);
  if (/\bchristmas\b|\bsanta\b|\badvent\b|\bmistletoe\b|\bnativity\b|\bboxing day\b/.test(text)) return month === 12;
  if (/\bnew[ _-]?year\b|\bhogmanay\b|\bnye\b/.test(text)) return (month === 12 && dom >= 28) || (month === 1 && dom <= 3);
  if (/\bbonfire\b|\bguy fawkes\b|\bfireworks night\b/.test(text)) return month === 11 && dom >= 1 && dom <= 10;
  if (/\bhalloween\b|\btrick or treat\b/.test(text)) return month === 10 && dom >= 20;
  if (/\bvalentines?\b/.test(text)) return month === 2 && dom >= 7 && dom <= 15;
  return true;
}

/** Expected content events per year, per stage. */
export const EVENTS_PER_YEAR: Record<LifeStage, number> = {
  early_childhood: 1.2,
  childhood: 1.5,
  adolescence: 1.5,
  adulthood: 1.5,
  old_age: 1.5,
};

/** A life creates at most this many nemeses, however many grudges the ledger collects. */
export const MAX_NEMESES_PER_LIFE = 2;

// ---------------------------------------------------------------------------------------------------------------------
// Logging

export function log(sim: Sim, entry: Omit<LogEntry, 'day' | 'age'>): void {
  // One life entry per title per day: a milestone and its knock-on must not both write the same headline.
  if (sim.state.log.some((e) => e.day === sim.state.day && e.title === entry.title)) return;
  sim.state.log.push({ day: sim.state.day, age: playerAge(sim), ...entry });
}

// ---------------------------------------------------------------------------------------------------------------------
// Role casting

function candidates(sim: Sim, role: Role, taken: Set<string>): Npc[] {
  const s = sim.state;
  const age = playerAge(sim);
  const all = Object.values(s.npcs).filter((n) => isAlive(n) && !taken.has(n.id));
  const byRel = (r: Npc['relation']) => all.filter((n) => n.relation === r);
  switch (role.select) {
    case 'mother':
      return byRel('mother');
    case 'father':
      return byRel('father');
    case 'parent':
      return all.filter((n) => n.relation === 'mother' || n.relation === 'father');
    case 'sibling':
      // Brothers and sisters are near in age: an older sibling is not cast as a small child.
      return byRel('sibling').filter((n) => Math.abs(ageOf(n, s.day) - age) <= 5);
    case 'grandparent':
      return byRel('grandparent');
    case 'child':
      return byRel('child');
    case 'partner':
      return all.filter((n) => n.bond === 'partner' || n.bond === 'spouse');
    case 'ex_partner':
      return all.filter((n) => n.bond === 'ex_partner');
    case 'friend':
      return all.filter((n) => n.bond === 'friend');
    case 'classmate':
      return all.filter((n) => n.context === 'school' && Math.abs(ageOf(n, s.day) - age) <= 1);
    case 'teacher':
      return all.filter((n) => n.context === 'school' && ageOf(n, s.day) >= 22);
    case 'colleague':
      return all.filter((n) => n.context === 'work' && !n.isBoss);
    case 'boss':
      return all.filter((n) => n.context === 'work' && n.isBoss);
    case 'neighbour':
      return all.filter((n) => n.context === 'neighbourhood');
    case 'nemesis':
      return all.filter((n) => n.nemesis);
    case 'ally':
      return all.filter((n) => n.favour >= 3 && n.relationship >= 20);
    case 'any_known':
      return all.filter((n) => s.memory.some((m) => m.npcId === n.id));
    case 'new_person':
      return [];
  }
}

/** True when some outcome of this event makes the role the player's partner. */
function courts(ev: EventDef, roleId: string): boolean {
  return ev.choices.some((c) => c.outcomes.some((o) => o.effects.some((e) => e.type === 'bond' && e.role === roleId && (e.bond === 'partner' || e.bond === 'spouse'))));
}

/** Somebody the player could plausibly fall for: near their age, and an adult whenever the player is one. */
function nearInAge(age: number, theirs: number): boolean {
  return age < 18 ? theirs < 18 && Math.abs(theirs - age) <= 1 : theirs >= Math.max(18, age - 10) && theirs <= age + 10;
}

function createForRole(sim: Sim, role: Role, courted: boolean): Npc | undefined {
  const rng = sim.rng.npc;
  const age = playerAge(sim);
  const peerAge = Math.max(0, age + rng.int(-1, 1));
  const adultAge = rng.int(Math.max(25, age - 10), Math.max(30, age + 25));
  switch (role.select) {
    case 'classmate':
      return createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, peerAge), context: 'school' });
    case 'teacher':
      return createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(24, 60)), context: 'school', occupation: 'teacher' });
    case 'friend':
      return createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, peerAge), bond: 'friend', context: age < 18 ? 'school' : 'other', relationship: 30 });
    case 'partner':
      return createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, age), bond: 'partner', context: 'romance', relationship: 30 });
    case 'ex_partner':
      return createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, age), bond: 'ex_partner', context: 'romance', relationship: 10 });
    case 'child':
      return createNpc(sim, rng, { birthDay: sim.state.day, parents: [sim.state.player], relation: 'child', bond: 'family', context: 'family', relationship: 60 });
    case 'sibling':
      return createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, peerAge), surname: sim.state.player.surname, parents: Object.values(sim.state.npcs).filter((n) => n.relation === 'mother' || n.relation === 'father'), relation: 'sibling', bond: 'family', context: 'family', relationship: 40 });
    case 'colleague':
      return sim.state.player.job || sim.state.player.retired
        ? createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(18, 60)), context: 'work', occupation: sim.state.player.retired ? 'former colleague' : undefined })
        : undefined;
    case 'boss':
      return sim.state.player.job || sim.state.player.retired
        ? createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(32, 60)), context: 'work', occupation: sim.state.player.retired ? 'former manager' : undefined, isBoss: true })
        : undefined;
    case 'neighbour':
      return createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, courted ? Math.max(age < 18 ? 0 : 18, peerAge) : adultAge), context: 'neighbourhood' });
    case 'new_person':
      return createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, age < 18 ? peerAge : courted ? rng.int(Math.max(18, age - 7), age + 7) : rng.int(18, 70)), context: 'other' });
    default:
      return undefined; // family, partners, nemeses etc. are never invented to fill a role
  }
}

/** A child is born to the player today: the person, the family record, the announcement and the will. */
export function bearChild(sim: Sim, otherId?: string): Npc {
  const s = sim.state;
  const partner = otherId ? s.npcs[otherId] : Object.values(s.npcs).find((n) => (n.bond === 'spouse' || n.bond === 'partner') && isAlive(n));
  const child = createNpc(sim, sim.rng.npc, {
    birthDay: s.day,
    // Children took their father's surname in almost every family of the period.
    surname: partner && partner.sex === 'male' && s.player.sex === 'female' ? partner.surname : s.player.surname,
    parents: partner ? [s.player, partner] : [s.player],
    relation: 'child',
    bond: 'family',
    context: 'family',
    relationship: 60,
  });
  if (s.partner) delete s.partner.expecting;
  log(sim, { kind: 'milestone', title: 'A child is born', text: `${child.firstName} ${child.surname} was born.`, significance: 5, npcIds: [child.id] });
  addCorrespondence(sim, { kind: correspondenceKind(sim), sender: 'Local register office', subject: 'A new arrival', body: `The birth of ${child.firstName} ${child.surname} has been entered in the family record.` });
  s.legacy.push({ id: child.id, name: fullName(child), relation: 'child', generation: playerGeneration(s) + 1, birthDay: child.birthDay, parentId: s.player.id });
  ensureWill(sim, 'childbirth');
  return child;
}

/** Cast every role, or return undefined if a required role can't be filled. `preset` binds roles up front. */
export function castRoles(sim: Sim, ev: EventDef, preset: Record<string, string> = {}): Record<string, string> | undefined {
  const roles: Record<string, string> = { ...preset };
  const taken = new Set(Object.values(roles));
  for (const role of ev.roles) {
    if (roles[role.id]) continue;
    // A new baby is a new person, not an older sibling cast in the part.
    if (ev.id === 'new_arrival_in_the_next_room' && role.id === 'sibling' && role.select === 'sibling') {
      const baby = createNpc(sim, sim.rng.npc, { birthDay: sim.state.day, surname: sim.state.player.surname, parents: Object.values(sim.state.npcs).filter((n) => n.relation === 'mother' || n.relation === 'father'), relation: 'sibling', bond: 'family', context: 'family', relationship: 50 });
      roles[role.id] = baby.id;
      taken.add(baby.id);
      continue;
    }
    const courted = role.select !== 'partner' && role.select !== 'ex_partner' && courts(ev, role.id);
    const pool = candidates(sim, role, taken).filter((n) => check(sim, role.when, { ...roles, [role.id]: n.id }) && (!courted || nearInAge(playerAge(sim), ageOf(n, sim.state.day))));
    let chosen: Npc | undefined = pool.length > 0 ? sim.rng.events.pick(pool) : undefined;
    if (!chosen && (role.createIfMissing || role.select === 'new_person')) chosen = createForRole(sim, role, courted);
    if (!chosen) return undefined;
    roles[role.id] = chosen.id;
    taken.add(chosen.id);
  }
  return roles;
}

// ---------------------------------------------------------------------------------------------------------------------
// Eligibility and selection

export function isEligible(sim: Sim, ev: EventDef): boolean {
  const s = sim.state;
  const age = playerAge(sim);
  const year = yearOfDay(s.day);
  if (!ev.stages.includes(stageForAge(age))) return false;
  if (ev.age && (age < ev.age.min || age > ev.age.max)) return false;
  if (ev.years?.from !== undefined && year < ev.years.from) return false;
  if (ev.years?.to !== undefined && year > ev.years.to) return false;
  if (ev.cities && !ev.cities.includes(s.city)) return false;
  const fired = s.eventHistory[ev.id];
  if (fired && fired.length > 0) {
    if (ev.oncePerLife) return false;
    const last = fired[fired.length - 1]!;
    const cooldown = ev.cooldownYears ?? 1;
    if (yearsBetween(last, s.day) < cooldown) return false;
  }
  if (s.queue.some((c) => c.eventId === ev.id)) return false;
  return check(sim, ev.when);
}

/** Eligible and, for a seasonal card, the date is in its season. This is what the event picker uses. */
export function isPickable(sim: Sim, ev: EventDef): boolean {
  return isEligible(sim, ev) && inSeasonalWindow(ev.id, ev.title ?? '', sim.state.day);
}

/** A day in history comes round once: an event tied to a year or two beats the everyday ones while it lasts. */
function nowOrNever(e: EventDef): number {
  const span = e.years?.from !== undefined && e.years.to !== undefined ? e.years.to - e.years.from : undefined;
  return span === undefined || span > 1 ? 1 : 12;
}

/**
 * Pick and cast one eligible content event (excluding karma/nemesis, owned by the reappearance engine, and daily, owned by
 * the pulse). The second half of a story never comes up by itself: it waits for the choice that sets it going.
 */
export function pickContentEvent(sim: Sim): { ev: EventDef; roles: Record<string, string> } | undefined {
  const second = followUps(sim.content);
  const pool = [...sim.content.events.values()].filter(
    (ev) => !second.has(ev.id) && ev.category !== 'karma' && ev.category !== 'nemesis' && ev.category !== 'daily' && isPickable(sim, ev),
  );
  for (let attempt = 0; attempt < 4 && pool.length > 0; attempt++) {
    const ev = sim.rng.events.weighted(pool.map((e) => ({ item: e, weight: e.weight * anchorWeightBoost(sim.state, e.when) * nowOrNever(e) })));
    const roles = castRoles(sim, ev);
    if (roles) return { ev, roles };
    pool.splice(pool.indexOf(ev), 1);
  }
  return undefined;
}

// ---------------------------------------------------------------------------------------------------------------------
// Cards

/** A moving-day card actually moves the household: a different street of the same class in the same city. */
function moveToNewStreet(sim: Sim): void {
  const s = sim.state;
  const p = s.player;
  const options = neighbourhoodsOf(s.city, yearOfDay(s.day))[p.socialClass].filter((name) => name !== p.neighbourhood);
  if (options.length === 0) return;
  p.neighbourhood = sim.rng.events.pick(options);
  if (p.assets?.housing?.history) p.assets.housing.history.moves += 1;
  if (!p.flags.includes('moved_house')) p.flags.push('moved_house');
}

export function cardFromEvent(sim: Sim, ev: EventDef, roles: Record<string, string>, source: Card['source'] = 'content', causes?: string[]): Card {
  const s = sim.state;
  (s.eventHistory[ev.id] ??= []).push(s.day);
  const card: Card = {
    id: newId(sim, 'c'),
    day: s.day,
    source,
    eventId: ev.id,
    category: ev.category,
    interrupt: ev.interrupt,
    title: write(sim, ev.title, roles),
    body: write(sim, ev.body, roles),
    choices: ev.choices
      .filter((c) => check(sim, c.when, roles))
      .map((c) => ({ id: c.id, label: write(sim, c.label, roles), hint: c.hint ? write(sim, c.hint, roles) : undefined })),
    roles,
    causes,
  };
  priceChoices(sim, ev, card);
  if (ev.id === 'cardboard_boxes_on_moving_day') moveToNewStreet(sim);
  applyEffects(sim, ev.immediate, roles, ev.id);
  if (card.choices.length === 0) {
    log(sim, { kind: source === 'karma' ? 'karma' : 'event', title: card.title, text: card.body, eventId: ev.id, significance: 2, npcIds: Object.values(roles), causes });
  }
  return card;
}

/** What a choice takes from you however it turns out (nothing if some outcome is free). */
function certainCost(sim: Sim, choice: EventDef['choices'][number]): Money | undefined {
  let least: Money | undefined;
  for (const outcome of choice.outcomes) {
    let units = 0n;
    for (const fx of outcome.effects) if (fx.type === 'money') units += moneyAmount(sim, fx.amount).units * (fx.direction === 'in' ? -1n : 1n);
    if (units <= 0n) return undefined;
    if (!least || units < least.units) least = money(sim.state.player.money.currency, units);
  }
  return least;
}

/** Say what a choice costs, and close the ones there is no money for while a cheaper way out exists. */
function priceChoices(sim: Sim, ev: EventDef, card: Card): void {
  if (playerAge(sim) < 16) return;
  const costs = card.choices.map((c) => certainCost(sim, ev.choices.find((x) => x.id === c.id)!));
  const cash = sim.state.player.money.units;
  const payable = costs.map((cost) => !cost || cost.units <= cash);
  card.choices.forEach((choice, i) => {
    const cost = costs[i];
    if (!cost) return;
    const words = formatMoney(cost, { date: sim.state.day });
    choice.tags = [...(choice.tags ?? []), `Costs about ${words}`];
    if (payable[i] || !payable.includes(true)) return;
    choice.disabled = true;
    choice.hint = `You cannot pay for this: it takes about ${words}.`;
  });
}

/** A card generated by code (school, jobs, retirement, deaths…). */
export function systemCard(
  sim: Sim,
  kind: string,
  opts: { title: string; body: string; choices?: Card['choices']; interrupt?: Card['interrupt']; category?: string; roles?: Record<string, string>; significance?: number },
): Card {
  const card: Card = {
    id: newId(sim, 'c'),
    day: sim.state.day,
    source: 'system',
    eventId: kind,
    category: opts.category ?? 'system',
    interrupt: opts.interrupt ?? 'none',
    title: opts.title,
    body: opts.body,
    choices: opts.choices ?? [],
    roles: opts.roles ?? {},
  };
  if (card.choices.length === 0) {
    log(sim, { kind: 'system', title: card.title, text: card.body, eventId: kind, significance: opts.significance ?? 2, npcIds: Object.values(card.roles) });
  }
  return card;
}

function parseRoleMap(raw: unknown): Record<string, string> {
  if (typeof raw !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const roles: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) if (typeof value === 'string') roles[key] = value;
    return roles;
  } catch {
    return {};
  }
}

function parseCauses(raw: unknown): string[] | undefined {
  if (typeof raw !== 'string') return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return undefined;
    const causes = parsed.filter((value): value is string => typeof value === 'string');
    return causes.length ? causes : undefined;
  } catch {
    return undefined;
  }
}

/** Handler for a story-card choice (A-WS-01). Applies the outcome through the shared action flow. */
function contentChoiceHandler(sim: Sim, request: QueuedRequest): ActionOutcome {
  const inp = request.inputs;
  const eventId = String(inp.eventId ?? '');
  const choiceId = String(inp.choiceId ?? '');
  const ev = sim.content.events.get(eventId);
  const choice = ev?.choices.find((c) => c.id === choiceId);
  if (!ev || !choice) return { ok: false, outcome: 'unknown_choice', text: '' };
  const roles = parseRoleMap(inp.roles);
  // Daily-pulse dilemmas resolve on their own stream too (engine/dailyPulse.ts), so they never move a core roll.
  const cardId = String(inp.cardId ?? '');
  const workSim = ev.category === 'daily' ? { ...sim, rng: createRngSet(`${sim.state.seed}:pulse:choice:${cardId}`) } : sim;
  const eligible = choice.outcomes.filter((o) => check(workSim, o.when, roles));
  const outcomes = eligible.length ? eligible : choice.outcomes;
  const title = typeof inp.title === 'string' && inp.title ? inp.title : write(workSim, ev.title, roles);
  const body = typeof inp.body === 'string' && inp.body ? inp.body : write(workSim, ev.body, roles);
  const label = typeof inp.label === 'string' && inp.label ? inp.label : write(workSim, choice.label, roles);
  // Business choices resolve through the business flow (world/business.ts), which applies their effects itself.
  const businessEffect = (effect: Effect) => effect.type === 'business_start' || (effect.type === 'stat' && effect.target.startsWith('business.'));
  const businessChoice = choice.outcomes.some((candidate) => candidate.effects.some(businessEffect));
  const before = shiftBase(workSim, roles);
  let effects: Effect[];
  let text: string;
  if (businessChoice) {
    const resolved = businessStoryChoice(workSim, ev.id, title, outcomes.map((o) => ({ text: o.text, effects: o.effects, weight: o.weight })), roles);
    effects = resolved.effects;
    text = write(workSim, resolved.text, roles);
    if (resolved.inbox) resolved.inbox.text = text;
  } else {
    const outcome = workSim.rng.events.weighted(outcomes.map((o) => ({ item: o, weight: o.weight })));
    effects = outcome.effects;
    text = write(workSim, outcome.text, roles);
    applyEffects(workSim, effects, roles, ev.id);
  }
  const source = typeof inp.source === 'string' ? inp.source : 'content';
  const causes = parseCauses(inp.causes);
  const significance = Math.min(5, 2 + effects.filter((e) => e.type === 'memory' || e.type === 'bond' || e.type === 'have_child').length);
  log(workSim, {
    kind: source === 'karma' ? 'karma' : 'event',
    title,
    text: `${body} — ${label}. ${text}`,
    eventId: ev.id,
    significance,
    npcIds: Object.values(roles),
    causes,
    choice: label,
    outcome: text,
    shift: shiftSince(workSim, before),
  });
  return {
    ok: true,
    outcome: 'chosen',
    text,
    inbox: { title, text: `${label}. ${text}`, tone: 'neutral', importance: significance },
    refs: { npcIds: Object.values(roles) },
    tags: ['story_card', ev.id],
  };
}

/** Resolve the player's choice on a content card through the shared action flow. Returns the outcome text. */
export function resolveContentChoice(liveSim: Sim, card: Card, choiceId: string): string {
  const ev = liveSim.content.events.get(card.eventId);
  const choice = ev?.choices.find((c) => c.id === choiceId);
  if (!ev || !choice) throw new Error(`unknown choice ${choiceId} for ${card.eventId}`);
  // Registered on demand so importing events.ts directly (tests, tools) never needs a second import route.
  registerActionHandler('life', 'content_card_choice', contentChoiceHandler);
  const label = card.choices.find((c) => c.id === choiceId)?.label ?? choiceId;
  const resolution = resolveAction(liveSim, {
    system: 'life',
    kind: 'content_card_choice',
    actor: { type: 'player' },
    origin: 'story_card',
    inputs: {
      cardId: card.id,
      eventId: card.eventId,
      choiceId,
      title: card.title,
      body: card.body,
      label,
      source: card.source,
      roles: JSON.stringify(card.roles),
      causes: JSON.stringify(card.causes ?? []),
    },
    stream: 'events',
  });
  return resolution.outcome?.text ?? '';
}

interface ShiftBase {
  health: number;
  happiness: number;
  stress: number;
  cash: Money;
  rel: [string, number][];
}

function shiftBase(sim: Sim, roles: Record<string, string>): ShiftBase {
  const p = sim.state.player;
  const ids = [...new Set(Object.values(roles))].filter((id) => sim.state.npcs[id]);
  return { health: p.health, happiness: p.happiness, stress: p.stress, cash: { ...p.money }, rel: ids.map((id) => [id, sim.state.npcs[id]!.relationship]) };
}

/** What a choice changed, recorded on its log entry so the feed can show it. Reads state only; rolls nothing. */
function shiftSince(sim: Sim, b: ShiftBase): LogEntry['shift'] {
  const p = sim.state.player;
  const out: NonNullable<LogEntry['shift']> = {};
  if (p.health !== b.health) out.health = p.health - b.health;
  if (p.happiness !== b.happiness) out.happiness = p.happiness - b.happiness;
  if (p.stress !== b.stress) out.stress = p.stress - b.stress;
  if (p.money.currency === b.cash.currency && p.money.units !== b.cash.units) out.cash = { currency: p.money.currency, units: p.money.units - b.cash.units };
  const bonds = b.rel.map(([npcId, was]) => ({ npcId, delta: (sim.state.npcs[npcId]?.relationship ?? was) - was })).filter((x) => x.delta !== 0);
  if (bonds.length) out.bonds = bonds;
  return Object.keys(out).length ? out : undefined;
}

// ---------------------------------------------------------------------------------------------------------------------
// Effects

function adjustLawPolicy(sim: Sim, law: Law, direction: 1 | -1): void {
  const p = sim.state.policyModifiers;
  const add = (key: keyof typeof p, delta: number, min = -5000, max = 5000) => { p[key] = clamp(p[key] + direction * delta, min, max); };
  if (law.tags.includes('rent_control')) add('housingCostBp', -500);
  if (law.tags.includes('income_tax_cut')) add('incomeTaxBp', -500, 0);
  if (law.tags.includes('income_tax_rise')) add('incomeTaxBp', 500, 0);
  if (law.tags.includes('civil_rights') || law.tags.includes('equal_employment')) {
    add('employmentAccessBp', 1000, 0);
    add('unrestBp', -300);
  }
  if (law.tags.includes('fair_housing')) {
    add('housingAccessBp', 2000, 0);
    add('housingCostBp', -250);
  }
  if (law.tags.includes('wage_floor')) add('wageBp', 500, 0);
  if (law.tags.includes('employment_rights') || law.tags.includes('industrial_relations')) {
    add('employmentAccessBp', 500, 0);
    add('unrestBp', -400);
  }
  if (law.tags.includes('city_finance')) {
    add('incomeTaxBp', 300, 0);
    add('unrestBp', 500);
  }
}

function setLawActive(sim: Sim, law: Law, active: boolean): void {
  const s = sim.state;
  const has = s.activeLaws.includes(law.id);
  if (has === active) return;
  if (active) {
    s.activeLaws.push(law.id);
    if (!s.player.flags.includes(`law_${law.id}`)) s.player.flags.push(`law_${law.id}`);
    adjustLawPolicy(sim, law, 1);
  } else {
    s.activeLaws = s.activeLaws.filter((id) => id !== law.id);
    s.player.flags = s.player.flags.filter((flag) => flag !== `law_${law.id}`);
    adjustLawPolicy(sim, law, -1);
  }
}

/** Reconcile current law effects with the player's date and jurisdiction. */
export function syncHistoricalLaws(sim: Sim): void {
  const s = sim.state;
  const jurisdictions = [...new Set([...sim.content.laws.values()].filter((law) => lawAppliesIn(s.country, law)).map((law) => law.jurisdiction))];
  const datedLaws = new Set(jurisdictions.flatMap((jurisdiction) => activeHistoricalLaws(sim.content.laws.values(), s.country, isoFromDay(s.day), jurisdiction, s.lawOverrides, s.brokenAnchors)));
  for (const law of sim.content.laws.values()) {
    const inJurisdiction = lawAppliesIn(s.country, law);
    const override = s.lawOverrides[law.id];
    const effectiveFrom = dayFromIso(law.inForce ?? law.enacted);
    const ended = law.repealed !== undefined && s.day >= dayFromIso(law.repealed);
    // An absent `breaksIf` means "no extra condition breaks it", not "always broken" (an empty condition evaluates true).
    const breaks = law.divergence.mode === 'conditional' && law.divergence.breaksIf !== undefined && check(sim, law.divergence.breaksIf);
    const diverged = law.divergence.mode === 'conditional' && (s.brokenAnchors.includes(law.divergence.anchor) || breaks);
    const historicallyActive = datedLaws.has(law.id) && !breaks;
    const active = inJurisdiction && override !== 'off' && (override === 'on' ? !ended : historicallyActive && !diverged);
    setLawActive(sim, law, active);
  }
}

function target(sim: Sim, who: string, roles: Record<string, string>) {
  if (who === 'player') return sim.state.player;
  const id = roles[who];
  return id ? sim.state.npcs[id] : undefined;
}

function moneyAmount(sim: Sim, amount: Extract<Effect, { type: 'money' }>['amount']): Money {
  if ('weeksOfIncome' in amount) {
    const wage = weeklyWage(sim);
    const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
    // Children and the unemployed: scale to a fraction of the average wage.
    const base = wage.units > 0n ? wage : { currency: awe.currency, units: awe.units / 4n };
    return multiply(base, amount.weeksOfIncome);
  }
  const m = fromContent(amount.fixed);
  const from = amount.fixed.date ? dayFromIso(amount.fixed.date) : dayFromIso(`${amount.fixed.year}-07-01`);
  const sourceCountry = m.currency === 'USD' ? 'US' : 'UK';
  const inflated = sim.economy.inflate(m, from, sim.state.day, sourceCountry);
  return sim.economy.convert(inflated, sim.state.player.money.currency, sim.state.day);
}

/** Change every amount held in the old money, in place, wherever it sits inside `at`. */
function convertHeld(at: unknown, from: Money['currency'], convert: (m: Money) => Money): void {
  if (!at || typeof at !== 'object') return;
  for (const [key, value] of Object.entries(at as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue;
    const m = value as Partial<Money>;
    if (typeof m.units === 'bigint' && m.currency) {
      if (m.currency === from) (at as Record<string, unknown>)[key] = convert(m as Money);
    } else convertHeld(value, from, convert);
  }
}

/** Move the life to another country: papers, job, money, city and laws. False when the papers are refused. */
export function crossBorder(sim: Sim, to: City, ownMerit = false): boolean {
  const s = sim.state;
  if (to === s.city) return false;
  const destinationCountry = countryOfCity(to);
  const assessment = assessMigration(sim, destinationCountry, ownMerit);
  if (!assessment.eligible) {
    const agency = countryProfile(destinationCountry).immigrationAgency.formal;
    log(sim, { kind: 'system', title: 'A move is not approved', text: assessment.reason, significance: 3 });
    addCorrespondence(sim, { kind: correspondenceKind(sim), sender: agency, subject: 'Application cannot proceed', body: assessment.reason });
    return false;
  }
  // Where the papers say you are from does not change with the second move.
  const homeCountry = s.immigration?.homeCountry ?? s.country;
  const priorCity = cityName(s.city);
  if (s.player.job) {
    const severance = multiply(weeklyWage(sim), 4);
    if (severance.units > 0n) addMoney(sim, severance);
    s.player.job = undefined;
    s.player.retired = false;
    log(sim, { kind: 'system', title: 'Your last day', text: `You give up your job in ${priorCity}, with four weeks’ pay.`, significance: 3 });
    addCorrespondence(sim, { kind: correspondenceKind(sim, 'job_notice'), sender: `${priorCity} personnel office`, subject: 'Your notice and final pay', body: 'Thank you for your work. Four weeks’ pay has been added to your last wages.' });
    s.eventHistory.job_search = [];
  }
  const country = destinationCountry;
  const currency = currencyOfCountry(country);
  const convert = (value: Money) => sim.economy.convert(value, currency, s.day);
  const was = s.player.money.currency;
  convertHeld(s.player, was, convert);
  convertHeld(s.lifestyle, was, convert);
  convertHeld(s.home, was, convert);
  for (const npc of Object.values(s.npcs)) convertHeld(npc.inheritance ? npc : undefined, was, convert);
  if (s.player.assets) s.player.assets.lastValuationDay = s.day;
  endRule(sim, 'moved');
  s.city = to;
  crossLaws(s, s.country, country);
  s.country = country;
  s.region = regionOfCountry(country);
  if (s.travel) Object.assign(s.travel, { hub: cityProfile(to).hub, since: s.day, moves: s.travel.moves + 1, exile: false });
  if (assessment.route === 'home') delete s.immigration;
  else establishMigration(sim, assessment, country, homeCountry);
  syncHistoricalLaws(sim);
  s.player.neighbourhood = sim.rng.events.pick(neighbourhoodsOf(to, yearOfDay(s.day))[s.player.socialClass]);
  addCorrespondence(sim, { kind: correspondenceKind(sim), sender: countryProfile(country).immigrationAgency.short, subject: 'Your arrival', body: `Your arrival in ${cityName(to)} is on file. Keep this letter with your papers.` });
  return true;
}

export function applyEffects(sim: Sim, effects: readonly Effect[], roles: Record<string, string>, eventId?: string): void {
  const s = sim.state;
  for (const fx of effects) {
    switch (fx.type) {
      case 'attribute': {
        const t = target(sim, fx.target, roles);
        if (!t) break;
        const def = ATTRIBUTES.find((a) => a.id === fx.attribute)!;
        t.attributes[fx.attribute] = clamp(t.attributes[fx.attribute] + fx.delta, def.visible ? 1 : 0, 20);
        break;
      }
      case 'life_stat': {
        const t = target(sim, fx.target, roles);
        if (t) t[fx.stat] = clamp(t[fx.stat] + fx.delta, 0, 100);
        break;
      }
      case 'money': {
        const amt = moneyAmount(sim, fx.amount);
        addMoney(sim, fx.direction === 'in' ? amt : neg(amt));
        break;
      }
      case 'memory': {
        const npcId = roles[fx.role];
        if (!npcId) break;
        s.memory.push({
          id: newId(sim, 'm'),
          npcId,
          day: s.day,
          playerAge: playerAge(sim),
          interaction: fx.interaction,
          domain: fx.domain,
          valence: fx.valence,
          severity: fx.severity,
          eventId,
          resurfaced: 0,
        });
        const npc = s.npcs[npcId];
        if (npc) npc.relationship = clamp(npc.relationship + fx.valence * Math.ceil(fx.severity / 2) * 2, -100, 100);
        break;
      }
      case 'ledger': {
        const npc = s.npcs[roles[fx.role] ?? ''];
        if (!npc) break;
        if (fx.favour !== undefined) npc.favour = clamp(npc.favour + fx.favour, 0, 20);
        if (fx.grudge !== undefined) npc.grudge = clamp(npc.grudge + fx.grudge, 0, 20);
        if (npc.grudge >= 7 && !npc.nemesis && s.stats.nemesesCreated < MAX_NEMESES_PER_LIFE) {
          npc.nemesis = true;
          s.stats.nemesesCreated++;
        }
        if (npc.grudge <= 2) npc.nemesis = false;
        break;
      }
      case 'relationship': {
        const npc = s.npcs[roles[fx.role] ?? ''];
        if (npc) npc.relationship = clamp(npc.relationship + fx.delta, -100, 100);
        break;
      }
      case 'bond': {
        const npc = s.npcs[roles[fx.role] ?? ''];
        if (!npc) break;
        if (fx.bond === 'spouse' || fx.bond === 'partner') {
          // A new relationship closes the previous one while keeping the former partner in the NPC record.
          for (const other of Object.values(s.npcs)) {
            if (other.id !== npc.id && (other.bond === 'partner' || other.bond === 'spouse') && isAlive(other)) {
              other.bond = 'ex_partner';
              addCorrespondence(sim, { kind: correspondenceKind(sim), sender: fullName(other), subject: 'A change of plans', body: `You and ${fullName(other)} have decided to part ways.` });
            }
          }
          npc.context = 'romance';
        }
        if (fx.bond === 'child') {
          npc.relation = 'child';
          npc.bond = 'family';
          npc.context = 'family';
          npc.birthDay = s.day;
          npc.parentIds = [s.player.id, ...Object.values(s.npcs).filter((n) => (n.bond === 'spouse' || n.bond === 'partner') && isAlive(n) && n.id !== npc.id && n.sex !== s.player.sex).slice(0, 1).map((n) => n.id)];
          npc.surname = npc.surname || s.player.surname;
          if (!s.legacy.some((member) => member.id === npc.id)) s.legacy.push({ id: npc.id, name: fullName(npc), relation: 'child', generation: playerGeneration(s) + 1, birthDay: npc.birthDay, parentId: s.player.id });
          ensureWill(sim, 'childbirth');
          log(sim, { kind: 'milestone', title: 'A child is born', text: `${npc.firstName} ${npc.surname} joined the family.`, significance: 5, npcIds: [npc.id] });
          addCorrespondence(sim, { kind: correspondenceKind(sim), sender: 'Local register office', subject: 'A new arrival', body: `The birth of ${npc.firstName} ${npc.surname} has been entered in the family record.` });
          break;
        }
        npc.bond = fx.bond;
        if (fx.bond === 'spouse') {
          log(sim, { kind: 'milestone', title: 'Married', text: `Married ${npc.firstName} ${npc.surname}.`, significance: 5, npcIds: [npc.id] });
          addCorrespondence(sim, { kind: correspondenceKind(sim), sender: fullName(npc), subject: 'The wedding photographs', body: `A note from ${fullName(npc)} says the photographs should be ready soon. The day still feels slightly unreal.` });
        } else if (fx.bond === 'partner') {
          addCorrespondence(sim, { kind: correspondenceKind(sim), sender: fullName(npc), subject: 'A note from someone new', body: `A short note from ${fullName(npc)} asks when you might meet again.` });
        } else if (fx.bond === 'ex_partner') {
          addCorrespondence(sim, { kind: correspondenceKind(sim), sender: fullName(npc), subject: 'A final note', body: `A note from ${fullName(npc)} confirms that you have gone your separate ways.` });
        }
        break;
      }
      case 'have_child':
        bearChild(sim);
        break;
      case 'correspondence':
        addCorrespondence(sim, {
          kind: correspondenceKind(sim, fx.kind ?? 'letter'),
          sender: write(sim, fx.sender, roles),
          subject: write(sim, fx.subject, roles),
          body: write(sim, fx.body, roles),
        });
        break;
      case 'business_start': {
        const capital = multiply(sim.economy.averageWeeklyEarnings(s.country, s.day), fx.capitalWeeks);
        if (capital.units <= 0n || s.player.money.units < capital.units) {
          log(sim, { kind: 'system', title: 'The venture could not start', text: 'The plans were sound, but the start-up money was not there.', significance: 2 });
          break;
        }
        addMoney(sim, neg(capital));
        const zero = zeroMoney(currencyOfCountry(sim.state.country));
        const company = {
          id: newId(sim, 'co'), name: write(sim, fx.name, roles), sector: fx.sector, businessType: fx.sector === 'property' ? 'property' as const : 'local' as const, city: s.city, neighbourhood: s.player.neighbourhood, founded: s.day,
          treasury: capital, debt: zero, units: 1, staff: 0, weeklyWage: zero, valuation: multiply(capital, 1.2),
          public: false, equityPct: 100, auditHeat: 0, clout: 0, marginBp: 2800, marketingBp: 500, staffMorale: 60, reputation: 60, status: 'operating' as const, playerManaged: true, executives: [], supplierStrategy: 'local' as const, staffAgreement: 'standard' as const,
          quarterlyRevenue: zero, quarterlyCosts: zero, quarterToDateRevenue: zero, quarterToDateCosts: zero, operatingMonths: 0,
          sharePrice: money(capital.currency, capital.units / 1000n || 1n), dividendYield: 0.02, publicFloatPct: 0,
        };
        (s.business ??= { companies: [], positions: [] }).companies.push(company);
        log(sim, { kind: 'milestone', title: `${company.name} opens`, text: `A ${fx.sector} venture begins in ${cityName(s.city)}.`, significance: 3, eventId });
        break;
      }
      case 'set_flag':
        if (!s.player.flags.includes(fx.flag)) s.player.flags.push(fx.flag);
        break;
      case 'clear_flag':
        s.player.flags = s.player.flags.filter((f) => f !== fx.flag);
        break;
      case 'break_anchor':
        breakAnchor(sim, fx.anchor, eventId ?? 'event');
        break;
      case 'law': {
        const law = sim.content.laws.get(fx.law);
        if (!law) break;
        s.lawOverrides[law.id] = fx.action === 'enact' ? 'on' : 'off';
        setLawActive(sim, law, fx.action === 'enact');
        break;
      }
      case 'policy': {
        const lower = fx.key === 'housingCostBp' || fx.key === 'unrestBp' ? -5000 : 0;
        s.policyModifiers[fx.key] = clamp(s.policyModifiers[fx.key] + fx.deltaBp, lower, 5000);
        applyPolicyModifierShock(sim, { [fx.key]: fx.deltaBp }, eventId ? `Policy change: ${eventId}` : 'Policy change', {
          actor: { type: 'system', name: 'policy' },
          origin: eventId ? 'story_card' : 'npc_decision',
        });
        break;
      }
      case 'emigrate':
        if (crossBorder(sim, fx.city)) rehouse(sim);
        break;
      case 'political_office':
        s.player.office = { office: fx.office, party: fx.party, from: s.day };
        breakAnchor(sim, fx.anchor, 'office');
        break;
      case 'memory_card':
        s.player.memoryCards.push({
          id: newId(sim, 'mc'),
          day: s.day,
          age: playerAge(sim),
          title: write(sim, fx.title, roles),
          text: write(sim, fx.text, roles),
        });
        break;
      case 'follow_up': {
        const weeks = sim.rng.events.int(fx.afterWeeks.min, fx.afterWeeks.max);
        const carried = fx.roles
          ? Object.fromEntries(Object.entries(fx.roles).flatMap(([next, here]) => (roles[here] ? [[next, roles[here]]] : [])))
          : { ...roles };
        s.scheduled.push({ eventId: fx.event, day: s.day + weeks * 7, roles: carried });
        break;
      }
      case 'life_path':
        // Legacy counter nudge, mapped onto the path systems (src/paths/).
        applyLegacyLifePath(sim, fx);
        break;
      case 'path':
        applyPathEffect(sim, fx);
        break;
      case 'stat':
        applyStat(s, fx.target, fx.delta);
        break;
      case 'sign_will': {
        const beneficiaries = [...new Set(fx.beneficiaries.map((role) => roles[role]).filter((id): id is string => Boolean(id)))];
        if (beneficiaries.length === 0) break;
        makeWill(sim, beneficiaries);
        break;
      }
    }
  }
}

/** Fire follow-ups that are due. */
export function dueScheduled(sim: Sim, upTo: Day): Card[] {
  const s = sim.state;
  const due = s.scheduled.filter((x) => x.day <= upTo);
  s.scheduled = s.scheduled.filter((x) => x.day > upTo);
  const cards: Card[] = [];
  for (const item of due) {
    const ev = sim.content.events.get(item.eventId);
    if (!ev) continue;
    // Roles must still be alive; recast anything missing.
    const alive = Object.fromEntries(Object.entries(item.roles).filter(([, id]) => s.npcs[id] && isAlive(s.npcs[id]!)));
    const roles = castRoles(sim, ev, alive);
    if (roles && check(sim, ev.when, roles)) cards.push(cardFromEvent(sim, ev, roles));
  }
  return cards;
}
