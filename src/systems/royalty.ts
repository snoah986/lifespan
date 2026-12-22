/**
 * The crown: a life inside a royal house, a marriage into one, or a throne taken by force.
 *
 * The UK starts as a constitutional monarchy — soft power, royal assent, public approval — with a playable autocratic
 * path (a crisis plus loyalist and military backing suspends Parliament). A non-royal dictator can declare a throne of
 * their own; legitimacy then has to be bought, performed or enforced. Background succession and palace checks run on
 * the isolated `royalty` stream.
 */
import { pace, tooSoon } from '../engine/pace';
import { log } from '../engine/events';
import { addMoney, clamp, newId, playerAge, type Sim } from '../engine/sim';
import { neg } from '../engine/money';
import type { GameState, RoyaltyState } from '../engine/state';
import { addCorrespondence } from '../engine/desk';
import { givenName, surname } from '../data/names';
import { politicsOf } from '../paths/politics';
import { byCountry, regionOfCountry } from '../world/countries';
import type { Country } from '../world/historyTypes';
import { officeById } from '../paths/politicsOffices';
import { applyPolicyModifierShock, applySanctionShock } from './economy';

export const UK_HOUSE = 'Ashcombe';

function awe(sim: Sim): number {
  const units = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day).units;
  return Number(units) || 1;
}

function weekMoney(sim: Sim, weeks: number): bigint {
  return BigInt(Math.round(awe(sim) * weeks));
}

function spend(sim: Sim, weeks: number): boolean {
  const cost = weekMoney(sim, weeks);
  if (sim.state.player.money.units < cost) return false;
  addMoney(sim, neg({ currency: sim.state.player.money.currency, units: cost }));
  return true;
}

export function royaltyOf(sim: Sim): RoyaltyState | undefined {
  return sim.state.royalty;
}

export function royaltyView(s: GameState): RoyaltyState | undefined {
  return s.royalty?.active ? s.royalty : undefined;
}

function headline(sim: Sim, title: string, text: string): void {
  sim.state.headlines ??= [];
  sim.state.headlines.push({ day: sim.state.day, kind: 'divergence', title, text });
}

function makeLine(sim: Sim, playerName: string, playerRank: number, house: string, country: Country): { name: string; relation: string; rank: number }[] {
  const rng = sim.rng.royalty;
  const relations = ['elder sibling', 'cousin', 'uncle', 'second cousin'];
  const line: { name: string; relation: string; rank: number }[] = [];
  let rank = 1;
  for (let i = 0; i < 3; i++) {
    if (rank === playerRank) rank += 1;
    const sex = rng.chance(0.5) ? 'female' : 'male';
    const first = givenName(regionOfCountry(country), sex, 1960, rng);
    line.push({ name: `${first} ${house}`, relation: relations[rank % relations.length]!, rank });
    rank += 1;
  }
  return line.sort((a, b) => a.rank - b.rank);
}

/** A royal birth: a place in the line, a house, and three relatives ahead of or behind you. */
export function royalBirth(sim: Sim, house = UK_HOUSE): RoyaltyState {
  const s = sim.state;
  const name = `${s.player.firstName} ${house}`;
  const rank = sim.rng.royalty.int(2, 4);
  const state: RoyaltyState = {
    active: true,
    country: 'UK',
    house,
    rank: 'heir',
    title: rank <= 2 ? 'Prince' : 'Lord',
    successionRank: rank,
    legitimacy: 72,
    publicApproval: 64,
    powers: 'ceremonial',
    scandals: 0,
    republicanPressure: 18,
    loyalistPressure: 62,
    marriedIn: false,
    disinherited: false,
    treasuryWeeks: 6,
    line: makeLine(sim, name, rank, house, 'UK'),
  };
  s.royalty = state;
  headline(sim, `A royal birth`, `${name} enters the line of succession at number ${rank}.`);
  log(sim, { kind: 'milestone', title: 'Born into the royal house', text: `You are ${state.title} ${name}, number ${rank} in line to the throne.`, significance: 5, eventId: 'royal_birth' });
  addCorrespondence(sim, { kind: 'letter', sender: 'The Lord Chamberlain’s Office', subject: 'A place in the line', body: 'Your name has been entered in the register of the royal house. A private secretary will call on you in due course.' });
  return state;
}

