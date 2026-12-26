/**
 * Making, undoing and living under the player's own laws (systems/statutes.ts holds what they say). A vote or a decree
 * lands here; so does the end of a regime, when everything that was only ever signed goes in the bin.
 */
import { yearOfDay } from '../engine/calendar';
import { log } from '../engine/events';
import { multiply } from '../engine/money';
import { createRng } from '../engine/rng';
import { ageOf, clamp, isAlive, playerAge, type Sim } from '../engine/sim';
import type { BillRecord, GameState } from '../engine/state';
import type { Country } from '../world/historyTypes';
import { countryProfile } from '../world/countries';
import { applyPolicyModifierShock } from './economy';
import { rentFactor, ruling, statuteById, statuteOf, statuteOption, STATUTES, type Statute, type StatuteId, type StatuteOption } from './statutes';

type Mods = GameState['policyModifiers'];
const LIMIT = 5000;

function move(state: GameState, mods: Partial<Mods>, sign: 1 | -1): Partial<Mods> {
  const moved: Partial<Mods> = {};
  for (const [key, bp] of Object.entries(mods) as [keyof Mods, number][]) {
    const before = state.policyModifiers[key];
    state.policyModifiers[key] = clamp(before + bp * sign, -LIMIT, LIMIT);
    moved[key] = state.policyModifiers[key] - before;
  }
  return moved;
}

/** Signed rents follow the law the day it changes: the player's own, and whatever they let. */
function moveRents(state: GameState, from: string, to: string): void {
  const by = rentFactor(to) / rentFactor(from);
  if (by === 1) return;
  const tenancy = state.player.assets?.housing.tenancy;
  if (tenancy) tenancy.rentWeekly = multiply(tenancy.rentWeekly, by);
  for (const owned of state.property?.owned ?? []) {
    owned.rentWeekly = multiply(owned.rentWeekly, by);
    owned.costsWeekly = multiply(owned.costsWeekly, by);
  }
}

/** Put a setting on the books, taking the old one off first. The only place a statute changes. */
function enter(state: GameState, id: StatuteId, to: string, by: 'vote' | 'decree', country: Country = state.country): void {
  const book = ((state.statutes ??= {})[country] ??= {});
  const old = book[id];
  if (old) move(state, old.applied, -1);
  if (id === 'rent') moveRents(state, old?.to ?? 'as_is', to);
  const was = by === 'decree' ? (old?.by === 'decree' ? old.was : old?.to) : undefined;
  // A setting nobody changed needs no line, unless it is a decree sitting on top of a law that was voted through.
  if (to === 'as_is' && was === undefined) { delete book[id]; return; }
  book[id] = { to, since: state.day, by, ...(was !== undefined ? { was } : {}), applied: move(state, statuteOption(id, to)?.mods ?? {}, 1) };
}

/** The decrees go when the ruler does. What was voted through stays, and what was voted through before comes back. */
export function tearUpDecrees(state: GameState): string[] {
  const gone: string[] = [];
  for (const law of STATUTES) {
    const entry = state.statutes?.[state.country]?.[law.id];
    if (entry?.by !== 'decree') continue;
    enter(state, law.id, entry.was ?? 'as_is', 'vote');
    gone.push(law.title);
  }
  return gone;
}

/** Laws stop at the border. Moving away takes one country's off your life and puts the other's on. */
export function crossLaws(state: GameState, from: Country, to: Country): void {
  for (const entry of Object.values(state.statutes?.[from] ?? {})) move(state, entry.applied, -1);
  for (const [id, entry] of Object.entries(state.statutes?.[to] ?? {})) entry.applied = move(state, statuteOption(id, entry.to)?.mods ?? {}, 1);
}