/** Courtship with a royal match: the palace watches, and the press watches the palace. */
export function royalCourt(sim: Sim, npcId: string): { ok: boolean; text: string } {
  const npc = sim.state.npcs[npcId];
  if (!npc || npc.deathDay !== undefined) return { ok: false, text: 'That person is not here.' };
  if (npc.socialStatus !== 'royalty') return { ok: false, text: 'This is not a royal courtship.' };
  if (!spend(sim, 0.6)) return { ok: false, text: 'A suitable evening costs money you do not have this week.' };
  npc.relationship = clamp(npc.relationship + 10 + sim.rng.royalty.int(-2, 6), -100, 100);
  if (sim.state.player.paths.fame.active && sim.rng.royalty.chance(0.18)) {
    sim.state.player.paths.fame.heat = clamp(sim.state.player.paths.fame.heat + 4, 0, 100);
    return { ok: true, text: `A photographer gets the two of you leaving dinner. ${npc.firstName} is amused; the palace is not.` };
  }
  return { ok: true, text: `Dinner, a walk in a garden that is not open to the public, and a conversation about duty that lasts longer than either of you expected.` };
}

/** Marrying into the house: vetting, a title, and a place at the edge of the line. */
export function marryIntoRoyalty(sim: Sim, npcId: string, prenup: boolean): { ok: boolean; text: string } {
  const s = sim.state;
  const npc = s.npcs[npcId];
  if (!npc) return { ok: false, text: 'That person is not here.' };
  if (npc.socialStatus !== 'royalty') return { ok: false, text: 'This is not a royal match.' };
  if (npc.relationship < 60) return { ok: false, text: `${npc.firstName} will not take you to the palace on ${Math.round(npc.relationship)}% affection.` };
  if (s.royalty?.active) return { ok: false, text: 'You are already inside the house.' };
  const vetting = 0.35 + (s.player.paths.fame.reputation ?? 50) / 200 + (s.player.paths.fame.clout ?? 0) / 200 - (s.player.paths.crime.heat ?? 0) / 300;
  if (!sim.rng.royalty.chance(clamp(vetting, 0.1, 0.9))) {
    return { ok: false, text: 'The palace vetting finds something in your background it does not like. The engagement is quietly denied.' };
  }
  npc.bond = 'spouse';
  npc.relationship = clamp(npc.relationship + 8, -100, 100);
  s.royalty = {
    active: true,
    country: 'UK',
    house: UK_HOUSE,
    rank: 'consort',
    title: prenup ? 'Consort (prenuptial terms agreed)' : 'Consort',
    legitimacy: 45,
    publicApproval: 52,
    powers: 'ceremonial',
    scandals: 0,
    republicanPressure: 25,
    loyalistPressure: 50,
    marriedIn: true,
    disinherited: false,
    treasuryWeeks: 3,
    line: [{ name: `${npc.firstName} ${npc.surname}`, relation: 'spouse', rank: 1 }],
  };
  s.partner = { ...(s.partner ?? { living: 'separate', finances: 'separate', prenup: false, strain: 0, sharedHomeWeeks: 0, incomeWeeks: 0 }), prenup };
  headline(sim, 'A royal marriage', `${s.player.firstName} ${s.player.surname} marries ${npc.firstName} ${npc.surname}. The palace issues a short statement.`);
  log(sim, { kind: 'milestone', title: 'Married into the royal house', text: `You are now a royal consort. The title is real; the power is not, yet.`, significance: 5, eventId: 'royal_marriage' });
  return { ok: true, text: prenup ? 'The prenup is signed in a room with two lawyers and no photographers. You are a consort, with terms.' : 'You marry into the house. The title arrives before the wedding cake.' };
}

export type RoyalDuty = 'charity' | 'tour' | 'open' | 'address';

export const ROYAL_DUTIES: { id: RoyalDuty; label: string; hint: string }[] = [
  { id: 'charity', label: 'A charity day', hint: 'Approval and legitimacy, at your own expense.' },
  { id: 'tour', label: 'A regional tour', hint: 'Approval and a little treasury income; tiring.' },
  { id: 'open', label: 'Open a wing', hint: 'Small, safe, reliable approval.' },
  { id: 'address', label: 'Address the nation', hint: 'Big approval swing, decided by legitimacy.' },
];

export function royalDuty(sim: Sim, duty: RoyalDuty): { ok: boolean; text: string; tags: string[] } {
  const r = royaltyOf(sim);
  if (!r?.active) return { ok: false, text: 'You have no royal duties.', tags: [] };
  if (r.rank === 'monarch' && r.autocracy) return { ok: false, text: 'A ruling monarch does not open wings; they sign decrees.', tags: [] };
  const soon = tooSoon(sim, 'royal_duty');
  if (soon) return { ok: false, text: soon, tags: [] };
  const s = sim.state;
  const tags: string[] = [];
  let text = '';
  switch (duty) {
    case 'charity':
      if (!spend(sim, 1)) return { ok: false, text: 'The donation is beyond you this week.', tags: [] };
      r.publicApproval = clamp(r.publicApproval + 3, 0, 100);
      r.legitimacy = clamp(r.legitimacy + 2, 0, 100);
      r.loyalistPressure = clamp(r.loyalistPressure + 2, 0, 100);
      s.player.stress = clamp(s.player.stress + 2, 0, 100);
      tags.push('Approval +3', 'Legitimacy +2', 'Cost 1 week');
      text = 'A school hall, a plaque, forty photographs and a speech written by somebody else. It works.';
      break;
    case 'tour':
      r.publicApproval = clamp(r.publicApproval + 4, 0, 100);
      r.treasuryWeeks += 1.5;
      s.player.stress = clamp(s.player.stress + 5, 0, 100);
      tags.push('Approval +4', 'Treasury +1.5 weeks', 'Stress +5');
      text = 'Three cities in four days, a train that waits, and crowds who have been standing since six.';
      break;
    case 'open':
      r.publicApproval = clamp(r.publicApproval + 2, 0, 100);
      tags.push('Approval +2');
      text = 'A ribbon, a plaque and a tour of a building that smells of paint.';
      break;
    case 'address': {
      const good = r.legitimacy >= 45 || sim.rng.royalty.chance(0.4);
      const delta = good ? 6 : -5;
      r.publicApproval = clamp(r.publicApproval + delta, 0, 100);
      r.republicanPressure = clamp(r.republicanPressure - (good ? 4 : -6), 0, 100);
      tags.push(`Approval ${good ? '+6' : '−5'}`, `Republicans ${good ? '−4' : '+6'}`);
      text = good ? 'The broadcast lands. For a week the argument about the monarchy goes quiet.' : 'The autocue fails, or the words do. The clip runs for years.';
      break;
    }
  }
  log(sim, { kind: 'system', title: 'Royal duty', text, significance: 2, eventId: 'royal_duty' });
  pace(sim, 'royal_duty');
  return { ok: true, text, tags };
}

export type IntrigueTarget = 'sibling' | 'minister' | 'press';