/** What is on the books now, for the pages: only the laws the player changed. */
export const lawsInForce = (state: GameState): { law: Statute; option: StatuteOption; since: number; by: 'vote' | 'decree' }[] =>
  STATUTES.flatMap((law) => {
    const entry = state.statutes?.[state.country]?.[law.id];
    const option = entry && statuteOption(law.id, entry.to);
    return entry && option ? [{ law, option, since: entry.since, by: entry.by }] : [];
  });

/** The mood a law brings, beside what it does. */
export function moodTags(state: GameState, id: StatuteId, to: string): string[] {
  const next = statuteOption(id, to);
  const now = statuteOption(id, statuteOf(state, id));
  const liked = (next?.approval ?? 0) - (now?.approval ?? 0);
  const anger = (next?.mods?.unrestBp ?? 0) - (now?.mods?.unrestBp ?? 0);
  return [
    liked >= 5 ? 'Popular' : liked > 0 ? 'Quite popular' : liked <= -8 ? 'Hated' : liked < 0 ? 'Unpopular' : '',
    anger >= 300 ? 'Could bring crowds out' : anger >= 100 ? 'Stirs people up' : anger <= -100 ? 'Calms people down' : '',
  ].filter(Boolean);
}

/** Bring a law in, with everything it moves. `by` says whether anybody was asked. */
export function bringIn(sim: Sim, id: StatuteId, to: string, by: 'vote' | 'decree' | 'court'): string {
  const s = sim.state;
  const law = statuteById(id)!;
  const option = statuteOption(id, to)!;
  const before = { ...s.policyModifiers };
  const liked = (option.approval ?? 0) - (statuteOption(id, statuteOf(s, id))?.approval ?? 0);
  enter(s, id, to, by === 'court' ? 'vote' : by);
  const standing = s.politics?.standing;
  if (standing) standing.approval = clamp(standing.approval + liked, 0, 100);
  const changed: Partial<Mods> = {};
  for (const key of Object.keys(before) as (keyof Mods)[]) if (s.policyModifiers[key] !== before[key]) changed[key] = s.policyModifiers[key] - before[key];
  if (Object.keys(changed).length) applyPolicyModifierShock(sim, changed, `${law.title}: ${option.label}`, { actor: { type: 'player' }, origin: 'player_choice' });
  const undone = to === 'as_is';
  const title = undone ? `${law.title}: back to how it was` : `${law.title}: ${option.label}`;
  const text = undone ? `The old rules on ${law.title.toLowerCase()} are back.` : option.does;
  (s.headlines ??= []).push({ day: s.day, kind: 'divergence', title, text: `${text} ${by === 'decree' ? 'It was signed this morning. Nobody was asked.' : by === 'court' ? 'A court struck the law down.' : 'It has the votes, and it is law.'}` });
  log(sim, { kind: 'milestone', title, text: by === 'decree' ? `You sign it. ${text}` : by === 'court' ? `The court strikes the law down. ${text}` : text, significance: 4, eventId: by === 'decree' ? 'politics_decree' : 'politics_bill' });
  return title;
}

/** Why this cannot be decreed (undefined = sign it). */
export function decreeBlocker(state: GameState, id: string, to: string): string | undefined {
  if (!ruling(state)) return 'Only somebody who rules without a ballot can sign a law on their own.';
  const law = statuteById(id);
  if (!law || !statuteOption(id, to)) return 'There is no such law.';
  if (law.from && yearOfDay(state.day) < law.from) return 'Nobody is asking about that yet.';
  if (law.executive) return 'You have all of it already.';
  return statuteOf(state, law.id) === to ? 'That is the law now.' : undefined;
}

/** A law with no vote, no debate and no waiting. */
export function decreeNow(sim: Sim, id: string, to: string): { ok: boolean; text: string } {
  const why = decreeBlocker(sim.state, id, to);
  if (why) return { ok: false, text: why };
  const law = statuteById(id)!;
  // A bill on the same subject has nowhere left to go.
  for (const bill of sim.state.politics?.bills ?? []) if (bill.status === 'draft' && bill.law?.id === id) bill.status = 'failed';
  bringIn(sim, law.id, to, 'decree');
  const option = statuteOption(id, to)!;
  return { ok: true, text: to === 'as_is' ? `You tear it up. The old rules on ${law.title.toLowerCase()} are back.` : `Signed, and in force from tonight. ${option.does}` };
}