export function palaceIntrigue(sim: Sim, target: IntrigueTarget): { ok: boolean; text: string; tags: string[] } {
  const r = royaltyOf(sim);
  if (!r?.active) return { ok: false, text: 'There is no palace to intrigue in.', tags: [] };
  if (r.loyalistPressure < 15) return { ok: false, text: 'Too many people at court have stopped taking your calls.', tags: [] };
  const odds = target === 'press' ? 0.45 : 0.4 + r.loyalistPressure / 300;
  const success = sim.rng.royalty.chance(odds);
  const tags: string[] = [];
  if (target === 'sibling') {
    if (success) {
      r.successionRank = Math.max(1, (r.successionRank ?? 2) - 1);
      r.line = (r.line ?? []).filter((entry, index) => index !== 0);
      tags.push('Succession rises', 'Scandal +5');
      r.scandals += 5;
      r.republicanPressure = clamp(r.republicanPressure + 3, 0, 100);
      log(sim, { kind: 'milestone', title: 'A rival heir steps back', text: 'A withdrawal from public life, a statement about health, and a place in the line that is suddenly yours.', significance: 3, eventId: 'royal_intrigue' });
      return { ok: true, text: 'Your rival withdraws from public duties. The palace calls it a private matter.', tags };
    }
    r.scandals += 8;
    r.publicApproval = clamp(r.publicApproval - 3, 0, 100);
    tags.push('Scandal +8', 'Approval −3');
    return { ok: true, text: 'The briefing is traced back to your office. The palace denies everything and moves your rival up.', tags };
  }
  if (target === 'minister') {
    r.loyalistPressure = clamp(r.loyalistPressure + (success ? 9 : -5), 0, 100);
    r.republicanPressure = clamp(r.republicanPressure + 4, 0, 100);
    r.scandals += success ? 3 : 7;
    tags.push(success ? 'Loyalists +9' : 'Loyalists −5', 'Republicans +4');
    return { ok: true, text: success ? 'A minister owes you now, and everybody at court knows it.' : 'The minister hears about the conversation before you have left the building.', tags };
  }
  if (success) {
    r.publicApproval = clamp(r.publicApproval + 3, 0, 100);
    r.scandals += 6;
    tags.push('Approval +3', 'Scandal +6');
    return { ok: true, text: 'A friendly editor runs the story you wanted run. The favour will be called in.', tags };
  }
  r.scandals += 9;
  tags.push('Scandal +9');
  return { ok: true, text: 'The editor runs the story about you instead.', tags };
}

export type ScandalResponse = 'deny' | 'apologise' | 'silence';

export function handleRoyalScandal(sim: Sim, response: ScandalResponse): { ok: boolean; text: string; tags: string[] } {
  const r = royaltyOf(sim);
  if (!r?.active) return { ok: false, text: 'No crown, no scandal.', tags: [] };
  if (r.scandals <= 0) return { ok: false, text: 'There is no story running at the moment.', tags: [] };
  const tags: string[] = [];
  if (response === 'deny') {
    if (sim.rng.royalty.chance(0.5)) {
      r.scandals = Math.max(0, r.scandals - 8);
      r.republicanPressure = clamp(r.republicanPressure + 2, 0, 100);
      tags.push('Scandal −8', 'Republicans +2');
      return { ok: true, text: 'The denial holds, for now. Nobody believes it, but nobody can prove otherwise.', tags };
    }
    r.scandals += 6;
    r.publicApproval = clamp(r.publicApproval - 4, 0, 100);
    tags.push('Scandal +6', 'Approval −4');
    return { ok: true, text: 'The denial is contradicted by Thursday. The story has a second week in it.', tags };
  }
  if (response === 'apologise') {
    r.scandals = Math.max(0, r.scandals - 10);
    r.publicApproval = clamp(r.publicApproval - 2, 0, 100);
    r.legitimacy = clamp(r.legitimacy + 1, 0, 100);
    tags.push('Scandal −10', 'Approval −2');
    return { ok: true, text: 'A short statement, no excuses, and a visit to the thing you were accused of neglecting. It works.', tags };
  }
  r.scandals = Math.max(0, r.scandals - 4);
  r.republicanPressure = clamp(r.republicanPressure + 4, 0, 100);
  r.publicApproval = clamp(r.publicApproval - 1, 0, 100);
  tags.push('Scandal −4', 'Republicans +4');
  return { ok: true, text: 'You say nothing. The story runs out of road, and so does some of the goodwill.', tags };
}

/** Take the throne. A minor gets a regency until 18. */
export function coronate(sim: Sim): { ok: boolean; text: string } {
  const s = sim.state;
  const r = royaltyOf(sim);
  if (!r?.active) return { ok: false, text: 'You have no claim to crown.' };
  if (r.rank === 'monarch') return { ok: false, text: 'You are already on the throne.' };
  if (r.disinherited) return { ok: false, text: 'You have been struck from the line. The crown will not come to you this way.' };
  const age = playerAge(sim);
  if (age < 18) r.regency = { untilDay: s.day + Math.round((18 - age) * 365.25), regent: r.marriedIn ? 'the senior royal' : 'the Lord Chamberlain' };
  r.rank = 'monarch';
  r.title = byCountry(r.country, { UK: 'Monarch', US: 'Sovereign', DE: 'Sovereign' });
  r.coronationDay = s.day;
  r.successionRank = undefined;
  r.publicApproval = clamp(r.publicApproval + 5, 0, 100);
  r.legitimacy = clamp(r.legitimacy + 6, 0, 100);
  headline(sim, 'The crown passes', `${s.player.firstName} ${s.player.surname} becomes ${r.title.toLowerCase()}.`);
  log(sim, { kind: 'milestone', title: 'Coronation', text: age < 18 ? 'A regency is declared until you come of age. The crown is yours; the power waits.' : 'The oath, the anthem and the weight of a very old object.', significance: 5, eventId: 'royal_coronation' });
  addCorrespondence(sim, { kind: 'letter', sender: 'The Lord Chamberlain’s Office', subject: 'Accession', body: 'The accession is proclaimed. A programme of duties will follow; the details are at your disposal.' });
  return { ok: true, text: age < 18 ? 'You are monarch, with a regent until your eighteenth birthday.' : 'You are monarch. The powers are what the constitution, or the army, allows.' };
}

/** A dictator crowns themselves, or restores a royal line. Legitimacy decides whether it holds. */
export function claimThrone(sim: Sim, house = UK_HOUSE): { ok: boolean; text: string; tags: string[] } {
  const s = sim.state;
  const p = politicsOf(sim);
  const office = s.politics?.office;
  const top = officeById(office?.officeId)?.tier === 'executive';
  if (!p.regime && !top) return { ok: false, text: 'Only a dictator or a sitting leader can crown themselves.', tags: [] };
  const ctx = sim.economy.averageWeeklyEarnings(s.country, s.day);
  const weeks = Number(s.player.money.units) / Math.max(1, Number(ctx.units));
  const legitimacy = Math.round(clamp(28 + p.standing.approval * 0.3 + p.forces.loyalty * 0.26 + weeks / 10 + p.standing.party * 0.18 + (p.regime ? 8 : 0), 0, 100));
  const odds = clamp(0.2 + legitimacy / 170 + (p.regime ? 0.12 : 0), 0.08, 0.92);
  if (!sim.rng.royalty.chance(odds)) {
    p.regime = undefined;
    p.office = undefined;
    p.standing.scandal = clamp(p.standing.scandal + 20, 0, 100);
    s.player.flags.push('crowned_and_deposed');
    s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp + 400, -5000, 5000);
    headline(sim, 'The would-be king', 'The proclamation is read to an empty square. By evening the army has changed its mind.');
    log(sim, { kind: 'milestone', title: 'The crown is refused', text: 'The generals do not kneel. You are out of power before the anthem finishes.', significance: 5, eventId: 'royal_claim' });
    return { ok: false, text: 'The claim fails. The army, the party and the street all find the same word for you at the same time: no.', tags: ['Legitimacy ' + legitimacy] };
  }
  s.royalty = {
    active: true,
    country: s.country,
    house,
    rank: 'monarch',
    title: byCountry(s.country, { US: 'Sovereign', UK: 'Monarch', DE: 'Sovereign' }),
    legitimacy,
    publicApproval: clamp(38 + legitimacy / 5, 0, 100),
    powers: 'ruling',
    autocracy: { sinceDay: s.day, parliamentSuspended: true },
    coronationDay: s.day,
    scandals: 0,
    republicanPressure: 42,
    loyalistPressure: 55,
    marriedIn: false,
    disinherited: false,
    treasuryWeeks: 2,
    line: [{ name: `${s.player.firstName} ${s.player.surname}`, relation: 'self', rank: 1 }],
  };
  p.regime = { kind: 'dictatorship', since: s.day, martialLaw: false, purges: 0 };
  s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp + 350, -5000, 5000);
  const world = (s.world ??= {});
  world.tension = clamp((world.tension ?? 20) + 10, 0, 100);
  world.alliances ??= [];
  world.sanctions ??= [];
  if (!world.sanctions.some((entry) => entry.by === 'United Nations')) {
    world.sanctions.push({ by: 'United Nations', since: s.day });
    applySanctionShock(sim, 'United Nations');
  }
  headline(sim, 'A crown, self-made', `${s.player.firstName} ${s.player.surname} is proclaimed ${s.royalty.title.toLowerCase()}. The proclamation is not put to a vote.`);
  log(sim, { kind: 'milestone', title: 'Crowned', text: `Legitimacy ${legitimacy}. The throne is real; the question is how long the army stays interested.`, significance: 5, eventId: 'royal_claim' });
  return { ok: true, text: `You crown yourself with legitimacy ${legitimacy}. The regime is now a monarchy, and the republicans are already writing.`, tags: [`Legitimacy ${legitimacy}`, 'Ruling powers', 'Sanctions +1'] };
}