/** Why this cannot go before a vote (undefined = it can). */
export function tableBlocker(state: GameState, id: string, to: string, local: boolean, executive: boolean): string | undefined {
  const law = statuteById(id);
  if (!law || !statuteOption(id, to)) return 'There is no such law.';
  if (law.from && yearOfDay(state.day) < law.from) return 'Nobody is asking about that yet.';
  if (statuteOf(state, law.id) === to) return 'That is the law now.';
  if (local && !law.local) return 'A council cannot change this. You need a seat in the national parliament.';
  if (law.executive && !executive) return 'Only the head of the government can ask for that.';
  const bills = state.politics?.bills ?? [];
  if (bills.some((b) => b.status === 'draft' && b.law?.id === id)) return 'There is already a bill on this waiting for its vote.';
  if (bills.some((b) => b.status === 'failed' && b.law?.id === id && b.law.to === to && state.day - b.day < 365)) return 'They threw this out within the last year.';
  return undefined;
}

/** How much harder a law is to carry than the small print of a budget. */
export const boldness = (bill: BillRecord): number => {
  if (!bill.law) return 0;
  return statuteOption(bill.law.id, bill.law.to)?.bold ?? 0.05;
};

/**
 * A regime ends: thrown out, handed back, voted out, or left behind at an airport. The decrees are torn up, the office
 * goes, and the ordinary law starts applying to the person who used to be it.
 */
export function endRule(sim: Sim, how: 'fallen' | 'given' | 'moved'): void {
  const s = sim.state;
  const p = s.politics;
  if (!p?.regime) return;
  const treason = statuteOf(s, 'death_penalty') === 'treason';
  const { purges } = p.regime;
  p.regime = undefined;
  if (p.authoritarian) p.authoritarian.active = false;
  const open = p.office && [...(p.terms ?? [])].reverse().find((t) => t.officeId === p.office!.officeId && t.to === undefined);
  if (open) open.to = s.day;
  p.office = undefined;
  s.player.office = undefined;
  if (s.royalty?.active && s.royalty.powers === 'ruling') { s.royalty.powers = 'ceremonial'; s.royalty.autocracy = undefined; }
  const gone = tearUpDecrees(s);
  if (gone.length) log(sim, { kind: 'system', title: 'The decrees are torn up', text: `What you signed is no longer the law: ${gone.join(', ').toLowerCase()}. What was voted through stays.`, significance: 4, eventId: 'politics_decree' });
  if (how === 'fallen' && s.ruler) s.ruler.fallen = { day: s.day, treason, purges };
  else if (how === 'fallen') s.ruler = { since: s.day, nextDay: s.day, seen: {}, taken: 0, fallen: { day: s.day, treason, purges } };
}

/**
 * The parent is dead and the child is the player now. An office is not inherited; a country is, if the ruler named them
 * (or left them a crown that rules). Otherwise the generals sort it out over the weekend and the decrees go.
 */