/** The UK autocratic path: a crisis, loyalists and the army, then Parliament is suspended. */
export function suspendParliament(sim: Sim): { ok: boolean; text: string; tags: string[] } {
  const s = sim.state;
  const r = royaltyOf(sim);
  if (!r?.active) return { ok: false, text: 'There is no crown to rule with.', tags: [] };
  if (r.rank !== 'monarch') return { ok: false, text: 'Only the monarch can suspend Parliament.', tags: [] };
  if (r.powers === 'ruling') return { ok: false, text: 'Parliament is already suspended.', tags: [] };
  const p = politicsOf(sim);
  const war = (s.world?.wars ?? []).some((entry) => entry.endedDay === undefined);
  const crisis = s.policyModifiers.unrestBp >= 1200 || war || p.standing.scandal >= 40 || r.republicanPressure >= 55;
  if (!crisis) return { ok: false, text: 'Without a crisis, the country will not wear it. Unrest, a war or a scandal would change the arithmetic.', tags: [] };
  const backing = r.loyalistPressure >= 45 && (p.forces.loyalty >= 50 || p.standing.party >= 55);
  if (!backing) return { ok: false, text: 'The palace has loyalists, but not the army or the party. Build one of them first.', tags: [] };
  const odds = clamp(0.35 + r.loyalistPressure / 300 + p.forces.loyalty / 300, 0.15, 0.9);
  if (!sim.rng.royalty.chance(odds)) {
    r.publicApproval = clamp(r.publicApproval - 6, 0, 100);
    r.republicanPressure = clamp(r.republicanPressure + 18, 0, 100);
    r.scandals += 8;
    s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp + 500, -5000, 5000);
    headline(sim, 'The speech that was not given', 'The broadcast is cancelled forty minutes before it was due. The palace calls it a misunderstanding.');
    return { ok: false, text: 'The plan leaks. The broadcast is cancelled and the republicans have their best week in a century.', tags: ['Approval −6', 'Republicans +18', 'Unrest +5%'] };
  }
  r.powers = 'ruling';
  r.autocracy = { sinceDay: s.day, parliamentSuspended: true };
  r.publicApproval = clamp(r.publicApproval - 8, 0, 100);
  r.republicanPressure = clamp(r.republicanPressure + 22, 0, 100);
  r.loyalistPressure = clamp(r.loyalistPressure + 10, 0, 100);
  s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp + 600, -5000, 5000);
  const world = (s.world ??= {});
  world.tension = clamp((world.tension ?? 20) + 8, 0, 100);
  headline(sim, 'Parliament suspended', 'The doors are locked, the session is prorogued indefinitely, and the broadcast uses the word “temporary” twice.');
  log(sim, { kind: 'milestone', title: 'Direct rule', text: 'The crown rules directly. The constitution is now a question of who the army obeys.', significance: 5, eventId: 'royal_autocracy' });
  return { ok: true, text: 'Parliament is suspended. You rule by decree, and every decree is a test of loyalty.', tags: ['Ruling powers', 'Approval −8', 'Republicans +22'] };
}

export type RoyalDecree = 'tax' | 'land' | 'army' | 'press';

export const ROYAL_DECREES: { id: RoyalDecree; label: string; hint: string }[] = [
  { id: 'tax', label: 'Levy a royal tax', hint: 'Treasury and income tax up; approval down.' },
  { id: 'land', label: 'Seize crown land', hint: 'Treasury up, housing costs down, republicans up.' },
  { id: 'army', label: 'Expand the guard', hint: 'Readiness and army loyalty up; budget up.' },
  { id: 'press', label: 'Licence the press', hint: 'Approval up for now, heat and republicans up.' },
];