export function inheritRule(next: GameState, heirId: string): void {
  const p = next.politics;
  const called = next.calledUp?.[heirId];
  if (called) { delete next.calledUp![heirId]; if (!next.player.flags.includes('called_up')) next.player.flags.push('called_up'); }
  const crowned = Boolean(next.royalty?.active && next.royalty.rank === 'monarch' && next.royalty.powers === 'ruling');
  const keeps = Boolean(p?.regime) && (next.ruler?.heirId === heirId || crowned);
  if (p) {
    delete p.office;
    delete p.campaign;
    delete p.terms;
    p.bills = p.bills.filter((b) => b.status !== 'draft');
    if (keeps) {
      p.regime = { ...p.regime!, since: next.day, purges: 0 };
      if (p.forces) p.forces.loyalty = clamp(p.forces.loyalty - 12, 0, 100);
      if (p.standing) p.standing.approval = clamp(p.standing.approval - 5, 0, 100);
    } else {
      delete p.standing;
      if (p.regime) { delete p.regime; if (p.authoritarian) p.authoritarian.active = false; tearUpDecrees(next); }
    }
  }
  if (keeps && next.ruler) next.ruler = { ...next.ruler, since: next.day, nextDay: next.day, seen: {}, heirId: undefined };
  else delete next.ruler;
  if (keeps) next.log.push({ day: next.day, age: ageOf(next.player, next.day), kind: 'milestone', title: 'The chair is yours', text: 'They come to the house to tell you, and stand up when you walk in. It takes you a moment to understand why.', significance: 5, eventId: 'politics_inherited' });
}

// ---------------------------------------------------------------------------------------------------------------------
// What a law does to the family each year

const SERVICE_DAYS = 548;
const CALLED: Record<string, (sex: string) => boolean> = { men: (sex) => sex === 'male', everyone: () => true };

/** National service reaches the player's own children, and so does whatever war is on. */
export function lawsYearly(sim: Sim): void {
  const s = sim.state;
  const called = CALLED[statuteOf(s, 'service')];
  const list = (s.calledUp ??= {});
  const war = (s.world?.wars ?? []).some((w) => w.endedDay === undefined);
  const rng = createRng(`${s.seed}:laws:${s.day}`, 'events');
  for (const child of Object.values(s.npcs).filter((n) => n.relation === 'child' && isAlive(n))) {
    const serving = list[child.id];
    if (serving && serving.until > s.day) {
      if (!war || !rng.chance(0.09)) continue;
      child.deathDay = s.day;
      child.deathCause = 'in the war';
      child.tier = 'frozen';
      s.player.happiness = clamp(s.player.happiness - 35, 0, 100);
      s.player.stress = clamp(s.player.stress + 30, 0, 100);
      log(sim, { kind: 'milestone', title: child.firstName, text: `Two officers come to the door and take their hats off. ${child.firstName} was ${ageOf(child, s.day)}, and was only there because the law said so. You know whose law it was.`, significance: 5, npcIds: [child.id], eventId: 'law_child_lost' });
      continue;
    }
    if (!called || serving || ageOf(child, s.day) !== 18 || !called(child.sex)) continue;
    list[child.id] = { from: s.day, until: s.day + SERVICE_DAYS };
    child.relationship = clamp(child.relationship - 8, -100, 100);
    log(sim, { kind: 'milestone', title: `${child.firstName} is called up`, text: `The envelope is addressed to ${child.firstName}, and the law on it is yours. Eighteen months. ${war ? 'There is a war on, and everybody at the table knows where they send the new ones.' : 'You iron the shirt yourself, which helps nobody.'}`, significance: 4, npcIds: [child.id], eventId: 'law_child_called' });
  }
  if (!Object.keys(list).length) delete s.calledUp;
}

/** Ways a ruler describes themselves, for pages and papers. */
export function rulerTitle(state: GameState): string {
  if (state.royalty?.active && state.royalty.rank === 'monarch') return state.royalty.title ?? 'The Crown';
  return `Ruler of ${countryProfile(state.country).name.replace(/^United/, 'the United')}`;
}
export const ruledFor = (sim: Sim): number => Math.max(0, yearOfDay(sim.state.day) - yearOfDay(sim.state.politics?.regime?.since ?? sim.state.day));
export const canBeCalledUp = (sim: Sim): 'men' | 'everyone' | undefined => {
  const law = statuteOf(sim.state, 'service');
  if (law !== 'men' && law !== 'everyone') return undefined;
  return playerAge(sim) === 18 && CALLED[law]!(sim.state.player.sex) ? law : undefined;
};