export function royalDecree(sim: Sim, decree: RoyalDecree): { ok: boolean; text: string; tags: string[] } {
  const s = sim.state;
  const r = royaltyOf(sim);
  if (!r?.active || r.powers !== 'ruling') return { ok: false, text: 'You do not rule directly.', tags: [] };
  const p = politicsOf(sim);
  const tags: string[] = [];
  switch (decree) {
    case 'tax':
      r.treasuryWeeks += 3;
      s.policyModifiers.incomeTaxBp = clamp(s.policyModifiers.incomeTaxBp + 300, -5000, 5000);
      r.publicApproval = clamp(r.publicApproval - 4, 0, 100);
      r.republicanPressure = clamp(r.republicanPressure + 3, 0, 100);
      applyPolicyModifierShock(sim, { incomeTaxBp: 300 }, 'Royal decree: tax', { actor: { type: 'player' }, origin: 'player_choice' });
      tags.push('Treasury +3 weeks', 'Tax +3%', 'Approval −4');
      break;
    case 'land':
      r.treasuryWeeks += 4;
      s.policyModifiers.housingCostBp = clamp(s.policyModifiers.housingCostBp - 150, -5000, 5000);
      r.republicanPressure = clamp(r.republicanPressure + 7, 0, 100);
      s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp + 150, -5000, 5000);
      applyPolicyModifierShock(sim, { housingCostBp: -150, unrestBp: 150 }, 'Royal decree: land', { actor: { type: 'player' }, origin: 'player_choice' });
      tags.push('Treasury +4 weeks', 'Rent −1.5%', 'Republicans +7');
      break;
    case 'army':
      p.forces.readiness = clamp(p.forces.readiness + 5, 0, 100);
      p.forces.loyalty = clamp(p.forces.loyalty + 4, 0, 100);
      p.forces.budgetWeeks += 1;
      tags.push('Readiness +5', 'Army loyalty +4');
      break;
    case 'press':
      s.player.paths.fame.heat = clamp(s.player.paths.fame.heat + 8, 0, 100);
      r.publicApproval = clamp(r.publicApproval + 3, 0, 100);
      r.republicanPressure = clamp(r.republicanPressure + 8, 0, 100);
      s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp + 120, -5000, 5000);
      applyPolicyModifierShock(sim, { unrestBp: 120 }, 'Royal decree: press', { actor: { type: 'player' }, origin: 'player_choice' });
      tags.push('Approval +3', 'Republicans +8', 'Press heat +8');
      break;
  }
  log(sim, { kind: 'system', title: 'Royal decree', text: `${decree} decree signed.`, significance: 3, eventId: 'royal_decree' });
  return { ok: true, text: 'The decree is signed and published. Nobody voted on it.', tags };
}

export function abdicate(sim: Sim): { ok: boolean; text: string } {
  const s = sim.state;
  const r = royaltyOf(sim);
  if (!r?.active || r.rank !== 'monarch') return { ok: false, text: 'You are not the monarch.' };
  r.rank = 'royal';
  r.title = 'Former monarch';
  r.powers = 'ceremonial';
  r.autocracy = undefined;
  r.abdicatedDay = s.day;
  r.publicApproval = clamp(r.publicApproval - 6, 0, 100);
  r.line = (r.line ?? []).map((entry) => ({ ...entry, rank: Math.max(1, entry.rank - 1) }));
  headline(sim, 'Abdication', `${s.player.firstName} ${s.player.surname} gives up the throne.`);
  log(sim, { kind: 'milestone', title: 'Abdication', text: 'The broadcast is six minutes long. The crown moves; the questions stay.', significance: 5, eventId: 'royal_abdicate' });
  return { ok: true, text: 'You abdicate. The line moves up, and your phone goes quiet.' };
}

export function disinheritRival(sim: Sim): { ok: boolean; text: string; tags: string[] } {
  const r = royaltyOf(sim);
  if (!r?.active || r.rank !== 'monarch') return { ok: false, text: 'Only the monarch can strike someone from the line.', tags: [] };
  if (!r.line?.length) return { ok: false, text: 'There is nobody left in the line to remove.', tags: [] };
  const removed = r.line[0]!;
  r.line = r.line.slice(1).map((entry) => ({ ...entry, rank: Math.max(1, entry.rank - 1) }));
  r.republicanPressure = clamp(r.republicanPressure + 8, 0, 100);
  r.loyalistPressure = clamp(r.loyalistPressure - 5, 0, 100);
  r.scandals += 4;
  headline(sim, 'Struck from the line', `${removed.name} is removed from the succession. The palace gives no reason.`);
  return { ok: true, text: `${removed.name} is out of the line. The family will remember it.`, tags: ['Republicans +8', 'Scandal +4'] };
}

/** One year at court: regency, pressure, scandal and the occasional coup. */
export function royalTick(sim: Sim): string[] {
  const s = sim.state;
  const r = royaltyOf(sim);
  if (!r?.active) return [];
  const notes: string[] = [];
  if (r.regency && s.day >= r.regency.untilDay) {
    r.regency = undefined;
    notes.push('The regency ends. The crown’s powers are yours, such as they are.');
    log(sim, { kind: 'milestone', title: 'Out of the regency', text: 'The regent hands back the seal. You are old enough to be blamed for everything now.', significance: 4, eventId: 'royal_regency_end' });
  }
  r.republicanPressure = clamp(Math.round(r.republicanPressure + s.policyModifiers.unrestBp / 900 + (r.scandals > 10 ? 2 : 0) - (r.publicApproval - 50) / 18), 0, 100);
  r.loyalistPressure = clamp(Math.round(r.loyalistPressure + (r.legitimacy - 50) / 25 - r.republicanPressure / 30), 0, 100);
  if (r.scandals > 0) r.scandals = Math.max(0, r.scandals - 2);
  if (r.rank === 'heir' && r.successionRank && r.successionRank > 1 && sim.rng.royalty.chance(0.1)) {
    r.successionRank -= 1;
    notes.push('A place opens in the line. You move up one, and nobody says why.');
  }
  if (r.powers === 'ruling') {
    s.policyModifiers.unrestBp = clamp(s.policyModifiers.unrestBp + 120, -5000, 5000);
  }
  if (r.republicanPressure >= 65 && sim.rng.royalty.chance((r.republicanPressure - 55) / 100)) {
    if (r.powers === 'ruling') {
      r.powers = 'ceremonial';
      r.autocracy = undefined;
      r.rank = 'royal';
      r.publicApproval = clamp(r.publicApproval - 15, 0, 100);
      s.player.flags.push('crowned_and_deposed');
      headline(sim, 'The crown falls', 'The guard changes sides before breakfast. The royal family is escorted, not arrested, which is its own kind of verdict.');
      notes.push('The regime falls. You keep your life and lose the throne.');
      log(sim, { kind: 'milestone', title: 'Deposed', text: 'The army, the street and the money all choose the same side.', significance: 5, eventId: 'royal_deposed' });
    } else {
      r.publicApproval = clamp(r.publicApproval - 8, 0, 100);
      r.legitimacy = clamp(r.legitimacy - 10, 0, 100);
      notes.push('The republicans have their best year yet. The palace issues a statement about listening.');
    }
  }
  for (const note of notes) log(sim, { kind: 'system', title: 'The crown', text: note, significance: 2, eventId: 'royal_tick' });
  return notes;
}

/** A quick read for the tab: is there a crown, whose is it, and how safe is it. */
export function royalSummary(s: GameState): { title: string; rank: string; legitimacy: number; approval: number; republicans: number } | undefined {
  const r = royaltyView(s);
  if (!r) return undefined;
  return { title: r.title, rank: r.rank, legitimacy: r.legitimacy, approval: r.publicApproval, republicans: r.republicanPressure };
}

/** A fresh accessory id, kept here so the UI never invents ids. */
export function nextRoyalId(sim: Sim): string {
  return newId(sim, 'roy');
}
